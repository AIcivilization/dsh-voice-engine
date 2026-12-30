// 只读预估。沿用导入的断句和合成的缓存键，不建工程、不写缓存、不调用语音来源。
import { splitChapters, splitScript } from './book.js'
import { MAX_FREE_CHARS, parseVoice } from './engine/index.js'
import { isPaid } from './engine/registry.js'
import { normalizeVoice, planSentence, splitSentences } from './project.js'
import { scriptLines } from './script-lines.js'
import { countChars, SpeakError } from './speak.js'
import { MAX_CUES, parseCues } from './timed.js'
import { defaultVoiceAny, engineOf } from './voices.js'

const MAX_CHARS = 2_000_000
const MAX_CACHE_CHECKS = 20_000
const BATCH = 16

function invalid(summary) {
  return new SpeakError({ kind: 'param', summary, hint: '检查文稿和创作方式' })
}

function* sentencesOf(text, format) {
  if (format === 'book') {
    for (const chapter of splitChapters(text)) yield* splitScript(chapter.text)
  } else if (format === 'timed') {
    yield* parseCues(text)
  } else {
    for (const line of scriptLines(text) ?? splitSentences(text)) {
      yield typeof line === 'string' ? { text: line } : line
    }
  }
}

function sizeOf(text) {
  let chars = 0
  let breaks = 0
  let quotes = 0
  for (const c of text) {
    if (++chars > MAX_CHARS) throw invalid('预估文稿最多 200 万字')
    if (/[。！？!?；;.\n\r]/.test(c)) breaks += 1
    if (/[“”「」『』"]/.test(c)) quotes += 1
  }
  return { chars, breaks, quotes }
}

export async function estimateDraft({ text, format = 'project', voice }, deps = {}) {
  if (!['project', 'book', 'timed'].includes(format)) throw invalid('未知的创作方式')
  if (typeof text !== 'string' || !text.trim()) throw invalid('没有文稿')
  const { chars, breaks, quotes } = sizeOf(text)
  const vcn = normalizeVoice(voice) ?? normalizeVoice(defaultVoiceAny(deps.env))
  const { provider } = parseVoice(vcn)
  const engine = provider === 'xfyun' ? engineOf(vcn) : provider
  const paid = isPaid(provider)

  // 极密集的短句可能产生百万个对象和文件检查。按原文给出保守上界，避免占用主进程。
  const book = format === 'book'
  // 400 字切句时最短的中间段也超过 260 字。书稿还会按章节、引号再切一次。
  const potential = breaks + Math.ceil(chars / 260) + (book ? quotes + Math.ceil(text.length / 3600) : 0)
  if (potential > MAX_CACHE_CHECKS || (format === 'project' && chars > 300_000)) {
    const totalCalls = format === 'timed' ? MAX_CUES : Math.min(chars, potential)
    const billableChars = paid ? chars : 0
    return { provider, engine, chars: billableChars, billableChars, cachedChars: 0, approximate: true, calls: totalCalls, totalCalls }
  }

  const project = { defaults: { vcn, speed: 50, volume: 50, pitch: 50 } }
  const totals = { provider, engine, chars: 0, billableChars: 0, cachedChars: 0, approximate: false, calls: 0, totalCalls: 0 }
  const pending = new Map()
  const uncached = new Set()
  const batch = []
  async function flush() {
    for (const { plan, cached, chars } of await Promise.all(batch)) {
      if (provider !== 'xfyun' && countChars(plan.body) > MAX_FREE_CHARS) throw invalid('单句过长，请分段合成')
      totals.totalCalls += 1
      totals.chars += chars
      if (cached) {
        totals.cachedChars += chars
      } else {
        totals.calls += 1
        totals.billableChars += chars
        // 实际合成可能复用前一句刚生成的缓存。报价仍按全部未命中句计算。
        if (uncached.has(plan.key)) totals.approximate = true
        uncached.add(plan.key)
      }
    }
    batch.length = 0
  }

  for (const sentence of sentencesOf(text.trim(), format)) {
    const body = sentence.text.trim()
    if (!body) continue
    if (!pending.has(body)) pending.set(body, planSentence(project, { text: body }, deps.env))
    batch.push(pending.get(body))
    if (batch.length === BATCH) await flush()
  }
  await flush()
  if (!totals.totalCalls) throw invalid('没有可配音的文字')
  return totals
}
