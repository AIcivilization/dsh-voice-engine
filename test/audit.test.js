// 自查回归。仅使用临时工作区和模拟声音，收费字符数由请求记录断言。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fakeSynth, makeEnv } from './helpers.js'
import { loadState, paths } from '../lib/config.js'
import { createJobManager } from '../lib/jobs.js'
import { buildProject, editProject, planBuild, quotedBuild } from '../lib/project.js'
import { createHandlers } from '../lib/routes.js'
import { jobOf } from '../lib/translate.js'
import { accept, exportPlan, propose } from '../lib/studio.js'
import { addWork, getWork, listWorks, removeWork } from '../lib/works.js'

async function setup(t) {
  const { env, home } = await makeEnv()
  const deps = { env, synth: fakeSynth() }
  const handlers = createHandlers(deps)
  const jobs = createJobManager(deps)
  t.after(async () => {
    await jobs.dispose()
    await rm(home, { recursive: true, force: true })
  })
  const create = async (text = '原稿。') => (await handlers.actions.studioProjectCreate({ name: '节目', text })).work
  return { deps, env, jobs, create, actions: handlers.actions, handlers }
}
const post = (fn, value) => fn(new Request('http://local/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) }))
const read = file => readFile(file, 'utf8')
const finished = async (jobs, id) => {
  const ended = j => !['queued', 'running'].includes(j.state)
  if (ended(jobs.get(id))) return jobs.get(id)
  return new Promise(resolve => {
    const off = jobs.subscribe(id, j => { if (ended(j)) { off(); resolve(j) } })
  })
}

test('相同文件名的并发上传保留两份原件，接口拒绝非字符串操作', async t => {
  const { handlers } = await setup(t)
  const upload = async body => (await handlers.api(new Request('http://local/', { method: 'POST', body, headers: {
    'content-type': 'application/octet-stream', 'x-voice-upload-name': 'source.txt',
  } }))).json()
  const [a, b] = await Promise.all([upload('第一稿'), upload('第二稿')])
  assert.notEqual(a.file, b.file)
  assert.equal(await read(a.file), '第一稿')
  assert.equal(await read(b.file), '第二稿')
  assert.equal((await post(handlers.api, { action: ['studioWorks'] })).status, 400)
})

test('项目名与书名不会互相覆盖，拒绝在工作台使用目录名', async t => {
  const { actions, create, env } = await setup(t)
  await assert.rejects(actions.studioProjectCreate({ name: '节目/c01', text: '一。' }), /路径/)
  const work = await create()
  await assert.rejects(actions.studioBookCreate({ name: '节目', text: '二。' }), /已经存在/)
  assert.equal(await read(work.source), '原稿。')
  await assert.rejects(actions.studioBookCreate({ name: '其他', file: join(paths(env).root, 'state.json') }), /txt/)
  await assert.rejects(buildProject({ name: work.name, audioFormat: 'invalid' }, { env }), /mp3/)
})

test('作品只播放已登记文件，不读取同目录无关文件或被替换成链接的成品', async t => {
  const { handlers, actions, create } = await setup(t)
  const { id, dir } = await create()
  await actions.studioExport({ id, confirmed: true })
  const play = file => post(handlers.audio, { work: id, file })
  const built = getWork(id).file
  assert.equal((await play(built)).status, 200)
  const other = join(dir, '未登记.wav')
  await rename(built, other)
  assert.equal((await play(other)).status, 404)
  await symlink(other, built)
  assert.equal((await play('audio')).status, 404)
  assert.equal((await play(built)).status, 404)
})

test('同字数改稿也会使旧付费报价和 AI 方案过期，空选区不应用任何操作', async t => {
  const { create, actions, deps } = await setup(t)
  const { id } = await create()
  const quote = await actions.studioJobStart({ workId: id })
  const p = await propose(id, { ops: [{ op: 'text', id: 's1', text: '建议。' }] })
  await assert.rejects(accept(id, { proposal: p.id, only: [] }, deps), /没选/)
  await actions.studioProjectEdit({ id, edits: [{ id: 's1', text: '新稿。' }] })
  await assert.rejects(accept(id, { proposal: p.id }, deps), /重新比较/)
  const next = await actions.studioJobStart({ ...quote, confirmed: true })
  assert.equal(next.needConfirm, true)
  assert.equal(next.paidChars, quote.paidChars)
  assert.notEqual(next.revision, quote.revision)
  assert.equal(deps.synth.calls.length, 0)
})

test('暂停恢复须再次确认，旧任务不能恢复新文稿或挡住清理缓存', async t => {
  const { create, actions, deps, jobs } = await setup(t)
  const work = await create()
  const request = { workId: work.id, confirmed: true }
  const job = await jobs.submit(request)
  await jobs.pause(job.id)
  const resume = { id: job.id, op: 'resume' }
  assert.equal((await actions.studioJobControl(resume)).needConfirm, true)
  assert.equal(jobs.get(job.id).state, 'paused')
  await editProject({ name: work.name, edits: [{ id: 's1', text: '改稿。' }] }, deps)
  await assert.rejects(actions.studioJobControl({ ...resume, confirmed: true }), /重新提交/)
  assert.equal(deps.synth.calls.length, 0)
  const next = await jobs.submit(request)
  assert.equal(jobs.get(job.id).state, 'cancelled')
  assert.equal((await finished(jobs, next.id)).state, 'done')
  assert.deepEqual(deps.synth.calls.map(c => c.text), ['改稿。'])
  assert.equal((await actions.studioClearCache({ confirmed: true })).cache, 0)
})

test('收费字幕自动适配不额外合成，完工后不再要求重做', async t => {
  const { actions, deps, jobs } = await setup(t)
  const text = '1\n00:00:00,000 --> 00:00:00,300\n这一句话很长很长在这么短的时间里读不完\n\n2\n00:00:00,400 --> 00:00:01,400\n再见'
  const { work } = await actions.studioTimedCreate({ name: '节奏', text })
  const job = await jobs.submit({ workId: work.id, confirmed: true })
  const result = await finished(jobs, job.id)
  assert.equal(result.state, 'done', result.error)
  assert.equal(deps.synth.calls.length, 2)
  assert.equal((await exportPlan(work.id, deps)).pending, 0)
})

test('字幕目标写入失败时，已经替换过的音频和工程记录一起回退', async t => {
  const { create, deps } = await setup(t)
  const { name, dir } = await create()
  const options = { name, audioFormat: 'wav' }
  const { files } = await buildProject(options, deps)
  const original = await readFile(files.audio)
  await editProject({ name, edits: [{ id: 's1', text: '这是完全不同的一段更长的文稿。' }] }, deps)
  const meta = await read(join(dir, 'manifest.json'))
  await mkdir(join(dir, name + '.vtt'))
  await assert.rejects(buildProject({ ...options, formats: ['srt', 'vtt'] }, deps), /占用/)
  assert.deepEqual(await readFile(files.audio), original)
  assert.equal(await read(join(dir, 'manifest.json')), meta)
  assert.match(await read(files.srt), /原稿/)
  assert.equal((await readdir(dir)).some(x => x.startsWith('.render-')), false)
})

test('多步撤销先校验所有备份，记录损坏时不部分覆盖作品', async t => {
  const { create, actions } = await setup(t)
  const { id, dir } = await create()
  const history = join(dir, 'studio.json')
  for (const text of ['第一稿。', '第二稿。']) await actions.studioApply({ id, ops: [{ op: 'text', id: 's1', text }] })
  const data = JSON.parse(await read(history))
  const original = await read(join(dir, 'manifest.json'))
  data.history[0].files[0].path = join(dir, '.source.txt')
  await writeFile(history, JSON.stringify(data))
  await assert.rejects(actions.studioUndo({ id, history: data.history[0].id }), /路径/)
  assert.equal(await read(join(dir, 'manifest.json')), original)
  assert.equal(await read(join(dir, '.source.txt')), '原稿。')
  await writeFile(history, '{')
  await assert.rejects(actions.studioApply({ id, ops: [{ op: 'text', id: 's1', text: '不应写入' }] }), /历史记录/)
  assert.equal(await read(history), '{')
})

test('索引意外损坏后保留损坏副本，从最近作品恢复，不启动任何旧任务', async t => {
  const { create, jobs, deps, env } = await setup(t)
  const work = await create()
  await jobs.dispose()
  const { root } = paths(env)
  for (const name of ['works.json', 'jobs.json']) await writeFile(join(root, name), '{')
  await loadState(env)
  assert.equal(getWork(work.id).name, work.name)
  const fresh = createJobManager(deps)
  assert.deepEqual(fresh.list(), [])
  const backups = (await readdir(root)).filter(f => f.includes('.json.broken-'))
  assert.equal(backups.length, 2)
  for (const file of backups) assert.equal(await read(join(root, file)), '{')
  await fresh.dispose()
})

test('工作台导出与另一路工具编辑同时进行，最后的修改仍保留', async t => {
  const { create, actions, deps } = await setup(t)
  const work = await create()
  let release, started
  const gate = new Promise(resolve => { release = resolve })
  const rendering = new Promise(resolve => { started = resolve })
  for (const engine of ['hyper', 'v2']) {
    const run = deps.synth[engine]
    deps.synth[engine] = async (...args) => {
      started()
      await gate
      return run(...args)
    }
  }
  const render = actions.studioExport({ id: work.id, confirmed: true })
  await rendering
  const editing = editProject({ name: work.name, edits: [{ id: 's1', text: '最终版。' }] }, deps)
  release()
  await Promise.all([render, editing])
  const data = await actions.studioWork({ id: work.id })
  assert.equal(data.script.lines[0].text, '最终版。')
  assert.equal(data.plan.pending, 1)
})

test('报价后缓存消失时不会自动扣费，重新报价才可发起合成', async t => {
  const { create, deps, env } = await setup(t)
  const { name } = await create()
  const args = { name, audioFormat: 'wav' }
  await buildProject(args, deps)
  const quote = await planBuild(args, deps)
  assert.equal(quote.newChars, 0)
  await rm(paths(env).cache, { recursive: true })
  const result = await buildProject(args, quotedBuild(deps, quote))
  assert.equal(result.ok, false)
  assert.equal(deps.synth.calls.length, 1)
  assert.ok((await planBuild(args, deps)).newChars > 0)
})

test('索引写入失败，既不会隐藏旧作品也不会显示没保存成功的新作品', async t => {
  const { create, env } = await setup(t)
  const work = await create()
  const index = join(paths(env).root, 'works.json')
  await rename(index, index + '.saved')
  await mkdir(index)
  await assert.rejects(removeWork(work.id, env))
  assert.equal(await addWork({ kind: 'audio', title: '新作品' }, env), null)
  assert.deepEqual(listWorks().map(w => w.id), [work.id])
})

test('翻译配音也会复核云端转写文件，合成确认不能代替上传确认', async t => {
  const { env, deps } = await setup(t)
  let requests = 0
  const { actions } = createHandlers({ ...deps, fetchImpl: async () => { requests++; throw new Error('不应调用云端') } })
  const file = join(paths(env).root, '录音.wav')
  await writeFile(file, Buffer.alloc(3200))
  const plan = await actions.studioTranscribePlan({ file, engine: 'xfyun' })
  assert.ok(plan.key)
  const request = { file, asrEngine: 'xfyun', voice: 'x6_lingfeihan_pro', to: 'zh', confirmed: true, key: plan.key }
  const start = async body => {
    const job = jobOf((await actions.translateStart(body)).id)
    await job.promise
    assert.equal(job.state, 'error')
    assert.match(job.error, /重新确认/)
  }
  await start(request)
  await writeFile(file, Buffer.alloc(3200, 1))
  await start({ ...request, confirmUpload: true })
  assert.equal(requests, 0)
})
