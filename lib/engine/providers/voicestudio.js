// lib/engine/providers/voicestudio.js — 本机：VoiceStudio（实现在 ../voicestudio.js）
//
// 用户自己装 VoiceStudio、打开一次完成设置；之后用到时我们在后台把它拉起来（不弹窗口），用完它自己会退。
// 音色：「默认声音」加上用户在 VoiceStudio 里克隆、设计的声音，编号 voicestudio:<它的 voice id>。

import { DOWNLOAD_URL, HOME_URL, cachedVoices, openVoiceStudioWindow, refreshVoices, startBackend, voiceStudioSnapshot, voiceStudioSpeak } from '../voicestudio.js'
import { byIdOrName } from './util.js'

const voices = () => {
  refreshVoices().catch(() => {}) // 后台开着就顺手刷新；不等它
  return cachedVoices()
}

export default {
  id: 'voicestudio',
  name: 'VoiceStudio',
  nameEn: 'VoiceStudio',
  kind: 'local',
  defaultOn: false, // 要用户自己装：装好、勾选了才用
  note: '免费，在本机合成，不联网；要先装 VoiceStudio 并打开一次。用到时自动在后台启动，支持很多种语言，能用你在 VoiceStudio 里克隆、设计的声音',
  capabilities: { speed: true },
  setup: { type: 'voicestudio' },
  status(env = process.env) {
    const s = voiceStudioSnapshot(env)
    if (!s.installed) return { ready: false, reason: '这台电脑上没装 VoiceStudio', fix: `到 ${DOWNLOAD_URL} 下载安装，打开一次完成设置；然后在「声音工作台 → 声音来源」勾选 VoiceStudio` }
    if (s.setupRequired) return { ready: false, reason: 'VoiceStudio 还没完成设置', fix: '打开 VoiceStudio 一次，完成设置、下载模型' }
    return { ready: true, where: s.running ? s.url : '用到时在后台启动' }
  },
  /** 声音来源页的卡片 */
  info(env = process.env) {
    return {
      ...voiceStudioSnapshot(env),
      downloadUrl: DOWNLOAD_URL,
      homeUrl: HOME_URL,
      about: '免费的本机声音程序，在这台电脑上合成，文字不出电脑。装好后打开一次，完成设置、下载模型；之后用到时声音引擎会在后台启动它（不弹窗口，菜单栏有个小图标，空闲 10 分钟自己退出），空闲后的第一句会慢一些。',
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
