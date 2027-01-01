// 共用：界面语言、颜色和样式、调接口、来源分组

import React from 'react'

export const { useCallback, useEffect, useRef, useState } = React
export const h = React.createElement
export { React }

// —— 界面语言：跟着 DSH ——
export let localeSvc = null
export function lang() {
  try {
    const active = localeSvc?.getLocale?.()?.active
    if (active) return String(active).toLowerCase().startsWith('zh') ? 'zh' : 'en'
  } catch {
    // 语言服务出错就看网页
  }
  const page = typeof document !== 'undefined' ? document.documentElement.lang : ''
  return !page || page.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}
export const L = (zh, en) => (lang() === 'zh' ? zh : en)

// 跟随 DSH 主题，写死颜色会在浅色主题下变成黑块
export const T = {
  border: 'var(--dsw-alias-border-l3, rgba(127,127,127,0.24))',
  field: 'var(--dsw-alias-border-l4, rgba(127,127,127,0.32))',
  text: 'var(--dsw-alias-label-primary, inherit)',
  secondary: 'var(--dsw-alias-label-secondary, inherit)',
  tertiary: 'var(--dsw-alias-label-tertiary, #81858c)',
  layer: 'var(--dsw-alias-bg-layer-1, rgba(127,127,127,0.10))',
  danger: 'var(--dsw-alias-state-error-primary, #e5534b)',
  ok: 'var(--dsw-alias-state-success-primary, #2ea043)',
  accent: 'var(--primary, #3b82f6)',
}
export const S = {
  card: { border: `0.5px solid ${T.border}`, borderRadius: 10, padding: 14, marginBottom: 12, color: T.text },
  title: { fontSize: 13, fontWeight: 600, marginBottom: 8 },
  muted: { fontSize: 12, color: T.secondary, lineHeight: 1.6 },
  input: { width: '100%', boxSizing: 'border-box', height: 30, padding: '0 8px', borderRadius: 7, border: `0.5px solid ${T.field}`, background: 'transparent', color: T.text, fontSize: 13 },
  button: { height: 28, padding: '0 11px', borderRadius: 7, border: `0.5px solid ${T.field}`, background: 'transparent', color: T.text, fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap' },
  primary: { height: 28, padding: '0 12px', borderRadius: 7, border: 'none', background: T.accent, color: '#fff', fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap' },
}

// —— 接口 ——
export const API = '/api/dsh-voice-engine'
export const AUDIO_API = '/api/dsh-voice-engine.audio'

export async function post(path, body, timeoutMs) {
  let res
  try {
    res = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'content-type': 'application/json', 'x-dsh-voice-engine-lang': lang() },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    if (error?.name === 'TimeoutError') throw new Error(L('等了太久没有回应，再试一次', 'No response for too long. Try again'))
    throw new Error(L('连不上 DSH，看看 DSH 还开着吗', 'Cannot reach DSH. Check that it is still running'))
  }
  return res
}

export async function api(action, body = {}, timeoutMs = 30000) {
  const res = await post(API, { action, ...body }, timeoutMs)
  let data = null
  try {
    data = await res.json()
  } catch {
    throw new Error(res.status === 404 ? L('接口不存在：DSH 运行期间装的新版本要重启才生效', 'Not found. A version installed while DSH is running needs a restart') : `HTTP ${res.status}`)
  }
  if (!data?.ok) throw new Error([data?.error, data?.hint].filter(Boolean).join('。') || `HTTP ${res.status}`)
  return data
}

export const STATUS = {
  ok: () => ({ label: L('可用', 'Ready'), color: T.ok }),
  denied: () => ({ label: L('未授权', 'Not licensed'), color: T.danger }),
  unknown: () => ({ label: L('未试过', 'Untested'), color: T.tertiary }),
  unavailable: () => ({ label: L('用不了', 'Unavailable'), color: T.tertiary }),
}
export const MAX_COMPARE = 5
export const TRY_TEXT = () => L('你好，这是我的声音。', 'Hello, this is my voice.')
export const LANGS = { zh: ['中文', 'Chinese'], en: ['英语', 'English'], yue: ['粤语', 'Cantonese'], ja: ['日语', 'Japanese'], ko: ['韩语', 'Korean'], fr: ['法语', 'French'], de: ['德语', 'German'], ru: ['俄语', 'Russian'], es: ['西班牙语', 'Spanish'], pt: ['葡萄牙语', 'Portuguese'], it: ['意大利语', 'Italian'], vi: ['越南语', 'Vietnamese'], th: ['泰语', 'Thai'], id: ['印尼语', 'Indonesian'], ms: ['马来语', 'Malay'], ar: ['阿拉伯语', 'Arabic'], hi: ['印地语', 'Hindi'], ug: ['维吾尔语', 'Uyghur'], bo: ['藏语', 'Tibetan'], ur: ['乌尔都语', 'Urdu'], el: ['希腊语', 'Greek'], nl: ['荷兰语', 'Dutch'], fa: ['波斯语', 'Persian'], pl: ['波兰语', 'Polish'] }
export const USE_CHIPS = () => [L('旁白', 'Narration'), L('新闻', 'News'), L('广告', 'Ads'), L('客服', 'Support'), L('角色', 'Character'), L('童声', 'Child')]
export const voiceMeta = (voice) => [voice.gender === 'male' ? L('男', 'M') : voice.gender === 'female' ? L('女', 'F') : voice.gender === 'child' ? L('童', 'Kid') : '', voice.dialect, voice.scene, voice.style].filter(Boolean).join(' · ')

// —— 声音来源：有哪几家、各家是什么，由插件的注册表决定（lib/engine/registry.js），这里不写死 ——
export const pname = (p) => (p ? L(p.name, p.nameEn ?? p.name) : '')
export const KIND = {
  'cloud-paid': () => ({ text: L('云端收费', 'Cloud · paid'), short: L('扣你的额度', 'uses your quota'), color: T.secondary }),
  'cloud-free': () => ({ text: L('云端免费', 'Cloud · free'), short: L('免费 · 联网', 'free · online'), color: T.ok }),
  local: () => ({ text: L('本机', 'On this computer'), short: L('免费 · 本机', 'free · local'), color: T.ok }),
}
export const kindOf = (p) => (KIND[p?.kind] ?? KIND['cloud-free'])()

/** 来源分两组：免费的（本机、云端免费）在前，收费的（扣用户自己账号的额度）在后 */
export const GROUPS = [
  { id: 'free', title: () => L('免费', 'Free'), note: () => L('不花钱', 'no cost'), test: (p) => p.cost !== 'paid' },
  { id: 'paid', title: () => L('收费', 'Paid'), note: () => L('扣你自己账号的额度', 'uses your own account quota'), test: (p) => p.cost === 'paid' },
]

/** 来源的小标签：分组已经说了花不花钱，这里说它的特点 */
export const tagsOf = (p) => [
  p.network === false ? L('本机', 'local') : L('联网', 'online'),
  p.costNote ? L(p.costNote, 'limited-time free') : '',
  p.setup?.type === 'ambient' ? L('免配置', 'no setup') : '',
  p.capabilities?.readings ? L('能查读音', 'reports pronunciation') : '',
  p.capabilities?.cloneDelivery ? L('克隆 · AI 配音导演', 'cloning · AI Voice Director') : p.capabilities?.clone ? L('能克隆', 'can clone') : '',
].filter(Boolean).join(' · ')

// 来源勾选变了：音色库要跟着刷新
export const sourceListeners = new Set()

export const ago = (iso) => {
  if (!iso) return ''
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000))
  return s < 60 ? L('刚刚', 'just now') : s < 3600 ? L(`${Math.round(s / 60)} 分钟前`, `${Math.round(s / 60)} min ago`) : s < 86400 ? L(`${Math.round(s / 3600)} 小时前`, `${Math.round(s / 3600)} h ago`) : L(`${Math.round(s / 86400)} 天前`, `${Math.round(s / 86400)} d ago`)
}

export function setLocaleService(svc) {
  localeSvc = svc
}
