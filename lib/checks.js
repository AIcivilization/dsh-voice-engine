// lib/checks.js — 体检：导出前后自己查一遍，不花钱、不用 AI
//
// 查什么：
//   - 读音：讯飞超拟人返回每个多音字实际怎么读（行[xing2]李），列出来让 AI 按上下文判断对不对
//   - 快慢：每个字平均多少毫秒。太快可能漏读，太慢可能多读、卡住、停顿太长（只看中文为主的句子）
//   - 声音：从导出的音频里量每句的响度。几乎没声音的（合成坏了）、比别的句子明显大或小的
//   - 太长的句子：合成容易出问题，字幕也太长
//   - 声音撞了：两个角色（或角色和旁白）用的是同一个声音，听的人分不清
//   - 改过没导出的
// 每个问题：{ key, level: 'warn'|'info', title, detail, lines: [句子编号], ask: 交给 AI 时的话, action? }

import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { countChars, findFfmpeg, stripAnnotations } from './speak.js'
import { decodeWav } from './engine/providers/http.js'

const LONG_LINE = 100
const MS_PER_CHAR = { fast: 95, slow: 480 }
const QUIET_DB = -45 // 低于这个基本没声音
const LOUDNESS_SPREAD_DB = 7 // 和大多数句子差这么多就提出来

/** 读出音频的 16 位单声道 PCM：wav 自己解，别的交给 ffmpeg */
export async function decodeAudio(file, env = process.env) {
  if (/\.wav$/i.test(file)) return decodeWav(await readFile(file))
  const bin = await findFfmpeg(env)
  if (!bin) return null
  const wav = await new Promise((done) => {
    const chunks = []
    const child = spawn(bin, ['-loglevel', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe', '-i', file, '-f', 'wav', '-ac', '1', '-ar', '16000', '-'], { stdio: ['ignore', 'pipe', 'ignore'] })
    child.stdout.on('data', (c) => chunks.push(c))
    child.on('error', () => done(null))
    child.on('close', (code) => done(code === 0 ? Buffer.concat(chunks) : null))
  })
  return wav ? decodeWav(wav) : null
}

/** 一段的响度（dBFS，RMS）。只算有声的部分：去掉首尾的静音 */
export function loudnessDb(pcm, sampleRate, startMs, endMs) {
  const from = Math.max(0, Math.floor((startMs / 1000) * sampleRate)) * 2
  const to = Math.min(pcm.length, Math.floor((endMs / 1000) * sampleRate) * 2)
  if (to - from < 200) return null
  let sum = 0
  let n = 0
  const gate = 0.004 // 小于这个当静音，不算进平均
  for (let i = from; i + 1 < to; i += 2) {
    const v = pcm.readInt16LE(i) / 32768
    if (Math.abs(v) < gate) continue
    sum += v * v
    n += 1
  }
  if (n < (to - from) / 2 / 50) return -90 // 有声的不到 2%：基本没声音
  return 10 * Math.log10(sum / n)
}

const cjkShare = (text) => {
  const chars = [...stripAnnotations(text)].filter((c) => /[\p{L}\p{N}]/u.test(c))
  if (!chars.length) return 0
  return chars.filter((c) => /\p{Script=Han}/u.test(c)).length / chars.length
}
const median = (list) => {
  const s = [...list].sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)] : 0
}
const sample = (ids, n = 6) => ids.slice(0, n).join('、') + (ids.length > n ? ` 等 ${ids.length} 句` : '')

/**
 * units：[{ key, title, audio, lines: [{ id, role, text, voice, voiceName, startMs, endMs, durationMs, readings, stale }] }]
 * 返回问题列表，严重的在前
 */
