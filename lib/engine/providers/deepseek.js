// lib/engine/providers/deepseek.js — 云端收费：DeepSeek 语音
//
// 默认用 DSH 登录的 DeepSeek 账号（DSH 凭据库里的 DEEPSEEK_API_KEY）；也可以自己填一个 API Key，填了优先用它。
// 按字数从账号余额扣。只有两个音色：stella 女声、tide 男声；不能调语速。返回的是一边合成一边发的 wav，头里长度是占位的。

import { ambientCached, clearCreds, credsCached, loadCreds, resolveAmbient, saveCreds, tail } from '../../credstore.js'
import { SpeakError, countChars } from '../../speak.js'
import { decodeWav, messageOf, postJson } from './http.js'
import { byIdOrName } from './util.js'

const REF = 'DEEPSEEK_API_KEY'
export const DEEPSEEK_URL = 'https://api.deepseek.com/v1/tools/tts'

export const DEEPSEEK_VOICES = [
  { id: 'stella', name: 'Stella', gender: 'female', lang: 'zh', style: 'DeepSeek 女声' },
  { id: 'tide', name: 'Tide', gender: 'male', lang: 'zh', style: 'DeepSeek 男声' },
]

const ID = 'deepseek'
const FIELDS = ['apiKey']
export const DEEPSEEK_LINKS = [
  { label: '去 DeepSeek 开放平台拿 API Key', url: 'https://platform.deepseek.com/api_keys' },
  { label: '充值', url: 'https://platform.deepseek.com/top_up' },
  { label: '用量和余额', url: 'https://platform.deepseek.com/usage' },
]

/** 用哪个 Key：自己填的 > DSH 登录的 */
async function keyOf(env) {
  const own = credsCached(ID, env)?.apiKey ?? (await loadCreds(ID, FIELDS, env))?.apiKey
  if (own) return own
  const key = ambientCached(REF)?.value ?? await resolveAmbient(REF, env)
  if (!key) throw new SpeakError({ kind: 'credentials', summary: '还没有 DeepSeek 账号', hint: '在 DSH 里用 DeepSeek 账号登录，或者到「声音工作台 → 设置 → 本机与在线服务」的 DeepSeek 语音里填一个 API Key（platform.deepseek.com/api_keys）' })
  return key
}

