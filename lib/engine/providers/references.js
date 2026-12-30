import { fileURLToPath } from 'node:url'
import { CLONE_PREFIX, ensureCleanRef, getProfile, listProfiles, refOf } from '../../clone.js'
import { designRef } from '../design.js'
import { spokenNumbers } from '../spoken.js'

// 没有录音也能直接试听。随插件附带的是自行设计的合成样音。
export const valley = fileURLToPath(new URL('../samples/valley.wav', import.meta.url))
export const localizedText = text => /\p{Script=Han}/u.test(text) && !/[ぁ-ヿ가-힣]/u.test(text) ? spokenNumbers(text) : text
export const referenceVoices = () => listProfiles().map(p => ({
  id: CLONE_PREFIX + p.id, name: p.name, lang: 'zh', gender: p.gender, clone: true, style: '克隆声音',
}))
export async function referencePath(voice, env) {
  if (voice.startsWith('design-')) return designRef(voice, env).wav
  await ensureCleanRef(voice, env)
  return refOf(voice, env).wav
}
export const referenceTag = voice => voice.startsWith(CLONE_PREFIX) ? 'clean' + (getProfile(voice)?.cleaned ?? 0) : ''
export const referenceWarnings = (voice, speed) => [
  ...(voice.startsWith(CLONE_PREFIX) ? ['这是克隆声音合成的，发布时要标明是 AI 合成'] : []),
  ...(speed !== 1 ? ['此模型使用自然语速'] : []),
]

export const valleyVoice = { id: 'valley', name: '山谷', gender: 'male', lang: 'zh', style: '沉稳旁白 · 多语种' }
