// lib/stretch.js — 变速不变调（WSOLA），给不能调语速的来源（本机 Ming、小米 MiMo、DeepSeek）按字幕时间加快用
//
// 做法：输出按固定步长一帧一帧叠（汉宁窗，半帧重叠），每帧到输入里离理想位置不远的地方找一段和上一帧接得最顺的，
// 这样只改快慢、不改音高。人声 1.5 倍以内听不出明显毛病。

const FRAME_MS = 30
const SEEK_MS = 10

/**
 * 16 位单声道 PCM 变速。factor > 1 变快（变短），< 1 变慢。
 * @returns {Buffer}
 */
export function timeStretch(pcm, sampleRate, factor) {
  if (!Number.isFinite(factor) || Math.abs(factor - 1) < 0.01) return pcm
  const n = Math.floor(pcm.length / 2)
  const input = new Float32Array(n)
  for (let i = 0; i < n; i += 1) input[i] = pcm.readInt16LE(i * 2) / 32768
  const frame = Math.max(64, Math.round((sampleRate * FRAME_MS) / 1000) & ~1)
  const hopOut = frame / 2
  const hopIn = hopOut * factor
  const seek = Math.round((sampleRate * SEEK_MS) / 1000)
  if (n < frame * 2) return pcm // 太短不值得
  const window = new Float32Array(frame)
  for (let i = 0; i < frame; i += 1) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frame)

  const outLength = Math.ceil(n / factor) + frame
  const out = new Float32Array(outLength)
  const norm = new Float32Array(outLength)
  let prev = 0 // 上一帧在输入里的位置
  for (let k = 0; ; k += 1) {
    const outPos = k * hopOut
    const ideal = Math.round(k * hopIn)
    if (ideal + frame >= n || outPos + frame >= outLength) break
    let best = ideal
    if (k > 0) {
      // 上一帧自然往下接的那一段，和候选位置比，找最像的
      const natural = prev + hopOut
      let bestScore = -Infinity
      const from = Math.max(0, ideal - seek)
      const to = Math.min(n - frame - 1, ideal + seek)
      for (let c = from; c <= to; c += 2) {
        let score = 0
        for (let j = 0; j < hopOut; j += 2) score += input[c + j] * (natural + j < n ? input[natural + j] : 0)
        if (score > bestScore) {
          bestScore = score
          best = c
        }
      }
    }
    for (let j = 0; j < frame; j += 1) {
      out[outPos + j] += input[best + j] * window[j]
      norm[outPos + j] += window[j]
    }
    prev = best
  }
  const length = Math.min(outLength, Math.round(n / factor))
  const result = Buffer.alloc(length * 2)
  for (let i = 0; i < length; i += 1) {
    const v = norm[i] > 1e-3 ? out[i] / norm[i] : out[i]
    result.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), i * 2)
  }
  return result
}
