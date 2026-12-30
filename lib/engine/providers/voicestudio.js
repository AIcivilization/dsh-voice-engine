// lib/engine/providers/voicestudio.js — 本机：VoiceStudio（实现在 ../voicestudio.js）
//
// 只向已安装的用户提供接入选项。用户接入后才读取声音，合成时按需启动。
// 音色：「默认声音」加上用户在 VoiceStudio 里克隆、设计的声音，编号 voicestudio:<它的 voice id>。

import { cachedVoices, findApp, openVoiceStudioWindow, refreshVoices, startBackend, voiceStudioSnapshot, voiceStudioSpeak } from '../voicestudio.js'
import { byIdOrName } from './util.js'

const voices = (env) => {
  refreshVoices(env).catch(() => {}) // 后台开着就顺手刷新；不等它
  return cachedVoices()
}

export default {
  id: 'voicestudio',
  name: 'VoiceStudio',
  nameEn: 'VoiceStudio',
  kind: 'local',
  detect: (env) => Boolean(findApp(env)),
  defaultOn: false,
  note: '使用本机 VoiceStudio 里的声音，合成时按需在后台启动。',
  capabilities: { speed: true },
  setup: { type: 'voicestudio' },
  status(env = process.env) {
    const s = voiceStudioSnapshot(env)
    if (!s.installed) return { ready: false, reason: '这台电脑上没装 VoiceStudio', fix: '请另选可用的声音' }
    if (s.setupRequired) return { ready: false, reason: 'VoiceStudio 还没完成设置', fix: '打开 VoiceStudio 一次，完成设置、下载模型' }
    return { ready: true, where: s.running ? s.url : '用到时在后台启动' }
  },
  /** 声音来源页的卡片 */
  info(env = process.env) {
    return {
      ...voiceStudioSnapshot(env),
      license: 'VoiceStudio 本身免费；默认声音模型（OmniVoice）只能非商用，商用前在它的「模型管理」里看清每个模型的许可。',
    }
  },
  async start(env = process.env, deps = {}) {
    await startBackend(env, deps)
    await refreshVoices(env, deps, { force: true })
    return this.info(env)
  },
  openWindow: (env = process.env, deps = {}) => openVoiceStudioWindow(env, deps),
  refresh: (env = process.env, deps = {}) => refreshVoices(env, deps, { force: true }),
  voices,
  findVoice: (text) => byIdOrName(cachedVoices(), text),
  async synthesize({ text, voice, speed = 1, signal }, deps = {}) {
    const { pcm, sampleRate } = await voiceStudioSpeak({ text, voice, speed, signal }, deps)
    return { pcm, sampleRate }
  },
}
