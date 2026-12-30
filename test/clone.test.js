// test/clone.test.js — 克隆声音：录音检查、同意、存放，用本机 Ming（假的）克隆合成，AI 工具要用户本人同意

import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { writeFile } from 'node:fs/promises'
import { updateSettings } from '../lib/config.js'
import { CONSENT_TEXT, analyzeWav, createProfile, deleteProfile, listProfiles, refFile } from '../lib/clone.js'
import { listAllVoices, parseVoice, synthesizeAny } from '../lib/engine/index.js'
import { cloneCodes } from '../lib/engine/registry.js'
import { createActions, createHandlers } from '../lib/routes.js'
import { buildToolDefinitions } from '../lib/tools.js'
import { makeEnv } from './helpers.js'

/** 一段正弦波当录音：秒数、音量可调 */
function tone(seconds, { amp = 0.3, rate = 16000 } = {}) {
  const frames = Math.round(seconds * rate)
  const data = Buffer.alloc(frames * 2)
  for (let i = 0; i < frames; i += 1) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 140 * i) / rate) * amp * 32767), i * 2)
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28)
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40)
  return Buffer.concat([h, data])
}

/** 假的 Ming：记下有没有带参考录音 */
const fakeMing = () => {
  const calls = []
  // 一秒正弦波：克隆合成会检查输出是不是人声（太轻、太长都算跑偏），全零的静音会被当成跑偏
  const pcm = tone(1, { amp: 0.6 }).subarray(44)
  return { calls, speak: async (_found, text, voice, ref) => { calls.push({ text, voice, ref }); return { pcm, sampleRate: 16000 } } }
}

async function setup() {
  const made = await makeEnv()
  const ming = fakeMing()
  return { ...made, ming, deps: { env: made.env, mingWorker: ming, findFfmpeg: async () => null } }
}

test('录音检查：太短、太长、太小声、不是 wav 都说清楚；正常的收', () => {
  assert.equal(analyzeWav(tone(10)).ok, true)
  assert.match(analyzeWav(tone(2)).problems[0], /太短/)
  assert.match(analyzeWav(tone(45)).problems[0], /太长/)
  assert.match(analyzeWav(tone(10, { amp: 0.001 })).problems[0], /听不到/)
  assert.match(analyzeWav(tone(10, { amp: 0.03 })).warnings[0], /偏小/)
  assert.match(analyzeWav(Buffer.from('not audio at all, not at all.........................')).problems[0], /不是 wav/)
})

test('新建要同意、要名字、要原话；录音存成 600 权限的文件', async () => {
  const { env } = await setup()
  await assert.rejects(createProfile({ name: '我', wav: tone(10), text: '你好' }, env), /没有得到同意/)
  await assert.rejects(createProfile({ name: '', wav: tone(10), text: '你好', consent: true }, env), /起个名字/)
  await assert.rejects(createProfile({ name: '我', wav: tone(10), text: ' ', consent: true }, env), /说的那段话/)
  await assert.rejects(createProfile({ name: '我', wav: tone(2), text: '你好', consent: true }, env), /太短/)
  const { profile } = await createProfile({ name: '我', gender: 'male', wav: tone(10).toString('base64'), text: '你好', consent: true }, env)
  assert.equal(profile.consent.statement, CONSENT_TEXT)
  assert.equal((await stat(refFile(profile.id, env))).mode & 0o777, 0o600)
  await assert.rejects(createProfile({ name: '我', wav: tone(10), text: '你好', consent: true }, env), /已经有一个/)
  const saved = JSON.parse(await readFile(join(env.DSH_HOME, 'dsh-voice-engine', 'state.json'), 'utf8'))
  assert.equal(saved.profiles[profile.id].name, '我')
})

