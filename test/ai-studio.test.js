// test/ai-studio.test.js — AI 驱动的作品编辑：挑句子、改动单（几个方案）、收下、只收几句、撤销、AI 工具。全部不联网

import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { createActions } from '../lib/routes.js'
import { accept, addMark, applyNow, checkWork, findLines, propose, scriptOf, studioRev, studioState, summarize, undo, updateMark } from '../lib/studio.js'
import { loudnessDb, runChecks } from '../lib/checks.js'
import { wavFromPcm } from '../lib/speak.js'
import { buildToolDefinitions } from '../lib/tools.js'
import { focusContext } from '../lib/activity.js'
import { fakeSynth, makeEnv } from './helpers.js'

const SCRIPT = '旁白：那天傍晚，雨刚停。\n小雨：你也来了？\n阿明：嗯，我等你很久了。\n阿明：我们走吧。\n旁白：两个人都笑了。'
const NOVEL = `第一章 雨夜
张三推门进来，身上全湿了。
张三笑着说：“外面下大雨了。”
“快进来坐。”李四回答。

第二章 天晴
第二天天晴了。
李四说：“走吧。”`

async function setup() {
  const made = await makeEnv()
  const synth = fakeSynth()
  const deps = { env: made.env, synth, findFfmpeg: async () => null }
  return { ...made, synth, deps, actions: createActions(deps) }
}

async function project(ctx) {
  const opened = await ctx.actions.studioProjectCreate({ name: '剧', text: SCRIPT })
  await ctx.actions.studioExport({ id: opened.work.id, confirmed: true })
  return opened.work.id
}

const voicesOf = async (id, deps) => Object.fromEntries((await scriptOf(id, {}, deps)).lines.map((l) => [l.id, l.voice]))

test('挑句子：按角色（旁白是没有角色的句子）、按声音名字、按字、按编号，几项是「并且」', async () => {
  const ctx = await setup()
  const id = await project(ctx)
  assert.deepEqual((await findLines(id, { roles: ['旁白'] })).lines.map((l) => l.id), ['s1', 's5'])
  assert.equal((await findLines(id, { voices: ['聆小璇'] })).total, 5)
  assert.deepEqual((await findLines(id, { roles: ['阿明'], text: '走' })).lines.map((l) => l.id), ['s4'])
  assert.deepEqual((await findLines(id, { ids: ['s2', 's3'] })).lines.map((l) => l.role), ['小雨', '阿明'])
  await assert.rejects(findLines(id, {}), /没说要改哪些句子/)
})

test('改动单：几个方案只算不改；收下其中一个才改、记历史；撤销按缓存重新合成，不再花钱', async () => {
  const ctx = await setup()
  const id = await project(ctx)
  const before = await voicesOf(id, ctx.deps)
  const p = await propose(id, { title: '阿明换声音', variants: [
    { label: '聆飞哲', ops: [{ op: 'cast', role: '阿明', voice: 'x4_lingfeizhe_zl' }] },
    { label: '逐句', ops: [{ op: 'voice', select: { roles: ['阿明'] }, voice: 'x4_lingfeizhe_zl' }] },
  ] })
  assert.equal(p.variants.length, 2)
  assert.equal(p.variants[0].changed, 2)
  assert.equal(p.variants[0].global, true)
  assert.equal(p.variants[1].global, false)
  assert.ok(p.variants[0].paidChars > 0)
  assert.deepEqual(p.variants[0].changes.map((c) => c.id), ['s3', 's4'])
  assert.deepEqual(await voicesOf(id, ctx.deps), before) // 还没改
  assert.equal((await studioState(id)).proposals.length, 1)

  const r = await accept(id, { proposal: p.id, variant: 1 }, ctx.deps)
  assert.equal(r.history.changed, 2)
  assert.equal(r.export.built, true) // 收费但没超过阈值：马上重新合成
  const after = await voicesOf(id, ctx.deps)
  assert.equal(after.s3, 'x4_lingfeizhe_zl')
  assert.equal(after.s1, before.s1)
  assert.equal((await studioState(id)).proposals.length, 0)
  await assert.rejects(accept(id, { proposal: p.id }, ctx.deps), /已经处理过/)

  const calls = ctx.synth.calls.length
  const u = await undo(id, {}, ctx.deps)
  assert.equal(u.undone.length, 1)
  assert.deepEqual(await voicesOf(id, ctx.deps), before)
  assert.equal(u.export.built, true)
  assert.equal(ctx.synth.calls.length, calls) // 全部走缓存
  assert.equal((await scriptOf(id, {}, ctx.deps)).lines.every((l) => !l.stale), true)
})

