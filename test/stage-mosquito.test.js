import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanStageView, pathStops, stagePlan } from '../lib/stage-plan.js'
import { arrangeStage } from '../lib/stage-ai.js'
import { position, onPath, pathControls, pcmWav } from '../src/client/stage/mix.js'
import { parts, flight, flightStart, flightEnd, lineAt, previewSpan, mosquitoAudio, clapAudio, slapTime, punchTime } from '../src/client/stage/mosquito.js'

const actor = {
  id: 2, name: '蚊子', start: flightStart, part: 'mosquito', from: parts.mosquito.point,
  audio: { buffer: { duration: flightEnd - flightStart } }, ...flight(),
}
const view = {
  name: '小品', selected: actor.id, room: 'room',
  tracks: [{ ...actor, db: 0, duration: actor.audio.buffer.duration }],
}

test('飞行在指定时间经过每个拖动点，开场在右后方，飞过面前、左侧、头顶，最后停在左耳', () => {
  const controls = pathControls(actor)
  assert.deepEqual(controls.map(p => p.label), ['起点', '1', '2', '3', '4', '5', '6', '终点'])
  assert.deepEqual(controls.map(p => p.index), [0, 2, 3, 4, 5, 6, 7, 1])
  for (const { at, point } of controls) {
    const time = actor.start + at * actor.audio.buffer.duration
    const moved = { ...actor, start: actor.start + 1.5 }
    assert.deepEqual(onPath(actor, at), point)
    assert.ok(position(moved, time + 1.5).every((v, i) => Math.abs(v - point[i]) < 1e-8))
  }
  assert.deepEqual(position(actor, 0), actor.from)
  assert.ok(position(actor, 8)[0] > 1 && position(actor, 8)[2] > 0)
  assert.ok(position(actor, 10.48)[2] < -2)
  assert.ok(position(actor, 13.22)[0] < -2)
  assert.deepEqual(position(actor, 16.78), [0, 2.6, 0])
  assert.ok(position(actor, punchTime)[0] < 0)
  assert.deepEqual(position(actor, 31), actor.to)
  const fresh = flight()
  fresh.stops[0].point[0] = -2
  assert.equal(actor.stops[0].point[0], 1.24)
})

test('贴近边界的多段曲线不会飞出舞台，旧的单途经点路径和直线路径仍可用', () => {
  const edge = {
    from: [4.55, 3, 0], to: [0, -3, -4.55],
    stops: [{ at: 0.01, point: [0, 3, 4.55] }, { at: 0.95, point: [-4.55, -3, 0] }],
  }
  for (let i = 0; i <= 1000; i++) {
    const [x, y, z] = onPath(edge, i / 1000)
    assert.ok(Math.hypot(x, z) <= 4.550001 && Math.abs(y) <= 3.000001)
  }
  const rain = { from: [3, -1, 1], via: [0, -1, 2], to: [-1, -1, -2] }
  assert.deepEqual(pathControls(rain).map(p => p.index), [0, 2, 1])
  assert.deepEqual(onPath(rain, 0.5), rain.via)
  assert.deepEqual(onPath({ ...rain, via: null }, 0.5), [1, -1, -0.5])
  assert.deepEqual(pathControls({ from: [0, 0, 0] }), [])
})

test('字幕跟随音轨起始时间和名称，响应静音、独听、删除与更换素材', () => {
  const tracks = Object.entries(parts).map(([part, { start, name }], i) => ({ id: i + 1, part, start, name }))
  assert.equal(lineAt(tracks, 0.7).text, '嘘……别动。')
  assert.equal(lineAt(tracks, 2.6).name, '老王')
  assert.equal(lineAt(tracks, slapTime + 0.08).text, '啪！')
  assert.equal(lineAt(tracks, 27.2), undefined)
  assert.equal(lineAt(tracks, 28.8).text, '三。')
  assert.equal(lineAt(tracks, 28.8, 1), undefined)
  const shifted = { ...actor, start: actor.start + 5, name: '小蚊子' }
  assert.equal(lineAt([shifted], 28.8), undefined)
  assert.equal(lineAt([shifted], 33.8, 2).name, '小蚊子')
  assert.equal(lineAt([{ ...shifted, mute: true }], 33.8), undefined)
  assert.equal(lineAt([{ ...shifted, part: undefined }], 33.8), undefined)
  assert.equal(lineAt([], 33.8), undefined)
})