test('克隆合成：Ming 拿录音当参考；名字、编号都认；删掉后就没有了', async () => {
  const { env, deps, ming } = await setup()
  const { profile } = await createProfile({ name: '张老师', wav: tone(10), text: '这是我的录音', consent: true }, env)
  const code = `ming:clone-${profile.id}`
  assert.deepEqual(cloneCodes(profile.id, env), [code, `mimo:clone-${profile.id}`], 'Ming 和小米 MiMo 都能直接用这段录音')
  assert.equal(parseVoice('张老师').id, `clone-${profile.id}`)
  assert.ok(listAllVoices({ engine: 'ming' }).voices.some((v) => v.id === code && v.style === '克隆声音'))
  const r = await synthesizeAny({ voice: '张老师', text: '新的一句话', format: 'wav' }, deps)
  assert.deepEqual([r.engine, r.voice, r.charged], ['ming', code, 0])
  assert.ok(r.warnings.some((w) => /AI 合成/.test(w)))
  assert.deepEqual(ming.calls[0].ref, { wav: refFile(profile.id, env), text: '这是我的录音' })
  await deleteProfile(profile.id, env)
  assert.equal(listProfiles().length, 0)
  assert.throws(() => parseVoice(code), /没有这个音色/)
})

test('能克隆的来源都没勾选：设置页接口不让新建', async () => {
  const { env, deps } = await setup()
  const actions = createActions(deps)
  await updateSettings({ sources: { ming: false, mimo: false } }, env)
  try {
    assert.deepEqual((await actions.cloneInfo()).providers, [])
    await assert.rejects(actions.cloneCreate({ name: '我', wav: tone(10).toString('base64'), text: '你好', consent: true }), /没有能克隆的来源|No source can clone/)
  } finally {
    await updateSettings({ sources: { ming: true, mimo: true } }, env)
  }
  const made = await actions.cloneCreate({ name: '我', wav: tone(10).toString('base64'), text: '你好', consent: true })
  assert.equal(made.profiles.length, 1)
  assert.equal((await actions.cloneDelete({ id: made.profile.id })).profiles.length, 0)
})

test('voice_clone：用户在审批框里不同意就不建；同意了才建，模型不能自己同意', async () => {
  const { env, deps, cwd } = await setup()
  await writeFile(join(cwd, 'me.wav'), tone(12))
  const run = async (answer, args) => {
    const defs = await buildToolDefinitions({ get: () => ({ request: async () => answer }) }, deps)
    return defs.find((d) => d.name === 'voice_clone').execute(args, { agent: { session: { header: { cwd } } } })
  }
  const args = { action: 'create', file: 'me.wav', text: '我的录音', name: '我自己' }
  const rejected = await run('rejected', args)
  assert.equal(rejected.kind, 'rejected')
  assert.equal(listProfiles().length, 0)
  const made = await run('allowed-once', args)
  assert.match(made.created.codes[0], /^ming:clone-/)
  assert.equal((await run('allowed-once', { action: 'list' })).profiles[0].name, '我自己')
  assert.equal(env.DSH_HOME, cwd)
})

