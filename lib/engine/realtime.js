// lib/engine/realtime.js — 给 DSH 里做实时对话的插件提供声音
//
// 那类插件开放了一个登记「外接声音」的服务（服务名 herVoices，是对方定的）：登记后，它说话时一句一句来要音频，
// 它的设置里就能选「声音引擎」下的任何音色，包括「克隆声音」。音色编号是 ext:voice-engine:<我们的编号>。
//   ctx.inject(['herVoices'], (c) => c.herVoices.register({ id, name, voices, synthesize }))
// 和别的插件一样守规矩：只列对外开放的来源，收费的要用户允许、一次不超过确认阈值（走 voiceEngine 服务）。

import { getProvider } from './registry.js'

export const REALTIME_ID = 'voice-engine'
export const REALTIME_SERVICE = 'herVoices'

/** 列给对方的音色：每次要列表时现算，勾选、克隆变了马上反映 */
export function realtimeVoiceList(service) {
  return service.voices({ limit: 2000 }).voices.map((v) => {
    const source = getProvider(v.provider)?.name ?? v.provider
    return { id: v.id, name: `${v.name} · ${source}`, lang: v.lang, gender: v.gender, paid: !v.free, cloned: Boolean(v.clone) }
  })
}

export function createRealtimeVoice(service) {
  // 首次登记时预热本机识别状态。缺少模型时，桌宠沿用自己的识别。
  service.capabilities?.().catch(() => {})
  return {
    id: REALTIME_ID,
    name: '声音引擎',
    api: 1,
    about: '使用声音工作台已开放的声音和本机识别',
    status() {
      try {
        return service.voices({ limit: 1 }).total
          ? { ready: true }
          : { ready: false, reason: '没有可用的声音', fix: '请在声音工作台启用声音来源并检查插件授权' }
      } catch (error) {
        return { ready: false, reason: error.message, fix: error.hint }
      }
    },
    get voices() {
      return realtimeVoiceList(service)
    },
    get recognize() {
      return service.recognize
    },
    /** speed 是倍数。返回 mp3，带时长：对方的口型跟着时长走 */
    async synthesize(text, { voice, emotion, speed = 1 } = {}) {
      const r = await service.speak(text, { voice: voice || undefined, emotion, speed: Math.min(2, Math.max(0.5, Number(speed) || 1)), format: 'mp3' })
      return { audio: new Uint8Array(r.audio), format: r.format === 'wav' ? 'wav' : 'mp3', ...(r.durationMs ? { durationMs: r.durationMs } : {}) }
    },
  }
}
