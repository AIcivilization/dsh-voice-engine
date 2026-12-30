import assert from 'node:assert/strict'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { getState, loadState, paths, updateSettings } from '../lib/config.js'
import { parseVoice, synthesizeAny } from '../lib/engine/index.js'
import { getProvider, isOn, isOpen, providerSummaries } from '../lib/engine/registry.js'
import { createActions, createHandlers } from '../lib/routes.js'
import { wavFromPcm } from '../lib/speak.js'
import { makeEnv } from './helpers.js'

const provider = 'moss-pro'
const voice = 'moss-pro:voice_public_01'
const apiKey = 'test-only-moss-token'
const input = { provider, apiKey, enable: true }
const chinese = { id: 'voice_public_01', voice_id: 'voice_public_01', name: '暖暖', language: 'zh-CN',
  gender: 'female', tags: ['活泼', '自然'], audio_sample_url: 'https://example.org/signed-secret' }

async function setup() {
  const { env } = await makeEnv({ credentials: false })
  const requests = []
  const fetchImpl = async (url, init) => {
    requests.push({ url, method: init.method, authorization: init.headers.authorization, body: init.body && JSON.parse(init.body) })
    if (init.headers.authorization !== 'Bearer ' + apiKey) return new Response(init.headers.authorization, { status: 401 })
    if (init.method === 'GET') {
      if (new URL(url).searchParams.has('after')) return Response.json({ data: [chinese, { id: 'bad:id' }], has_more: false })
      return Response.json({ data: [{ voice_id: 'en01', language: 'en-US', voice_name: 'Sam' }, chinese], has_more: true, next_cursor: 'X+/=' })
    }
    return new Response(wavFromPcm(Buffer.alloc(32000), 16000), { headers: { 'content-type': 'audio/wav' } })
  }
  return { env, fetchImpl, requests, actions: createActions({ env, fetchImpl }) }
}

test('MOSS Pro 单独启用和同步公开音色，未调用合成，重启可用，清除会撤销共享', async () => {
  const { env, actions, requests } = await setup()
  const local = getProvider('moss')
  assert.equal(local.kind, 'local')
  assert.equal(isOn(provider, env), false)
  assert.equal((await actions.studioVoices()).providers.some(p => p.id === provider), false)
  assert.equal(requests.length, 0)
  const saved = await actions.saveCredentials(input)
  assert.equal(saved.doctor.ok, true)
  assert.equal(requests[0].url, 'https://api.moss.cn/v1/audio/voices/public?limit=150')
  assert.equal(new URL(requests[1].url).searchParams.get('after'), 'X+/=')
  assert.deepEqual(requests.map(r => r.method), ['GET', 'GET'])
  assert.equal(isOn(provider, env), true)
  assert.equal(isOpen(provider, env), false)
  assert.equal(parseVoice(voice).name, '暖暖')
  assert.equal(parseVoice('moss:valley').provider, 'moss')
  const file = join(paths(env).root, 'credentials', provider + '.json')
  if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o600)
  await loadState(env)
  const pro = (await actions.studioVoices()).providers.find(p => p.id === provider)
  assert.equal(pro.cost, 'paid')
  assert.equal(pro.pricePer10k, 0.2)
  assert.deepEqual(pro.voices.map(v => [v.code, v.lang]), [[voice, 'zh'], ['moss-pro:en01', 'en']])
  assert.equal(requests.length, 2)
  assert.doesNotMatch(JSON.stringify([saved, pro, getState(), providerSummaries(env)]), /test-only-moss-token|signed-secret/)
  await assert.rejects(actions.saveCredentials({ ...input, apiKey: 'wrong-new-key' }), e => e.kind === 'credentials' && !e.message.includes('wrong-new-key'))
  assert.equal(parseVoice(voice).name, '暖暖')
  assert.equal((await actions.doctor({ provider })).doctor.ok, true)
  assert.equal(requests.at(-1).authorization, 'Bearer ' + apiKey)
  await updateSettings({ share: { [provider]: true } }, env)
  assert.equal(isOpen(provider, env), true)
  const cleared = await actions.clearCredentials({ provider })
  assert.equal(cleared.status.setups[provider].configured, false)
  assert.equal(isOn(provider, env), false)
  assert.equal(getState().settings.share[provider], false)
  assert.equal(getState().mossProVoices, undefined)
  await assert.rejects(stat(file), { code: 'ENOENT' })
  assert.ok(requests.every(r => r.method === 'GET'))
})

