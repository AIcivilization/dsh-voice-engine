// test/studio.test.js — 声音工作台的接口：朗读、配音台、有声书、转写、上传、最近作品。全部不联网

import assert from 'node:assert/strict'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { updateSettings } from '../lib/config.js'
import { createActions, createHandlers, scriptLines } from '../lib/routes.js'
import { addWork } from '../lib/works.js'
import { fakeSynth, makeEnv } from './helpers.js'

async function setup() {
  const made = await makeEnv()
  const synth = fakeSynth()
  const deps = { env: made.env, synth, findFfmpeg: async () => null }
  return { ...made, synth, deps, actions: createActions(deps), handlers: createHandlers(deps) }
}

const post = (handler, body, headers = { 'content-type': 'application/json' }) =>
  handler(new Request('http://x/a', { method: 'POST', headers, body: typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body) }))

test('剧本按行拆：「角色：台词」分角色，「旁白：」算旁白；一行都不是这种写法交给自动断句', () => {
  assert.deepEqual(scriptLines('旁白：天黑了。\n小雨：你来了？\n阿明: 嗯。\n走吧。'), [{ text: '天黑了。' }, { role: '小雨', text: '你来了？' }, { role: '阿明', text: '嗯。' }, { text: '走吧。' }])
  assert.equal(scriptLines('今天天气很好。我们出去走走。'), null)
})

