// test/translate.test.js — 翻译配音：逐句翻（缺句重试、不是讲话的去掉）、文字和声音两条路、按原时间排、挑目标语种的声音、AI 工具。
// 大模型、转写进程、合成都用假的

import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdir, open, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { ASSETS } from '../lib/asr/local.js'
import { scriptOf } from '../lib/studio.js'
import { defaultVoiceFor, extractJson, jobView, startTranslate, translateLines } from '../lib/translate.js'
import { searchVoices } from '../lib/voices.js'
import { createActions } from '../lib/routes.js'
import { fakeSynth, makeEnv } from './helpers.js'

/** 假的大模型：把每句变成「EN:原文」。drop 里的编号第一次故意漏掉 */
function fakeLlm({ drop = [], blank = [], never = [] } = {}) {
  const calls = []
  return {
    calls,
    async complete({ system, user }) {
      calls.push({ system, user })
      const items = [...user.matchAll(/^(\d+)\. (.+?)(?: \[[\d.]+秒\])?$/gm)].map((m) => ({ i: Number(m[1]), text: m[2] }))
      const out = items
        .filter((it) => !never.includes(it.i))
        .filter((it) => !(calls.length === 1 && drop.includes(it.i)))
        .map((it) => ({ i: it.i, t: blank.includes(it.i) ? '' : `EN:${it.text}` }))
      return `好的：\n\`\`\`json\n${JSON.stringify({ items: out })}\n\`\`\``
    },
  }
}

const enVoice = () => searchVoices({ lang: 'en', limit: 1 }).voices[0].code

test('从回复里抠 JSON：包在代码块里、前后有废话都行', () => {
  assert.deepEqual(extractJson('结果如下 ```json\n{"items":[{"i":1,"t":"hi"}]}\n``` 完'), { items: [{ i: 1, t: 'hi' }] })
  assert.throws(() => extractJson('没有'), /没有 JSON/)
})

test('逐句翻：漏的拆小批再要一次；不是讲话的给空；一直翻不出的留 null；按原句时长提示', async () => {
  const llm = fakeLlm({ drop: [2], blank: [3], never: [4] })
  const r = await translateLines([{ text: '你好', seconds: 1.2 }, { text: '今天天气好', seconds: 2 }, { text: '嗯', seconds: 0.3 }, { text: '乱码', seconds: 1 }], { to: 'en', timed: true, llm })
  assert.deepEqual(r.texts, ['EN:你好', 'EN:今天天气好', '', null])
  assert.equal(r.failed, 1)
  assert.match(llm.calls[0].system, /翻译成英语/)
  assert.match(llm.calls[0].system, /不超过它/)
  assert.match(llm.calls[0].user, /1\. 你好 \[1\.2秒\]/)
  await assert.rejects(translateLines([{ text: 'x' }], { llm }), /翻译成哪种语言/)
})

test('没选声音：挑一个说目标语言的（先免费的）；没有说这种语言的就是 null', async () => {
  // 只查隔离环境。开发机可能安装了支持斯瓦希里语的 VoxCPM2。
  const { env } = await makeEnv()
  assert.match(defaultVoiceFor('ja', undefined, env), /^edge:ja-JP-/)
  assert.match(defaultVoiceFor('en', undefined, env), /^edge:en-/)
  assert.equal(defaultVoiceFor('sw', undefined, env), null)
  assert.equal(defaultVoiceFor('sw', ['voxcpm2'], env), 'voxcpm2:valley')
})

test('文字 → 另一种语言的声音：分句、翻译、建工程、合成；作品里是译文', async () => {
  const { env } = await makeEnv()
  const synth = fakeSynth()
  const llm = fakeLlm()
  const job = startTranslate({ text: '你好。今天天气很好。', to: 'en', voice: enVoice() }, { env, synth, llm })
  await job.promise
  assert.equal(job.state, 'done', job.error)
  const view = jobView(job)
  assert.equal(view.work.kind, 'project')
  assert.equal(view.needConfirm, null)
  const s = await scriptOf(view.work.id, {}, { env })
  assert.deepEqual(s.lines.map((l) => l.text), ['EN:你好。', 'EN:今天天气很好。'])
  assert.ok(s.audio, '已经合成')
  assert.ok(synth.calls.length >= 2)
})

/** 本机转写要的：识别引擎、模型（稀疏文件）、一个假的识别进程 */
async function localAsr(home, env, segments) {
  const sherpa = join(home, 'sherpa.js')
  await writeFile(sherpa, '')
  const root = join(home, 'speech-to-text', 'sensevoice', 'models')
  for (const a of Object.values(ASSETS)) {
    await mkdir(join(root, a.dir), { recursive: true })
    const fh = await open(join(root, a.dir, a.name), 'w')
    await fh.truncate(a.bytes)
    await fh.close()
  }
  const spawnImpl = () => {
    const child = new EventEmitter()
    child.stdout = new EventEmitter()
    child.stderr = new EventEmitter()
    child.kill = () => {}
    setTimeout(() => {
      for (const s of segments) child.stdout.emit('data', Buffer.from(`${JSON.stringify({ type: 'segment', ...s })}\n`))
      child.stdout.emit('data', Buffer.from(`${JSON.stringify({ type: 'duration', seconds: 12 })}\n`))
      child.emit('close', 0)
    }, 5)
    return child
  }
  return { env: { ...env, VOICE_ENGINE_SHERPA: sherpa }, spawnImpl, findFfmpeg: async () => '/usr/bin/ffmpeg' }
}

test('声音 → 另一种语言的声音：转写、翻译、按原来每句的时间排（不是讲话的去掉）、合成', async () => {
  const made = await makeEnv()
  const asr = await localAsr(made.home, made.env, [
    { start: 0.5, end: 2.5, text: '大家好。' },
    { start: 4, end: 6, text: '嗯。' },
    { start: 7, end: 11, text: '今天讲预算。' },
  ])
  const audio = join(made.home, '会议.m4a')
  await writeFile(audio, Buffer.from('fake audio'))
  const synth = fakeSynth()
  const llm = fakeLlm({ blank: [2] })
  const job = startTranslate({ file: audio, to: 'en', voice: enVoice(), cwd: made.cwd }, { ...asr, synth, llm })
  await job.promise
  assert.equal(job.state, 'done', `${job.error} ${job.hint}`)
  const s = await scriptOf(job.work.id, {}, { env: asr.env })
  assert.equal(s.timed, true, '按时间排')
  assert.deepEqual(s.lines.map((l) => [l.text, l.slot.startMs]), [['EN:大家好。', 500], ['EN:今天讲预算。', 7000]])
  assert.match(llm.calls[0].user, /\[2\.0秒\]/, '告诉模型原句多长')
  assert.match(job.work.title, /会议-英语/)
})

test('出错说清楚：一句都翻不出来；没给东西；界面接口能看进度', async () => {
  const { env } = await makeEnv()
  const job = startTranslate({ text: '你好。', to: 'en', voice: enVoice() }, { env, synth: fakeSynth(), llm: fakeLlm({ never: [1] }) })
  await job.promise
  assert.equal(job.state, 'error')
  assert.match(job.error, /一句都没翻译出来/)
  assert.throws(() => startTranslate({ to: 'en' }, { env }), /音频、视频文件，或者一段文字/)

  const actions = createActions({ env, synth: fakeSynth() })
  const info = await actions.translateInfo()
  assert.ok(info.languages.find((l) => l.code === 'ja').voice.startsWith('edge:ja-JP-'))
  await assert.rejects(actions.translateJob({ id: 'nope' }), /没有这个翻译任务|No such job/)
})
