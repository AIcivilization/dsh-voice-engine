import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import { test } from 'node:test'
import { createBook, planBook } from '../lib/book.js'
import { paths } from '../lib/config.js'
import { saveCreds } from '../lib/credstore.js'
import { synthesizeAny } from '../lib/engine/index.js'
import { estimateDraft } from '../lib/estimate-draft.js'
import { createProject, planBuild } from '../lib/project.js'
import { scriptLines } from '../lib/script-lines.js'
import { synthesize, wavFromPcm } from '../lib/speak.js'
import { createTimedProject, parseCues } from '../lib/timed.js'
import { fakeSynth, makeEnv } from './helpers.js'

const hyper = 'x5_lingxiaoxuan_flow'

test('讯飞按发送内容计费，角色标签、断行与读音标注不计，句内空格和标点计入', async () => {
  const { env, cwd } = await makeEnv()
  const text = '旁白：你好 世界。 \n 小明：调[=diao4]用 ！'
  for (const [voice, engine] of [[hyper, 'hyper'], ['xiaoyan', 'v2']]) {
    const estimate = await estimateDraft({ voice, text, format: 'project' }, { env })
    assert.deepEqual(estimate, { provider: 'xfyun', engine, chars: 10, billableChars: 10, cachedChars: 0, approximate: false, calls: 2, totalCalls: 2 })
    await createProject({ name: engine, cwd, text, sentences: scriptLines(text), vcn: voice }, { env })
    const plan = await planBuild({ name: engine, cwd }, { env })
    assert.equal(estimate.billableChars, plan.newChars)
  }
})

test('预估只读，按工程相同的缓存键扣除已合成内容，重复未命中句保留上界', async () => {
  const { env } = await makeEnv()
  const synth = fakeSynth()
  const before = await readdir(paths(env).root)
  const text = '你好！再见。再见。'
  const estimate = await estimateDraft({ text, voice: hyper }, { env, synth })
  assert.deepEqual(await readdir(paths(env).root), before)
  assert.equal(synth.calls.length, 0)
  assert.equal(estimate.approximate, true)
  assert.equal(estimate.billableChars, 9)
  assert.equal(estimate.calls, 3)
  await synthesize({ text: '你好！', vcn: hyper }, { env, synth })
  const next = await estimateDraft({ text, voice: hyper }, { env, synth })
  assert.equal(next.cachedChars, 3)
  assert.equal(next.billableChars, 6)
  assert.equal(next.calls, 2)
  assert.equal(synth.calls.length, 1)
  await synthesize({ text: '再见。', vcn: hyper }, { env, synth })
  const all = await estimateDraft({ text, voice: hyper }, { env })
  assert.equal(all.cachedChars, 9)
  assert.equal(all.calls, 0)
  assert.equal(all.approximate, false)
})

test('MiMo 限免按实际未缓存调用计数，WAV 缓存与去掉读音标注后的正文一致', async () => {
  const { env } = await makeEnv()
  const voice = 'mimo:冰糖'
  const text = '调[=diao4]用。好。'
  await saveCreds('mimo', { apiKey: 'mock' }, env)
  const audio = wavFromPcm(Buffer.alloc(320), 16000).toString('base64')
  const fetchImpl = async () => new Response(JSON.stringify({ choices: [{ message: { audio: { data: audio } } }] }))
  await synthesizeAny({ voice, text: '调用。', format: 'wav' }, { env, fetchImpl })
  const estimate = await estimateDraft({ text, voice }, { env })
  assert.deepEqual(estimate, { provider: 'mimo', engine: 'mimo', chars: 0, billableChars: 0, cachedChars: 0, approximate: false, calls: 1, totalCalls: 2 })
})

test('章节标题、对白和字幕样式分别按实际工程导入规则计算', async () => {
  const { env, cwd } = await makeEnv()
  const book = '第一章\n张三说：“你好！”\n第二章\n走了。'
  const timed = 'WEBVTT\n\n00:01.000 --> 00:02.000\n<v 小明>你好\n世界！\n\n00:02.000 --> 00:03.000\n♫'
  const estimate = await estimateDraft({ text: book, format: 'book', voice: hyper }, { env })
  await createBook({ name: '书', text: book, narrator: hyper, cwd }, { env })
  assert.equal(estimate.billableChars, (await planBook({ name: '书', cwd }, { env })).newChars)
  assert.equal(estimate.totalCalls, 3)
  const subs = await estimateDraft({ text: timed, format: 'timed', voice: hyper }, { env })
  await createTimedProject({ name: '字幕', cues: parseCues(timed), vcn: hyper, cwd }, { env })
  assert.equal(subs.billableChars, (await planBuild({ name: '字幕', cwd }, { env })).newChars)
  assert.equal(subs.billableChars, 6)
  assert.equal(subs.totalCalls, 1)
})

test('密集大稿只给保守上界，超限与无可读内容直接报错', async () => {
  const { env } = await makeEnv()
  const estimate = await estimateDraft({ text: '甲。'.repeat(1_000_000), voice: hyper }, { env })
  assert.equal(estimate.approximate, true)
  assert.equal(estimate.billableChars, 2_000_000)
  assert.ok(estimate.calls >= 1_000_000)
  await assert.rejects(estimateDraft({ text: '𠀀'.repeat(2_000_001), voice: hyper }, { env }), /200 万/)
  await assert.rejects(estimateDraft({ text: '……', voice: hyper }, { env }), /没有可配音/)
  await assert.rejects(estimateDraft({ text: '没有时间', format: 'timed', voice: hyper }, { env }), /没读出字幕/)
})