test('练习第 2 个点时能听到老王说完，停在小雅下一句之前', () => {
  const tracks = Object.entries(parts).map(([part, { start }]) => ({ part, start }))
  const span = previewSpan(tracks, 10.48, 30.03)
  assert.ok(span.start < 8.04 && span.end > 11.5 && span.end < 12)
  assert.equal(span.focus, 10.48)
  assert.equal(previewSpan(tracks, flightEnd, 30.03).end, 30.03)
})

test('拍手时蚊子停飞，留出对白和停顿，尾声贴着同一音轨的位置播放', () => {
  const rate = 16000
  const voice = new Float32Array(Math.round(1.4 * rate)).fill(0.25)
  const data = mosquitoAudio(rate, voice)
  const at = time => Math.round((time - flightStart) * rate)
  assert.equal(data.length, at(flightEnd))
  assert.ok(data.subarray(at(7), at(8)).some(v => Math.abs(v) > 0.03))
  assert.ok(data.subarray(at(slapTime), at(27)).every(v => v === 0))
  assert.ok(data.subarray(at(27.5), at(28)).some(v => Math.abs(v) > 0.01))
  assert.equal(data.at(-1), 0.25)
  assert.deepEqual(data, mosquitoAudio(rate, voice))
  const clap = clapAudio(rate)
  assert.ok(clap.subarray(0, rate * 0.04).every(v => v === 0))
  assert.ok(clap.some(v => Math.abs(v) > 0.5))
  for (const channels of [[clap], [clap, clap]]) {
    const bytes = new DataView(pcmWav(channels, rate))
    assert.equal(bytes.getUint16(22, true), channels.length)
    assert.equal(bytes.getUint32(24, true), rate)
    assert.equal(bytes.getUint32(40, true), channels.length * 2 * clap.length)
    assert.equal(bytes.byteLength, 44 + bytes.getUint32(40, true))
  }
})

test('单轨 AI 编排可只改一处飞行位置，保留其他点和时序，不附带音频或台词', async () => {
  const llm = { complete: async ({ user }) => {
    const { tracks } = JSON.parse(user)
    assert.equal(tracks.length, 1)
    const [track] = tracks
    assert.ok(!('audio' in track || 'part' in track))
    track.stops[1].point = [0, 0, 2]
    return JSON.stringify({ ops: [{ id: track.id, stops: track.stops }] })
  } }
  const { plan } = await arrangeStage({ view, scope: 'selected', instruction: '把第 2 个点移到身后两米' }, { llm })
  assert.deepEqual(stagePlan(cleanStageView(view), 'selected', plan), plan)
  const changed = { ...actor, ...plan.ops[0] }
  assert.deepEqual(position(changed, 10.48), [0, 0, 2])
  assert.deepEqual(position(changed, 16.78), position(actor, 16.78))
  const edit = op => stagePlan(view, 'selected', { ops: [{ id: actor.id, ...op }] }).ops[0]
  assert.deepEqual(edit({ to: [1, 0, 0] }), { id: 2, to: [1, 0, 0] })
  for (const op of [{ to: null }, { via: null }, { via: [0, 0, 1] }]) assert.equal(edit(op).stops, null)
  assert.throws(() => edit({ stops: actor.stops, to: null }))
  assert.throws(() => edit({ stops: actor.stops, via: [1, 0, 0] }))
  for (const invalid of [[], [...actor.stops, actor.stops[0]], actor.stops.toReversed(),
    ...[0, 1, NaN, Infinity].map(at => [{ at, point: [1, 0, 0] }]),
    [{ at: 0.5, point: [5, 0, 0] }], [{ at: 0.5, point: [1, 4, 0] }],
  ]) assert.throws(() => pathStops(invalid))
})