test('MOSS Pro 使用官方 voice_id 合成 WAV，按实际输入计量，命中缓存不再扣费', async () => {
  const deps = await setup()
  const { env, actions, requests } = deps
  await actions.saveCredentials(input)
  const text = '你好 世界'
  const args = { text, voice, format: 'wav' }
  assert.equal((await actions.trialPlan({ codes: [voice], text })).charge, 5)
  assert.equal((await actions.studioDraftEstimate({ voice, text })).estimate.billableChars, 5)
  await updateSettings({ confirmChars: 100 }, env)
  const pending = await actions.studioSpeak({ voice, text: '你好 '.repeat(35) })
  assert.equal(pending.needConfirm, true)
  assert.equal(pending.chars, 104)
  assert.equal(requests.length, 2)
  const { audio } = createHandlers(deps)
  const preview = await audio(new Request('http://localhost/', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: voice, text }) }))
  assert.equal(preview.headers.get('x-xfyun-charged'), '5')
  assert.equal(preview.headers.get('content-type'), 'audio/wav')
  assert.equal(Buffer.from(await preview.arrayBuffer()).toString('ascii', 0, 4), 'RIFF')
  assert.equal((await actions.trialPlan({ codes: [voice], text })).charge, 0)
  assert.deepEqual(requests.at(-1), { method: 'POST', url: 'https://api.moss.cn/v1/audio/speech', authorization: 'Bearer ' + apiKey,
    body: { model: 'moss-tts-2.0-pro-preview', input: text, voice_id: 'voice_public_01', language: 'Chinese',
      response_format: 'wav', delivery_method: 'audio', stream: false } })
  const again = await synthesizeAny(args, deps)
  assert.equal(again.charged, 0)
  assert.equal(again.cached, true)
  const { estimate } = await actions.studioDraftEstimate({ voice, text })
  assert.deepEqual([estimate.billableChars, estimate.cachedChars], [0, 5])
  assert.equal(requests.length, 3)
})

test('MOSS 环境变量无需写入本机，异常响应和无效游标不泄露密钥、不覆盖音色', async () => {
  const { env, actions, requests } = await setup()
  env.MOSS_API_KEY = apiKey
  assert.equal((await actions.status()).setups[provider].fromEnv, true)
  assert.equal(requests.length, 0)
  assert.equal((await actions.doctor({ provider })).doctor.ok, true)
  assert.equal(isOn(provider, env), false)
  await assert.rejects(actions.saveCredentials(input), /环境变量/)
  const loop = createActions({ env, fetchImpl: async () => Response.json({ data: [], has_more: true, next_cursor: 'same' }) })
  assert.equal((await loop.doctor({ provider })).doctor.ok, false)
  assert.equal(parseVoice(voice).name, '暖暖')
  await updateSettings({ sources: { [provider]: true } }, env)
  for (const [status, kind] of [[401, 'credentials'], [402, 'quota'], [429, 'quota'], [200, 'engine']]) {
    const fetchImpl = async () => new Response(apiKey, { status })
    await assert.rejects(synthesizeAny({ voice, text: '你好', format: 'wav' }, { env, fetchImpl }),
      e => e.kind === kind && !e.message.includes(apiKey))
  }
  assert.equal(JSON.stringify(providerSummaries(env)).includes(apiKey), false)
})
