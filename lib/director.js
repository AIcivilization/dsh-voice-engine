// 表演标记与原稿分开存放。start 是浏览器选区的 UTF-16 偏移，words 防止改稿后标错位置。
export const CUES = [
  ['emphasis', '重读', 'Emphasis'], ['whisper', '耳语', 'Whisper'], ['soft', '轻声', 'Soft'],
  ['slow', '放慢', 'Slower'], ['fast', '加快', 'Faster'], ['stress', '强调', 'Stress'], ['forceful', '有力', 'Forceful'],
  ['pause', '停顿', 'Pause', true], ['sigh', '叹气', 'Sigh', true], ['laughs', '轻笑', 'Laugh', true],
  ['breath', '吸气', 'Breath', true],
].map(([kind, zh, en, point = false]) => ({ kind, zh, en, point }))

export const cueType = kind => CUES.find(c => c.kind === kind)
export const CUE_LIMIT = 6
const endOf = c => c.start + (cueType(c.kind).point ? 0 : c.words.length)
const order = (a, b) => a.start - b.start || endOf(a) - endOf(b)
export function validCues(cues, text) {
  if (cues === undefined) return true
  if (!Array.isArray(cues) || cues.length > CUE_LIMIT) return false
  for (const c of cues) {
    if (!cueType(c?.kind) || !Number.isSafeInteger(c.start) || c.start < 0 ||
        typeof c.words !== 'string' || !c.words.trim() || c.words.length > 80 ||
        /[\uD800-\uDFFF]/u.test(c.words) || (text != null && !text.startsWith(c.words, c.start))) return false
  }
  const sorted = [...cues].sort(order)
  return sorted.every((c, i) => !i || (c.start >= endOf(sorted[i - 1]) &&
    !(c.start === sorted[i - 1].start && cueType(c.kind).point)))
}

// 模型只回传原文片段，坐标由程序计算。歧义、重叠或虚构的片段都不使用。
export function suggestedCues(text, suggestions) {
  const cues = []
  if (!Array.isArray(suggestions)) return cues
  for (const item of suggestions.slice(0, CUE_LIMIT)) {
    const { kind, words } = item ?? {}
    if (typeof words !== 'string' || !words || !cueType(kind)) continue
    const start = text.indexOf(words)
    const cue = { kind, words, start }
    if (start === text.lastIndexOf(words) && validCues([...cues, cue], text)) cues.push(cue)
  }
  return cues.sort(order)
}

export function cleanDelivery({ note, strength, cues }) {
  return { note: note.trim(), strength, ...(cues?.length ? {
    cues: cues.map(({ kind, start, words }) => ({ kind, start, words })).sort(order),
  } : {}) }
}

export const plainNote = text => text.replace(/[()（）<>〈〉［］[\]【】\u0000-\u001f]/gu, ' ').replace(/\s+/gu, ' ').trim()

// 只有 Fish Audio 的适配器使用行内标签。用户和分析模型输入的标记不能变成控制符。
const literal = s => s.replace(/[<>[\]]/g, c => ({ '<': '＜', '>': '＞', '[': '［', ']': '］' })[c])
export function fishScript(text, direction) {
  const note = plainNote(direction?.note || '')
  let result = note ? '[' + note + ']' : ''
  const cues = direction?.cues ?? []
  let offset = 0
  if (validCues(cues, text)) {
    for (const c of [...cues].sort(order)) {
      result += literal(text.slice(offset, c.start))
      result += cueType(c.kind).point ? '[' + c.kind + ']' : '<' + c.kind + '>' + literal(c.words) + '</' + c.kind + '>'
      offset = endOf(c)
    }
  }
  return result + literal(text.slice(offset))
}

export const FISH_USD_PER_MILLION_BYTES = 50
export const fishBytes = text => new TextEncoder().encode(text).length
export const fishCost = bytes => bytes * FISH_USD_PER_MILLION_BYTES / 1e6
