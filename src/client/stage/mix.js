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

// Two quadratic segments meet at the exact halfway cue with a shared tangent.
// Limit the tangent so the curve, like its handles, stays inside the stage.
export function onPath(actor, t) {
  const { from, to, via } = actor
  if (!via) return from.map((v, i) => v + (to[i] - v) * t)
  const delta = to.map((v, i) => (v - from[i]) * 0.25)
  const r2 = delta[0] ** 2 + delta[2] ** 2
  const dot = Math.abs(via[0] * delta[0] + via[2] * delta[2])
  const margin = Math.max(0, 4.55 ** 2 - via[0] ** 2 - via[2] ** 2)
  const horizontal = r2 > 0 ? (Math.sqrt(dot ** 2 + r2 * margin) - dot) / r2 : 1
  const vertical = delta[1] ? (3 - Math.abs(via[1])) / Math.abs(delta[1]) : 1
  const scale = Math.min(1, horizontal, vertical)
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
export function mix(ctx, scene, offset, spatial, solo, startTime) {
  const output = ctx.createWaveShaper()
  output.curve = softLimit
  output.channelCount = 2
  output.channelCountMode = 'explicit'
  output.connect(ctx.destination)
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
    source.connect(volume)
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
    },
  }
}

export async function renderWav(scene, spatial, solo) {
  const rate = 48000
  const length = Math.ceil(lengthOf(scene) * rate)
  const ctx = new OfflineAudioContext(2, length, rate)
  mix(ctx, scene, 0, spatial, solo, 0)
  const buffer = await ctx.startRendering()
  const data = new ArrayBuffer(44 + 4 * length)
  const view = new DataView(data)
  const write = (offset, str) => [...str].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt()))
  const u16 = (offset, n) => view.setUint16(offset, n, true)
  const u32 = (offset, n) => view.setUint32(offset, n, true)
  write(0, 'RIFF')
  u32(4, 36 + 4 * length)
  write(8, 'WAVEfmt ')
  u32(16, 16)
  u16(20, 1)
  u16(22, 2)
  u32(24, rate)
  u32(28, rate * 4)
  u16(32, 4)
  u16(34, 16)
  write(36, 'data')
  u32(40, 4 * length)
  for (let ch = 0; ch < 2; ch++) {
    const samples = buffer.getChannelData(ch)
    for (let i = 0; i < length; i++) view.setInt16(44 + 4 * i + ch * 2, Math.round(clamp(samples[i], -1, 1) * 32767), true)
  }
  return new Blob([data], { type: 'audio/wav' })
}
