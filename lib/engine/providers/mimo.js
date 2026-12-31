// lib/engine/providers/mimo.js — 云端：小米 MiMo 语音（MiMo-V2.5-TTS）
//
// 现在官方限时免费，要小米 MiMo 开放平台的普通 API Key（不是 Token Plan）。接口照 OpenAI 的 chat/completions：
// 要念的字放在 assistant 消息里，返回 choices[0].message.audio.data（base64 的 wav）。
// 克隆：模型 mimo-v2.5-tts-voiceclone，不用训练；每次把「克隆声音」的录音（wav，base64 的 data URI，不超过 10 MB）
// 放在 audio.voice 里一起发过去，不要录音的原话。官方说中英文能跨语言克隆。编号 mimo:clone-<编号>。

import { readFile } from 'node:fs/promises'
import { CLONE_PREFIX, ensureCleanRef, getProfile, listProfiles, refFile } from '../../clone.js'
import { clearCreds, credsCached, loadCreds, saveCreds, tail } from '../../credstore.js'
import { SpeakError } from '../../speak.js'
import { decodeWav, messageOf, postJson } from './http.js'
import { byIdOrName } from './util.js'

export { getMimoBalance } from '../../mimo-balance.js'

const ID = 'mimo'
const FIELDS = ['apiKey']
export const MIMO_URL = 'https://api.xiaomimimo.com/v1/chat/completions'

/** 官方自带的音色。mimo_default 由服务端决定，各地可能不同 */
export const MIMO_VOICES = [
  { id: 'mimo_default', name: 'MiMo 默认', gender: 'unknown', lang: 'zh', style: '服务端决定' },
  { id: '冰糖', name: '冰糖', gender: 'unknown', lang: 'zh' },
  { id: '茉莉', name: '茉莉', gender: 'unknown', lang: 'zh' },
  { id: '苏打', name: '苏打', gender: 'unknown', lang: 'zh' },
  { id: '白桦', name: '白桦', gender: 'unknown', lang: 'zh' },
  { id: 'Mia', name: 'Mia', gender: 'female', lang: 'en' },
  { id: 'Chloe', name: 'Chloe', gender: 'female', lang: 'en' },
  { id: 'Milo', name: 'Milo', gender: 'male', lang: 'en' },
  { id: 'Dean', name: 'Dean', gender: 'male', lang: 'en' },
]

const cloneVoices = () => listProfiles().map((p) => ({ id: `${CLONE_PREFIX}${p.id}`, name: p.name, gender: p.gender, lang: 'zh', style: '克隆声音', clone: true }))
const allVoices = () => [...MIMO_VOICES, ...cloneVoices()]

async function keyOf(env) {
  const creds = credsCached(ID, env) ?? await loadCreds(ID, FIELDS, env)
  if (!creds?.apiKey) throw new SpeakError({ kind: 'credentials', summary: '还没有填小米 MiMo 的 API Key', hint: '到「声音工作台 → 设置 → 本机与在线服务」的「小米 MiMo凭据」填写；Key 在 https://platform.xiaomimimo.com/console/api-keys 新建' })
  return creds.apiKey
}

export const CLONE_MODEL = 'mimo-v2.5-tts-voiceclone'
const MAX_REF_BYTES = 7 * 1024 * 1024 // base64 后不超过 10 MB

/** 合成一段，返回 16 位 PCM。refWav 给了就用克隆模型，用这段录音的声音读 */
export async function mimoSpeak({ apiKey, text, voice, refWav, instruct, signal }, { fetchImpl } = {}) {
  const res = await postJson(MIMO_URL, refWav ? {
    model: CLONE_MODEL,
    messages: [{ role: 'user', content: instruct || '' }, { role: 'assistant', content: text }],
    audio: { format: 'wav', voice: `data:audio/wav;base64,${refWav.toString('base64')}` },
    stream: false,
  } : {
    model: 'mimo-v2.5-tts',
    messages: [{ role: 'assistant', content: text }],
    audio: { format: 'wav', voice: voice || 'mimo_default' },
    stream: false,
  }, { headers: { 'api-key': apiKey }, signal, fetchImpl })
  if (refWav && (res.status === 404 || (res.status === 400 && /model/i.test(messageOf(res.body))))) throw new SpeakError({ kind: 'engine', summary: `小米 MiMo 的克隆模型现在用不了（${messageOf(res.body)}）`, hint: '官方可能换了模型名；先用本机 Ming 的克隆声音' })
  if (res.status === 401 || res.status === 403) throw new SpeakError({ kind: 'credentials', summary: `小米 MiMo 不认这个 API Key（HTTP ${res.status}）`, hint: '要用开放平台的普通 API Key，Token Plan 的 Key 不行' })
  if (res.status === 429) throw new SpeakError({ kind: 'quota', summary: '小米 MiMo 限流了', hint: '等一会儿再试' })
  if (res.status < 200 || res.status >= 300) throw new SpeakError({ kind: 'engine', summary: `小米 MiMo 出错（HTTP ${res.status}）：${messageOf(res.body)}`, hint: '音色名要用 MiMo 自己的；一直不行就换个来源' })
  let data
  try {
    data = JSON.parse(res.body.toString('utf8'))?.choices?.[0]?.message?.audio?.data
  } catch {
    data = null
  }
  const decoded = typeof data === 'string' ? decodeWav(Buffer.from(data, 'base64')) : null
  if (!decoded?.pcm.length) throw new SpeakError({ kind: 'engine', summary: '小米 MiMo 没有返回音频', hint: '再试一次' })
  return decoded
}

