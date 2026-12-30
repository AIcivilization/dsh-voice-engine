// 工作台和合成端共用 Ming 训练时的情绪标签。未指定时保留原音色的自然语气。
export const MING_EMOTIONS = ['高兴', '悲伤', '愤怒', '恐惧', '厌恶', '惊讶', '中性']

export function mingControls(emotion, speed = 1) {
  if (emotion != null && emotion !== '' && !MING_EMOTIONS.includes(emotion)) {
    throw Object.assign(new Error('Ming 情绪可选 ' + MING_EMOTIONS.join('、')), { kind: 'param' })
  }
  return {
    ...(emotion ? { emotion } : {}),
    ...(speed < 1 ? { speed: '慢速' } : speed > 1 ? { speed: '快速' } : {}),
  }
}

// 部分预设的 IP 名带有情绪后缀。优先使用官方声音表中确有的版本，
// 其他组合保留原 IP，只传情绪指令，不改变作品中保存的声音编号。
const variants = {
  灵心恬: ['高兴', '悲伤', '生气', '恐惧', '厌恶', '惊讶'],
  灵风信: ['高兴', '悲伤', '生气', '厌恶'],
  灵阅川: ['高兴', '悲伤', '生气', '恐惧', '厌恶'],
  灵语尘: ['高兴', '悲伤', '恐惧', '厌恶', '惊讶'],
}
export function mingSpeaker(voice, emotion) {
  if (!emotion || !voice?.endsWith('_中性')) return voice
  const base = voice.slice(0, -3)
  const suffix = emotion === '愤怒' ? '生气' : emotion
  return variants[base]?.includes(suffix) ? base + '_' + suffix : voice
}
