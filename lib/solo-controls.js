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
export const supportsNotes = voice => /^(voxcpm2|mimo):clone-/.test(voice)
export const suggestionKey = draft => supportsNotes(draft.voice) ? 'notes-' + draft.preset : draft.preset
export const manualSettings = draft => supportsNotes(draft.voice) ? draft.annotations : draft.edits
export const validDelivery = value => typeof value?.note === 'string' && value.note.length <= NOTE_LIMIT &&
  SOLO_STRENGTHS.some(s => s.id === value.strength)

// VoxCPM2 的适配器会在模型内部使用一对括号。指令内容不能自行闭合该前缀。
export function instructionFor(voice, delivery) {
  if (!supportsNotes(voice) || !validDelivery(delivery)) return ''
  const note = delivery.note.replace(/[()（）<>〈〉［］[\]【】\u0000-\u001f]/gu, ' ').replace(/\s+/gu, ' ').trim()
  return note ? SOLO_STRENGTHS.find(s => s.id === delivery.strength).guide + note : ''
}

// 手调优先。更换场景时仍保留手调，切回场景可以继续使用之前的分析。
export function soloDirection(draft, id) {
  const preset = SOLO_PRESETS.find(p => p.id === draft.preset)
  if (supportsNotes(draft.voice)) {
    const manual = draft.annotations[id]
    const note = manual?.note ?? draft.suggestions[suggestionKey(draft)]?.[id]?.note ?? ''
    return { id, emotion: '', pace: manual?.pace ?? 1, delivery: { note, strength: draft.strength } }
  }
  const value = draft.edits[id] ?? draft.suggestions[draft.preset]?.[id] ?? preset
  return { id, emotion: draft.voice.startsWith('ming:') ? value.emotion : '', pace: value.pace }
}
