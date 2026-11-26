// lib/engine/providers/deepseek.js — 云端收费：DeepSeek 语音
//
// 免配置：用 DSH 登录的 DeepSeek 账号（DSH 凭据库里的 DEEPSEEK_API_KEY），不用另填 Key；按字数从账号余额扣。
// 只有两个音色：stella 女声、tide 男声；不能调语速。返回的是一边合成一边发的 wav，头里长度是占位的。
// 接口细节参考了 any-audio（MIT）。

import { ambientCached, resolveAmbient } from '../../credstore.js'
import { SpeakError, countChars } from '../../speak.js'
import { decodeWav, messageOf, postJson } from './http.js'
import { byIdOrName } from './util.js'

const REF = 'DEEPSEEK_API_KEY'
export const DEEPSEEK_URL = 'https://api.deepseek.com/v1/tools/tts'

export const DEEPSEEK_VOICES = [
  { id: 'stella', name: 'Stella', gender: 'female', lang: 'zh', style: 'DeepSeek 女声' },
  { id: 'tide', name: 'Tide', gender: 'male', lang: 'zh', style: 'DeepSeek 男声' },
]

async function keyOf(env) {
  const key = ambientCached(REF)?.value ?? await resolveAmbient(REF, env)
  if (!key) throw new SpeakError({ kind: 'credentials', summary: '没找到 DSH 登录的 DeepSeek 账号', hint: '在 DSH 里用 DeepSeek 账号登录后就能用，不用另填 Key' })
  return key
}

export async function deepseekSpeak({ apiKey, text, voice, signal }, { fetchImpl } = {}) {
  const res = await postJson(DEEPSEEK_URL, { text, voice_id: voice || 'stella', format: 'wav' }, { headers: { authorization: `Bearer ${apiKey}` }, signal, fetchImpl })
  if (res.status === 401 || res.status === 403) throw new SpeakError({ kind: 'credentials', summary: `DeepSeek 不认这个账号（HTTP ${res.status}）`, hint: '在 DSH 里重新登录 DeepSeek，或者看看账号还有没有余额' })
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
    type: 'ambient', // 不用填：用 DSH 自己的登录
    load: (env = process.env) => resolveAmbient(REF, env),
  },
  status() {
    const found = ambientCached(REF)
    return found ? { ready: true, where: found.source } : { ready: false, reason: '没找到 DSH 登录的 DeepSeek 账号', fix: '在 DSH 里用 DeepSeek 账号登录' }
  },
  voices: () => DEEPSEEK_VOICES,
  findVoice: (text) => byIdOrName(DEEPSEEK_VOICES, text),
  async synthesize({ text, voice, speed = 1, signal }, deps = {}) {
    const { pcm, sampleRate } = await deepseekSpeak({ apiKey: await keyOf(deps.env ?? process.env), text, voice, signal }, deps)
    return { pcm, sampleRate, charged: countChars(text), warnings: Math.abs(speed - 1) > 0.01 ? ['DeepSeek 语音不能调语速，用的是正常语速'] : [] }
  },
}
