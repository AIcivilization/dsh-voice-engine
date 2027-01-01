import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildToolDefinitions } from '../lib/tools.js'
import { createActions } from '../lib/routes.js'
import { dshLlm } from '../lib/llm.js'
import { focusContext } from '../lib/activity.js'
import { cleanStageView, stagePlan } from '../lib/stage-plan.js'

const view = {
  name: '雨夜重逢', room: 'porch', selected: 2,
  tracks: [
    { id: 1, name: '小柔', from: [-3, 0, 0], db: 0, start: 5.18, duration: 3.24 },
    { id: 2, name: '脚步声', from: [2, -1, 1], to: [-1, -1, -2], via: [0, -1, 2], db: 1, start: 0.24, duration: 5.5 },
  ],
}
const one = { ops: [{ id: 2, from: [1, -1, 0], db: -4, to: null }] }
const all = {
  room: 'hall',
  ops: [
    { id: 1, start: 3, from: [0, 0, -1] },
    { id: 2, via: [0, -1, -2] },
    { sample: 'rain', name: '屋檐雨声', from: [0, 2, 0], db: -9 },
  ],
}

test('舞台内单轨编排通过 DSH 默认模型，仅提供选中音轨的必要参数；固定位置清掉旧走位', async () => {
  const llm = dshLlm({
    async *stream({ provider, model, system, messages }) {
      assert.equal(provider, 'test')
      assert.equal(model, 'stage')
      assert.match(system, /右、上、后/)
      const payload = messages[0].content[0].text
      assert.doesNotMatch(payload, /小柔|雨夜重逢|private|secret|buffer/)
      const data = JSON.parse(payload)
      assert.equal(data.instruction, '把这个声音停在右边')
      assert.equal(data.scope, 'selected')
      assert.equal(data.tracks.length, 1)
      assert.equal(data.tracks[0].id, 2)
      yield { type: 'text-delta', text: '```json\n' }
      yield { type: 'text-delta', text: JSON.stringify(one) + '\n```' }
      yield { type: 'finish', reason: { kind: 'stop' } }
    },
  }, () => ({ provider: 'test', model: 'stage' }))
  const source = structuredClone(view)
  source.tracks[1].audio = { filename: 'private.wav', data: 'secret' }
  const { plan } = await createActions({ llm }).stageArrange({ view: source, scope: 'selected', instruction: '把这个声音停在右边' })
  assert.deepEqual(plan.ops, [{ ...one.ops[0], via: null }])
  assert.deepEqual(stagePlan(cleanStageView(view), 'selected', plan), plan)
  assert.deepEqual(source.tracks[1].via, [0, -1, 2])
})

test('整场编排同时调整空间、路径和混响，也可在空舞台使用内置素材', async () => {
  const api = createActions({ llm: { complete: async ({ user }) => {
    const data = JSON.parse(user)
    assert.equal(data.samples.rain[1], 10)
    assert.equal(data.tracks.length, 2)
    return JSON.stringify(all)
  } } })
  const { plan } = await api.stageArrange({ view, scope: 'all', instruction: '大厅里有脚步，头顶还在下雨' })
  assert.deepEqual(plan, all)
  const empty = cleanStageView({ ...view, selected: null, tracks: [] })
  const added = stagePlan(empty, 'all', { ops: [{ sample: 'steps', from: [2, 0, 0], to: [-2, 0, 0] }] })
  assert.equal(added.ops[0].name, '石板路脚步')
  assert.throws(() => stagePlan(empty, 'selected', one), /选择/)
})

test('编排按整批校验，拒绝越权、失效或伪造的音轨和越界参数', async () => {
  const source = cleanStageView(view)
  for (const invalid of [
    { room: 'hall' }, { ops: [{ id: 1, db: 3 }] }, { ops: [all.ops[2]] },
  ]) assert.throws(() => stagePlan(source, 'selected', invalid))
  for (const invalid of [
    { id: 3, db: -2 }, { id: 1, from: [4, 1, -4] }, { id: 1, from: [0, Infinity, 0] },
    { id: 1, via: [1, 0, 0] }, { id: 1, db: 13 }, { id: 1, start: 599 },
    { id: 2, mute: true }, { id: 1, audio: '/tmp/wav' }, { id: 1, name: '乱改名字' },
    { sample: 'unknown', from: [0, 1, 0] }, { sample: 'constructor', from: [0, 1, 0] },
  ]) assert.throws(() => stagePlan(source, 'all', { ops: [one.ops[0], invalid] }))
  assert.deepEqual(source, cleanStageView(view))
  const api = createActions({ llm: { complete: async () => '没有给出 JSON' } })
  await assert.rejects(api.stageArrange({ view, scope: 'all', instruction: '全场' }), /有效的舞台编排/)
  await assert.rejects(api.stageArrange({ view, scope: 'all', instruction: '  ' }), /编排要求/)
  await assert.rejects(createActions({ llm: dshLlm(null) }).stageArrange({ view, scope: 'all', instruction: '全场' }), /DSH/)
})

test('声音舞台的对话指令按会话和版本隔离。迟到的修改不覆盖用户编辑，切作品后清除舞台上下文', async () => {
  const actions = createActions()
  const tool = (await buildToolDefinitions({})).find((t) => t.name === 'voice_studio')
  const sessionId = 'stage-focused'
  const run = (args, id = sessionId) => tool.execute(args, { agent: { session: { id } } })
  const sync = (revision, input) => actions.stageSync({ sessionId, revision, view: input })
  await sync('first', view)
  assert.match(focusContext(sessionId), /脚步声/)
  const initial = await run({ action: 'focus' })
  assert.equal(initial.stage.revision, 'first')
  assert.match(tool.output.render({}, initial)[0].text, /stage_edit/)
  assert.equal((await run({ action: 'stage_read' }, 'other-session')).ok, false)
  const edit = { action: 'stage_edit', revision: 'first', scope: 'selected', ...one }
  assert.equal((await run(edit, 'other-session')).ok, false)
  assert.equal((await run({ ...edit, room: 'hall' })).ok, false)
  assert.equal((await run(edit)).stageQueued, true)
  assert.equal((await run(edit)).ok, false)
  assert.equal((await sync('first')).pending.plan.ops[0].db, -4)
  assert.equal((await sync('second', { ...view, selected: 1 })).pending, null)
  assert.equal((await run(edit)).ok, false)
  await actions.stageSync({ sessionId, revision: 'first', close: true })
  const current = await run({ action: 'stage_read' })
  assert.equal(current.stage.selected, 1)
  assert.equal((await run({ action: 'stage_edit', revision: current.stage.revision, scope: 'all', ...all })).stageQueued, true)
  assert.deepEqual((await sync('second')).pending.plan, all)
  await actions.studioFocus({ sessionId, work: 'book-id', title: '另一个作品' })
  assert.equal((await run({ action: 'stage_read' })).ok, false)
  assert.doesNotMatch(focusContext(sessionId), /脚步声/)
  await actions.studioFocus({ sessionId })
})