/** 查余额：能查到就说明 Key 能用，不花钱 */
export async function deepseekBalance(apiKey, { fetchImpl = fetch } = {}) {
  const res = await fetchImpl('https://api.deepseek.com/user/balance', { headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' }, signal: AbortSignal.timeout(15000) })
  if (res.status === 401 || res.status === 403) throw new SpeakError({ kind: 'credentials', summary: `DeepSeek 不认这个 Key（HTTP ${res.status}）`, hint: '到 platform.deepseek.com/api_keys 看看 Key 对不对' })
  if (!res.ok) throw new SpeakError({ kind: 'engine', summary: `查不了 DeepSeek 余额（HTTP ${res.status}）`, hint: '稍后再试' })
  const data = await res.json().catch(() => ({}))
  const info = data.balance_infos?.[0]
  return { available: data.is_available !== false, balance: info ? `${info.total_balance} ${info.currency === 'CNY' ? '元' : info.currency}` : null }
}

export async function deepseekSpeak({ apiKey, text, voice, signal }, { fetchImpl } = {}) {
  const res = await postJson(DEEPSEEK_URL, { text, voice_id: voice || 'stella', format: 'wav' }, { headers: { authorization: `Bearer ${apiKey}` }, signal, fetchImpl })
  if (res.status === 401 || res.status === 403) throw new SpeakError({ kind: 'credentials', summary: `DeepSeek 不认这个账号（HTTP ${res.status}）`, hint: '在 DSH 里重新登录 DeepSeek，或者检查填的 API Key；也看看账号还有没有余额（platform.deepseek.com/usage）' })
  if (res.status === 402) throw new SpeakError({ kind: 'quota', summary: 'DeepSeek 账号余额不足', hint: '到 DeepSeek 开放平台充值，或者换个来源' })
  if (res.status === 429) throw new SpeakError({ kind: 'quota', summary: 'DeepSeek 语音限流了', hint: '等一会儿再试' })
  if (res.status < 200 || res.status >= 300) throw new SpeakError({ kind: 'engine', summary: `DeepSeek 语音出错（HTTP ${res.status}）：${messageOf(res.body)}`, hint: '稍后再试，或者换个来源' })
  const decoded = decodeWav(res.body)
  if (!decoded?.pcm.length) throw new SpeakError({ kind: 'engine', summary: `DeepSeek 语音返回的不是音频（${res.type || '没有类型'}）`, hint: '再试一次；一直这样可能是接口变了' })
  return decoded
}

export default {
  id: 'deepseek',
  name: 'DeepSeek 语音',
  nameEn: 'DeepSeek TTS',
  kind: 'cloud-paid',
  note: '用 DSH 登录的 DeepSeek 账号，不用另填 Key；按字数从账号余额扣；只有两个音色，不能调语速',
  capabilities: {},
  setup: {
    type: 'credentials',
    optional: true, // 不填也行：用 DSH 登录的账号
    fields: [{ key: 'apiKey', label: 'API Key（可以不填：不填就用 DSH 登录的 DeepSeek 账号）', secret: true }],
    async load(env = process.env) {
      await resolveAmbient(REF, env)
      return loadCreds(ID, FIELDS, env)
    },
    async save(values, env = process.env) {
      const apiKey = String(values.apiKey ?? '').trim()
      if (!apiKey || /\s/.test(apiKey) || apiKey.length < 16) throw new SpeakError({ kind: 'param', summary: 'API Key 看起来不对', hint: '复制 platform.deepseek.com/api_keys 里完整的那一串（sk- 开头），不要带空格' })
      await saveCreds(ID, { apiKey }, env)
      return {}
    },
    async check(env = process.env, deps = {}) {
      const step = (ok, detail, fix) => ({ ok, steps: [{ id: 'credentials', title: 'DeepSeek 账号', ok, detail, ...(fix ? { fix } : {}) }] })
      let key
      try {
        key = await keyOf(env)
      } catch (error) {
        return step(false, error.message, error.hint)
      }
      try {
        const b = await deepseekBalance(key, deps)
        return step(b.available, `${credsCached(ID, env)?.apiKey ? `自己填的 Key（尾号 ${tail(key)}）` : 'DSH 登录的账号'}能用${b.balance ? `，余额 ${b.balance}` : ''}`, b.available ? undefined : '余额不足，到 platform.deepseek.com/top_up 充值')
      } catch (error) {
        return step(false, error.message, error.hint)
      }
    },
    clear: (env = process.env) => clearCreds(ID, env),
    state(env = process.env) {
      const own = credsCached(ID, env)
      const ambient = ambientCached(REF)
      return {
        configured: Boolean(own?.apiKey || ambient),
        summary: own?.apiKey ? `用自己填的 Key（尾号 ${tail(own.apiKey)}）` : ambient ? '用 DSH 登录的 DeepSeek 账号' : '还没登录，DeepSeek 语音用不了',
        detail: own?.apiKey ? `用自己填的 API Key（尾号 ${tail(own.apiKey)}）。清除后改用 DSH 登录的账号。` : ambient ? '用 DSH 登录的 DeepSeek 账号，按字数从这个账号的余额扣。想用别的账号，在下面填一个 API Key。' : '',
        help: '两种用法任选一种：在 DSH 里用 DeepSeek 账号登录（不用填）；或者到 DeepSeek 开放平台登录，新建一个 API Key 粘贴到这里。按字数从余额扣，先看看余额够不够。',
        links: DEEPSEEK_LINKS,
        canClear: Boolean(own?.apiKey) && own.source !== 'env',
      }
    },
  },
  status(env = process.env) {
    if (credsCached(ID, env)?.apiKey) return { ready: true, where: 'own-key' }
    const found = ambientCached(REF)
    return found ? { ready: true, where: found.source } : { ready: false, reason: '还没有 DeepSeek 账号', fix: '在 DSH 里用 DeepSeek 账号登录，或者在「声音工作台 → 设置 → 本机与在线服务 → DeepSeek 语音」填一个 API Key' }
  },
  voices: () => DEEPSEEK_VOICES,
  findVoice: (text) => byIdOrName(DEEPSEEK_VOICES, text),
  async synthesize({ text, voice, speed = 1, signal }, deps = {}) {
    const { pcm, sampleRate } = await deepseekSpeak({ apiKey: await keyOf(deps.env ?? process.env), text, voice, signal }, deps)
    return { pcm, sampleRate, charged: countChars(text), warnings: Math.abs(speed - 1) > 0.01 ? ['DeepSeek 语音不能调语速，用的是正常语速'] : [] }
  },
}
