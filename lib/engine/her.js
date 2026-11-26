// lib/engine/her.js — 把声音引擎接到 dsh-her（实时对话）里
//
// dsh-her 开放了 herVoices 服务：别的插件登记一个「外接声音」，她说话时一句一句来要音频。
//   ctx.inject(['herVoices'], (c) => c.herVoices.register({ id, name, voices, synthesize }))
// 登记后，在 dsh-her 的设置里能选「声音引擎」下的任何音色，包括「我的声音」。她的音色编号是 ext:voice-engine:<我们的编号>。
// 和别的插件一样守规矩：只列对外开放的来源，收费的要用户允许、一次不超过确认阈值（走 voiceEngine 服务）。

import { getProvider } from './registry.js'

export const HER_ID = 'voice-engine'

/** 列给 dsh-her 的音色：每次她要列表时现算，勾选、克隆变了马上反映 */
export function herVoiceList(service) {
  return service.voices({ limit: 400 }).voices.map((v) => ({ id: v.id, name: `${v.name} · ${getProvider(v.provider)?.name ?? v.provider}` }))
}

export function createHerVoice(service) {
  return {
    id: HER_ID,
    name: '声音引擎',
    get voices() {
      return herVoiceList(service)
    },
    /** speed 是倍数（她的约定和我们一样）。返回 mp3，带时长：她的口型跟着时长走 */
    async synthesize(text, { voice, speed = 1 } = {}) {
      const r = await service.speak(text, { voice: voice || undefined, speed: Math.min(2, Math.max(0.5, Number(speed) || 1)), format: 'mp3' })
      return { audio: new Uint8Array(r.audio), format: r.format === 'wav' ? 'wav' : 'mp3', ...(r.durationMs ? { durationMs: r.durationMs } : {}) }
    },
  }
}
