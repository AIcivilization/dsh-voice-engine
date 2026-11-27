// lib/mix.js — 把素材轨（音乐、音效、录音）混到人声下面
//
// 工程里：
//   tracks: [{ id, name, kind: 'music'|'sfx'|'recording', gainDb, muted, duck, clips: [clip] }]
//   clip: { id, material, startMs, inMs, outMs, gainDb, fadeInMs, fadeOutMs, muted }
//   materials: [{ id, file, name, durationMs }]   文件都在作品目录的 materials/ 里
// duck：人声在说的时候把这条轨自动压低（默认压 14 dB，前 150 毫秒开始压，说完 350 毫秒抬回来）。
// 最后整体量峰值，超过就整体降一点，不会爆音。

import { stat } from 'node:fs/promises'
import { decodeAudio } from './checks.js'
import { SpeakError } from './speak.js'

export const TRACK_KINDS = ['music', 'sfx', 'recording']
export const LIMITS = { tracks: 12, clips: 200, gainDb: [-40, 12], fadeMs: [0, 20000] }
const DUCK = { db: -14, attackMs: 150, releaseMs: 350 }
const CEILING = 0.97

const dbToGain = (db) => 10 ** ((db ?? 0) / 20)

// 解码过的素材记在内存里：同一个文件改了才重新解
const decoded = new Map()
async function load(file, rate, env) {
  const info = await stat(file).catch(() => null)
  if (!info) throw new SpeakError({ kind: 'param', summary: `素材文件不在了：${file}`, hint: '重新导入这段素材' })
  const key = `${file}|${info.mtimeMs}|${rate}`
  if (decoded.has(key)) return decoded.get(key)
  const got = await decodeAudio(file, env)
  if (!got?.pcm?.length) throw new SpeakError({ kind: 'engine', summary: `读不了素材：${file.split(/[\\/]/).pop()}`, hint: /\.wav$/i.test(file) ? '这个 wav 的格式不认，换成 16 位 wav 或 mp3' : '读 mp3、m4a 这类素材要 ffmpeg（brew install ffmpeg），或者先转成 wav' })
  const { resamplePcm } = await import('./project.js')
  const pcm = resamplePcm(got.pcm, got.sampleRate, rate)
  const floats = new Float32Array(pcm.length / 2)
  for (let i = 0; i < floats.length; i += 1) floats[i] = pcm.readInt16LE(i * 2) / 32768
  if (decoded.size > 40) decoded.delete(decoded.keys().next().value)
  decoded.set(key, floats)
  return floats
}

/** 素材多长（导入时量一次） */
export async function probeMaterial(file, env) {
  const got = await decodeAudio(file, env)
  if (!got?.pcm?.length) return null
  return Math.round((got.pcm.length / 2 / got.sampleRate) * 1000)
}

/** 人声在说话的地方：每 10 毫秒一格，1 是在说 */
function voiceMask(spans, totalMs) {
  const cells = Math.ceil(totalMs / 10) + 1
  const mask = new Float32Array(cells)
  for (const s of spans) {
    for (let c = Math.max(0, Math.floor((s.startMs - DUCK.attackMs) / 10)); c <= Math.min(cells - 1, Math.ceil((s.endMs + DUCK.releaseMs) / 10)); c += 1) {
      const ms = c * 10
      let v = 1
      if (ms < s.startMs) v = 1 - (s.startMs - ms) / DUCK.attackMs
      else if (ms > s.endMs) v = 1 - (ms - s.endMs) / DUCK.releaseMs
      if (v > mask[c]) mask[c] = v
    }
  }
  return mask
}

export const hasMaterial = (project) => (project.tracks ?? []).some((t) => !t.muted && t.clips?.some((c) => !c.muted))

