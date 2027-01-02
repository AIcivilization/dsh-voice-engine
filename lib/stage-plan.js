// 舞台和服务端共用同一份编排协议。音频、文件路径、用户工程均不经过模型。
export const stageSamples = {
  home: ['你终于回来了', 3.24],
  steps: ['石板路脚步', 5.5],
  rain: ['雨落屋檐', 10],
  lin: ['小林试音', 3.1],
  zhe: ['阿哲试音', 2.15],
  yu: ['小雨试音', 2],
}

const roomTypes = ['dry', 'room', 'porch', 'hall']
const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value)
const isId = (id) => Number.isSafeInteger(id) && id > 0
function check(valid, message) {
  if (!valid) throw new Error(message)
}
function number(value, min, max, name) {
  check(Number.isFinite(value) && value >= min && value <= max, name + '超出范围')
  return value
}

function point(p) {
  check(Array.isArray(p) && p.length === 3 && p.every(Number.isFinite), '坐标需要三个有效数字')
  const [x, y, z] = p
  check(Math.abs(y) <= 3 && Math.hypot(x, z) <= 4.550001, '声源超出了舞台范围')
  return [x, y, z]
}

export const maxPathStops = 6
// at 是素材内的相对时刻。挪动或替换音频后，路径仍能完整走完。
export function pathStops(stops) {
  check(Array.isArray(stops) && stops.length > 0 && stops.length <= maxPathStops, '移动路径支持 1 到 6 个途经点')
  return stops.map((stop, i) => {
    check(isObject(stop), '途经点需要时刻和坐标')
    const { at, point: p } = stop
    check(Number.isFinite(at) && at > (i ? stops[i - 1].at : 0) && at < 1, '途经点时刻必须在 0 和 1 之间并依次递增')
    return { at, point: point(p) }
  })
}

function label(value) {
  check(typeof value === 'string' && value.trim() && value.length <= 32, '请检查音轨名称')
  return value.replace(/[\u0000-\u001f]/g, ' ')
}

// 局部音量相对音轨起点保存。增减基础音量、移动整轨不改变区间内外的响度差。
export function gainRanges(ranges, duration) {
  check(Array.isArray(ranges) && ranges.length <= 32, '每条音轨最多 32 段局部音量')
  return ranges.map((range, i) => {
    check(isObject(range), '请指定局部音量区间')
    const start = number(range.start, 0, duration, '局部起点')
    const end = number(range.end, 0, duration, '局部终点')
    check(start < end && (!i || start >= ranges[i - 1].end), '局部音量区间须依次排列且不重叠')
    const db = number(range.db, -60, 12, '局部增益')
    const half = (end - start) / 2
    const fade = Math.min(number(range.fade ?? Math.min(0.08, half), 0, half + 1e-8, '渐变时长'), half)
    return { start, end, db, fade }
  })
}

// 聊天只需报出第几个途经点。由舞台合并旧轨迹，避免让模型抄写其他坐标和浮点时间。
function patchCue(old, cue) {
  check(old?.to && isObject(cue) && Object.keys(cue).every(k => ['index', 'point', 'delta', 'time'].includes(k)), '请指定已有的途经点')
  const i = cue.index - 1
  const stops = old.stops || [{ at: 0.5, point: old.via || old.from.map((x, k) => (x + old.to[k]) / 2) }]
  check(Number.isInteger(cue.index) && stops[i], '途经点从 1 开始编号')
  check(cue.point !== undefined || cue.delta !== undefined || cue.time !== undefined, '请指定途经点的位置、偏移或时刻')
  check(cue.point === undefined || cue.delta === undefined, '请指定绝对位置或相对偏移之一')
  let next = stops[i].point
  if (cue.point !== undefined) next = point(cue.point)
  if (cue.delta !== undefined) {
    check(Array.isArray(cue.delta) && cue.delta.length === 3 && cue.delta.every(Number.isFinite), '偏移需要三个数字')
    next = point(next.map((n, k) => n + cue.delta[k]))
  }
  if (!old.stops && cue.time === undefined) return { via: next }
  const at = cue.time === undefined ? stops[i].at : (number(cue.time, 0, 600, '途经时刻') - old.start) / old.duration
  return { stops: pathStops(stops.map((stop, idx) => i === idx ? { at, point: next } : stop)), via: null }
}

