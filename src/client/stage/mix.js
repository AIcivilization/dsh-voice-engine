export const clamp = (x, low, high) => Math.max(low, Math.min(x, high))
export const duration = (actor) => actor.audio.buffer.duration
export const rooms = {
  dry: { decay: 0, wet: 0 },
  room: { decay: 0.48, wet: 0.105 },
  porch: { decay: 0.82, wet: 0.16 },
  hall: { decay: 2.15, wet: 0.29 },
}
export function midpoint(actor) {
  return actor.via || actor.from.map((v, i) => (v + actor.to[i]) * 0.5)
}

// 0 和 1 始终表示起点和终点，编号 2 起是按时间排列的途经点。
export function pathControls(a) {
  if (!a.to) return []
  const inner = a.stops || [{ at: 0.5, point: midpoint(a) }]
  return [
    { index: 0, at: 0, point: a.from, label: '起点' },
    ...inner.map(({ at, point }, i) => ({ index: i + 2, at, point, label: a.stops ? String(i + 1) : '途经点' })),
    { index: 1, at: 1, point: a.to, label: '终点' },
  ]
}

// Limit the tangent so the curve, like its handles, stays inside the stage.
function tangentScale(via, delta) {
  const r2 = delta[0] ** 2 + delta[2] ** 2
  const dot = Math.abs(via[0] * delta[0] + via[2] * delta[2])
  const margin = Math.max(0, 4.55 ** 2 - via[0] ** 2 - via[2] ** 2)
  const horizontal = r2 > 0 ? (Math.sqrt(dot ** 2 + r2 * margin) - dot) / r2 : 1
  const vertical = delta[1] ? (3 - Math.abs(via[1])) / Math.abs(delta[1]) : 1
  return Math.min(1, horizontal, vertical)
}

// 分段三次贝塞尔曲线。相邻两段共用同一个切向速度，飞过途经点时不会突然停住。
function throughStops({ from, to, stops }, t) {
  let i = 0
  while (i < stops.length && t > stops[i].at) i++
  const left = stops[i - 1] || { at: 0, point: from }
  const right = stops[i] || { at: 1, point: to }
  const span = right.at - left.at
  const u = (t - left.at) / span
  function handle(index, sign) {
    const prev = stops[index - 1] || { at: 0, point: from }
    const next = stops[index + 1] || { at: 1, point: to }
    const stop = stops[index]
    const longer = Math.max(next.at - stop.at, stop.at - prev.at)
    const delta = next.point.map((v, k) => (v - prev.point[k]) * longer / (3 * (next.at - prev.at)))
    const scale = tangentScale(stop.point, delta) * sign * span / longer
    return stop.point.map((v, k) => v + delta[k] * scale)
  }
  const p = i ? handle(i - 1, 1) : from
  const q = i < stops.length ? handle(i, -1) : to
  const v = 1 - u
  return left.point.map((x, k) => x * v ** 3 + 3 * p[k] * u * v * v + 3 * q[k] * u * u * v + right.point[k] * u ** 3)
}

// Two quadratic segments meet at the exact halfway cue with a shared tangent.
export function onPath(actor, t) {
  if (actor.stops) return throughStops(actor, t)
  const { from, to, via } = actor
  if (!via) return from.map((v, i) => v + (to[i] - v) * t)
  const delta = to.map((v, i) => (v - from[i]) * 0.25)
  const scale = tangentScale(via, delta)
  const u = 2 * t - 1
  const edge = u < 0 ? from : to
  return via.map((v, i) => v + (edge[i] - v) * u * u + 2 * scale * delta[i] * u * (1 - Math.abs(u)))
}
export function position(actor, time) {
  const { from, to } = actor
  if (!to) return from
  const t = clamp((time - actor.start) / duration(actor), 0, 1)
  return onPath(actor, t)
}
export function lengthOf(scene) {
  if (!scene.tracks.length) return 0
  return Math.max(...scene.tracks.map((a) => a.start + duration(a))) + rooms[scene.room].decay
}

