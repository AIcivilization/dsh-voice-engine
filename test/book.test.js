// test/book.test.js — 配音工程用任何来源、分角色；有声书：分章、猜说话人、角色表、按章导出。全部不联网

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { updateSettings } from '../lib/config.js'
import { assignBook, buildBook, castBook, createBook, listBooks, showBook, splitChapters, splitScript } from '../lib/book.js'
import { buildProject, createProject, editProject, planBuild } from '../lib/project.js'
import { buildToolDefinitions } from '../lib/tools.js'
import { fakeSynth, makeEnv } from './helpers.js'

/** 假的 Ming：每句 0.5 秒，记下用的哪个声音 */
const fakeMing = () => {
  const calls = []
  return { calls, speak: async (_found, text, voice) => { calls.push({ text, voice }); return { pcm: Buffer.alloc(24000), sampleRate: 24000 } } }
}

async function setup() {
  const made = await makeEnv()
  const ming = fakeMing()
  const synth = fakeSynth()
  return { ...made, ming, synth, deps: { env: made.env, synth, mingWorker: ming, findFfmpeg: async () => null } }
}

const NOVEL = `第一章 雨夜
张三推门进来，身上全湿了。
张三笑着说：“外面下大雨了。”
“快进来坐。”李四回答。
她问：“你吃饭了吗？”

第二章 天晴
第二天天晴了。
老张说：“走吧。”`

test('配音工程：Ming、讯飞混着用，按角色表选音色；免费的不算花费；读音标注只给讯飞', async () => {
  const { cwd, deps, ming, synth } = await setup()
  await createProject({
    name: '对白',
    cwd,
    vcn: 'ming:灵小雅',
    cast: { 张三: 'ming:灵楷', 主持: '聆飞瀚' },
    sentences: ['开场。', { text: '我来了[=le5]。', role: '张三' }, { text: '欢迎。', role: '主持' }, { text: '没配音色的角色用旁白。', role: '路人' }],
  }, deps)
  const plan = await planBuild({ name: '对白', cwd }, deps)
  assert.equal(plan.newChars, 3, '只有讯飞那句算花费')
  const r = await buildProject({ name: '对白', cwd, audioFormat: 'wav' }, deps)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(ming.calls.length, 3, '三句 Ming：旁白、张三、没配音色的路人')
  assert.ok(ming.calls.some((c) => c.voice === '灵楷' && c.text === '我来了。'), 'Ming 不认标注，去掉了')
  assert.ok(ming.calls.some((c) => c.voice === '灵小雅' && c.text === '没配音色的角色用旁白。'))
  assert.equal(synth.calls.length, 1)
  assert.ok(r.warnings.some((w) => /不认读音标注/.test(w)))
  assert.equal(r.timing.bytes, 3, 'Ming 没有音素，按音频长度估字幕')

  // 换一个角色的声音：只重做这个角色的句子
  const edited = await editProject({ name: '对白', cwd, cast: { 张三: 'ming:灵江' } }, deps)
  assert.deepEqual(edited.changed.map((c) => c.id), ['s2'])
  const again = await buildProject({ name: '对白', cwd, audioFormat: 'wav' }, deps)
  assert.deepEqual(again.resynthesized, ['s2'])
})

test('配音工程：Edge 给的是 mp3，没有 ffmpeg 拼不了，说清楚怎么办', async () => {
  const { cwd, deps } = await setup()
  const edgeRun = async (_bin, args) => {
    const { writeFile } = await import('node:fs/promises')
    await writeFile(args[args.indexOf('--write-media') + 1], Buffer.from('ID3'))
    return ''
  }
  await createProject({ name: 'e', cwd, vcn: 'edge:zh-CN-XiaoxiaoNeural', sentences: ['你好。'] }, deps)
  const r = await buildProject({ name: 'e', cwd }, { ...deps, env: { ...deps.env, EDGE_TTS_PATH: process.execPath }, edgeRun })
  assert.equal(r.ok, false)
  assert.equal(r.kind, 'engine')
  assert.match(r.hint, /ffmpeg/)
})

test('切章、切对白：章节标题、没有标题的长文；说话人在前、在后、跨句都猜得出，代词不当名字', () => {
  assert.deepEqual(splitChapters(NOVEL).map((c) => c.title), ['第一章 雨夜', '第二章 天晴'])
  assert.equal(splitChapters('一段话。').length, 1)
  assert.ok(splitChapters(`${'很长的一段话。'.repeat(800)}\n${'又一段。'.repeat(800)}`).length >= 2)
  const lines = splitScript(NOVEL.split('\n').slice(1, 5).join('\n'))
  const said = lines.filter((l) => l.role !== '旁白')
  assert.deepEqual(said.map((l) => [l.role, l.text]), [['张三', '外面下大雨了。'], ['李四', '快进来坐。'], ['未知', '你吃饭了吗？']])
})