export function stageCursor(cursor, view) {
  const time = number(cursor.time, 0, 603, '播放时间')
  const track = view.tracks.find(t => t.id === view.selected)
  let handle = null
  if (track?.to && time >= track.start - 0.005 && time <= track.start + track.duration + 0.005) {
    const atTime = at => Math.abs(time - track.start - at * track.duration) < 0.005
    const i = (track.stops || [{ at: 0.5 }]).findIndex(stop => atTime(stop.at))
    handle = atTime(0) ? 'from' : atTime(1) ? 'to' : i >= 0 ? i + 1 : null
  }
  const solo = view.tracks.some(t => t.id === cursor.solo) ? cursor.solo : null
  return {
    time, playing: !!cursor.playing, spatial: cursor.spatial !== false, solo, handle,
    position: track && cursor.position ? point(cursor.position) : null,
  }
}

export function stageTransport(view, transport, withEdit = false) {
  check(isObject(transport) && Object.keys(transport).every(k => ['type', 'start', 'end', 'solo'].includes(k)), '试听或撤销指令无效')
  const { type, start, end } = transport
  check(['play', 'pause', 'seek', 'preview', 'undo', 'redo'].includes(type), '不支持的舞台控制')
  check(!withEdit || ['play', 'preview', 'seek'].includes(type), '修改时只可附加定位或试听')
  if (type === 'undo' || type === 'redo') check(view.history?.[type], '没有可撤销或重做的操作')
  if (!withEdit && ['play', 'seek', 'preview'].includes(type)) {
    check(view.tracks.length, '舞台还没有可以播放的音轨')
    if (start !== undefined) {
      const length = Math.max(...view.tracks.map(t => t.start + t.duration))
      check(start <= length && (type === 'seek' || start < length), '起点超出音轨范围')
    }
  }
  const result = { type }
  if (type === 'seek' || start !== undefined) {
    check(['play', 'preview', 'seek'].includes(type), '该操作不需要指定时间')
    result.start = number(start, 0, 603, '定位时间')
  }
  if (end !== undefined || (type === 'preview' && start !== undefined)) {
    check(type === 'preview' && start !== undefined, '区间试听需要起点和终点')
    result.end = number(end, 0, 603, '试听终点')
    check(end > start, '试听终点须晚于起点')
  }
  if (transport.solo !== undefined) {
    check(type === 'preview', '只在片段试听时可临时独听')
    if (transport.solo !== null) {
      const track = view.tracks.find(t => t.id === transport.solo)
      check(track && !track.mute, '请指定未静音的现有音轨')
      if (start !== undefined) check(end > track.start && start < track.start + track.duration, '试听区间没有这条音轨')
    }
    result.solo = transport.solo
  }
  return result
}

// 逐项选取可用字段，即使收到整个工程，也不会转发音频或素材文件名。
export function cleanStageView(view) {
  check(Array.isArray(view?.tracks) && view.tracks.length <= 128, 'AI 编排一次最多支持 128 条音轨')
  check(roomTypes.includes(view.room), '未知的混响场景')
  const ids = new Set()
  const tracks = view.tracks.map((a) => {
    check(isId(a?.id) && !ids.has(a.id), '音轨编号无效或重复')
    ids.add(a.id)
    return {
      id: a.id, name: label(a.name), duration: number(a.duration, 0, 600, '时长'),
      start: number(a.start, 0, 600, '起始时间'), db: number(a.db, -36, 12, '音量'), mute: !!a.mute,
      from: point(a.from), to: a.to == null ? null : point(a.to), via: a.via == null ? null : point(a.via),
      ...(a.to && a.stops ? { stops: pathStops(a.stops) } : {}),
      ...(a.ranges?.length ? { ranges: gainRanges(a.ranges, a.duration) } : {}),
    }
  })
  const selected = view.selected ?? null
  check(selected === null || ids.has(selected), '选中的音轨已不存在')
  const stage = { name: label(view.name), room: view.room, selected, tracks }
  if (view.cursor) stage.cursor = stageCursor(view.cursor, stage)
  if (view.history) {
    const source = value => ['ai', 'manual'].includes(value) ? value : null
    stage.history = { undo: source(view.history.undo), redo: source(view.history.redo) }
  }
  return stage
}

