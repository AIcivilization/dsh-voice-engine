// 实时听写子进程。多个会话共享识别器，停顿检测、采样率和时钟各自独立。
import { createDecoder, LEAD, RATE, WINDOW } from './decoder.js'

const { createVad, decode, sherpa } = createDecoder(JSON.parse(process.argv[2]))
const sessions = new Map()

function session(sampleRate) {
  const vad = createVad()
  const resampler = sampleRate === RATE ? null : new sherpa.LinearResampler(sampleRate, RATE)
  let offsetMs = 0
  let fed = 0
  let pending = new Float32Array(LEAD)
  let events = []

  function drain() {
    while (!vad.isEmpty()) {
      const seg = vad.front(false)
      const startMs = Math.max(0, offsetMs + Math.round((seg.start - LEAD) * 1000 / RATE))
      const endMs = Math.min(offsetMs + Math.round(fed * 1000 / sampleRate),
        offsetMs + Math.round((seg.start + seg.samples.length - LEAD) * 1000 / RATE))
      try {
        if (endMs > startMs) {
          const text = decode(seg.samples).replace(/<\|[^|]*\|>/g, '').trim()
          if (text) events.push({ startMs, endMs, text })
        }
      } catch (e) {
        events.push({ startMs, endMs, error: e.message })
      } finally {
        vad.pop()
      }
    }
  }

  function accept(samples) {
    const data = new Float32Array(pending.length + samples.length)
    data.set(pending)
    data.set(samples, pending.length)
    let i = 0
    for (; i + WINDOW <= data.length; i += WINDOW) {
      vad.acceptWaveform(data.subarray(i, i + WINDOW))
      drain()
    }
    pending = data.slice(i)
  }

  return (pcm) => {
    events = []
    if (pcm) {
      const samples = new Float32Array(pcm.length / 2)
      for (let i = 0; i < samples.length; i += 1) samples[i] = pcm.readInt16LE(i * 2) / 32768
      fed += samples.length
      accept(resampler ? resampler.resample(samples) : samples)
    } else if (fed) {
      // 让 VAD 处理不足一个窗口的尾音。补的静音不计入时间戳。
      if (resampler) accept(resampler.flush(new Float32Array(0)))
      accept(new Float32Array(RATE))
      vad.flush()
      drain()
      offsetMs += Math.round(fed * 1000 / sampleRate)
      fed = 0
      vad.reset()
      resampler?.reset()
      pending = new Float32Array(LEAD)
    }
    return events
  }
}

process.on('message', ({ id, request, sampleRate, pcm, close }) => {
  if (close) return sessions.delete(id)
  try {
    if (!sessions.has(id)) sessions.set(id, session(sampleRate))
    const events = sessions.get(id)(pcm)
    process.send({ request, events })
  } catch (e) {
    sessions.delete(id)
    process.send({ request, error: e.message })
  }
})
process.on('disconnect', () => process.exit(0))
