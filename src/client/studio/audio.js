// 工作台里的一段成品音频：取一次，算波形，能从任意位置放、放一段就停
import { AUDIO_API, h, post, useEffect, useRef, useState } from '../core.js'
import { stopPlayer } from '../player.js'

const BINS = 800

/** 把解码后的声音压成 BINS 个峰值（0~1），画波形用 */
function peaksOf(buffer) {
  const data = buffer.getChannelData(0)
  const step = Math.max(1, Math.floor(data.length / BINS))
  const out = new Float32Array(Math.ceil(data.length / step))
  let max = 0
  for (let i = 0; i < out.length; i += 1) {
    let peak = 0
    const end = Math.min(data.length, (i + 1) * step)
    for (let j = i * step; j < end; j += 1) {
      const v = Math.abs(data[j])
      if (v > peak) peak = v
    }
    out[i] = peak
    if (peak > max) max = peak
  }
  if (max > 0) for (let i = 0; i < out.length; i += 1) out[i] /= max
  return out
}

/**
 * body：音频接口要的参数（{ work, file }）；stamp 变了就重新取（重新导出过）。
 * 返回 { ready, error, peaks, durationMs, positionMs, playing, playRange(startMs, endMs), toggle(), stop() }
 */
export function useClip(body, stamp, { decode = true } = {}) {
  const audioRef = useRef(null)
  const stopAt = useRef(null)
  const [state, setState] = useState({ ready: false, error: '', peaks: null, durationMs: 0 })
  const [positionMs, setPosition] = useState(0)
  const [playing, setPlaying] = useState(false)
  const key = body ? JSON.stringify(body) : ''

  useEffect(() => {
    stopAt.current = null
    setPosition(0)
    setPlaying(false)
    setState({ ready: false, error: '', peaks: null, durationMs: 0 })
    if (!body) return undefined
    let url = ''
    let cancelled = false
    ;(async () => {
      try {
        const res = await post(AUDIO_API, body, 60000)
        if (!/^(audio|video)\//.test(res.headers.get('content-type') ?? '')) {
          const data = await res.json().catch(() => ({}))
          throw new Error(data.error || `HTTP ${res.status}`)
        }
        const bytes = await res.arrayBuffer()
        if (cancelled) return
        url = URL.createObjectURL(new Blob([bytes], { type: res.headers.get('content-type') }))
        const audio = new Audio(url)
        audio.preload = 'auto'
        audio.ontimeupdate = () => {
          const ms = audio.currentTime * 1000
          setPosition(ms)
          if (stopAt.current !== null && ms >= stopAt.current) {
            audio.pause()
            stopAt.current = null
          }
        }
        audio.onplay = () => setPlaying(true)
        audio.onpause = () => setPlaying(false)
        audio.onended = () => setPlaying(false)
        audio.onloadedmetadata = () => setState((st) => (st.durationMs || !Number.isFinite(audio.duration) ? st : { ...st, durationMs: audio.duration * 1000 }))
        audioRef.current = audio
        let peaks = null
        let durationMs = 0
        if (decode) try {
          const Ctx = window.AudioContext ?? window.webkitAudioContext
          const ctx = new Ctx()
          try {
            const decoded = await ctx.decodeAudioData(bytes.slice(0))
            if (!cancelled) peaks = peaksOf(decoded)
            durationMs = decoded.duration * 1000
          } finally { await ctx.close?.() }
        } catch {
          // 解不出来就不画波形，照样能放
        }
        if (!durationMs && Number.isFinite(audio.duration)) durationMs = audio.duration * 1000
        if (!cancelled) setState({ ready: true, error: '', peaks, durationMs })
      } catch (error) {
        if (!cancelled) setState({ ready: false, error: error.message, peaks: null, durationMs: 0 })
      }
    })()
    return () => {
      cancelled = true
      const audio = audioRef.current
      if (audio) {
        audio.ontimeupdate = audio.onplay = audio.onpause = audio.onended = audio.onloadedmetadata = null
        audio.pause()
      }
      audioRef.current = null
      if (url) URL.revokeObjectURL(url)
    }
  }, [key, stamp, decode])

  const playRange = (startMs, endMs = null) => {
    const audio = audioRef.current
    if (!audio) return
    stopPlayer() // 同时只响一个
    audio.currentTime = Math.max(0, startMs / 1000)
    stopAt.current = endMs
    audio.play().catch(() => {})
  }
  const stop = () => {
    stopAt.current = null
    audioRef.current?.pause()
  }
  const toggle = () => (playing ? stop() : playRange(positionMs >= (state.durationMs || Infinity) - 50 ? 0 : positionMs))
  return { ...state, positionMs, playing, playRange, toggle, stop }
}

/** 波形：peaks 画成竖条；点哪里从哪里放 */
export function Waveform({ peaks, height = 56, color, positionMs, durationMs, onSeek }) {
  const ref = useRef(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !peaks) return
    const width = canvas.clientWidth || 600
    const ratio = window.devicePixelRatio || 1
    canvas.width = width * ratio
    canvas.height = height * ratio
    const g = canvas.getContext('2d')
    g.scale(ratio, ratio)
    g.clearRect(0, 0, width, height)
    g.fillStyle = color
    const mid = height / 2
    for (let x = 0; x < width; x += 2) {
      const p = peaks[Math.floor((x / width) * peaks.length)] ?? 0
      const bar = Math.max(1, p * (height - 4))
      g.fillRect(x, mid - bar / 2, 1.4, bar)
    }
  }, [peaks, height, color])
  const at = durationMs ? Math.min(100, (positionMs / durationMs) * 100) : 0
  return h('div', { style: { position: 'relative', height, cursor: onSeek ? 'pointer' : 'default' }, onClick: (e) => {
    if (!onSeek || !durationMs) return
    const box = e.currentTarget.getBoundingClientRect()
    onSeek(((e.clientX - box.left) / box.width) * durationMs)
  } },
  h('canvas', { ref, style: { width: '100%', height, display: 'block' } }),
  durationMs ? h('div', { style: { position: 'absolute', top: 0, bottom: 0, left: `${at}%`, width: 1.5, background: '#e5484d', pointerEvents: 'none' } }) : null)
}

export const clock = (ms) => {
  const s = Math.max(0, Math.round((ms ?? 0) / 100) / 10)
  const m = Math.floor(s / 60)
  return m ? `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}` : `${s.toFixed(1)}s`
}
