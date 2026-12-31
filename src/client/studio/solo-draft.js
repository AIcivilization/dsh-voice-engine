import { SOLO_BATCH, suggestionKey, supportsNotes } from '../../../lib/solo-controls.js'
import { inferFormat } from './composition.js'

export function newSolo({ content, format, name }) {
  const timed = (format || inferFormat(content, name, 0)) === 'timed'
  return {
    step: 1, engine: 'voxcpm2', voice: '', voiceName: '',
    text: timed ? content : '', file: timed ? name : '', title: '',
    lines: [], edits: {}, annotations: {}, showNotes: false, strength: 'moderate', suggestions: {}, preset: 'chat', page: 0,
  }
}

// 改稿后，编号相同的两句也可能已不是同一句。
export function replaceScript(text, file = '') {
  return { text, file, title: '', revision: '', lines: [], suggestions: {}, edits: {}, annotations: {}, showNotes: false, page: 0, work: null }
}

// 仅在全部批次校验成功后替换这一种风格的建议。取消后不再请求后面的台词。
export async function analyzeDraft(draft, submit, progress) {
  const results = {}
  for (let start = 0; start < draft.lines.length;) {
    if (!progress(start)) return null
    const lines = []
    let size = 0
    for (const line of draft.lines.slice(start, start + SOLO_BATCH)) {
      size += line.text.length
      if (lines.length && size > 6000) break
      lines.push(line)
    }
    const end = start + lines.length
    // 批次交界也给导演前后各两句。上下文不能占用输出编号。
    const context = supportsNotes(draft.voice) ? {
      notes: true,
      before: draft.lines.slice(Math.max(0, start - 2), start).map(l => l.text.slice(-300)),
      after: draft.lines.slice(end, end + 2).map(l => l.text.slice(0, 300)),
    } : {}
    const { directions } = await submit({ lines, preset: draft.preset, model: draft.model, ...context })
    for (const d of directions) results[d.id] = d
    start += lines.length
  }
  return { ...draft.suggestions, [suggestionKey(draft)]: results }
}
