// 所有时间以小品起点为零。字幕相对各自的音频移动，剪辑或静音后不会留下原台词。
export const title = '别动，有蚊子！'
export const flightStart = 5.65
export const flightEnd = 29.55
export const slapTime = 24.13
export const punchTime = 28.29
export const parts = {
  xiaoya: {
    start: 0.2, name: '小雅', point: [-3.15, 0.12, -1.84], db: 2,
    lines: [
      [0.28, 1.97, '嘘……别动。'],
      [3.1, 5.52, '你右耳朵后面，有只蚊子。'],
      [12, 14.65, '哎哎哎，跑我这儿来了！'],
      [18.75, 21.54, '我数到三，咱俩一起拍！'],
      [21.95, 22.8, '一……'], [23.16, 23.98, '二……'],
    ],
  },
  mosquito: {
    start: flightStart, name: '蚊子', point: [3.24, 0.14, 1.87], icon: 'mosquito', db: 0,
    lines: [[punchTime + 0.1, 29.52, '三。']],
  },
  laowang: {
    start: 2.01, name: '老王', point: [3.12, 0, -1.95], db: 2,
    lines: [
      [2.1, 2.94, '怎么了？'], [8.04, 9.68, '看见了，看见了！'],
      [16.51, 18.45, '在上面！在上面！'], [24.37, 26.82, '哎哟！你打我干吗？'],
    ],
  },
  slap: { start: slapTime - 0.04, name: '拍手声', point: [2.32, 1.28, -2.65], icon: 'hand', db: 0, lines: [[slapTime, 24.36, '啪！']] },
}

export function flight() {
  return {
    stops: [
      [8.05, [1.24, 0.04, 0.82]],
      [10.48, [-0.45, 0.27, -2.63]],
      [13.22, [-2.95, 0.02, 1.85]],
      [16.78, [0, 2.6, 0]],
      [20.56, [2.22, 0.63, 0.8]],
      [slapTime, [0.75, 0.38, -1.28]],
    ].map(([time, point]) => ({ at: (time - flightStart) / (flightEnd - flightStart), point })),
    to: [-0.56, 0.04, -0.04],
  }
}

export function lineAt(tracks, clock, solo) {
  for (const a of tracks) {
    if (a.mute || !a.part || (solo && solo !== a.id)) continue
    const { start, lines } = parts[a.part]
    const t = clock - a.start + start
    const line = lines.find(([begin, end]) => t >= begin && t < end)
    if (line) return { name: a.name, color: a.color, text: line[2] }
  }
}

// 尽量让短试听从一句话之前开始，在下一句之前结束，避免只播出半个词。
export function previewSpan(tracks, focus, length) {
  let start = Math.max(0, focus - 2.5)
  let end = Math.min(length, focus + 2.5)
  for (const a of tracks) {
    if (!a.part || a.mute) continue
    const offset = a.start - parts[a.part].start
    for (const [begin, finish] of parts[a.part].lines) {
      const left = begin + offset - 0.1
      const right = finish + offset + 0.1
      if (start > left && start < right) start = Math.max(0, left)
      if (end > left && end < right) end = left > focus + 1 ? left : Math.min(length, right)
    }
  }
  return { start, end, focus }
}

// 舞台本地的拟音。用翼振基频、谐波和振幅包络做细小的嗡鸣，空间感交给同一套 3D 混音器。
// 使用固定种子，试听、撤销和重新打开工程时都得到相同波形。
const tau = Math.PI * 2
const sin = (cycles) => Math.sin(tau * cycles)
const fade = (t) => Math.min(1, Math.max(0, t))
export function mosquitoAudio(rate, voice) {
  const data = new Float32Array(Math.round(rate * (flightEnd - flightStart)))
  const start = Math.round(rate * (punchTime - flightStart))
  data.set(voice.subarray(0, data.length - start), start)
  const lines = [...parts.xiaoya.lines, ...parts.laowang.lines].sort((a, b) => a[0] - b[0])
  let phase = 0, line = 0, seed = 87, jitter = 0
  for (let i = 0; i < start; i++) {
    const t = i / rate + flightStart
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    jitter += (100 / rate) * (seed / 2147483648 - 1 - jitter)
    const dart = sin(0.62 * t + 0.19 * sin(0.87 * t))
    const rush = 0.5 + 0.5 * sin(0.81 * t + 0.23 * sin(0.24 * t))
    const hz = 514 + 20 * dart + 10 * sin(2.1 * t) + 7 * sin(12 * t) + 790 * jitter
    phase += hz / rate
    const wings = 0.72 * sin(phase - 0.17) + 0.5 * sin(phase * 2) + 0.42 * sin(phase * 3 + 0.09 * dart)
      + 0.32 * sin(phase * 4) + 0.26 * sin(phase * 5) + 0.17 * sin(phase * 7) + 0.13 * sin(phase * 9)
    const approach = fade((t - flightStart) / 1.7) * fade((slapTime - t) / 0.07)
    const escape = fade((t - 27.05) / 0.58) * fade((28.35 - t) / 0.38)
    if (line < lines.length && t > lines[line][1] + 0.15) line++
    const duck = line < lines.length ? fade((t - lines[line][0] + 0.15) / 0.15) * fade((lines[line][1] + 0.15 - t) / 0.15) : 0
    const level = (0.016 + 0.046 * rush) * (1 + 0.24 * sin(47 * t + 0.3 * dart) + 4.9 * jitter) * (1 - 0.58 * duck)
    data[i] += wings * level * (approach + escape * 0.62)
  }
  return data
}

export function clapAudio(rate) {
  const data = new Float32Array(Math.round(rate * 0.45))
  let seed = 129, low = 0
  for (let i = Math.round(0.04 * rate); i < data.length; i++) {
    const t = i / rate - 0.04
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    low += 0.28 * (noise - low)
    const burst = (delay, decay) => t >= delay ? Math.exp((delay - t) / decay) : 0
    const envelope = burst(0, 0.0035) + burst(0.004, 0.004) * 0.84 + burst(0.009, 0.009) + burst(0.015, 0.036) * 0.58
    const palm = sin(t * (580 - 3500 * t)) * 0.3 + sin(1350 * t) * 0.1
    data[i] = Math.tanh((0.8 * (noise - low) + 1.55 * low + palm) * envelope * 1.8) * 0.88
  }
  return data
}
