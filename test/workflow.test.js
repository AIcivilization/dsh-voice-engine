import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fakeSynth, makeEnv } from './helpers.js'
import { createActions } from '../lib/routes.js'
import { createJobManager } from '../lib/jobs.js'
import { accept, findLines, previewLine, propose, scriptOf, undo } from '../lib/studio.js'
import { getWork, workFile, listWorks } from '../lib/works.js'
import { splitChapters, splitScript, createBook } from '../lib/book.js'
import { paths, getState, loadState } from '../lib/config.js'

async function setup() {
  const { env } = await makeEnv()
  const deps = { env, synth: fakeSynth(), findFfmpeg: async () => null }
  return { env, deps, api: createActions(deps) }
}

function waitJob(m, id, wanted = ['done', 'failed', 'cancelled']) {
  if (wanted.includes(m.get(id)?.state)) return Promise.resolve(m.get(id))
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { off(); reject(new Error(JSON.stringify(m.get(id)))) }, 15000)
    const off = m.subscribe(id, j => {
      if (wanted.includes(j.state)) { clearTimeout(timeout); off(); resolve(j) }
    })
  })
}

test('100 万字单段、超长自然章节和 301 章不截断', async () => {
  const text = '读'.repeat(1_000_000)
  const parts = splitChapters(text)
  assert.equal(parts.length, 200)
  assert.equal(parts.map(c => c.text).join(''), text)
  assert.ok(splitScript(parts[0].text).every(s => s.text.length <= 400))
  assert.deepEqual(splitChapters('第一章\n' + '甲'.repeat(9000) + '\n第二章\n收尾').map(c => c.title), ['第一章 · 1', '第一章 · 2', '第二章'])
  const { deps } = await setup()
  const full = await createBook({ name: '百万字', text }, deps)
  assert.equal(full.chapters.length, 200)
  assert.equal(full.chars, 1_000_000)
  const book = await createBook({ name: '多章', text: Array.from({ length: 301 }, (_, i) => `第${i+1}章\n你好`).join('\n') }, deps)
  assert.equal(book.chapters.length, 301)
  assert.equal(listWorks().length, 2)
})

test('03:10 到 03:30 替换数字。锁住本句、继承音色、预览不写盘、撤销不覆盖旧版', async () => {
  const { api, deps } = await setup()
  const { work } = await api.studioTimedCreate({ name: '数字', text: '1\n00:00:01,000 --> 00:00:05,000\n12345678。\n\n2\n00:03:10,000 --> 00:03:30,000\n12345678。\n\n3\n00:03:30,000 --> 00:03:35,000\n下一句。\n' })
  const id = work.id
  await api.studioExport({ id, confirmed: true })
  const original = await scriptOf(id, {}, deps)
  assert.equal(original.lines[1].startMs, 190000)
  const select = { startMs: 190000, endMs: 210000, text: '12345678' }
  assert.deepEqual((await findLines(id, select)).lines.map(x => x.id), ['s2'])
  const op = { op: 'replace', select, from: '12345678', to: '12344321' }
  await assert.rejects(propose(id, { ops: [{ ...op, select: {} }] }), /多处/)
  const p = await propose(id, { title: '改数字', ops: [op] })
  const input = { line: 's2', before: '12345678。', text: '12344321。' }
  await assert.rejects(previewLine(id, input, deps), /收费/)
  const preview = await previewLine(id, { ...input, confirmed: true }, deps)
  assert.ok(preview.pcm.length >= 4 * 2 * preview.sampleRate)
  assert.equal((await scriptOf(id, {}, deps)).lines[1].text, input.before)
  const n = deps.synth.calls.length
  const r = await accept(id, { proposal: p.id }, deps)
  assert.equal(r.export.built, true, r.export.error)
  assert.equal(n, deps.synth.calls.length)
  const changed = await scriptOf(id, {}, deps)
  assert.equal(changed.lines[1].text, input.text)
  assert.deepEqual(changed.lines.map(l => [l.startMs,l.endMs,l.voice]), original.lines.map(l => [l.startMs,l.endMs,l.voice]))
  const oldSub = workFile(getWork(id), 'version-1-srt')
  assert.match(await readFile(oldSub,'utf8'), /12345678/)
  assert.match(await readFile(workFile(getWork(id), 'srt'),'utf8'), /12344321/)
  await assert.rejects(previewLine(id, { ...input, before: input.text, text: '很长'.repeat(40), confirmed: true }, deps), /差距过大/)
  await undo(id, {}, deps)
  assert.equal((await scriptOf(id, {}, deps)).lines[1].text, input.before)
  assert.equal(getWork(id).versions.length, 2)
  assert.match(await readFile(workFile(getWork(id), 'version-2-srt'),'utf8'), /12344321/)
})

