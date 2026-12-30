// lib/engine/providers/openai-speech.js — 通用来源：任何 OpenAI 兼容的语音接口
//
// POST {地址}/audio/speech，{ model, input, voice, response_format, speed }，Bearer key，返回音频本身。
// 硅基流动、OpenAI、本机的 Kokoro 都是这个格式，用户也可以自己加任何一家（lib/sources.js 管保存）。
// 一个来源 = 一条定义：
//   { id, name, kind, tier, baseUrl, model, voices: [{ id, apiVoice?, name, gender, lang, style }],
//     noKey（本机服务不要 key）, keyUrl, docsUrl, pricing, preset（来自目录里哪一条）}

import { clearCreds, credsCached, loadCreds, saveCreds, tail } from '../../credstore.js'
import { SpeakError, countChars } from '../../speak.js'
import { decodeWav, messageOf, postJson } from './http.js'
import { byIdOrName } from './util.js'
import { recordResult } from '../stats.js'

const FIELDS = ['apiKey']
const credId = (id) => `source-${id}`

/** 一条定义 → 注册表要的来源 */
export function makeOpenAiSpeechProvider(def) {
  const id = def.id
  const voices = () => def.voices ?? []
  const keyOf = async (env) => {
    if (def.noKey) return credsCached(credId(id), env)?.apiKey ?? (await loadCreds(credId(id), FIELDS, env))?.apiKey ?? ''
    const creds = credsCached(credId(id), env) ?? await loadCreds(credId(id), FIELDS, env)
    if (!creds?.apiKey) throw new SpeakError({ kind: 'credentials', summary: `还没有填${def.name}的 API Key`, hint: `到「声音工作台 → 设置 → 本机与在线服务」的「${def.name}凭据」填写${def.keyUrl ? `；Key 在 ${def.keyUrl}` : ''}` })
    return creds.apiKey
  }

  /** 合成一段：要 wav，好拼接；对方只给 mp3 也收下 */
  async function speak({ text, voice, speed = 1, signal }, deps = {}) {
    const apiKey = await keyOf(deps.env ?? process.env)
    const target = voices().find((v) => v.id === voice)
    const res = await postJson(`${def.baseUrl.replace(/\/+$/, '')}/audio/speech`, {
      model: def.model,
      input: text,
      voice: target?.apiVoice ?? voice,
      response_format: 'wav',
      speed,
    }, { headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {}, signal, fetchImpl: deps.fetchImpl })
    if (res.status === 401 || res.status === 403) throw new SpeakError({ kind: 'credentials', summary: `${def.name}不认这个 API Key（HTTP ${res.status}）`, hint: def.keyUrl ? `到 ${def.keyUrl} 看看 Key 对不对、账号有没有余额` : '检查 Key' })
    if (res.status === 402) throw new SpeakError({ kind: 'quota', summary: `${def.name}的账号余额不足`, hint: '充值，或者换个来源' })
    if (res.status === 429) throw new SpeakError({ kind: 'quota', summary: `${def.name}限流了`, hint: '等一会儿再试' })
    if (res.status === 404) throw new SpeakError({ kind: 'engine', summary: `${def.name}没有语音合成接口（${def.baseUrl}/audio/speech 是 404）`, hint: '检查地址：一般以 /v1 结尾' })
    if (res.status < 200 || res.status >= 300) {
      const detail = String(messageOf(res.body))
      const safe = apiKey ? detail.replaceAll(apiKey, '[已隐藏]') : detail
      throw new SpeakError({ kind: 'engine', summary: `${def.name}出错（HTTP ${res.status}）：${safe.slice(0, 200)}`, hint: '看看模型名和音色名对不对' })
    }
    const decoded = decodeWav(res.body)
    if (decoded?.pcm.length) return decoded
    if (res.body.length > 100 && (res.type.includes('mpeg') || res.body.toString('ascii', 0, 3) === 'ID3' || res.body[0] === 0xff)) return { mp3: res.body }
    throw new SpeakError({ kind: 'engine', summary: `${def.name}返回的不是音频（${res.type || '没有类型'}）`, hint: '检查地址和模型' })
  }

  const ready = (env) => def.noKey || Boolean(credsCached(credId(id), env)?.apiKey)

  return {
    id,
    name: def.name,
    nameEn: def.nameEn ?? def.name,
    kind: def.kind,
    note: def.pricing ?? (def.kind === 'local' ? '在这台电脑上运行' : 'OpenAI 兼容的语音接口'),
    ...(def.tier === 'limited' ? { costNote: '限时免费' } : {}),
    custom: true, // 用户自己加的：设置页能移除
    definition: def,
    capabilities: { speed: true },
    setup: def.noKey ? { type: 'external' } : {
      type: 'credentials',
      fields: [{ key: 'apiKey', label: 'API Key', secret: true }],
      load: (env = process.env) => loadCreds(credId(id), FIELDS, env),
      async save(values, env = process.env) {
        const apiKey = String(values.apiKey ?? '').trim()
        if (!/^[!-~]+$/.test(apiKey)) throw new SpeakError({ kind: 'param', summary: 'API Key 看起来不对', hint: '复制完整的那一串，不要带空格' })
        await saveCreds(credId(id), { apiKey }, env)
        return {}
      },
      /** 真合成两个字：能出声才算能用 */
      async check(env = process.env, deps = {}) {
        const step = (ok, detail, fix) => ({ ok, steps: [{ id: 'credentials', title: `${def.name}`, ok, detail, ...(fix ? { fix } : {}) }] })
        const started = Date.now()
        try {
          const first = voices()[0]?.id
          await speak({ text: '你好', voice: first }, { ...deps, env })
          recordResult(id, { ok: true, ms: Date.now() - started })
          return step(true, `能用${credsCached(credId(id), env)?.apiKey ? `（Key 尾号 ${tail(credsCached(credId(id), env).apiKey)}）` : ''}`)
        } catch (error) {
          recordResult(id, { ok: false, error })
          return step(false, error.message, error.hint)
        }
      },
      clear: (env = process.env) => clearCreds(credId(id), env),
      state(env = process.env) {
        const creds = credsCached(credId(id), env)
        return {
          configured: Boolean(creds?.apiKey),
          summary: creds?.apiKey ? `已配置（尾号 ${tail(creds.apiKey)}）` : `还没填，${def.name}用不了`,
          detail: creds?.apiKey ? `已配置（API Key 尾号 ${tail(creds.apiKey)}）。地址 ${def.baseUrl}，模型 ${def.model}。` : '',
          help: `${def.pricing ? `${def.pricing}。` : ''}点下面的链接拿 API Key，复制过来粘贴到这里。密钥只保存在本机。`,
          ...(def.keyUrl || def.docsUrl ? { links: [...(def.keyUrl ? [{ label: `去${def.name}拿 API Key`, url: def.keyUrl }] : []), ...(def.docsUrl ? [{ label: '说明文档', url: def.docsUrl }] : [])] } : {}),
          canClear: Boolean(creds?.apiKey) && creds.source !== 'env',
        }
      },
    },
    status(env = process.env) {
      if (!voices().length) return { ready: false, reason: `${def.name}还没有音色`, fix: '在设置页移除后重新添加，或者手动填音色名' }
      return ready(env) ? { ready: true } : { ready: false, reason: `还没有填${def.name}的 API Key`, fix: '到「声音工作台 → 设置 → 本机与在线服务」填写' }
    },
    voices,
    findVoice: (text) => byIdOrName(voices(), text) ?? byIdOrName(voices().map((v) => ({ ...v, id: v.apiVoice ?? v.id })), text),
    async synthesize({ text, voice, speed = 1, signal }, deps = {}) {
      const out = await speak({ text, voice, speed, signal }, deps)
      return { ...out, ...(def.kind === 'cloud-paid' ? { charged: countChars(text) } : {}) }
    },
  }
}

