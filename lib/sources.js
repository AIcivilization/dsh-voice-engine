// lib/sources.js — 用户加的声音来源：从目录（data/voice-sources.json）选一家，或者自己填任何 OpenAI 兼容的语音接口
//
// 定义存在 state.json 的 customSources 里，Key 存在 credentials/source-<编号>.json（权限 600）。
// 注册表（lib/engine/registry.js）每次取来源时把这些定义变成来源，所以加了马上能用，不用重启。
// 不会自动换来源：用户选定的音色一直用那一家，声音不会变。

import { readFileSync } from 'node:fs'
import { getState, paths, saveState, settingsCached, updateSettings } from './config.js'
import { clearCreds, saveCreds } from './credstore.js'
import { SpeakError } from './speak.js'
import { describeVoiceId, fetchVoices } from './engine/providers/openai-speech.js'

export const SOURCE_CATALOG = JSON.parse(readFileSync(new URL('../data/voice-sources.json', import.meta.url), 'utf8'))
const ID = /^[a-z][a-z0-9-]{1,30}$/
const RESERVED = new Set(['xfyun', 'edge', 'ming', 'moss', 'moss-pro', 'kokoro-onnx', 'voxcpm2', 'qwen3-tts', 'voicestudio', 'mimo', 'fish', 'deepseek', 'volc', 'clone', 'free', 'paid'])
const paramError = (summary, hint) => new SpeakError({ kind: 'param', summary, hint })

export const customDefs = () => getState().customSources ?? []
export const presetOf = (id) => SOURCE_CATALOG.entries.find((e) => e.id === id) ?? null

/** 编号不能和内置的、已加的重复：同一家加第二个账号就是 siliconflow-2 */
function uniqueId(base) {
  const clean = String(base ?? '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'source'
  const start = /^[a-z]/.test(clean) ? clean : `s-${clean}`
  const taken = new Set([...RESERVED, ...customDefs().map((d) => d.id)])
  if (!taken.has(start)) return start
  for (let n = 2; ; n += 1) if (!taken.has(`${start}-${n}`)) return `${start}-${n}`
}

const isLocalUrl = (url) => /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/i.test(url)

/**
 * 加一个来源。
 *   从目录：{ preset: 'siliconflow', apiKey }
 *   自己填：{ name, baseUrl, model, voices: '音色1, 音色2'（可以不填，会去问服务）, apiKey, free: true/false }
 * 本机的服务（Kokoro 这类）会去问它有哪些音色。
 */
export async function addSource(input, deps = {}) {
  const env = deps.env ?? process.env
  const preset = input.preset ? presetOf(input.preset) : null
  if (input.preset && !preset) throw paramError(`目录里没有这个来源：${input.preset}`, `可选：${SOURCE_CATALOG.entries.map((e) => e.id).join('、')}`)
  const baseUrl = String(input.baseUrl ?? preset?.baseUrl ?? '').trim().replace(/\/+$/, '')
  if (!/^https?:\/\/\S+$/i.test(baseUrl)) throw paramError('地址不对', '要以 http:// 或 https:// 开头，一般以 /v1 结尾，比如 https://api.example.com/v1')
  let url
  try { url = new URL(baseUrl) } catch { throw paramError('地址不对', '请检查服务地址和端口号') }
  if (url.username || url.password || /[?#]/.test(baseUrl)) throw paramError('地址中不能包含凭据、查询参数或片段', '请把密钥单独填入 API Key 栏')
  const name = String(input.name ?? preset?.name ?? '').trim().slice(0, 30)
  if (!name) throw paramError('要给这个来源起个名字', '比如「我的 TTS 服务」')
  const model = String(input.model ?? preset?.model ?? '').trim()
  if (!model) throw paramError('要填模型名', '看那家的说明文档，比如 tts-1')
  const apiKey = String(input.apiKey ?? '').trim()
  if (apiKey && !/^[!-~]+$/.test(apiKey)) throw paramError('API Key 看起来不对', '请复制完整密钥，不要带空格')
  const noKey = preset?.noKey ?? (isLocalUrl(baseUrl) && !apiKey)
  if (!noKey && !apiKey) throw paramError('要填 API Key', preset?.keyUrl ? `在 ${preset.keyUrl} 拿` : '在那家的控制台拿')

  let voices = preset?.voices?.length ? preset.voices : String(input.voices ?? '').split(/[,，\s]+/).filter(Boolean).map((v) => describeVoiceId(v))
  if (!voices.length) {
    // 没给音色：问服务自己有哪些（Kokoro 这类本机服务会答）
    try {
      voices = (await fetchVoices(baseUrl, { fetchImpl: deps.fetchImpl, apiKey })).map(describeVoiceId)
    } catch {
      voices = []
    }
  }
  if (!voices.length) throw paramError('不知道有哪些音色', '在「音色」里填几个音色名，用逗号隔开')

  const kind = preset?.kind ?? (isLocalUrl(baseUrl) ? 'local' : input.free ? 'cloud-free' : 'cloud-paid')
  const def = {
    id: uniqueId(input.id ?? preset?.id ?? name),
    name: customDefs().some((d) => d.name === name) ? `${name} ${customDefs().filter((d) => d.name.startsWith(name)).length + 1}` : name,
    nameEn: preset?.nameEn ?? name,
    kind,
    tier: preset?.tier ?? (kind === 'cloud-paid' ? 'paid' : 'free'),
    baseUrl,
    model,
    voices: voices.slice(0, 300),
    ...(noKey ? { noKey: true } : {}),
    ...(preset ? { preset: preset.id, pricing: preset.pricing, keyUrl: preset.keyUrl, docsUrl: preset.docsUrl, verifiedAt: preset.verifiedAt } : {}),
    addedAt: new Date().toISOString(),
  }
  if (apiKey) await saveCreds(`source-${def.id}`, { apiKey }, env)
  getState().customSources = [...customDefs(), def]
  await saveState(env)
  return def
}

/** 移除：定义、Key 都删；默认音色是它的就恢复自动选择 */
export async function removeSource(id, env = process.env) {
  const def = customDefs().find((d) => d.id === id)
  if (!def) throw paramError(`没有这个来源：${id}`, '只能移除自己加的来源')
  getState().customSources = customDefs().filter((d) => d.id !== id)
  await clearCreds(`source-${id}`, env)
  const wasDefault = String(settingsCached().defaultVcn ?? '').startsWith(`${id}:`)
  // 新增同名来源时不能继承旧账号对其他应用的授权。
  await updateSettings({ share: { [id]: false }, ...(wasDefault ? { defaultVcn: '' } : {}) }, env)
  return { removed: id, name: def.name }
}

/** 找这台电脑上开着的语音服务（目录里写了端口的），已经加过的不再列 */
export async function discoverLocal(deps = {}) {
  const found = []
  for (const entry of SOURCE_CATALOG.entries.filter((e) => e.local)) {
    if (customDefs().some((d) => d.baseUrl === entry.baseUrl)) continue
    try {
      const voices = await fetchVoices(entry.baseUrl, { fetchImpl: deps.fetchImpl, timeoutMs: 800 })
      found.push({ preset: entry.id, name: entry.name, baseUrl: entry.baseUrl, voices: voices.length })
    } catch {
      // 没开
    }
  }
  return found
}

export const _paths = paths
