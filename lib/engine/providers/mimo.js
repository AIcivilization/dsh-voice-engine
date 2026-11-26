// lib/engine/providers/mimo.js — 云端：小米 MiMo 语音（MiMo-V2.5-TTS）
//
// 现在官方限时免费，要小米 MiMo 开放平台的普通 API Key（不是 Token Plan）。接口照 OpenAI 的 chat/completions：
// 要念的字放在 assistant 消息里，返回 choices[0].message.audio.data（base64 的 wav）。
// 接口细节参考了 any-audio（MIT）。

import { clearCreds, credsCached, loadCreds, saveCreds, tail } from '../../credstore.js'
import { SpeakError } from '../../speak.js'
import { decodeWav, messageOf, postJson } from './http.js'
import { byIdOrName } from './util.js'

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

async function keyOf(env) {
  const creds = credsCached(ID, env) ?? await loadCreds(ID, FIELDS, env)
  if (!creds?.apiKey) throw new SpeakError({ kind: 'credentials', summary: '还没有填小米 MiMo 的 API Key', hint: '到「设置 → 声音引擎」的「小米 MiMo凭据」填写；Key 在 https://platform.xiaomimimo.com/console/api-keys 新建' })
  return creds.apiKey
}

/** 合成一段，返回 16 位 PCM */
export async function mimoSpeak({ apiKey, text, voice, signal }, { fetchImpl } = {}) {
  const res = await postJson(MIMO_URL, {
    model: 'mimo-v2.5-tts',
    messages: [{ role: 'assistant', content: text }],
    audio: { format: 'wav', voice: voice || 'mimo_default' },
    stream: false,
  }, { headers: { 'api-key': apiKey }, signal, fetchImpl })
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
  capabilities: {},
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
    return credsCached(ID, env)?.apiKey ? { ready: true } : { ready: false, reason: '还没有填小米 MiMo 的 API Key', fix: '到「设置 → 声音引擎」填写' }
  },
  voices: () => MIMO_VOICES,
  findVoice: (text) => byIdOrName(MIMO_VOICES, text),
  async synthesize({ text, voice, speed = 1, signal }, deps = {}) {
    const { pcm, sampleRate } = await mimoSpeak({ apiKey: await keyOf(deps.env ?? process.env), text, voice, signal }, deps)
    return { pcm, sampleRate, warnings: Math.abs(speed - 1) > 0.01 ? ['小米 MiMo 不能调语速，用的是正常语速'] : [] }
  },
}
