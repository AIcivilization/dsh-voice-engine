// test/volc.test.js — 火山引擎声音复刻：用假的火山接口，不联网、不花钱

import assert from 'node:assert/strict'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { updateSettings } from '../lib/config.js'
import { createProfile } from '../lib/clone.js'
import { credsCached } from '../lib/credstore.js'
import { parseVoice, synthesizeAny } from '../lib/engine/index.js'
import { cloneCodes, isOn } from '../lib/engine/registry.js'
import { createActions } from '../lib/routes.js'
import { buildToolDefinitions } from '../lib/tools.js'
import { splitJsonStream, volcRate } from '../lib/volc.js'
import { makeEnv } from './helpers.js'

function tone(seconds, rate = 16000) {
  const frames = Math.round(seconds * rate)
  const data = Buffer.alloc(frames * 2)
  for (let i = 0; i < frames; i += 1) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 140 * i) / rate) * 0.3 * 32767), i * 2)
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28)
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40)
  return Buffer.concat([h, data])
}

/** 假的火山：训练先回「训练中」，查一次后「成功」带样音；合成按文档格式一段段回 base64 */
function fakeVolc({ authFail = false } = {}) {
  const calls = []
  let polls = 0
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status })
  const fetchImpl = async (url, init) => {
    const path = new URL(url).pathname
    const body = JSON.parse(init.body)
    calls.push({ path, headers: init.headers, body })
    if (authFail) return json({ code: 45000000, message: 'invalid api key' }, 401)
    if (path === '/api/v3/tts/voice_clone') return json({ speaker_id: body.speaker_id, status: 1, available_training_times: 14 })
    if (path === '/api/v3/tts/get_voice') {
      if (body.custom_speaker_id === 'dshvoicecheck') return json({ code: 45001107, message: 'speaker not found' }, 400)
      polls += 1
      return json({ speaker_id: 'S_abc123', status: polls >= 1 ? 2 : 1, speaker_status: [{ model_type: 5, demo_audio: 'https://demo.example/x.mp3' }] })
    }
    if (path === '/api/v3/tts/unidirectional') {
      const a = Buffer.from('ID3-part-one').toString('base64')
      const b = Buffer.from('-part-two').toString('base64')
      // 文档没说分隔符：故意不换行、中间夹一段字幕
      return new Response(`{"code":0,"message":"","data":"${a}"}{"code":0,"message":"","data":null,"sentence":{"text":"a{b}"}}\n{"code":0,"message":"","data":"${b}"}{"code":20000000,"message":"ok","data":null}`)
    }
    return json({ code: 404, message: 'nope' }, 404)
  }
  return { calls, fetchImpl }
}

async function setup(options) {
  const made = await makeEnv()
  const volc = fakeVolc(options)
  const deps = { env: made.env, fetchImpl: volc.fetchImpl, sleep: async () => {}, findFfmpeg: async () => null }
  await updateSettings({ sources: { volc: true } }, made.env)
  return { ...made, volc, deps, actions: createActions(deps) }
}

test('流式结果：不靠换行也能拆开，字符串里的括号不算；语速换算', () => {
  const parts = splitJsonStream('{"a":"x}"}{"b":{"c":1}}\n{"d":"\\"{"}garbage')
  assert.deepEqual(parts, [{ a: 'x}' }, { b: { c: 1 } }, { d: '"{' }])
  assert.deepEqual([volcRate(1), volcRate(2), volcRate(0.5), volcRate(3)], [0, 100, -50, 100])
})

test('火山引擎默认不勾选：只选了免费来源的老用户不会突然多一家收费的', async () => {
  const { env } = await makeEnv()
  assert.equal(isOn('volc'), false)
  await updateSettings({ sources: { volc: true } }, env)
  assert.equal(isOn('volc'), true)
})

test('凭据：存成 600 权限的单独文件，检测认得出能用和不能用的 Key，接口不回密钥', async () => {
  const { env, actions } = await setup()
  const saved = await actions.saveCredentials({ provider: 'volc', apiKey: 'ak-1234567890abcdef1234' })
  assert.equal(saved.doctor.ok, true, JSON.stringify(saved.doctor))
  assert.equal((await stat(join(env.DSH_HOME, 'dsh-voice-engine', 'credentials', 'volc.json'))).mode & 0o777, 0o600)
  assert.equal(credsCached('volc', env).apiKey, 'ak-1234567890abcdef1234')
  const status = await actions.status()
  assert.match(status.setups.volc.summary, /尾号 1234/)
  assert.ok(!JSON.stringify(status).includes('ak-1234567890abcdef1234'), '接口不回密钥')
  await assert.rejects(actions.saveCredentials({ provider: 'volc', apiKey: 'short' }), /看起来不对/)
  await actions.clearCredentials({ provider: 'volc' })
  assert.equal(credsCached('volc', env), null)

  const bad = await setup({ authFail: true })
  const r = await bad.actions.saveCredentials({ provider: 'volc', apiKey: 'ak-1234567890abcdef1234' })
  assert.equal(r.doctor.ok, false)
  assert.match(r.doctor.steps[0].detail, /火山引擎/)
})