test('只收几句；整体的操作（换角色声音）不能拆开收', async () => {
  const ctx = await setup()
  const id = await project(ctx)
  const p = await propose(id, { title: '阿明逐句换', ops: [{ op: 'voice', select: { roles: ['阿明'] }, voice: 'x4_lingfeizhe_zl' }] })
  await accept(id, { proposal: p.id, only: ['s4'] }, ctx.deps)
  const v = await voicesOf(id, ctx.deps)
  assert.notEqual(v.s3, 'x4_lingfeizhe_zl')
  assert.equal(v.s4, 'x4_lingfeizhe_zl')
})

test('有声书：全书替换一个声音（旁白、角色表、各章一起）、合并角色，句子编号带章节', async () => {
  const ctx = await setup()
  const made = await ctx.actions.studioBookCreate({ name: '雨夜', text: NOVEL, narrator: 'x4_xiaoyuan' })
  const id = made.work.id
  const s = await summarize(id, ctx.deps)
  assert.equal(s.chapters.length, 2)
  assert.ok(s.roles.some((r) => r.role === '张三'))

  await applyNow(id, { ops: [{ op: 'replaceVoice', from: '小媛', to: 'x4_lingfeizhe_zl' }], label: '旁白换人' }, ctx.deps)
  const book = JSON.parse(await readFile(join(made.work.dir, 'book.json'), 'utf8'))
  assert.equal(book.narrator, 'x4_lingfeizhe_zl')
  const ch2 = await scriptOf(id, { chapter: 'c02' }, ctx.deps)
  assert.ok(ch2.lines[0].id.startsWith('c02/'))
  assert.ok(ch2.lines.filter((l) => l.role === '旁白').every((l) => l.voice === 'x4_lingfeizhe_zl'))

  await applyNow(id, { ops: [{ op: 'mergeRole', from: '李四', to: '张三' }], label: '合并' }, ctx.deps)
  assert.equal((await findLines(id, { roles: ['李四'] })).total, 0)
  const rev = (await studioRev(id)).rev
  assert.ok(rev >= 2)
})

test('操作写错时说清楚；什么都没改的改动单不收', async () => {
  const ctx = await setup()
  const id = await project(ctx)
  await assert.rejects(propose(id, { title: 'x', ops: [{ op: 'fly' }] }), /不认识的操作/)
  await assert.rejects(propose(id, { title: 'x', ops: [{ op: 'role', select: { roles: ['没有这个人'] }, role: '张三' }] }), /什么都没改/)
  await assert.rejects(propose(id, { title: 'x', ops: [{ op: 'delete', select: { all: true } }] }), /一句都不剩/)
  await assert.rejects(propose(id, { title: 'x', ops: [{ op: 'voice', select: { all: true }, voice: 'edge:没有这个' }] }), /音色不对/)
})

test('AI 工具：read 给摘要，propose 只交改动单不改东西，undo 撤销', async () => {
  const ctx = await setup()
  const id = await project(ctx)
  const defs = await buildToolDefinitions({ get: () => ({ request: async () => 'allowed-once' }) }, ctx.deps)
  const tool = defs.find((d) => d.name === 'voice_studio')
  const exec = { agent: { session: { header: { cwd: ctx.cwd } } } }
  const list = await tool.execute({ action: 'list' }, exec)
  assert.ok(list.works.some((w) => w.id === id))
  const read = await tool.execute({ action: 'read', work: id }, exec)
  assert.equal(read.summary.lines, 5)
  assert.match(tool.output.render({}, read)[0].text, /阿明 2 句/)
  const proposed = await tool.execute({ action: 'propose', work: id, title: '旁白慢一点', ops: [{ op: 'speed', value: 40 }] }, exec)
  assert.equal(proposed.ok, true, JSON.stringify(proposed))
  assert.match(tool.output.render({}, proposed)[0].text, /已交给用户/)
  assert.equal((await scriptOf(id, {}, ctx.deps)).lines.every((l) => !l.stale), true) // 没改
  const bad = await tool.execute({ action: 'propose', work: id, ops: [] }, exec)
  assert.equal(bad.ok, false)
  const applied = await tool.execute({ action: 'accept', work: id, proposal: proposed.proposal.id }, exec)
  assert.equal(applied.accepted, true)
  const undone = await tool.execute({ action: 'undo', work: id }, exec)
  assert.equal(undone.ok, true)
  assert.match(tool.output.render({}, undone)[0].text, /已撤销/)
})

