// lib/engine/providers/ming.js — 本机：Ming 语音，Apple 芯片的 Mac 上离线合成（实现在 ../ming.js）
//
// 能克隆：「我的声音」（lib/clone.js）的录音直接当参考，不用训练、不联网、不花钱。
// 克隆出来的音色编号是 ming:clone-<编号>，名字就是用户起的名字。

import { CLONE_PREFIX, listProfiles, refOf } from '../../clone.js'
import { MING_VOICES, mingSpeak, mingStatus } from '../ming.js'
import { byIdOrName } from './util.js'

const cloneVoices = () => listProfiles().map((p) => ({ id: `${CLONE_PREFIX}${p.id}`, name: p.name, gender: p.gender, lang: 'zh', style: '我的声音', clone: true }))
const allVoices = () => [...MING_VOICES, ...cloneVoices()]

export default {
  id: 'ming',
  name: 'Ming',
  nameEn: 'Ming',
  kind: 'local',
  note: '免费，在本机合成，不联网；只支持 Apple 芯片的 Mac，第一次要加载模型。能用「我的声音」克隆',
  capabilities: { clone: true },
  setup: { type: 'external' }, // 模型由 dsh-her 或「听懂」装，这里不下载
  status: (env = process.env) => mingStatus(env),
  voices: allVoices,
  findVoice: (text) => byIdOrName(allVoices(), text),
  /** 克隆不用训练：录音就是参考。这里只确认录音还在 */
  clone: {
    code: (profile) => `ming:${CLONE_PREFIX}${profile.id}`, // 不用训练，录音就是参考
  },
  async synthesize({ text, voice, speed = 1 }, deps = {}) {
    const env = deps.env ?? process.env
    const ref = String(voice).startsWith(CLONE_PREFIX) ? refOf(voice, env) : undefined
    const { pcm, sampleRate } = await mingSpeak(text, voice, { env, ref, ...(deps.mingWorker ? { workerImpl: deps.mingWorker } : {}) })
    const warnings = Math.abs(speed - 1) > 0.01 ? ['Ming 没有调语速，用的是正常语速'] : []
    if (ref) warnings.push('这是用「我的声音」克隆合成的：发布时要标明是 AI 合成')
    return { pcm, sampleRate, warnings }
  },
}