/** 混音：voice 是人声 PCM（16 位单声道）。返回新的 PCM 和总长；spans 是每句人声的位置（压低用） */
export async function mixProject(project, { pcm, sampleRate }, spans, env = process.env) {
  const rate = sampleRate
  const materials = new Map((project.materials ?? []).map((m) => [m.id, m]))
  const voiceLen = pcm.length / 2
  // 先算总长：人声和所有片段里最晚结束的
  let total = voiceLen
  const jobs = []
  for (const track of project.tracks ?? []) {
    if (track.muted) continue
    for (const clip of track.clips ?? []) {
      if (clip.muted) continue
      const m = materials.get(clip.material)
      if (!m) continue
      const lenMs = Math.max(0, (clip.outMs ?? m.durationMs) - (clip.inMs ?? 0))
      if (!lenMs) continue
      const start = Math.round((clip.startMs / 1000) * rate)
      const length = Math.round((lenMs / 1000) * rate)
      total = Math.max(total, start + length)
      jobs.push({ track, clip, m, start, length })
    }
  }
  const out = new Float32Array(total)
  for (let i = 0; i < voiceLen; i += 1) out[i] = pcm.readInt16LE(i * 2) / 32768 * dbToGain(project.voiceGainDb)
  const totalMs = (total / rate) * 1000
  const mask = jobs.some((j) => j.track.duck) ? voiceMask(spans, totalMs) : null
  for (const { track, clip, m, start, length } of jobs) {
    const src = await load(m.file, rate, env)
    const from = Math.round(((clip.inMs ?? 0) / 1000) * rate)
    const gain = dbToGain(track.gainDb) * dbToGain(clip.gainDb)
    const fadeIn = Math.round(((clip.fadeInMs ?? 0) / 1000) * rate)
    const fadeOut = Math.round(((clip.fadeOutMs ?? 0) / 1000) * rate)
    const duckGain = dbToGain(track.duckDb ?? DUCK.db)
    for (let i = 0; i < length; i += 1) {
      const s = src[from + i]
      if (s === undefined) break
      let g = gain
      if (fadeIn && i < fadeIn) g *= i / fadeIn
      if (fadeOut && i > length - fadeOut) g *= (length - i) / fadeOut
      if (mask) {
        const v = mask[Math.floor((((start + i) / rate) * 1000) / 10)] ?? 0
        if (v) g *= 1 - v + v * duckGain
      }
      out[start + i] += s * g
    }
  }
  // 限幅：峰值超了就整体降
  let peak = 0
  for (let i = 0; i < total; i += 1) if (Math.abs(out[i]) > peak) peak = Math.abs(out[i])
  const scale = peak > CEILING ? CEILING / peak : 1
  const mixed = Buffer.alloc(total * 2)
  for (let i = 0; i < total; i += 1) mixed.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(out[i] * scale * 32767))), i * 2)
  return { pcm: mixed, sampleRate: rate, totalMs: Math.round(totalMs), clips: jobs.length, limitedDb: scale < 1 ? Math.round(20 * Math.log10(scale) * 10) / 10 : 0 }
}

/** 给人和 AI 看的一行说明 */
export function describeTracks(project) {
  const materials = new Map((project.materials ?? []).map((m) => [m.id, m]))
  return (project.tracks ?? []).map((t) => {
    const clips = (t.clips ?? []).map((c) => `${materials.get(c.material)?.name ?? '?'} @${(c.startMs / 1000).toFixed(1)}s${c.gainDb ? ` ${c.gainDb > 0 ? '+' : ''}${c.gainDb}dB` : ''}${c.fadeInMs ? ` 淡入${c.fadeInMs / 1000}s` : ''}${c.fadeOutMs ? ` 淡出${c.fadeOutMs / 1000}s` : ''}${c.muted ? ' 静音' : ''}`)
    return `${t.name}${t.gainDb ? ` ${t.gainDb > 0 ? '+' : ''}${t.gainDb}dB` : ''}${t.duck ? ' 人声时压低' : ''}${t.muted ? ' 静音' : ''}：${clips.join('，') || '空'}`
  }).join('；')
}