test('训练（后付费）：我们起名、等训练好、拿试听样音；确认使用前拒绝合成，免得悄悄收 138 元', async () => {
  const { env, deps, actions, volc } = await setup()
  await actions.saveCredentials({ provider: 'volc', apiKey: 'ak-1234567890abcdef1234' })
  const { profile } = await createProfile({ name: '我', wav: tone(10), text: '这是我的录音', consent: true }, env)

  const trained = await actions.cloneTrain({ id: profile.id, provider: 'volc', mode: 'postpaid' })
  const upload = volc.calls.find((c) => c.path === '/api/v3/tts/voice_clone')
  assert.deepEqual([upload.body.speaker_id, upload.body.custom_speaker_id, upload.body.audio.format, upload.body.text], ['custom_speaker_id', `dshvoice-${profile.id}`, 'wav', '这是我的录音'])
  assert.equal(upload.headers['X-Api-Key'], 'ak-1234567890abcdef1234')
  assert.deepEqual([trained.record.status, trained.record.voiceId, trained.record.activated, trained.record.demoAudio], ['success', 'S_abc123', false, 'https://demo.example/x.mp3'])
  assert.ok(cloneCodes(profile.id).includes('volc:S_abc123'))
  assert.equal(parseVoice('volc:S_abc123').provider, 'volc')

  await assert.rejects(synthesizeAny({ voice: 'volc:S_abc123', text: '你好' }, deps), (e) => e.kind === 'volc-trial' && /138/.test(e.message))
  assert.equal(volc.calls.filter((c) => c.path === '/api/v3/tts/unidirectional').length, 0, '确认前一次合成都没发')

  await actions.cloneActivate({ id: profile.id, provider: 'volc' })
  const r = await synthesizeAny({ voice: 'volc:S_abc123', text: '你好世界', speed: 1.5 }, deps)
  const tts = volc.calls.find((c) => c.path === '/api/v3/tts/unidirectional')
  assert.deepEqual([tts.headers['X-Api-Resource-Id'], tts.body.req_params.speaker, tts.body.req_params.audio_params.speech_rate], ['seed-icl-2.0', 'S_abc123', 50])
  assert.equal(r.audio.toString(), 'ID3-part-one-part-two')
  assert.deepEqual([r.engine, r.charged, r.cached], ['volc', 4, false])
  assert.equal((await synthesizeAny({ voice: 'volc:S_abc123', text: '你好世界', speed: 1.5 }, deps)).charged, 0, '缓存命中不再扣')
})

test('训练（预付费）：要填控制台的编号；训练好直接能用（槽位已经买了）', async () => {
  const { env, actions, volc } = await setup()
  await actions.saveCredentials({ provider: 'volc', apiKey: 'ak-1234567890abcdef1234' })
  const { profile } = await createProfile({ name: '我', wav: tone(10), text: '你好', consent: true }, env)
  await assert.rejects(actions.cloneTrain({ id: profile.id, provider: 'volc', mode: 'prepaid' }), /要填音色编号/)
  const r = await actions.cloneTrain({ id: profile.id, provider: 'volc', mode: 'prepaid', speakerId: 'S_bought1' })
  assert.equal(volc.calls.find((c) => c.path === '/api/v3/tts/voice_clone').body.speaker_id, 'S_bought1')
  assert.equal(r.record.activated, true)
})

test('没填 Key 不能训练；火山的错误码翻成能看懂的话', async () => {
  const { env, actions } = await setup()
  const { profile } = await createProfile({ name: '我', wav: tone(10), text: '你好', consent: true }, env)
  await assert.rejects(actions.cloneTrain({ id: profile.id, provider: 'volc' }), /还没有填火山引擎的 API Key/)
  const bad = await setup({ authFail: true })
  await bad.actions.saveCredentials({ provider: 'volc', apiKey: 'ak-1234567890abcdef1234' })
  const p = await createProfile({ name: '他', wav: tone(10), text: '你好', consent: true }, bad.env)
  await assert.rejects(bad.actions.cloneTrain({ id: p.profile.id, provider: 'volc' }), /没有授权/)
})

test('voice_speak：火山引擎收费，超过确认阈值要先问；不同意就不合成', async () => {
  const { env, deps, actions, volc, cwd } = await setup()
  await actions.saveCredentials({ provider: 'volc', apiKey: 'ak-1234567890abcdef1234' })
  const { profile } = await createProfile({ name: '我', wav: tone(10), text: '你好', consent: true }, env)
  await actions.cloneTrain({ id: profile.id, provider: 'volc', mode: 'prepaid', speakerId: 'S_bought1' })
  await updateSettings({ confirmChars: 100 }, env)
  const defs = await buildToolDefinitions({ get: () => ({ request: async () => 'rejected' }) }, deps)
  const speak = defs.find((d) => d.name === 'voice_speak')
  const refused = await speak.execute({ text: '字'.repeat(150), vcn: 'volc:S_abc123' }, { agent: { session: { header: { cwd } } } })
  assert.equal(refused.kind, 'rejected')
  assert.equal(volc.calls.filter((c) => c.path === '/api/v3/tts/unidirectional').length, 0)
  const ok = await speak.execute({ text: '你好', vcn: 'volc:S_abc123', format: 'mp3' }, { agent: { session: { header: { cwd } } } })
  assert.equal(ok.engine, 'volc', JSON.stringify(ok))
})
