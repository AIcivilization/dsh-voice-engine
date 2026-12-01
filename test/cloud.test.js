// test/cloud.test.js — 小米 MiMo、DeepSeek 语音：用假的服务，不联网、不花钱

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setDshCredentials } from '../lib/credstore.js'
import { synthesizeAny } from '../lib/engine/index.js'
import { getProvider, isOn, providerSummaries, warmProviders } from '../lib/engine/registry.js'
import { decodeWav } from '../lib/engine/providers/http.js'
import { createActions } from '../lib/routes.js'
import { makeEnv } from './helpers.js'

/** wav：给定声道、位深；streaming 为 true 时头里的长度写成占位的 0xFFFFFFFF */
function wav({ seconds = 0.5, rate = 24000, channels = 1, bits = 16, float = false, streaming = false } = {}) {
  const frames = Math.round(seconds * rate)
  const width = bits / 8
  const data = Buffer.alloc(frames * channels * width)
  for (let i = 0; i < frames * channels; i += 1) {
    const v = Math.sin(i / 10) * 0.5
    if (float) data.writeFloatLE(v, i * 4)
    else data.writeInt16LE(Math.round(v * 32767), i * 2)
  }
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(streaming ? 0xffffffff : 36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16)
  h.writeUInt16LE(float ? 3 : 1, 20); h.writeUInt16LE(channels, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * channels * width, 28)
  h.writeUInt16LE(channels * width, 32); h.writeUInt16LE(bits, 34); h.write('data', 36); h.writeUInt32LE(streaming ? 0xffffffff : data.length, 40)
  return Buffer.concat([h, data])
}

function fakeCloud() {
  const calls = []
  const fetchImpl = async (url, init) => {
    if (url.includes('/user/balance')) {
      if (!['Bearer sk-dsh-login', 'Bearer sk-own-key-1234567890'].includes(init.headers.authorization)) return new Response('{}', { status: 401 })
      return new Response(JSON.stringify({ is_available: true, balance_infos: [{ currency: 'CNY', total_balance: '12.50' }] }))
    }
    const body = JSON.parse(init.body.toString())
    calls.push({ url, headers: init.headers, body })
    if (url.includes('xiaomimimo')) {
      if (init.headers['api-key'] !== 'mimo-key-123456') return new Response(JSON.stringify({ error: { message: 'bad key' } }), { status: 401 })
      return new Response(JSON.stringify({ choices: [{ message: { audio: { data: wav({ channels: 2 }).toString('base64') } } }] }))
    }
    if (url.includes('deepseek')) {
      if (!['Bearer sk-dsh-login', 'Bearer sk-own-key-1234567890'].includes(init.headers.authorization)) return new Response('{"error":{"message":"no"}}', { status: 401 })
      return new Response(wav({ streaming: true, float: true, bits: 32 }), { headers: { 'content-type': 'audio/wav' } })
    }
    return new Response('nope', { status: 404 })
  }
  return { calls, fetchImpl }
}

async function setup() {
  const made = await makeEnv()
  const cloud = fakeCloud()
  const deps = { env: made.env, fetchImpl: cloud.fetchImpl }
  return { ...made, ...cloud, deps, actions: createActions(deps) }
}

test('wav 解码：流式返回的占位长度、立体声、32 位浮点都认', () => {
  assert.equal(decodeWav(wav({ streaming: true })).pcm.length, 24000)
  assert.equal(decodeWav(wav({ channels: 2 })).pcm.length, 24000, '立体声合成单声道')
  assert.equal(decodeWav(wav({ float: true, bits: 32 })).sampleRate, 24000)
  assert.equal(decodeWav(Buffer.from('not audio')), null)
})

test('小米 MiMo：默认勾选但没 Key 时用不了；填了 Key 能检测、能合成，免费不算花费', async () => {
  const { env, deps, actions, calls } = await setup()
  assert.equal(isOn('mimo'), true)
  await assert.rejects(synthesizeAny({ voice: 'mimo:冰糖', text: '你好' }, deps), (e) => e.kind === 'credentials')
  const bad = await actions.saveCredentials({ provider: 'mimo', apiKey: 'wrong-key' })
  assert.equal(bad.doctor.ok, false)
  const good = await actions.saveCredentials({ provider: 'mimo', apiKey: 'mimo-key-123456' })
  assert.equal(good.doctor.ok, true, JSON.stringify(good.doctor))
  const r = await synthesizeAny({ voice: '冰糖', text: '你好世界', format: 'wav' }, deps)
  assert.deepEqual([r.engine, r.voice, r.charged], ['mimo', 'mimo:冰糖', 0])
  const sent = calls.at(-1).body
  assert.deepEqual([sent.model, sent.messages.at(-1), sent.audio], ['mimo-v2.5-tts', { role: 'assistant', content: '你好世界' }, { format: 'wav', voice: '冰糖' }])
  assert.equal((await actions.status()).setups.mimo.configured, true)
  void env
})

test('DeepSeek 语音：默认用 DSH 登录的账号；也能填自己的 Key（优先用）；检测查余额不花钱；没登录说清楚；按字收费', async () => {
  const { env, deps, calls } = await setup()
  setDshCredentials(null)
  await warmProviders(env)
  assert.equal(providerSummaries(env).find((p) => p.id === 'deepseek').ready, false)
  await assert.rejects(synthesizeAny({ voice: 'deepseek:stella', text: '你好' }, deps), (e) => e.kind === 'credentials' && /DSH/.test(e.hint))

  const asked = []
  setDshCredentials({ resolve: async (ref) => { asked.push(ref); return ref === 'DEEPSEEK_API_KEY' ? { value: 'sk-dsh-login' } : null } })
  await warmProviders(env)
  const summary = providerSummaries(env).find((p) => p.id === 'deepseek')
  assert.deepEqual([summary.ready, summary.setup.type, summary.setup.optional, summary.cost], [true, 'credentials', true, 'paid'])
  const r = await synthesizeAny({ voice: 'tide', text: '你好世界', format: 'wav', speed: 1.5 }, deps)
  assert.deepEqual([r.engine, r.voice, r.charged], ['deepseek', 'deepseek:tide', 4])
  assert.ok(r.warnings.some((w) => /不能调语速/.test(w)))
  assert.deepEqual(calls.at(-1).body, { text: '你好世界', voice_id: 'tide', format: 'wav' })
  assert.ok(asked.includes('DEEPSEEK_API_KEY'))
  const ds = getProvider('deepseek')
  assert.match(ds.setup.state(env).summary, /DSH 登录/)
  assert.ok(ds.setup.state(env).links.some((l) => l.url.includes('platform.deepseek.com/api_keys')))
  const checked = await ds.setup.check(env, deps)
  assert.equal(checked.ok, true)
  assert.match(checked.steps[0].detail, /余额 12.50 元/)

  // 自己填的 Key 优先
  await assert.rejects(ds.setup.save({ apiKey: 'short' }, env), /看起来不对/)
  await ds.setup.save({ apiKey: 'sk-own-key-1234567890' }, env)
  assert.match(ds.setup.state(env).summary, /自己填的 Key/)
  await synthesizeAny({ voice: 'stella', text: '好', format: 'wav' }, deps)
  assert.equal(calls.at(-1).headers.authorization, 'Bearer sk-own-key-1234567890')
  await ds.setup.clear(env)
  setDshCredentials(null)
})