test('有声书：建书、看角色、合并、逐句指定、配音色；按章导出，可以接着做，没改的跳过，全部完成出播放列表', async () => {
  const { cwd, deps, ming } = await setup()
  const created = await createBook({ name: '雨夜', text: NOVEL, narrator: 'ming:灵小雅', cwd }, deps)
  assert.deepEqual(created.chapters.map((c) => c.id), ['c01', 'c02'])
  assert.equal(created.unknownLines, 1)
  assert.deepEqual(created.uncast.sort(), ['张三', '未知', '李四', '老张'].sort())

  await castBook({ name: '雨夜', merge: { 老张: '张三' }, cast: { 张三: 'ming:灵楷', 李四: 'ming:灵江' }, cwd }, deps)
  const shown = await showBook({ name: '雨夜', chapter: 'c01', onlyDialogue: true, cwd }, deps)
  const unknown = shown.chapter.sentences.find((s) => s.role === '未知')
  await assignBook({ name: '雨夜', chapter: 'c01', roles: { [unknown.id]: '李四' }, cwd }, deps)
  const after = await showBook({ name: '雨夜', cwd }, deps)
  assert.equal(after.unknownLines, 0)
  assert.equal(after.roles.老张, undefined, '合并掉了')
  assert.deepEqual(after.uncast, [])

  const first = await buildBook({ name: '雨夜', chapters: ['c01'], cwd, audioFormat: 'wav' }, deps)
  assert.deepEqual([first.done.length, first.remaining, first.finished], [1, 1, false])
  assert.match(first.hint, /再调用一次/)
  const rest = await buildBook({ name: '雨夜', cwd, audioFormat: 'wav' }, deps)
  assert.deepEqual([rest.done.map((d) => d.id), rest.skipped, rest.finished], [['c02'], 1, true])
  const m3u = await readFile(rest.playlist, 'utf8')
  assert.match(m3u, /第一章 雨夜[\s\S]*c01[\s\S]*第二章 天晴[\s\S]*c02/)
  assert.ok(ming.calls.some((c) => c.voice === '灵楷' && c.text === '走吧。'), '合并后老张的台词用张三的声音')

  // 换李四的声音：只有第一章受影响
  const calls = ming.calls.length
  await castBook({ name: '雨夜', cast: { 李四: 'ming:灵旭' }, cwd }, deps)
  const redo = await buildBook({ name: '雨夜', cwd, audioFormat: 'wav' }, deps)
  assert.deepEqual([redo.done.map((d) => d.id), redo.skipped], [['c01'], 1])
  assert.equal(ming.calls.length - calls, 2, '只重做李四的两句')
  assert.equal((await listBooks({ cwd }, deps)).books[0].built, 2)
})

test('有声书：时间到了就停，下次接着做', async () => {
  const { cwd, deps } = await setup()
  await createBook({ name: '慢', text: NOVEL, narrator: 'ming:灵小雅', cwd }, deps)
  const stopped = await buildBook({ name: '慢', cwd, audioFormat: 'wav', budgetMs: -1 }, deps)
  assert.deepEqual([stopped.done.length, stopped.remaining], [0, 2])
})

test('voice_book：旁白用收费的，整本超过确认阈值先问，不同意不合成', async () => {
  const { cwd, deps, env, synth } = await setup()
  await updateSettings({ confirmChars: 100 }, env)
  const defs = await buildToolDefinitions({ get: () => ({ request: async () => 'rejected' }) }, deps)
  const book = defs.find((d) => d.name === 'voice_book')
  const exec = { agent: { session: { header: { cwd } } } }
  const made = await book.execute({ action: 'create', name: '长', text: '很长的一句话。'.repeat(30), narrator: '聆飞瀚' }, exec)
  assert.equal(made.created, true, JSON.stringify(made))
  const refused = await book.execute({ action: 'build', name: '长' }, exec)
  assert.equal(refused.kind, 'rejected')
  assert.equal(synth.calls.length, 0)
  const listed = await book.execute({ action: 'list' }, exec)
  assert.equal(listed.books[0].name, '长')
  assert.ok(join(cwd, 'voice-output', '长', 'book.json'))
})