export default {
  id: ID,
  name: '小米 MiMo',
  nameEn: 'Xiaomi MiMo',
  kind: 'cloud-free',
  // 官方按量计费价格页（2026-11-18 更新）：TTS 系列「Free for a limited time」，没写到什么时候
  note: '小米 MiMo-V2.5-TTS，官方标的是限时免费，没说到什么时候；要小米 MiMo 开放平台的普通 API Key',
  costNote: '限时免费',
  capabilities: { clone: true, cloneDelivery: true },
  /** 克隆不用训练：录音就是参考，每次合成带上 */
  clone: {
    code: (profile) => `${ID}:${CLONE_PREFIX}${profile.id}`,
  },
  /** 录音清理过（或重录）以后，之前合成的缓存作废 */
  cacheTag: (voice) => {
    if (!String(voice).startsWith(CLONE_PREFIX)) return ''
    const p = getProfile(voice.slice(CLONE_PREFIX.length))
    return p ? `clean${p.cleaned ?? 0}` : ''
  },
  setup: {
    type: 'credentials',
    fields: [{ key: 'apiKey', label: 'API Key', secret: true }],
    load: (env = process.env) => loadCreds(ID, FIELDS, env),
    async save(values, env = process.env) {
      const apiKey = String(values.apiKey ?? '').trim()
      if (!apiKey || /\s/.test(apiKey)) throw new SpeakError({ kind: 'param', summary: 'API Key 看起来不对', hint: '复制小米 MiMo 开放平台上完整的那一串' })
      await saveCreds(ID, { apiKey }, env)
      return {}
    },
    /** 真合成两个字：MiMo 现在免费 */
    async check(env = process.env, deps = {}) {
      const creds = credsCached(ID, env) ?? await loadCreds(ID, FIELDS, env)
      const step = (ok, detail, fix) => ({ ok, steps: [{ id: 'credentials', title: '小米 MiMo API Key', ok, detail, ...(fix ? { fix } : {}) }] })
      if (!creds?.apiKey) return step(false, '还没有填', '在小米 MiMo 开放平台申请普通 API Key')
      try {
        await mimoSpeak({ apiKey: creds.apiKey, text: '你好' }, deps)
        return step(true, `能用（尾号 ${tail(creds.apiKey)}）`)
      } catch (error) {
        return step(false, error.message, error.hint)
      }
    },
    clear: (env = process.env) => clearCreds(ID, env),
    state(env = process.env) {
      const creds = credsCached(ID, env)
      return {
        configured: Boolean(creds?.apiKey),
        summary: creds?.apiKey ? `已配置（尾号 ${tail(creds.apiKey)}）` : '还没填，小米 MiMo 用不了',
        detail: creds?.apiKey ? `已配置（API Key 尾号 ${tail(creds.apiKey)}）${creds.source === 'env' ? '，来自环境变量' : ''}。` : '',
        help: '点下面的链接，用小米账号登录，新建一个 API Key，复制过来粘贴到这里。完整的 Key 只显示一次，丢了只能删掉重建。要普通 API Key，不是 Token Plan 的 Key。语音合成官方标的是限时免费（价格页上收费的是聊天模型），密钥只保存在本机。',
        // 网址来自开放平台自己的页面代码（2026-11-26 查）：API Key 在 /console/api-keys
        links: [
          { label: '打开小米 MiMo 的 API Key 页面', url: 'https://platform.xiaomimimo.com/console/api-keys' },
          { label: '官方价格页（语音合成限时免费）', url: 'https://mimo.mi.com/docs/en-US/price/pay-as-you-go' },
        ],
        canClear: Boolean(creds?.apiKey) && creds.source !== 'env',
      }
    },
  },
  status(env = process.env) {
    return credsCached(ID, env)?.apiKey ? { ready: true } : { ready: false, reason: '还没有填小米 MiMo 的 API Key', fix: '到「声音工作台 → 设置 → 本机与在线服务」填写' }
  },
  voices: allVoices,
  findVoice: (text) => byIdOrName(allVoices(), text),
  async synthesize({ text, voice, speed = 1, instruct, signal }, deps = {}) {
    const env = deps.env ?? process.env
    const clone = String(voice ?? '').startsWith(CLONE_PREFIX)
    let refWav
    if (clone) {
      const id = voice.slice(CLONE_PREFIX.length)
      if (!getProfile(id)) throw new SpeakError({ kind: 'param', summary: `没有这个「克隆声音」：${id}`, hint: '用 voice_clone 的 list 看有哪些' })
      await ensureCleanRef(id, env)
      refWav = await readFile(refFile(id, env))
      if (refWav.length > MAX_REF_BYTES) throw new SpeakError({ kind: 'param', summary: '这段克隆录音太大，小米 MiMo 收不下', hint: '在「克隆声音」里重录一段短一点的（十几秒就够）' })
    }
    const { pcm, sampleRate } = await mimoSpeak({ apiKey: await keyOf(env), text, voice, refWav, instruct, signal }, deps)
    const warnings = Math.abs(speed - 1) > 0.01 ? ['小米 MiMo 不能调语速，用的是正常语速'] : []
    if (clone) warnings.push('这是克隆声音合成的：发布时要标明是 AI 合成')
    return { pcm, sampleRate, warnings }
  },
}