// Deterministic stereo impulse so previews and exported audio use the same room.
const impulses = new Map()
function impulse(ctx, type) {
  const key = type + ctx.sampleRate
  if (impulses.has(key)) return impulses.get(key)
  const { decay } = rooms[type]
  const buffer = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * decay), ctx.sampleRate)
  let seed = 1337
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    let low = 0
    for (let i = Math.round(ctx.sampleRate * 0.021); i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      low += 0.48 * (seed / 2147483648 - 1 - low)
      data[i] = low * Math.exp((-6.9 * i) / data.length)
    }
    for (const [t, amplitude] of [
      [0.012, 0.8],
      [0.024, -0.7],
      [0.041, 0.62],
    ]) {
      data[Math.round((t + c * 0.003) * ctx.sampleRate)] += amplitude
    }
  }
  impulses.set(key, buffer)
  return buffer
}
function gain(ctx, target, value) {
  const node = ctx.createGain()
  node.gain.value = value
  node.connect(target)
  return node
}
const softLimit = Float32Array.from({ length: 4097 }, (_, i) => {
  const x = i / 2048 - 1
  const m = Math.abs(x)
  return m < 0.75 ? x : Math.sign(x) * (0.75 + 0.24 * Math.tanh((m - 0.75) / 0.24))
})

function automate(strip, actor, clock, contextTime, smooth) {
  const p = strip.pan
  const params = [p.positionX, p.positionY, p.positionZ, strip.direct.gain, strip.filter.frequency, strip.send.gain]
  const playbackStart = Math.max(actor.start, clock)
  const end = actor.start + duration(actor)
  const first = contextTime + playbackStart - clock
  const timeLeft = Math.max(0, end - playbackStart)
  // Use a short ramp when dragging, cancel only the rest of this source's path.
  for (const param of params) {
    if (smooth && param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(contextTime)
    else param.cancelScheduledValues(contextTime)
  }
  const count = actor.to ? clamp(Math.ceil(timeLeft * 12), 1, 600) : 0
  for (let i = 0; i <= count; i++) {
    const dt = count ? (i / count) * timeLeft : 0
    const [x, y, z] = position(actor, playbackStart + dt)
    const distance = Math.hypot(x, y, z)
    const values = [
      x,
      y,
      distance < 0.02 ? -0.02 : z,
      1 / (1 + distance * 0.23),
      19400 / (1 + 0.2 * distance),
      0.68 + Math.min(distance, 5) * 0.06,
    ]
    for (let k = 0; k < values.length; k++) {
      const when = Math.max(first + dt, contextTime + (smooth ? 0.02 : 0))
      if (smooth || i) params[k].linearRampToValueAtTime(values[k], when)
      else params[k].setValueAtTime(values[k], when)
    }
  }
}

// The live transport and OfflineAudioContext both use this signal path.
export function mix(ctx, scene, offset, spatial, solo, startTime, end) {
  const output = ctx.createWaveShaper()
  output.curve = softLimit
  output.channelCount = 2
  output.channelCountMode = 'explicit'
  // 收起舞台后浏览器可能暂停绘制，试听终点由音频时钟控制。
  let gate
  if (end != null) {
    const stop = startTime + end - offset
    gate = gain(ctx, ctx.destination, 1)
    gate.gain.setValueAtTime(1, Math.max(startTime, stop - 0.006))
    gate.gain.linearRampToValueAtTime(0, stop)
    output.connect(gate)
  } else output.connect(ctx.destination)
  const center = gain(ctx, output, spatial ? 0 : 0.69)
  const space = gain(ctx, output, spatial ? 1 : 0)
  const room = rooms[scene.room]
  let reverb
  if (room.wet) {
    reverb = ctx.createConvolver()
    reverb.buffer = impulse(ctx, scene.room)
    reverb.connect(gain(ctx, space, room.wet))
  }
  const strips = new Map()
  const level = (a) => (a.mute || (solo && solo !== a.id) ? 0 : 0.87 * Math.pow(10, a.db / 20))
  for (const a of scene.tracks) {
    if (a.start + duration(a) <= offset) continue
    const source = ctx.createBufferSource()
    source.buffer = a.audio.buffer
    const volume = ctx.createGain()
    volume.gain.value = level(a)
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.Q.value = -0.7
    const pan = new PannerNode(ctx, { panningModel: 'HRTF', rolloffFactor: 0 })
    const direct = gain(ctx, pan, 1)
    const send = ctx.createGain()
    if (a.ranges?.length) {
      const local = ctx.createGain()
      automateRanges(local.gain, a.ranges, offset - a.start, startTime)
      source.connect(local).connect(volume)
    } else source.connect(volume)
    volume.connect(center)
    volume.connect(filter)
    filter.connect(direct)
    if (reverb) filter.connect(send).connect(reverb)
    pan.connect(space)
    const strip = { source, volume, filter, pan, direct, send }
    strips.set(a.id, strip)
    automate(strip, a, offset, startTime, false)
    source.start(startTime + Math.max(0, a.start - offset), Math.max(0, offset - a.start))
  }
  return {
    adjust(a) {
      const strip = strips.get(a.id)
      if (strip) {
        const now = Math.max(ctx.currentTime, startTime)
        automate(strip, a, offset + now - startTime, now, true)
      }
    },
    levels(soloId) {
      solo = soloId
      for (const a of scene.tracks) {
        strips.get(a.id)?.volume.gain.setTargetAtTime(level(a), ctx.currentTime, 0.008)
      }
    },
    mode(on) {
      center.gain.setTargetAtTime(on ? 0 : 0.69, ctx.currentTime, 0.009)
      space.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.009)
    },
    stop() {
      for (const { source } of strips.values()) {
        source.stop()
        source.disconnect()
      }
      reverb?.disconnect()
      output.disconnect()
      gate?.disconnect()
    },
  }
}

