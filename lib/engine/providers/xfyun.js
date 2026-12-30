// lib/engine/providers/xfyun.js — 云端收费：讯飞
//
// 讯飞的实现比别家多：自己的音色目录（data/catalog.json）和授权状态、自己的缓存、读音反馈、
// 逐字时间（配音工程用）、凭据和诊断。这些仍在 lib/speak.js、lib/voices.js、lib/doctor.js、lib/xf/，
// 这里只把它们接到注册表的统一格式上。

import { hasCredentialsCached } from '../../config.js'
import { SpeakError, xfyunChars, describeResult, synthesize } from '../../speak.js'
import { CATALOG, findVoice, resolveVoice, searchVoices } from '../../voices.js'

/** 讯飞的语速是 0–100、50 正常；按倍数大致换算，2 倍约等于 100 */
export const xfyunSpeed = (speed = 1) => Math.round(Math.min(100, Math.max(0, 50 + (Number(speed) - 1) * 50)))

export default {
  id: 'xfyun',
  name: '讯飞',
  nameEn: 'iFLYTEK',
  kind: 'cloud-paid',
  note: '扣讯飞字符量；超拟人音色返回读音，模型能自己查错改错',
  capabilities: { readings: true, annotate: true, speed: true, samples: true, licensing: true, scan: true, timeline: true },
  setup: {
    type: 'credentials',
    fields: [
      { key: 'appId', label: 'APPID' },
      { key: 'apiSecret', label: 'APISecret', secret: true },
      { key: 'apiKey', label: 'APIKey', secret: true },
    ],
    actions: ['scan'],
  },
  ownCache: true,
  catchAll: true, // 认不出的编号按讯飞处理，让讯飞自己报错（兼容旧编码）
  closedKind: 'xfyun-closed',
  code: (voice) => voice.id, // 讯飞的编号不带前缀，和以前一样
  status: () => (hasCredentialsCached() ? { ready: true } : { ready: false, reason: '还没有配置讯飞凭据', fix: '到 DSH「声音工作台 → 设置 → 本机与在线服务」填写' }),
  voices: () => CATALOG.filter((v) => v.engine).map((v) => ({ id: v.code, name: v.name, gender: v.gender, lang: v.lang, ...(v.dialect ? { dialect: v.dialect } : {}), ...(v.style ? { style: v.style } : {}) })),
  /** 名字也认；带了 xfyun: 前缀的不认识也交给讯飞，让它报错 */
  findVoice(text, { prefixed } = {}) {
    const code = resolveVoice(text)
    if (findVoice(code)?.engine) return { id: code, name: findVoice(code).name }
    return prefixed && code ? { id: code, name: code } : null
  },
  search: (filter = {}) => searchVoices({ ...filter, limit: filter.limit ?? 12 }),
  async synthesize({ text, voice, speed = 1, signal }, deps = {}) {
    const r = await synthesize({ text, vcn: voice, speed: xfyunSpeed(speed), signal }, deps)
    if (!r?.pcm) throw new SpeakError({ kind: 'unknown', summary: '讯飞没有返回音频', hint: '再试一次' })
    const described = describeResult(r)
    return {
      pcm: r.pcm,
      sampleRate: r.sampleRate,
      voice: r.vcn,
      name: described.voiceName,
      durationMs: described.durationMs,
      charged: r.cached ? 0 : xfyunChars(r.text),
      cached: r.cached,
      warnings: described.warnings,
      ...(described.readings ? { readings: described.readings } : {}),
    }
  },
}
