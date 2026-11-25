// test/clone.test.js — 我的声音：录音检查、同意、存放，用本机 Ming（假的）克隆合成，AI 工具要用户本人同意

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
  return { calls, speak: async (_found, text, voice, ref) => { calls.push({ text, voice, ref }); return { pcm: Buffer.alloc(32000), sampleRate: 16000 } } }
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
  assert.deepEqual(cloneCodes(profile.id), [code])
  assert.equal(parseVoice('张老师').id, `clone-${profile.id}`)
  assert.ok(listAllVoices({ engine: 'ming' }).voices.some((v) => v.id === code && v.style === '我的声音'))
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
  await updateSettings({ sources: { ming: false } }, env)
  try {
    assert.deepEqual((await actions.cloneInfo()).providers, [])
    await assert.rejects(actions.cloneCreate({ name: '我', wav: tone(10).toString('base64'), text: '你好', consent: true }), /没有能克隆的来源|No source can clone/)
  } finally {
    await updateSettings({ sources: { ming: true } }, env)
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
  assert.equal((await (await call(api, { action: 'install', provider: 'ming' })).json()).ok, false, 'Ming 不能在这里装')
})