// 先校验整批操作，再一次性写回。只允许白名单中的参数，不接收替换音频或删除轨道的指令。
export function stagePlan(view, scope, result) {
  check(scope === 'selected' || scope === 'all', '请指定当前音轨或整个舞台')
  const single = scope === 'selected'
  check(!single || view.selected != null, '请先选择一条音轨')
  check(isObject(result) && Object.keys(result).every((k) => ['ops', 'room'].includes(k)), '编排结果包含不支持的操作')
  const plan = { ops: [] }
  if (result.room !== undefined) {
    check(!single && roomTypes.includes(result.room), '仅编排整个舞台时可更换场景混响')
    if (result.room !== view.room) plan.room = result.room
  }
  const rows = new Map(view.tracks.map((t) => [t.id, t]))
  const seen = new Set()
  const ops = result.ops ?? []
  check(Array.isArray(ops) && ops.length <= 128, '编排需要有效的音轨列表')
  let added = 0
  for (const op of ops) {
    check(isObject(op) && Object.keys(op).every((k) => ['id', 'sample', 'name', 'from', 'to', 'via', 'stops', 'db', 'start', 'mute', 'cue', 'range', 'ranges'].includes(k)), '音轨包含不支持的操作')
    const creating = op.sample !== undefined
    const old = rows.get(op.id)
    let patch, duration
    if (creating) {
      check(!single && op.id === undefined && typeof op.sample === 'string' && Object.hasOwn(stageSamples, op.sample), '只能在全场编排中添加已有的示例素材')
      check(++added <= 12 && added + rows.size <= 128, '一次最多添加 12 条轨道，舞台编排上限为 128 条')
      const sample = stageSamples[op.sample]
      patch = { sample: op.sample, name: label(op.name ?? sample[0]).slice(0, 24), from: point(op.from) }
      duration = sample[1]
    } else {
      check(old && !seen.has(op.id) && op.name === undefined, '音轨不存在、重复或被重命名')
      check(!single || op.id === view.selected, '单轨编排不能改动其他音轨')
      seen.add(op.id)
      patch = { id: op.id }
      duration = old.duration
    }
    if (op.cue !== undefined) {
      check(!creating && !['from', 'to', 'via', 'stops', 'start'].some(k => k in op), '单点调整请单独提交 cue')
      Object.assign(patch, patchCue(old, op.cue))
    }
    if (op.range !== undefined) {
      const r = op.range
      check(!creating && !('ranges' in op) && !('start' in op) && isObject(r) &&
        Object.keys(r).every(k => ['start', 'end', 'db', 'fade'].includes(k)), '请指定局部音量的起止秒数和增益')
      const local = {
        start: number(r.start, 0, 600, '开始时间') - old.start,
        end: number(r.end, 0, 600, '结束时间') - old.start,
        db: r.db, fade: r.fade,
      }
      const others = (old.ranges || []).filter(item => item.start !== local.start || item.end !== local.end)
      patch.ranges = gainRanges([...others, local].sort((a, b) => a.start - b.start), duration)
    }
    if (op.ranges !== undefined) patch.ranges = gainRanges(op.ranges, duration)
    if (op.from !== undefined) patch.from = point(op.from)
    if (op.to !== undefined) patch.to = op.to === null ? null : point(op.to)
    if (op.via !== undefined) patch.via = op.via === null ? null : point(op.via)
    if (patch.to === null && !patch.via) patch.via = null
    if (op.stops != null) {
      check(!op.via && (patch.to === undefined ? old?.to : patch.to), '多点路径需要终点，并且不能同时指定 via')
      patch.stops = pathStops(op.stops)
      patch.via = null
    } else if (op.cue === undefined && old?.stops && (patch.via !== undefined || op.stops === null)) patch.stops = null
    check(!patch.via || (patch.to === undefined ? old?.to : patch.to), '设置途经点还需要指定终点')
    if (op.start !== undefined) patch.start = number(op.start, 0, 600 - duration, '起始时间')
    if (op.db !== undefined) patch.db = number(op.db, -36, 12, '音量')
    if (op.mute !== undefined) {
      check(typeof op.mute === 'boolean', '静音状态无效')
      patch.mute = op.mute
    }
    if (creating || Object.keys(patch).some((k) => JSON.stringify(patch[k]) !== JSON.stringify(old[k]))) plan.ops.push(patch)
  }
  check(plan.room || plan.ops.length, '没有可以应用的变化，请具体描述要改动的音轨或位置')
  return plan
}
