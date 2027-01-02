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
    }
  })
  const selected = view.selected ?? null
  check(selected === null || ids.has(selected), '选中的音轨已不存在')
  return { name: label(view.name), room: view.room, selected, tracks }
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
    check(isObject(op) && Object.keys(op).every((k) => ['id', 'sample', 'name', 'from', 'to', 'via', 'stops', 'db', 'start', 'mute'].includes(k)), '音轨包含不支持的操作')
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
    if (op.from !== undefined) patch.from = point(op.from)
    if (op.to !== undefined) patch.to = op.to === null ? null : point(op.to)
    if (op.via !== undefined) patch.via = op.via === null ? null : point(op.via)
    if (patch.to === null && !patch.via) patch.via = null
    if (op.stops != null) {
      check(!op.via && (patch.to === undefined ? old?.to : patch.to), '多点路径需要终点，并且不能同时指定 via')
      patch.stops = pathStops(op.stops)
      patch.via = null
    } else if (old?.stops && (patch.via !== undefined || op.stops === null)) patch.stops = null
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
