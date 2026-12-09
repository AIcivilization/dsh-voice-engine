// test/asr.test.js — 本机转写：选哪一家、片段拼成句子、出文稿和字幕、同一个文件不再算、界面接口不要确认花费。
// 识别进程用一个假的（按真进程的格式吐事件），不需要真模型

import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdir, open, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { ASSETS, findModels, localStatus, mergeSegments } from '../lib/asr/local.js'
import { pickEngine, transcribe } from '../lib/listen.js'
import { createActions } from '../lib/routes.js'
import { makeEnv } from './helpers.js'

/** 假的识别进程：吐几段带时间的文字 */
function fakeWorker(events, calls = []) {
  return (cmd, args) => {
    calls.push(JSON.parse(args[1]))
    const child = new EventEmitter()
    child.stdout = new EventEmitter()
    child.stderr = new EventEmitter()
    child.kill = () => {}
    setTimeout(() => {
      for (const ev of events) child.stdout.emit('data', Buffer.from(`${JSON.stringify(ev)}\n`))
      child.emit('close', 0)
    }, 5)
    return child
  }
}

/** 按大小放好三个模型文件（稀疏文件，不占空间） */
async function placeModels(home) {
  const root = join(home, '.dsh', 'speech-to-text', 'sensevoice', 'models')
  for (const a of Object.values(ASSETS)) {
    await mkdir(join(root, a.dir), { recursive: true })
    const fh = await open(join(root, a.dir, a.name), 'w')
    await fh.truncate(a.bytes)
    await fh.close()
  }
}

async function setup({ models = true } = {}) {
  const made = await makeEnv()
  const sherpa = join(made.home, 'sherpa.js')
  await writeFile(sherpa, '')
  const env = { ...made.env, VOICE_ENGINE_SHERPA: sherpa, DSH_HOME: join(made.home, '.dsh') }
  if (models) await placeModels(made.home)
  const audio = join(made.home, '会议.m4a')
  await writeFile(audio, Buffer.from('not really audio'))
  return { ...made, env, audio }
}

test('选哪一家：要分说话人、热词、领域用讯飞；否则本机能用就本机；点名了就用点名的', () => {
  const ready = { ready: true }
  assert.equal(pickEngine({}, ready), 'local')
  assert.equal(pickEngine({}, { ready: false }), 'xfyun')
  assert.equal(pickEngine({ speakers: true }, ready), 'xfyun')
  assert.equal(pickEngine({ hotwords: ['DSH'] }, ready), 'xfyun')
  assert.equal(pickEngine({ domain: 'tech' }, ready), 'xfyun')
  assert.equal(pickEngine({ engine: 'local' }, { ready: false }), 'local')
  assert.throws(() => pickEngine({ engine: 'whisper' }, ready), /不认识的转写方式/)
})

test('片段拼成句子：太碎的、没说完的接上；中文直接接，英文加空格；隔得久的不接', () => {
  const out = mergeSegments([
    { startMs: 0, endMs: 800, text: '今天天气' },
    { startMs: 1000, endMs: 3000, text: '不错。' },
    { startMs: 6000, endMs: 7000, text: 'First' },
    { startMs: 7300, endMs: 9000, text: 'we go home.' },
    { startMs: 9100, endMs: 9500, text: '' },
  ])
  assert.deepEqual(out, [
    { startMs: 0, endMs: 3000, text: '今天天气不错。' },
    { startMs: 6000, endMs: 9000, text: 'First we go home.' },
  ])
})

test('模型：DSH 语音输入下好的直接用；没有就说要下载多大', async () => {
  const ctx = await setup({ models: false })
  assert.equal(await findModels(ctx.env), null)
  const st = await localStatus(ctx.env)
  assert.equal(st.ready, false)
  assert.equal(st.models, false)
  assert.match(st.reason, /240 MB/)
  await placeModels(ctx.home)
  assert.ok(await findModels(ctx.env))
  assert.equal((await localStatus(ctx.env)).ready, true)
})

test('本机转写：出 txt、srt、json，记进作品；同一个文件再转直接出、不再跑识别；本机不能分说话人', async () => {
  const ctx = await setup()
  const calls = []
  const deps = {
    env: ctx.env,
    findFfmpeg: async () => '/usr/bin/ffmpeg',
    spawnImpl: fakeWorker([
      { type: 'duration', seconds: 9 },
      { type: 'segment', start: 0.1, end: 0.9, text: '大家好' },
      { type: 'segment', start: 1.0, end: 3.5, text: '今天开会。' },
      { type: 'segment', start: 5.0, end: 8.8, text: '第一件事是预算。' },
      { type: 'done', segments: 3 },
    ], calls),
  }
  const r = await transcribe({ file: ctx.audio, language: 'zh', cwd: ctx.cwd }, deps)
  assert.equal(r.ok, true)
  assert.equal(r.engine, 'local')
  assert.equal(r.durationMs, 9000)
  assert.equal(r.segments, 2)
  assert.equal(calls[0].language, 'zh')
  assert.equal(calls[0].sherpa, ctx.env.VOICE_ENGINE_SHERPA)
  assert.equal(await readFile(r.files.txt, 'utf8'), '大家好今天开会。\n第一件事是预算。\n')
  assert.match(await readFile(r.files.srt, 'utf8'), /00:00:05,000 --> /)

  const again = await transcribe({ file: ctx.audio, language: 'zh', cwd: ctx.cwd }, deps)
  assert.equal(again.cached, true)
  assert.equal(calls.length, 1, '没再跑识别')
  await assert.rejects(transcribe({ file: ctx.audio, engine: 'local', speakers: true }, deps), /不能分说话人/)
})

test('界面：转写页看得到用哪一家；本机免费不要确认就转；模型状态接口', async () => {
  const ctx = await setup()
  const actions = createActions({ env: ctx.env, findFfmpeg: async () => '/usr/bin/ffmpeg', spawnImpl: fakeWorker([{ type: 'segment', start: 0, end: 2, text: '你好。' }]) })
  const plan = await actions.studioTranscribePlan({ file: ctx.audio })
  assert.equal(plan.engine, 'local')
  assert.equal(plan.free, true)
  const xf = await actions.studioTranscribePlan({ file: ctx.audio, engine: 'xfyun' })
  assert.equal(xf.free, false)
  assert.equal((await actions.asrLocal({})).ready, true)
})
