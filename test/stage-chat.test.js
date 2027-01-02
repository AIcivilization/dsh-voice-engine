import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanStageView, stagePlan, stageTransport } from '../lib/stage-plan.js'
import { describeStage, forgetStage, stageContext, stageTool, syncStage } from '../lib/stage-ai.js'
import { automateRanges } from '../src/client/stage/mix.js'
import { flight, flightEnd, flightStart, parts } from '../src/client/stage/mosquito.js'

const track = { id: 2, name: '蚊子', from: parts.mosquito.point, start: flightStart, duration: flightEnd - flightStart, db: 0, ...flight() }
const view = cleanStageView({
  name: '小品', selected: 2, tracks: [track], room: 'room',
  cursor: { time: 10.48, position: track.stops[1].point, file: 'private' },
  history: { undo: 'manual', redo: null },
})
const edit = change => stagePlan(view, 'selected', { ops: [{ id: 2, ...change }] })
test('在对话中移动第 2 个途经点，只修改指定位置和时刻，前后端复核一致', () => {
  assert.equal(view.cursor.handle, 2)
  assert.equal(view.cursor.file, undefined)
  const plan = edit({ cue: { index: 2, delta: [0, 0, 0.5], time: 10.7 } })
  const { stops } = plan.ops[0]
  assert.deepEqual(stops[1].point, [-0.45, 0.27, -2.13])
  assert.equal(flightStart + stops[1].at * track.duration, 10.7)
  for (const i of [0, 2, 3, 4, 5]) assert.deepEqual(stops[i], track.stops[i])
  assert.deepEqual(stagePlan(view, 'selected', plan), plan)
  assert.deepEqual(view.tracks[0].stops, flight().stops)
  for (const cue of [{ index: 0 }, { index: 7 }, { index: 2, time: 15 }, { index: 3, delta: [-2, 0, 0] },
    { index: 1, point: [0, 0, 0], delta: [0, 1, 1] }]) assert.throws(() => edit({ cue }))
  assert.throws(() => edit({ cue: { index: 2, time: 10 }, via: null }))
})

test('区间音量跟随素材移动，拖动基础音量保持区间变化，渐变中途开始播放按斜率恢复', () => {
  const plan = edit({ range: { start: 9, end: 12, db: -3, fade: 0.2 } })
  assert.deepEqual(stagePlan(view, 'selected', plan), plan)
  const { ranges } = plan.ops[0]
  assert.equal(ranges[0].start + flightStart, 9)
  assert.equal(ranges[0].end + flightStart, 12)
  const next = cleanStageView({ ...view, tracks: [{ ...track, ranges }] })
  const change = op => stagePlan(next, 'selected', { ops: [{ id: 2, ...op }] }).ops[0]
  assert.deepEqual(change({ db: -4 }), { id: 2, db: -4 })
  assert.equal(change({ range: { start: 9, end: 12, db: -6 } }).ranges.length, 1)
  assert.throws(() => change({ range: { start: 10, end: 14, db: -6 } }), /重叠/)
  assert.throws(() => change({ range: { start: 0, end: 2, db: -6 } }))
  assert.throws(() => change({ range: { start: 9, end: 12, db: -6, fade: 1.6 } }))
  assert.deepEqual(change({ ranges: [] }), { id: 2, ranges: [] })
  const calls = []
  const param = { setValueAtTime: (...v) => calls.push(v), linearRampToValueAtTime: (...v) => calls.push(v) }
  automateRanges(param, ranges, 9.1 - flightStart, 0)
  assert.ok(Math.abs(calls[0][0] - (1 + 10 ** (-3 / 20)) / 2) < 1e-8)
  assert.equal(calls[0][1], 0)
  assert.equal(calls.at(-1)[0], 1)
  assert.ok(Math.abs(calls.at(-1)[1] - 2.9) < 1e-8)
})

test('原生会话等待舞台回执才确认，选区、播放头和手动撤销记录不被迟到操作覆盖', async t => {
  const sessionId = 'stage-live'
  t.after(() => forgetStage(sessionId))
  const sync = (revision, data) => syncStage({ sessionId, live: true, revision, ...data })
  const run = args => stageTool(sessionId, args)
  sync('a', { view })
  const first = run({ action: 'stage_read' })
  assert.equal(first.stage.tracks[0].cues[1].time, 10.48)
  assert.match(describeStage(first), /stage_control/)
  assert.match(stageContext(sessionId), /10.48/)
  const transport = { type: 'preview', start: 9, end: 12 }
  const pending = run({ action: 'stage_edit', scope: 'selected', revision: 'a', ops: [{ id: 2, db: -3 }], transport })
  const { pending: message } = sync('a', { cursor: { time: 11, playing: true } })
  assert.deepEqual(message.transport, transport)
  assert.equal(run({ action: 'stage_read' }).stage.cursor.time, 11)
  assert.throws(() => run({ action: 'stage_control', revision: 'a', transport }), /送达/)
  sync('b', { view: { ...view, history: { undo: 'ai' } }, applied: 'a' })
  assert.equal((await pending).applied, true)
  const undo = run({ action: 'stage_control', revision: 'b', transport: { type: 'undo' } })
  assert.equal(sync('b').pending.transport.type, 'undo')
  sync('c', { view })
  await assert.rejects(undo, /未应用/)
  assert.throws(() => run({ action: 'stage_control', revision: 'b', transport }), /已变化/)
  for (const invalid of [{ type: 'redo' }, { type: 'preview', start: 5 }, { type: 'seek' }, { type: 'delete' },
    { type: 'preview', start: 10, end: 9 }, { type: 'pause', start: 1 }]) assert.throws(() => stageTransport(view, invalid))
})

test('按指定轨道临时独听，不能试听静音、缺失或与目标时间段无交集的轨道', () => {
  const preview = { type: 'preview', solo: 2, start: 9, end: 12 }
  assert.deepEqual(stageTransport(view, preview), preview)
  assert.equal(stageTransport(view, { ...preview, solo: null }).solo, null)
  assert.throws(() => stageTransport(view, { ...preview, solo: 123 }))
  assert.throws(() => stageTransport(view, { ...preview, start: 1, end: 5 }))
  assert.throws(() => stageTransport(view, { type: 'seek', start: 9, solo: 2 }))
  assert.throws(() => stageTransport({ ...view, tracks: [{ ...track, mute: true }] }, preview))
  assert.throws(() => stageTransport(view, { type: 'play', start: 99 }))
})

test('对话能追踪手调过的途经点，播放和定位不会冲掉最近改动', t => {
  const sessionId = 'stage-last'
  t.after(() => forgetStage(sessionId))
  const sync = (revision, input) => syncStage({ sessionId, revision, view: input })
  sync('a', view)
  const { ops } = edit({ cue: { index: 2, point: [0, 0, 2] } })
  const next = { ...view, tracks: [{ ...track, ...ops[0] }] }
  sync('b', next)
  sync('c', { ...next, cursor: { time: 15 } })
  const { stage } = stageTool(sessionId, { action: 'stage_read' })
  assert.equal(stage.cursor.handle, null)
  assert.deepEqual(stage.lastChange.tracks, [{ id: 2, fields: ['stops'], cues: [2] }])
  assert.equal(stage.history.undo, 'manual')
})
