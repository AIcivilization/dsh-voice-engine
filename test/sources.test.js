// test/sources.test.js — 加声音来源：目录里的、本机发现的、自己填的 OpenAI 兼容语音；成功率和失败原因

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getState, updateSettings } from '../lib/config.js'
import { parseVoice, synthesizeAny } from '../lib/engine/index.js'
import { getProvider, providerSummaries } from '../lib/engine/registry.js'
import { _resetStats } from '../lib/engine/stats.js'
import { createActions } from '../lib/routes.js'
import { addSource, discoverLocal, removeSource } from '../lib/sources.js'
import { makeEnv } from './helpers.js'

function wav(seconds = 0.5, rate = 24000) {
  const data = Buffer.alloc(Math.round(seconds * rate) * 2)
  for (let i = 0; i < data.length / 2; i += 1) data.writeInt16LE(Math.round(Math.sin(i / 9) * 15000), i * 2)
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28)
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40)
  return Buffer.concat([h, data])
}

/** 假的 OpenAI 兼容服务：硅基流动要 key；本机 8880 的 Kokoro 不要 key、会报音色 */
function fakeServers() {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url)
    const body = init.body ? JSON.parse(init.body.toString()) : null
    calls.push({ url, headers: init.headers ?? {}, body })
    if (u.host === '127.0.0.1:8880') {
      if (u.pathname === '/v1/audio/voices') return new Response(JSON.stringify({ voices: [{ id: 'zf_xiaobei' }, { id: 'zm_yunxi' }, { id: 'af_heart' }] }))
      if (u.pathname === '/v1/audio/speech') return new Response(wav(), { headers: { 'content-type': 'audio/wav' } })
    }
    if (u.host === 'api.siliconflow.cn' && u.pathname === '/v1/audio/speech') {
      if (init.headers?.authorization !== 'Bearer sk-sf-123') return new Response('{"message":"invalid key"}', { status: 401 })
      return new Response(wav(), { headers: { 'content-type': 'audio/wav' } })
    }
    if (u.host === 'tts.example.com') return new Response('{"error":{"message":"server down"}}', { status: 500 })
    return new Response('nope', { status: 404 })
  }
  return { calls, fetchImpl }
}

async function setup() {
  const made = await makeEnv()
  _resetStats()
  const fake = fakeServers()
  const deps = { env: made.env, fetchImpl: fake.fetchImpl, findFfmpeg: async () => null }
  return { ...made, ...fake, deps, actions: createActions(deps) }
}

test('从目录加硅基流动：填 key 就能用，音色编号短好记，按字收费；Key 不对说清楚', async () => {
  const { env, deps, actions, calls } = await setup()
  const bad = await actions.sourceAdd({ preset: 'siliconflow', apiKey: 'wrong-key' })
  assert.equal(bad.check.ok, false)
  assert.match(bad.check.steps[0].detail, /不认这个 API Key/)
  await removeSource(bad.added, env)

  const r = await actions.sourceAdd({ preset: 'siliconflow', apiKey: 'sk-sf-123' })
  assert.equal(r.check.ok, true, JSON.stringify(r.check))
  assert.equal(parseVoice('siliconflow:claire').provider, 'siliconflow')
  const out = await synthesizeAny({ voice: 'siliconflow:claire', text: '你好世界', format: 'wav', speed: 1.2 }, deps)
  assert.deepEqual([out.engine, out.charged], ['siliconflow', 4])
  const sent = calls.at(-1).body
  assert.deepEqual([sent.model, sent.voice, sent.response_format, sent.speed], ['FunAudioLLM/CosyVoice2-0.5B', 'FunAudioLLM/CosyVoice2-0.5B:claire', 'wav', 1.2])
  const summary = providerSummaries(env).find((p) => p.id === 'siliconflow')
  assert.deepEqual([summary.tier, summary.custom, summary.voiceCount, summary.cost], ['paid', true, 8, 'paid'])
  // 同一家再加一个账号
  const second = await addSource({ preset: 'siliconflow', apiKey: 'sk-sf-123' }, deps)
  assert.equal(second.id, 'siliconflow-2')
})