export async function renderWav(scene, spatial, solo) {
  const rate = 48000
  const length = Math.ceil(lengthOf(scene) * rate)
  const ctx = new OfflineAudioContext(2, length, rate)
  mix(ctx, scene, 0, spatial, solo, 0)
  const buffer = await ctx.startRendering()
  return new Blob([pcmWav([buffer.getChannelData(0), buffer.getChannelData(1)], rate)], { type: 'audio/wav' })
}

export function pcmWav(channels, rate) {
  const length = channels[0].length
  const stride = 2 * channels.length
  const data = new ArrayBuffer(44 + stride * length)
  const view = new DataView(data)
  const write = (offset, str) => [...str].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt()))
  const u16 = (offset, n) => view.setUint16(offset, n, true)
  const u32 = (offset, n) => view.setUint32(offset, n, true)
  write(0, 'RIFF')
  u32(4, 36 + stride * length)
  write(8, 'WAVEfmt ')
  u32(16, 16)
  u16(20, 1)
  u16(22, channels.length)
  u32(24, rate)
  u32(28, rate * stride)
  u16(32, stride)
  u16(34, 16)
  write(36, 'data')
  u32(40, stride * length)
  for (const [ch, samples] of channels.entries()) {
    for (let i = 0; i < length; i++) view.setInt16(44 + stride * i + ch * 2, Math.round(clamp(samples[i], -1, 1) * 32767), true)
  }
  return data
}

// 局部增益独立于手动推子。中途定位时从区间当前斜率继续，实时与离线渲染共用。
export function automateRanges(param, ranges, offset, startTime) {
  for (const { start, end, db, fade } of ranges) {
    if (offset >= end) continue
    const gain = 10 ** (db / 20)
    const time = t => startTime + t - offset
    const distance = Math.max(0, Math.min(offset - start, end - offset))
    if (offset <= start) param.setValueAtTime(1, time(start))
    else param.setValueAtTime(fade ? 1 + (gain - 1) * Math.min(1, distance / fade) : gain, startTime)
    if (offset < start + fade || (!fade && offset <= start)) {
      if (fade) param.linearRampToValueAtTime(gain, time(start + fade))
      else param.setValueAtTime(gain, time(start))
    }
    if (offset < end - fade) param.setValueAtTime(gain, time(end - fade))
    if (fade) param.linearRampToValueAtTime(1, time(end))
    else param.setValueAtTime(1, time(end))
  }
}