test('设置页接口：经过 HTTP 处理新建、删除、回放原录音（接口按名字调用，不能依赖 this）', async () => {
  const { deps } = await setup()
  const { api, audio } = createHandlers(deps)
  const call = (fn, body) => fn(new Request('http://x/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }))
  const made = await (await call(api, { action: 'cloneCreate', name: '我', wav: tone(10).toString('base64'), text: '你好', consent: true })).json()
  assert.equal(made.ok, true, made.error)
  assert.equal(made.profiles.length, 1)
  const ref = await call(audio, { cloneRef: made.profile.id })
  assert.equal(ref.headers.get('content-type'), 'audio/wav')
  assert.equal(analyzeWav(Buffer.from(await ref.arrayBuffer())).durationMs, 10000)
  const gone = await (await call(api, { action: 'cloneDelete', id: made.profile.id })).json()
  assert.deepEqual([gone.ok, gone.profiles.length], [true, 0])
  const info = await (await call(api, { action: 'installInfo', provider: 'ming' })).json()
  assert.equal(info.ok, true, info.error)
  assert.equal(typeof info.info.supported, 'boolean')
  assert.ok(!/dsh-her|tingdong/.test(info.info.where), '别处装的不显示路径')
})

test('录音清理：去低频、剪首尾静音、压峰值；老的「克隆声音」第一次用时清理，原录音留着', async () => {
  const { cleanWav, ensureCleanRef, getProfile } = await import('../lib/clone.js')
  const { getState, saveState } = await import('../lib/config.js')
  const { readFile, writeFile } = await import('node:fs/promises')
  // 前后各两秒静音，中间六秒说话；再叠一个 30 Hz 的低频
  const rate = 16000
  const speech = tone(6, { amp: 0.95, rate }).subarray(44)
  const silence = Buffer.alloc(rate * 2 * 2)
  const pcm = Buffer.concat([silence, speech, silence])
  for (let i = 0; i < pcm.length / 2; i += 1) pcm.writeInt16LE(Math.max(-32768, Math.min(32767, pcm.readInt16LE(i * 2) + Math.round(Math.sin((2 * Math.PI * 30 * i) / rate) * 3000))), i * 2)
  const { wavFromPcm } = await import('../lib/speak.js')
  const raw = wavFromPcm(pcm, rate)
  const { wav, trimmedMs } = cleanWav(raw)
  const after = analyzeWav(wav)
  assert.ok(after.durationMs > 6000 && after.durationMs < 7000, `剩 ${after.durationMs} 毫秒`)
  assert.ok(trimmedMs > 3000)
  assert.ok(after.peak <= 0.91)

  // 0.7.0 时代存下的、没清理过的
  const { env, deps, ming } = await setup()
  const { profile } = await createProfile({ name: '老录音', wav: tone(10), text: '你好', consent: true }, env)
  delete getState().profiles[profile.id].cleaned
  await saveState(env)
  await writeFile(refFile(profile.id, env), raw)
  await synthesizeAny({ voice: '老录音', text: '新的一句', format: 'wav' }, deps)
  assert.equal(getProfile(profile.id).cleaned, 1)
  assert.ok((await readFile(refFile(profile.id, env))).length < raw.length, '换成了清理过的')
  assert.deepEqual(await readFile(join(env.DSH_HOME, 'dsh-voice-engine', 'voices', profile.id, 'ref.orig.wav')), raw)
  assert.equal(ming.calls.length, 1)
  await ensureCleanRef(profile.id, env)
})

test('克隆跑偏（太长、太轻）就重来；三次都不行说清楚', async () => {
  const { env } = await setup()
  const { profile } = await createProfile({ name: '跑偏', wav: tone(10), text: '你好', consent: true }, env)
  const good = tone(1, { amp: 0.6 }).subarray(44)
  const tooLong = tone(18, { amp: 0.6 }).subarray(44)
  const quiet = tone(3, { amp: 0.05 }).subarray(44)
  const answers = [tooLong, quiet, good]
  const flaky = { calls: 0, speak: async () => ({ pcm: answers[flaky.calls++], sampleRate: 16000 }) }
  const r = await synthesizeAny({ voice: '跑偏', text: '你好世界', format: 'wav' }, { env, mingWorker: flaky })
  assert.equal(flaky.calls, 3)
  assert.equal(r.engine, 'ming')
  const broken = { speak: async () => ({ pcm: tooLong, sampleRate: 16000 }) }
  await assert.rejects(synthesizeAny({ voice: `ming:clone-${profile.id}`, text: '再来一句', format: 'wav' }, { env, mingWorker: broken }), (e) => e.kind === 'engine' && /重录/.test(e.hint))
})

test('克隆的声音单独一栏：标明是哪家克隆的；选声音的菜单里有它，各家自己那一栏不再重复；音色页的各家一栏可以不带它', async () => {
  const { env } = await makeEnv()
  const { profile } = await createProfile({ name: '我的克隆', wav: tone(12), text: '今天天气不错，我想出去走走。', consent: true }, env)
  const actions = createActions({ env })
  const cloned = await actions.clonedVoices({})
  const mine = cloned.voices.find((v) => v.code === `ming:clone-${profile.id}`)
  assert.ok(mine, JSON.stringify(cloned.voices))
  assert.equal(mine.style, 'Ming 本机克隆')
  assert.equal(mine.cloneEngine, 'ming')
  assert.equal(mine.free, true)

  const menu = await actions.studioVoices({})
  assert.equal(menu.providers[0].id, 'clones')
  assert.equal(menu.providers[0].voices[0].name, '我的克隆')
  assert.match(menu.providers[0].voices[0].style, /Ming 本机克隆/)
  const ming = menu.providers.find((p) => p.id === 'ming')
  assert.ok(ming.voices.length > 0)
  assert.equal(ming.voices.some((v) => v.code === mine.code), false, 'Ming 那一项不再重复')

  const withClones = await actions.voices({ provider: 'ming' })
  const without = await actions.voices({ provider: 'ming', noClones: true })
  assert.equal(withClones.voices.some((v) => v.code === mine.code), true, 'AI 和对外接口照样看得到')
  assert.equal(without.voices.some((v) => v.code === mine.code), false)
  assert.equal(without.total, withClones.total - 1)

  await deleteProfile(profile.id, env)
  assert.equal((await actions.clonedVoices({})).voices.length, 0)
  assert.equal((await actions.studioVoices({})).providers[0].id === 'clones', false)
})

test('小米 MiMo 克隆：不用训练，每次把录音（wav 的 data URI）和要读的字一起发给克隆模型；音色页标「小米 MiMo 克隆」', async () => {
  const { env } = await makeEnv()
  const { saveCreds } = await import('../lib/credstore.js')
  await saveCreds('mimo', { apiKey: 'mimo-test-key' }, env)
  const { profile } = await createProfile({ name: '我', wav: tone(12), text: '今天天气不错。', consent: true }, env)
  const { getProvider } = await import('../lib/engine/registry.js')
  const { wavFromPcm } = await import('../lib/speak.js')
  const sent = []
  const fetchImpl = async (url, init) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body.toString()) })
    const audio = wavFromPcm(Buffer.alloc(24000 * 2), 24000).toString('base64')
    return new Response(JSON.stringify({ choices: [{ message: { audio: { data: audio } } }] }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  const mimo = getProvider('mimo')
  assert.ok(mimo.voices().some((v) => v.id === `clone-${profile.id}` && v.clone))
  const out = await mimo.synthesize({ text: 'Hello there.', voice: `clone-${profile.id}` }, { env, fetchImpl })
  assert.equal(out.pcm.length, 48000)
  assert.ok(out.warnings.some((w) => /AI 合成/.test(w)))
  const body = sent[0].body
  assert.equal(body.model, 'mimo-v2.5-tts-voiceclone')
  assert.deepEqual(body.messages, [{ role: 'user', content: '' }, { role: 'assistant', content: 'Hello there.' }])
  assert.match(body.audio.voice, /^data:audio\/wav;base64,UklGR/)
  assert.equal(sent[0].headers['api-key'], 'mimo-test-key')
  // 普通音色还是走原来的模型
  await mimo.synthesize({ text: '你好', voice: '冰糖' }, { env, fetchImpl })
  assert.equal(sent[1].body.model, 'mimo-v2.5-tts')
  assert.equal(sent[1].body.audio.voice, '冰糖')

  const actions = createActions({ env })
  const cloned = (await actions.clonedVoices({})).voices
  assert.deepEqual(cloned.map((v) => v.style).sort(), ['Ming 本机克隆', '小米 MiMo 克隆'].sort())
  await assert.rejects(mimo.synthesize({ text: '你好', voice: 'clone-nope' }, { env, fetchImpl }), /没有这个「克隆声音」/)
})