test('工作台和对话接上：用户在看的作品和选中的句子 AI 用 focus 拿到；不给 work 就用它；进度按对话记下给状态条', async () => {
  const ctx = await setup()
  const id = await project(ctx)
  const defs = await buildToolDefinitions({ get: () => ({ request: async () => 'allowed-once' }) }, ctx.deps)
  const tool = defs.find((d) => d.name === 'voice_studio')
  const exec = { agent: { session: { id: 'sess-1', header: { cwd: ctx.cwd } } } }

  // 还没打开作品
  const none = await tool.execute({ action: 'focus' }, exec)
  assert.match(tool.output.render({}, none)[0].text, /没在声音工作台里打开作品/)
  assert.equal((await tool.execute({ action: 'read' }, exec)).ok, false)

  // 工作台报告：在看这件、选了 s3 s4
  await ctx.actions.studioFocus({ sessionId: 'sess-1', work: id, title: '剧', kind: 'project', selected: ['s3', 's4'] })
  const focus = await tool.execute({ action: 'focus' }, exec)
  const text = tool.output.render({}, focus)[0].text
  assert.match(text, /正在看《剧》/)
  assert.match(text, /选中了 2 句/)
  assert.match(text, /s3 〈阿明〉.*嗯，我等你很久了/)
  // 别的对话看不到
  const other = await tool.execute({ action: 'focus' }, { agent: { session: { id: 'sess-2' } } })
  assert.equal(other.focusEmpty, true)

  // 不给 work：用正在看的；状态条先看到「交了改动单」
  const proposed = await tool.execute({ action: 'propose', title: '阿明慢一点', ops: [{ op: 'speedLine', select: { ids: ['s3'] }, ratio: 0.9 }] }, exec)
  assert.equal(proposed.ok, true, JSON.stringify(proposed))
  let r = await ctx.actions.studioActivity({ sessionId: 'sess-1' })
  assert.equal(r.activity.state, 'proposed')
  assert.equal(r.activity.work, id)
  assert.equal(r.activity.proposal, proposed.proposal.id)
  assert.match(r.activity.text, /阿明慢一点/)
  assert.deepEqual(r.focus.selected, ['s3', 's4'])

  // 只是看一看，不盖掉「交了改动单」
  await tool.execute({ action: 'read' }, exec)
  assert.equal((await ctx.actions.studioActivity({ sessionId: 'sess-1' })).activity.state, 'proposed')

  await tool.execute({ action: 'accept', proposal: proposed.proposal.id }, exec)
  r = await ctx.actions.studioActivity({ sessionId: 'sess-1' })
  assert.equal(r.activity.state, 'done')
  assert.match(r.activity.text, /改好了/)

  // 出错也记下
  await tool.execute({ action: 'propose', ops: [] }, exec)
  assert.equal((await ctx.actions.studioActivity({ sessionId: 'sess-1' })).activity.state, 'error')

  // 每轮附给 AI 的现场：带选中句子的原文；别的对话什么都不附
  await ctx.actions.studioFocus({ sessionId: 'sess-1', work: id, title: '剧', kind: 'project', selected: ['s3'], lines: [{ id: 's3', role: '阿明', text: '嗯，我等你很久了。' }] })
  const note = focusContext('sess-1')
  assert.match(note, /打开了作品《剧》/)
  assert.match(note, /选中了 1 句：s3/)
  assert.match(note, /s3 〈阿明〉嗯，我等你很久了。/)
  assert.equal(focusContext('sess-2'), '')

  // 关掉、离开作品
  await ctx.actions.studioActivityClear({ sessionId: 'sess-1' })
  await ctx.actions.studioFocus({ sessionId: 'sess-1' })
  r = await ctx.actions.studioActivity({ sessionId: 'sess-1' })
  assert.equal(r.activity, null)
  assert.equal(r.focus, null)
  assert.equal(focusContext('sess-1'), '')
})