/** 本机服务（Kokoro 这类）自己报音色：GET {地址}/audio/voices。认得 { voices: [{ id }] }、{ voices: ['x'] }、['x'] 三种 */
export async function fetchVoices(baseUrl, { fetchImpl = fetch, timeoutMs = 1500, apiKey } = {}) {
  const res = await fetchImpl(`${baseUrl.replace(/\/+$/, '')}/audio/voices`, { redirect: 'error', signal: AbortSignal.timeout(timeoutMs), headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {} })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  const list = Array.isArray(data) ? data : Array.isArray(data?.voices) ? data.voices : []
  return list.map((v) => (typeof v === 'string' ? v : v?.id ?? v?.name)).filter((v) => typeof v === 'string' && v && (!apiKey || !v.includes(apiKey))).slice(0, 300)
}

/** Kokoro 的音色编号：第一个字母是语种（z 中文、a 美式英语、b 英式……），第二个是性别（f 女、m 男） */
export function describeVoiceId(voiceId) {
  const m = /^([a-z])([fm])_(.+)$/.exec(voiceId)
  const LANG = { z: 'zh', a: 'en', b: 'en', j: 'ja', e: 'es', f: 'fr', h: 'hi', i: 'it', p: 'pt' }
  if (!m) return { id: voiceId, name: voiceId, gender: 'unknown', lang: 'unknown' }
  return { id: voiceId, name: m[3], gender: m[2] === 'f' ? 'female' : 'male', lang: LANG[m[1]] ?? 'unknown' }
}