export async function runChecks(units, { pendingExport = 0, env = process.env } = {}) {
  const issues = []
  const all = units.flatMap((u) => u.lines.map((l) => ({ ...l, unit: u })))

  if (pendingExport) {
    issues.push({ key: 'export', level: 'info', title: `${pendingExport} 处改动还没导出`, detail: '成品音频还是改之前的；导出后才听得到新的', lines: all.filter((l) => l.stale).map((l) => l.id), action: 'export' })
  }

  // 按字幕时间：读不完、挤到下一句的
  const over = all.filter((l) => l.overflowMs > 120 && !l.stale)
  if (over.length) {
    const late = all.filter((l) => l.lateMs > 300 && !l.stale).map((l) => l.id)
    issues.push({
      key: 'overflow',
      level: 'warn',
      title: `${over.length} 句超出字幕时间`,
      detail: `${over.slice(0, 5).map((l) => `${l.id} 超 ${(l.overflowMs / 1000).toFixed(1)} 秒${l.speedBoost ? `（已加快到 ${l.speedBoost} 倍）` : ''}`).join('；')}${over.length > 5 ? ' …' : ''}${late.length ? `。因此晚开始的：${sample(late)}` : ''}`,
      lines: over.map((l) => l.id),
      ask: '这几句读不完、挤到了下一句。每句挑合适的修法：①再加快一点（speedLine，最多 1.5，已经很快的别再加）；②改写成更短、意思不变的说法（text）；③后面有空就往后挪（slot 或 shift）。按修法分成 2–3 个方案（variants）交改动单，让我试听。',
    })
  }

  // 声音：量响度
  const quiet = []
  const loud = []
  const soft = []
  for (const unit of units) {
    if (!unit.audio) continue
    let decoded = null
    try {
      decoded = await decodeAudio(unit.audio, env)
    } catch {
      decoded = null
    }
    if (!decoded?.pcm?.length) continue
    const levels = unit.lines.filter((l) => l.startMs !== undefined && !l.stale).map((l) => ({ l, db: loudnessDb(decoded.pcm, decoded.sampleRate, l.startMs, l.endMs) })).filter((x) => x.db !== null)
    const mid = median(levels.filter((x) => x.db > QUIET_DB).map((x) => x.db))
    for (const { l, db } of levels) {
      if (db <= QUIET_DB) quiet.push(l.id)
      else if (levels.length >= 4 && db - mid > LOUDNESS_SPREAD_DB) loud.push(l.id)
      else if (levels.length >= 4 && mid - db > LOUDNESS_SPREAD_DB) soft.push(l.id)
    }
  }
  if (quiet.length) issues.push({ key: 'silent', level: 'warn', title: `${quiet.length} 句几乎没有声音`, detail: `可能合成坏了：${sample(quiet)}`, lines: quiet, ask: '这几句导出后几乎没有声音，可能合成坏了。看看是不是文字或声音有问题，交改动单重新合成（必要时换个声音或改写）。' })
  if (loud.length || soft.length) {
    const lines = [...loud, ...soft]
    issues.push({ key: 'loudness', level: 'warn', title: `${lines.length} 句音量和别的句子差得多`, detail: [loud.length ? `偏大：${sample(loud)}` : '', soft.length ? `偏小：${sample(soft)}` : ''].filter(Boolean).join('；'), lines, ask: '这几句的音量和其他句子差得多。多半是用了不同的声音或者语气太重，看看怎么让它们和整体一致，交改动单。' })
  }

  // 快慢：每字毫秒数
  const fast = []
  const slow = []
  for (const l of all) {
    if (!l.durationMs || l.stale || cjkShare(l.text) < 0.6) continue
    const chars = countChars(l.text)
    if (chars < 4) continue
    const per = l.durationMs / chars
    if (per < MS_PER_CHAR.fast) fast.push(l.id)
    else if (per > MS_PER_CHAR.slow) slow.push(l.id)
  }
  if (fast.length) issues.push({ key: 'fast', level: 'warn', title: `${fast.length} 句读得太快，可能漏读了`, detail: sample(fast), lines: fast, ask: '这几句的时长和字数对不上，读得太快，可能漏读了字。检查文字（数字、符号、英文是不是读法有问题），交改动单修。' })
  if (slow.length) issues.push({ key: 'slow', level: 'warn', title: `${slow.length} 句读得太慢，可能多读或停顿太长`, detail: sample(slow), lines: slow, ask: '这几句的时长比字数长很多，可能多读了、卡住了或者停顿太长。检查文字里有没有会被读出来的符号、网址、英文缩写，交改动单修。' })

  // 读音：多音字实际读法
  const withReadings = all.filter((l) => l.readings && !l.stale)
  if (withReadings.length) {
    issues.push({ key: 'readings', level: 'info', title: `${withReadings.length} 句有多音字，核对一下读音`, detail: withReadings.slice(0, 3).map((l) => `${l.id} ${l.readings}`).join('；'), lines: withReadings.map((l) => l.id), ask: '这几句有多音字，括号里是实际读音。按上下文判断有没有读错，读错的用「字[=拼音]」标在文字里（比如 行[=hang2]），交改动单；都对就告诉我不用改。' })
  }

  // 太长
  const long = all.filter((l) => countChars(l.text) > LONG_LINE).map((l) => l.id)
  if (long.length) issues.push({ key: 'long', level: 'info', title: `${long.length} 句太长`, detail: `超过 ${LONG_LINE} 字，合成容易出问题，字幕也太长：${sample(long)}`, lines: long, ask: `这几句超过 ${LONG_LINE} 字。在意思完整的地方拆成两三句（删掉原句、在原位置插入新句），交改动单。` })

  // 声音撞了：不同角色同一个声音
  const byVoice = new Map()
  for (const l of all) {
    const roles = byVoice.get(l.voice) ?? new Map()
    roles.set(l.role, [...(roles.get(l.role) ?? []), l.id])
    byVoice.set(l.voice, roles)
  }
  for (const [voice, roles] of byVoice) {
    if (roles.size < 2) continue
    const names = [...roles.keys()]
    const voiceName = all.find((l) => l.voice === voice)?.voiceName ?? voice
    const lines = names.flatMap((r) => roles.get(r))
    issues.push({ key: `same-voice:${voice}`, level: names.length > 2 || !names.includes('旁白') ? 'warn' : 'info', title: `${names.slice(0, 4).join('、')}${names.length > 4 ? ` 等 ${names.length} 个角色` : ''}都用「${voiceName}」`, detail: '听的人分不清谁在说话', lines, ask: `${names.join('、')} 现在都用「${voiceName}」，听的人分不清。给这些角色挑区分得开的声音（保留旁白不动，除非只有旁白和一个角色），每种做法一个方案，给我 2–3 个方案试听。` })
  }

  const order = { warn: 0, info: 1 }
  return issues.sort((a, b) => order[a.level] - order[b.level])
}
