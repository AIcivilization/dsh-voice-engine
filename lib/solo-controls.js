import { cleanDelivery, cueType, plainNote, validCues } from './director.js'

// 单人配音的可选值由界面和服务端共用。注释始终与台词分开。
export const SOLO_PRESETS = [
  { id: 'chat', zh: '自然对话', en: 'Conversation', emotion: '', pace: 1, guide: '像和朋友当面聊天，保留原声语气，转折处再变化。' },
  { id: 'story', zh: '温柔讲述', en: 'Gentle story', emotion: '', pace: 0.92, guide: '语气亲切，留出回味的时间，情绪跟着故事推进。' },
  { id: 'explain', zh: '沉稳解说', en: 'Calm narration', emotion: '中性', pace: 0.96, guide: '平稳清晰，数字和重要结论稍放慢，避免夸张。' },
  { id: 'promo', zh: '活力口播', en: 'Upbeat pitch', emotion: '高兴', pace: 1.08, guide: '轻快有感染力，亮点带出惊喜，关键信息说清楚。' },
]
export const SOLO_PACES = [0.92, 0.96, 1, 1.04, 1.08]
export const SOLO_BATCH = 24

export const NOTE_LIMIT = 160
export const SOLO_STRENGTHS = [
  { id: 'natural', zh: '自然', en: 'Subtle', guide: '保留原声，只带一点情绪，表达克制。' },
  { id: 'moderate', zh: '适中', en: 'Balanced', guide: '' },
  { id: 'strong', zh: '强烈', en: 'Expressive', guide: '保持原音色，加强情绪起伏和重音，表现鲜明。' },
]
export const supportsNotes = voice => /^(voxcpm2|mimo|fish):clone-/.test(voice)
export const suggestionKey = draft => supportsNotes(draft.voice) ? 'notes-' + draft.preset : draft.preset
export const manualSettings = draft => supportsNotes(draft.voice) ? draft.annotations : draft.edits
export const validDelivery = (value, text) => validCues(value?.cues, text) && typeof value?.note === 'string' && value.note.length <= NOTE_LIMIT &&
  SOLO_STRENGTHS.some(s => s.id === value.strength)

// VoxCPM2 的适配器会在模型内部使用一对括号。指令内容不能自行闭合该前缀。
export function instructionFor(voice, delivery, text) {
  if (!supportsNotes(voice) || !validDelivery(delivery)) return ''
  const { note, cues = [], strength } = cleanDelivery(delivery)
  const clean = plainNote(note)
  const marks = validCues(cues, text) ? cues : []
  if (!clean && !marks.length) return ''
  const instruction = SOLO_STRENGTHS.find(s => s.id === strength).guide + clean
  if (voice.startsWith('fish:')) return { note: instruction, cues: marks }
  const details = marks.map(({ kind, words, start }) => {
    const tag = cueType(kind)
    const repeated = text && text.indexOf(words) !== text.lastIndexOf(words)
    const where = repeated ? '第' + text.slice(0, start).split(words).length + '处' : ''
    return where + '「' + plainNote(words) + '」' + (tag.point ? '前' : '') + tag.zh
  })
  return [instruction, ...details].filter(Boolean).join('，')
}

// 手调优先。更换场景时仍保留手调，切回场景可以继续使用之前的分析。
export function soloDirection(draft, id) {
  const preset = SOLO_PRESETS.find(p => p.id === draft.preset)
  if (supportsNotes(draft.voice)) {
    const manual = draft.annotations[id]
    const suggested = draft.suggestions[suggestionKey(draft)]?.[id]
    const note = manual?.note ?? suggested?.note ?? ''
    const cues = manual?.cues ?? suggested?.cues
    return { id, emotion: '', pace: manual?.pace ?? 1, delivery: { note, strength: draft.strength, ...(cues?.length ? { cues } : {}) } }
  }
  const value = draft.edits[id] ?? draft.suggestions[draft.preset]?.[id] ?? preset
  return { id, emotion: draft.voice.startsWith('ming:') ? value.emotion : '', pace: value.pace }
}