// —— 体检和「这里不好」 ——


/** 每句 1 秒：0 正常音量，1 几乎没声音，2 很响，3 正常 */
function tone(levels, rate = 16000) {
  const pcm = Buffer.alloc(levels.length * rate * 2)
  levels.forEach((amp, i) => {
    for (let j = 0; j < rate; j += 1) pcm.writeInt16LE(Math.round(Math.sin(j / 8) * amp * 32767), (i * rate + j) * 2)
  })
  return { pcm, rate }
}

test('体检：没声音、音量差得多、读得太快太慢、太长、多音字、角色撞声音、没导出', async () => {
  const { home } = await makeEnv()
  const { pcm, rate } = tone([0.1, 0.0005, 0.9, 0.1, 0.1])
  const audio = join(home, 'a.wav')
  await writeFile(audio, wavFromPcm(pcm, rate))
  assert.ok(loudnessDb(pcm, rate, 0, 1000) > -30)
  assert.equal(loudnessDb(pcm, rate, 1000, 2000), -90)
  const line = (i, extra) => ({ id: `s${i + 1}`, role: '旁白', text: '今天天气很好我们出去', voice: 'a', voiceName: 'A', startMs: i * 1000, endMs: (i + 1) * 1000, durationMs: 2000, stale: false, ...extra })
  const units = [{ key: '', title: 't', audio, lines: [
    line(0),
    line(1),
    line(2, { role: '张三' }),
    line(3, { durationMs: 300 }), // 10 个字 0.3 秒：太快
    line(4, { durationMs: 60000, readings: '行[xing2]李', text: '今天天气很好我们出去'.repeat(11) }), // 太慢、太长、有多音字
  ] }]
  const issues = await runChecks(units, { pendingExport: 1 })
  const keys = issues.map((i) => i.key)
  for (const k of ['silent', 'loudness', 'fast', 'slow', 'long', 'readings', 'export', 'same-voice:a']) assert.ok(keys.includes(k), `${k} 不在 ${keys}`)
  assert.deepEqual(issues.find((i) => i.key === 'silent').lines, ['s2'])
  assert.deepEqual(issues.find((i) => i.key === 'loudness').lines, ['s3'])
  assert.equal(issues[0].level, 'warn') // 要处理的在前
  assert.ok(issues.every((i) => i.key === 'export' || i.ask))
})

test('「这里不好」：标一句、写理由、重复标不加新的；改到这句就算处理了；AI 的 check 能看到', async () => {
  const ctx = await setup()
  const id = await project(ctx)
  const m = await addMark(id, { line: 's3', atMs: 3200 })
  assert.equal(m.line, 's3')
  await addMark(id, { line: 's3', note: '语气太平' })
  let state = await studioState(id)
  assert.equal(state.marks.length, 1)
  assert.equal(state.marks[0].note, '语气太平')
  await addMark(id, { line: 's1' })
  await assert.rejects(addMark(id, { line: 's99' }), /没有这一句/)

  const checked = await checkWork(id, ctx.deps)
  assert.equal(checked.marks.length, 2)
  assert.ok(checked.issues.some((i) => i.key.startsWith('same-voice')))

  const defs = await buildToolDefinitions({ get: () => ({ request: async () => 'allowed-once' }) }, ctx.deps)
  const tool = defs.find((d) => d.name === 'voice_studio')
  const out = await tool.execute({ action: 'check', work: id }, {})
  assert.match(tool.output.render({}, out)[0].text, /s3 「嗯，我等你很久了。」 理由：语气太平/)
  assert.match(tool.output.render({}, await tool.execute({ action: 'read', work: id }, {}))[0].text, /这里不好.*s3（语气太平）/)

  const p = await propose(id, { title: '阿明的语气', ops: [{ op: 'text', id: 's3', text: '嗯！我等你好久了。' }] })
  await accept(id, { proposal: p.id }, ctx.deps)
  state = await studioState(id)
  assert.deepEqual(state.marks.map((x) => x.line), ['s1'])
  await updateMark(id, state.marks[0].id, { remove: true })
  assert.equal((await studioState(id)).marks.length, 0)
})