test('朗读：生成存进最近作品，能按作品放；收费超过阈值要确认', async () => {
  const { actions, handlers, env } = await setup()
  const r = await actions.studioSpeak({ text: '你好，欢迎使用声音工作台。' })
  assert.equal(r.work.kind, 'audio')
  assert.ok((await stat(r.work.file)).size > 0)
  const listed = await actions.studioWorks({})
  assert.equal(listed.works[0].id, r.work.id)
  const res = await post(handlers.audio, { work: r.work.id })
  assert.match(res.headers.get('content-type'), /^audio\//)
  // 不是作品记过的文件不给
  const refused = await post(handlers.audio, { work: r.work.id, file: '/etc/hosts' })
  assert.equal(refused.status, 404)

  await updateSettings({ confirmChars: 100 }, env)
  const long = '这一句超过了确认阈值。'.repeat(12)
  const ask = await actions.studioSpeak({ text: long })
  assert.equal(ask.needConfirm, true)
  const done = await actions.studioSpeak({ text: long, confirmed: true })
  assert.ok(done.work)
})

test('配音台：新建按角色分轨，导出后改一句只重做这一句，换角色声音只重做这个角色的句子', async () => {
  const { actions, synth, handlers } = await setup()
  const opened = await actions.studioProjectCreate({ name: '试音剧本', text: '旁白：那天傍晚，雨刚停。\n小雨：你也来了？\n阿明：嗯，我等你很久了。\n旁白：两个人都笑了。' })
  const id = opened.work.id
  assert.deepEqual(opened.project.sentences.map((s) => s.role ?? ''), ['', '小雨', '阿明', ''])
  assert.equal(opened.project.lastBuild, null)

  const first = await actions.studioProjectBuild({ id })
  assert.equal(first.built.resynthesized.length, 4)
  assert.ok(first.project.sentences.every((s) => s.endMs > s.startMs))
  assert.equal(first.diff.changed.length, 0)
  const res = await post(handlers.audio, { work: id })
  assert.match(res.headers.get('content-type'), /^audio\//)

  const edited = await actions.studioProjectEdit({ id, edits: [{ id: 's2', text: '你也来了呀？' }] })
  assert.deepEqual(edited.diff.changed.map((c) => c.id), ['s2'])
  const calls = synth.calls.length
  const second = await actions.studioProjectBuild({ id })
  assert.deepEqual(second.built.resynthesized, ['s2'])
  assert.equal(second.built.reused, 3)
  assert.equal(synth.calls.length - calls, 1)

  const recast = await actions.studioProjectEdit({ id, cast: { 阿明: 'x4_lingfeizhe_zl' } })
  assert.deepEqual(recast.diff.changed.map((c) => c.id), ['s3'])
})

test('配音台：收费的改动超过阈值先确认；打开不存在的工程说清楚', async () => {
  const { actions, env } = await setup()
  const { work } = await actions.studioProjectCreate({ text: '第一句话比较长一些，要读好一会儿。'.repeat(4) + '第二句话也比较长，同样要读好一会儿。'.repeat(4) })
  await updateSettings({ confirmChars: 100 }, env)
  const ask = await actions.studioProjectBuild({ id: work.id })
  assert.equal(ask.needConfirm, true)
  assert.ok(ask.chars > 100)
  const done = await actions.studioProjectBuild({ id: work.id, confirmed: true })
  assert.ok(done.built)
  await assert.rejects(actions.studioProject({ id: 'nope' }), /没有这个配音工程|No such project/)
})

const NOVEL = `第一章 雨夜
张三推门进来，身上全湿了。
张三笑着说：“外面下大雨了。”
“快进来坐。”李四回答。

第二章 天晴
第二天天晴了。
李四说：“走吧。”`

test('有声书：新建、合并角色、逐句改角色、按章导出到做完，章节音频按作品放', async () => {
  const { actions, handlers } = await setup()
  const opened = await actions.studioBookCreate({ name: '雨夜', text: NOVEL })
  const id = opened.work.id
  assert.equal(opened.book.chapters.length, 2)
  assert.ok(opened.book.castCodes.narrator)
  assert.ok(opened.book.roles.张三)

  const cast = await actions.studioBookCast({ id, cast: { 李四: 'x4_lingfeizhe_zl' } })
  assert.equal(cast.book.castCodes.cast.李四, 'x4_lingfeizhe_zl')

  const ch = await actions.studioBook({ id, chapter: opened.book.chapters[0].id, onlyDialogue: true })
  const line = ch.book.chapter.sentences[0]
  await actions.studioBookAssign({ id, chapter: opened.book.chapters[0].id, roles: { [line.id]: '王五' } })
  const after = await actions.studioBook({ id, chapter: opened.book.chapters[0].id, onlyDialogue: true })
  assert.equal(after.book.chapter.sentences.find((s) => s.id === line.id).role, '王五')

  const first = await actions.studioBookBuild({ id, chapters: [opened.book.chapters[0].id] })
  assert.equal(first.built.done.length, 1)
  assert.equal(first.built.finished, false)
  const all = await actions.studioBookBuild({ id })
  assert.equal(all.built.finished, true)
  assert.ok(all.book.playlist)
  assert.equal(all.work.built, 2)

  const chapter = all.book.chapters[1]
  const raw = JSON.parse(await readFile(join(all.book.dir, 'book.json'), 'utf8'))
  const file = raw.chapters.find((c) => c.id === chapter.id).built.audio
  const res = await post(handlers.audio, { work: id, file })
  assert.match(res.headers.get('content-type'), /^audio\//)
  const outside = await post(handlers.audio, { work: id, file: join(all.book.dir, '..', 'x.mp3') })
  assert.equal(outside.status, 404)
})

test('上传：音视频原样存进 uploads/，别的类型不收', async () => {
  const { handlers } = await setup()
  const ok = await (await post(handlers.api, new Uint8Array([1, 2, 3]), { 'content-type': 'application/octet-stream', 'x-voice-upload-name': encodeURIComponent('会议 录音.m4a') })).json()
  assert.equal(ok.ok, true)
  assert.match(ok.file, /uploads[/\\].*会议-录音\.m4a$/)
  assert.deepEqual([...await readFile(ok.file)], [1, 2, 3])
  const bad = await (await post(handlers.api, new Uint8Array([1]), { 'content-type': 'application/octet-stream', 'x-voice-upload-name': 'run.sh' })).json()
  assert.equal(bad.ok, false)
})

test('转写：没转写过的要先确认；打开结果按段给时间、说话人、文字；原文件能放', async () => {
  const { actions, handlers, home, env } = await setup()
  const source = join(home, 'meeting.wav')
  await writeFile(source, Buffer.alloc(3200))
  const plan = await actions.studioTranscribePlan({ file: source })
  assert.equal(plan.paid, false)
  const ask = await actions.studioTranscribe({ file: source })
  assert.equal(ask.needConfirm, true)

  const dir = join(home, 'out')
  await mkdir(dir, { recursive: true })
  const files = { txt: join(dir, 'a.txt'), srt: join(dir, 'a.srt'), vtt: join(dir, 'a.vtt'), json: join(dir, 'a.json') }
  await writeFile(files.json, JSON.stringify({ durationMs: 3000, speakers: ['说话人1'], segments: [{ startMs: 0, endMs: 1500, speaker: '说话人1', text: '大家好', words: [] }] }))
  const work = await addWork({ kind: 'transcript', key: `transcript:${files.json}`, title: 'meeting.wav', source, file: files.txt, files, durationMs: 3000, segments: 1 }, env)
  const opened = await actions.studioTranscript({ id: work.id })
  assert.deepEqual(opened.segments, [{ startMs: 0, endMs: 1500, speaker: '说话人1', text: '大家好' }])
  const res = await post(handlers.audio, { work: work.id, file: 'source' })
  assert.equal(res.headers.get('content-type'), 'audio/wav')
})

test('讯飞转写确认绑定内容和选项，文件被同名替换时不上传，已完成可直接重读', async () => {
  const { home, deps } = await setup()
  const file = join(home, 'meeting.wav')
  await writeFile(file, Buffer.alloc(3200))
  const calls = []
  const fixture = JSON.parse(await readFile(new URL('./fixtures/ost-result.json', import.meta.url), 'utf8'))
  const fetchImpl = async (url) => {
    const path = new URL(url).pathname
    calls.push(path)
    const data = path === '/file/upload' ? { code: 0, data: { url: 'https://x/audio' } }
      : path === '/v2/ost/pro_create' ? { code: 0, data: { task_id: 'mock' } } : fixture
    return { ok: true, text: async () => JSON.stringify(data) }
  }
  const { studioTranscribe } = createActions({ ...deps, fetchImpl })
  const request = { file, engine: 'xfyun' }
  const first = await studioTranscribe(request)
  assert.equal(first.needConfirm, true)
  assert.equal((await studioTranscribe({ ...request, confirmed: true })).needConfirm, true)
  assert.equal((await studioTranscribe({ ...request, confirmed: true, key: first.key, speakers: true })).needConfirm, true)
  await writeFile(file, Buffer.alloc(3200, 1))
  const next = await studioTranscribe({ ...request, confirmed: true, key: first.key })
  assert.equal(next.needConfirm, true)
  assert.notEqual(first.key, next.key)
  assert.equal(calls.length, 0)
  const done = await studioTranscribe({ ...request, confirmed: true, key: next.key })
  assert.equal(done.work.kind, 'transcript')
  assert.equal((await studioTranscribe(request)).cached, true)
  assert.deepEqual(calls, ['/file/upload', '/v2/ost/pro_create', '/v2/ost/query'])
})
