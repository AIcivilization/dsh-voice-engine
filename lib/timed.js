// lib/timed.js — 按字幕时间表做：读 SRT / VTT（或转写结果），每条字幕变成一句，钉在字幕的时间上
//
// 合成和拼接在 project.js（工程的 timing.mode = 'subtitle'）：每句从自己的开始时间放，读不完的自动加快一点（最多 1.3 倍），
// 还超的标出来，交给用户或 AI：再加速、改写短一点、或者往后挪。

import { readFile } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { SpeakError } from './speak.js'
import { createProject } from './project.js'

const paramError = (summary, hint = '') => new SpeakError({ kind: 'param', summary, hint })
export const MAX_CUES = 3000

/** 00:01:02,345 / 01:02.345 / 1:02:03.4 → 毫秒 */
export function parseTime(text) {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(String(text).trim())
  if (!m) return null
  const [, h, min, s, frac] = m
  return ((Number(h ?? 0) * 60 + Number(min)) * 60 + Number(s)) * 1000 + (frac ? Number(frac.padEnd(3, '0')) : 0)
}

/** 去掉字幕里的样式：<i>…</i>、{\an8}、VTT 的 <v 说话人> */
function cleanText(text) {
  let speaker = null
  const out = String(text)
    .replace(/<v(?:\.[^ >]*)?\s+([^>]+)>/g, (_m, who) => { speaker ??= who.trim(); return '' })
    .replace(/<[^>]+>/g, '')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/\s*\n\s*/g, ' ')
    .trim()
  return { text: out, speaker }
}

/** SRT 和 VTT 都认。返回 [{ startMs, endMs, text, speaker? }]，按时间排好 */
export function parseCues(source, { strict = false } = {}) {
  const text = String(source ?? '').replace(/\r\n?/g, '\n').replace(/^﻿/, '')
  const blocks = text.split(/\n(?:[ \t]*\n)+/)
  const cues = []
  for (const [index, block] of blocks.entries()) {
    const lines = block.split('\n').filter((l) => l.trim() !== '')
    if (!lines.length) continue
    const at = lines.findIndex((l) => l.includes('-->'))
    if (at < 0 && /^(WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(lines[0])) continue
    if (strict && (at < 0 || at > 1 || lines.slice(at + 1).some(l => l.includes('-->')))) {
      throw paramError(`第 ${index + 1} 段的时间行有误，请用空行分隔字幕`)
    }
    if (at < 0) continue
    const [a, rest, extra] = lines[at].split('-->')
    const startMs = parseTime(a)
    const end = String(rest).trim().split(/\s+/)[0]
    const endMs = parseTime(end)
    if (strict && (extra !== undefined || startMs === null || endMs === null || endMs <= startMs ||
      !Number.isSafeInteger(endMs) || endMs > 24 * 3_600_000 || [a, end].some(t => /:[6-9]\d/.test(t)))) {
      throw paramError(`第 ${index + 1} 段的起止时间无效，请检查 ${lines[at]}`)
    }
    if (startMs === null || endMs === null || endMs <= startMs) continue
    const { text: body, speaker } = cleanText(lines.slice(at + 1).join('\n'))
    if (strict && !body) throw paramError(`第 ${index + 1} 段没有台词，请把台词写在时间行下方`)
    if (!body || /^[♪♫\s\-–—.…]*$/.test(body)) continue // 只有音乐符号的不读
    cues.push({ startMs, endMs, text: body, ...(speaker ? { speaker } : {}) })
  }
  if (!cues.length) throw paramError('没读出字幕', '要 SRT 或 VTT 格式：每条有「00:00:01,000 --> 00:00:02,500」这样的时间')
  if (cues.length > MAX_CUES) throw paramError(`字幕太多（${cues.length} 条），一次最多 ${MAX_CUES} 条`, '分成几段做')
  return cues.sort((x, y) => x.startMs - y.startMs)
}

/**
 * 建一个按字幕时间做的工程。
 * cues：[{ startMs, endMs, text, speaker? }]。speakersAsRoles 时说话人变成角色（转写的「说话人1」），每个角色可以各配一个声音
 */
export async function createTimedProject({ name, cues, sourceText, vcn, speed, emotion, directions, cast, speakersAsRoles = true, durationMs, maxBoost = 1.3, cwd }, { env = process.env } = {}) {
  if (!Array.isArray(cues) || !cues.length) throw paramError('没有字幕')
  if (directions != null && (!Array.isArray(directions) || directions.length !== cues.length)) throw paramError('逐句提示数量与配音稿不一致')
  const sentences = cues.map((c, i) => ({
    text: c.text,
    ...(directions ? { emotion: directions[i].emotion, pace: directions[i].pace, delivery: directions[i].delivery } : {}),
    ...(speakersAsRoles && c.speaker ? { role: String(c.speaker).slice(0, 20) } : {}),
    slot: { startMs: Math.round(c.startMs), endMs: Math.round(c.endMs) },
  }))
  const end = Math.max(...cues.map((c) => c.endMs), durationMs ?? 0)
  return createProject({ name, sentences, sourceText, vcn, speed, emotion, cast, timing: { mode: 'subtitle', maxBoost, durationMs: Math.round(end) }, cwd }, { env })
}

/** 字幕文件（本机路径）→ 字幕条 */
export async function cuesFromFile(file, cwd) {
  const path = isAbsolute(file) ? file : resolve(cwd ?? process.cwd(), file)
  const text = await readFile(path, 'utf8').catch(() => { throw paramError(`读不到字幕文件：${file}`, '要 .srt 或 .vtt') })
  return parseCues(text)
}

/** 转写结果（json）→ 字幕条，说话人带上 */
export async function cuesFromTranscript(jsonFile) {
  const data = JSON.parse(await readFile(jsonFile, 'utf8'))
  const cues = (data.segments ?? []).filter((s) => String(s.text ?? '').trim()).map((s) => ({ startMs: s.startMs, endMs: s.endMs, text: String(s.text).trim(), ...(s.speaker ? { speaker: s.speaker } : {}) }))
  if (!cues.length) throw paramError('这份转写没有文字')
  return { cues, durationMs: data.durationMs ?? null }
}