test('本机服务：发现开着的 Kokoro，加上后自己报的音色都能用，免费、不要 key', async () => {
  const { env, deps, actions } = await setup()
  const found = await discoverLocal(deps)
  assert.deepEqual(found.map((f) => [f.preset, f.voices]), [['kokoro', 3]])
  const r = await actions.sourceAdd({ preset: 'kokoro' })
  assert.equal(r.check.ok, true, JSON.stringify(r.check))
  const voice = getProvider('kokoro').voices().find((v) => v.id === 'zf_xiaobei')
  assert.deepEqual([voice.gender, voice.lang], ['female', 'zh'])
  const out = await synthesizeAny({ voice: 'kokoro:zf_xiaobei', text: '你好', format: 'wav' }, deps)
  assert.deepEqual([out.engine, out.charged], ['kokoro', 0])
  assert.deepEqual(await discoverLocal(deps), [], '加过的不再列')
  assert.equal(providerSummaries(env).find((p) => p.id === 'kokoro').tier, 'free')
})

test('自己填任何 OpenAI 兼容服务；失败记下原因和次数；移除后默认音色恢复自动', async () => {
  const { env, deps } = await setup()
  await assert.rejects(addSource({ name: 'x', baseUrl: 'ftp://nope', model: 'm', apiKey: 'k' }, deps), /地址不对/)
  await assert.rejects(addSource({ name: 'x', baseUrl: 'https://tts.example.com/v1', model: 'm', apiKey: 'k' }, deps), /不知道有哪些音色/)
  const def = await addSource({ name: '我的服务', baseUrl: 'https://tts.example.com/v1/', model: 'tts-x', apiKey: 'k-1', voices: 'amy, bob' }, deps)
  assert.equal(def.baseUrl, 'https://tts.example.com/v1')
  assert.equal(def.kind, 'cloud-paid')
  await assert.rejects(synthesizeAny({ voice: `${def.id}:amy`, text: '你好', format: 'wav' }, deps), /server down/)
  const stats = providerSummaries(env).find((p) => p.id === def.id).stats
  assert.deepEqual([stats.ok, stats.failed], [0, 1])
  assert.match(stats.failures[0].message, /server down/)

  await updateSettings({ defaultVcn: `${def.id}:amy`, share: { [def.id]: true } }, env)
  await removeSource(def.id, env)
  assert.equal(getProvider(def.id), null)
  assert.equal(getState().settings.defaultVcn, '')
  assert.equal(getState().settings.share[def.id], false)
})

test('自定义 API Key 可只保存或替换且不会触发合成，地址和失败记录不夹带密钥', async () => {
  const { env, actions, calls } = await setup()
  const input = { name: 'Demo', baseUrl: 'https://tts.example.com/v1', model: 'tts-1', apiKey: 'example-custom-key', voices: 'amy,bob', test: false }
  for (const baseUrl of ['https://user:pass@example.com', 'https://example.com/v1?key=private', 'https://example.com/v1#secret']) {
    await assert.rejects(actions.sourceAdd({ ...input, baseUrl }), /地址中不能包含/)
  }
  await assert.rejects(actions.sourceAdd({ ...input, apiKey: 'a b' }), /API Key/)
  const saved = await actions.sourceAdd(input)
  const provider = saved.added
  assert.equal(saved.check, null)
  assert.equal(saved.voices, 2)
  const replaced = await actions.saveCredentials({ provider, apiKey: 'replacement-key', test: false })
  assert.equal(replaced.doctor, null)
  assert.equal(calls.length, 0)
  const echo = async (_url, init) => {
    assert.equal(init.headers.authorization, 'Bearer replacement-key')
    return Response.json({ message: 'Error ' + init.headers.authorization }, { status: 500 })
  }
  const checked = await createActions({ env, fetchImpl: echo }).doctor({ provider })
  assert.equal(checked.doctor.ok, false)
  assert.match(checked.doctor.steps[0].detail, /已隐藏/)
  assert.doesNotMatch(JSON.stringify([getState(), saved, replaced, checked, providerSummaries(env)]), /example-custom-key|replacement-key/)
  assert.equal((await actions.clearCredentials({ provider })).status.setups[provider].configured, false)
})
