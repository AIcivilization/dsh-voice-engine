// lib/engine/providers/ming.js — 本机：Ming 语音，Apple 芯片的 Mac 上离线合成（实现在 ../ming.js）

import { MING_VOICES, mingSpeak, mingStatus } from '../ming.js'
import { byIdOrName } from './util.js'

export default {
  id: 'ming',
  name: 'Ming',
  nameEn: 'Ming',
  kind: 'local',
  note: '免费，在本机合成，不联网；只支持 Apple 芯片的 Mac，第一次要加载模型',
  capabilities: {},
  setup: { type: 'external' }, // 模型由 dsh-her 或「听懂」装，这里不下载
  status: (env = process.env) => mingStatus(env),
  voices: () => MING_VOICES,
  findVoice: (text) => byIdOrName(MING_VOICES, text),
  async synthesize({ text, voice, speed = 1 }, deps = {}) {
    const { pcm, sampleRate } = await mingSpeak(text, voice, { env: deps.env ?? process.env, ...(deps.mingWorker ? { workerImpl: deps.mingWorker } : {}) })
    return { pcm, sampleRate, warnings: Math.abs(speed - 1) > 0.01 ? ['Ming 没有调语速，用的是正常语速'] : [] }
  },
}