test('计费任务整本确认、订阅、按章暂停，重启后继续，不重复合成已完成的章节', async () => {
  const { api, env, deps } = await setup()
  const { work } = await api.studioBookCreate({ name: '继续', text: '第一章\n今天。\n第二章\n明天。\n第三章\n后天。' })
  let m = createJobManager(deps)
  const quote = await api.studioJobStart({ workId: work.id })
  assert.ok(quote.needConfirm && quote.chars >= 6)
  assert.equal(deps.synth.calls.length, 0)
  const { job } = await api.studioJobStart({ workId: work.id, confirmed: true })
  const paused = waitJob(m, job.id, ['paused'])
  let count = 0
  const off = m.subscribe(job.id, j => {
    if (j.state === 'running' && j.done === 1 && !count++) void m.pause(j.id)
  })
  assert.equal((await paused).done, 1)
  off()
  await m.dispose()
  await loadState(env)
  m = createJobManager(deps)
  assert.equal(m.get(job.id).state, 'paused')
  await m.resume(job.id)
  const done = await waitJob(m, job.id)
  assert.equal(done.state, 'done', done.error)
  assert.equal(done.percent, 100)
  assert.equal(done.done, 3)
  assert.equal(deps.synth.calls.length, 3)
  assert.ok(done.files.playlist)
  assert.ok((await api.studioEstimate({ chars: 10000, voice: job.voice })).etaMs > 0)
  assert.equal((await api.studioEstimate({ chars: 10000, voice: job.voice })).durationMs, 2400000)
  await m.dispose()
})

test('旧索引超过 300 条仍可分页，重复提交可找回任务，退出中断不会自行扣费', async () => {
  const { api, deps, env } = await setup()
  getState().works = Array.from({length: 301}, (_, i) => ({ id: String(i), kind: 'audio' }))
  const args = { requestId: 'abc', kind: 'project', text:'今天又是好天气。', confirmed: true }
  const m = createJobManager(deps)
  const [a,b] = await Promise.all([m.submit(args),m.submit(args)])
  assert.equal(a.id,b.id)
  assert.equal((await api.studioWorks({offset:300})).works.length,2)
  await waitJob(m,a.id)
  await m.dispose()
  await writeFile(join(paths(env).root, 'jobs.json'), JSON.stringify([{ ...a, state: 'running' }]))
  const fresh = createJobManager(deps)
  assert.equal(fresh.get(a.id).state, 'paused')
  await fresh.cancel(a.id)
  assert.equal(fresh.get(a.id).state, 'cancelled')
  assert.equal(deps.synth.calls.length, 1)
  await fresh.dispose()
})

test('旧版最近列表和本地遗漏的工程合并一次，移除的条目不会在重启后重新出现', async () => {
  const { env, api } = await setup()
  const { unlink } = await import('node:fs/promises')
  const { work } = await api.studioProjectCreate({ name: '找回旧作品', text: '保持原文。' })
  await api.studioExport({ id: work.id, confirmed: true })
  await unlink(join(paths(env).root, 'works.json'))
  const legacy = [{ id: 'kept', kind: 'audio', title: '旧录音' }]
  await writeFile(paths(env).state, JSON.stringify({ works: legacy }))
  await loadState(env)
  assert.equal(getWork('kept').title, '旧录音')
  const found = listWorks().find(w => w.name === work.name)
  assert.ok(found.file)
  assert.equal(await readFile(found.source, 'utf8'), '保持原文。')
  await api.studioRemoveWork({ id: found.id })
  await loadState(env)
  assert.equal(listWorks().length, 1)
  assert.ok((await readFile(found.file)).length)
})

test('改稿后要确认新增的收费字数，旧改动单失效，缓存清理必须确认', async () => {
  const { api, deps } = await setup()
  const { work } = await api.studioProjectCreate({ name: '保留原文', text: '今天。明天。' })
  const id = work.id
  await api.studioExport({ id, confirmed: true })
  const p = await propose(id, { ops: [{ op: 'text', id: 's1', text: '下周。' }] })
  const calls = deps.synth.calls.length
  const result = await api.studioApply({ id, ops: [{ op: 'text', id: 's1', text: '周二。' }] })
  assert.equal(result.export.needConfirm, true)
  assert.equal(deps.synth.calls.length, calls)
  await assert.rejects(accept(id, { proposal: p.id }, deps), /重新比较/)
  const store = await api.studioStorage()
  assert.ok(store.cache > 0)
  await assert.rejects(api.studioClearCache({ confirmed: false }), /确认/)
  assert.equal((await api.studioClearCache({ confirmed: true })).cache, 0)
  assert.equal(await readFile(work.source, 'utf8'), '今天。明天。')
  assert.ok((await readFile(getWork(id).file)).length)
})

test('相同工作台的 AI 能读播放位置，不能把另一个会话的选区带进来', async () => {
  const { api } = await setup()
  const { focusContext } = await import('../lib/activity.js')
  await api.studioFocus({ sessionId: 'a', work: 'a-work', title: '随笔', positionMs: 190000 })
  assert.match(focusContext('a'), /190000/)
  assert.equal(focusContext('b'), '')
  await api.studioFocus({ sessionId: 'a' })
})

test('锁时修改长短不同的普通句子，后句起点及总时长保持不变', async () => {
  const { api, deps } = await setup()
  const { work } = await api.studioProjectCreate({ name: '时长', text: '这是第一句话。确认12345678。后来的段落。' })
  const id = work.id
  await api.studioExport({ id, confirmed: true })
  const before = await scriptOf(id, {}, deps)
  const input = { line: 's2', text: '确认1234567890。', before: before.lines[1].text, confirmed: true }
  await previewLine(id, input, deps)
  const result = await api.studioApply({ id, ops: [{ op: 'text', id: 's2', before: input.before, text: input.text, lockTiming: true }] })
  assert.equal(result.export.built, true)
  const after = await scriptOf(id, {}, deps)
  assert.equal(after.lines[2].startMs, before.lines[2].startMs)
  assert.equal(after.totalMs, before.totalMs)
})
