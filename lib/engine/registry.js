// lib/engine/registry.js — 声音来源注册表
//
// 每家声音（讯飞、Edge、Ming，以后的火山、阿里、本机克隆模型……）是 providers/ 下的一个文件，
// 用同一种格式声明自己是什么、能做什么、怎么合成。插件的其他部分（AI 工具、音色库、设置页、
// 对外接口）都从这里读，不再写死某一家。加一家 = 在 providers/ 加一个文件，在下面 BUILTIN 里登记。
//
// 来源分三个方向（kind）：
//   cloud-paid  云端收费：音质好、能力多，扣用户自己的额度（讯飞）
//   cloud-free  云端免费：要联网，不花钱（Edge）
//   local       本机：不联网、不花钱，看电脑配置（Ming）
//
// 一个来源的声明（providers/*.js 的默认导出）：
//   id, name, nameEn, kind, note        编号（也是音色编号的前缀，如 edge:）、名字、方向、一句话说明
//   defaultOn                            用户没勾选过时用不用，默认 true
//   detect(env)                           可选的本机软件，只检查安装路径，发现后由用户单独接入
//   capabilities                         能做什么，见下面 CAPABILITIES
//   setup                                怎么准备好：{ type: 'credentials', fields } | { type: 'install' } | { type: 'external' } | { type: 'ambient' }（用 DSH 自己的登录，不用填）
//   status(env)                          { ready, reason?, fix?, where? }
//   voices()                             这家的音色：[{ id, name, gender, lang, dialect?, style? }]
//   findVoice(text, { prefixed })        按编号或名字找；找不到返回 null
//   code(voice)                          音色编号，默认「来源:id」
//   search?(filter)                      有自己的音色目录和筛选时实现（讯飞），否则用通用搜索
//   synthesize({ text, voice, speed, signal }, deps)
//                                        speed 是倍数，1 是正常。返回 { mp3 } 或 { pcm, sampleRate }，
//                                        可以再带 charged（扣了多少字）、cached、readings、warnings、durationMs
//   ownCache                             自己有缓存（讯飞），否则由引擎统一缓存
//   catchAll                             认不出的编号都交给它，让它自己报错（讯飞，兼容旧编号）
//   closedKind                           对外没开放时的错误类型，默认 paid-closed

import { getState, settingsCached, shareSetting, sourceSetting } from '../config.js'
import { makeOpenAiSpeechProvider } from './providers/openai-speech.js'
import { statsOf } from './stats.js'
import { SpeakError, countChars } from '../speak.js'
import edge from './providers/edge.js'
import ming from './providers/ming.js'
import kokoro from './providers/kokoro.js'
import voxcpm2 from './providers/voxcpm2.js'
import { macNative, windowsX64 } from './local-guide.js'
import qwen from './providers/qwen3-tts.js'
import moss from './providers/moss.js'
import mossPro from './providers/moss-pro.js'
import deepseek from './providers/deepseek.js'
import fish from './providers/fish.js'
import mimo from './providers/mimo.js'
import volc from './providers/volc.js'
import voicestudio from './providers/voicestudio.js'
import xfyun from './providers/xfyun.js'
import { getProfile } from '../clone.js'
import { createWindowsProvider, supportsSapi } from './windows.js'

export const KINDS = {
  'cloud-paid': { name: '云端收费', nameEn: 'Cloud, paid', cost: 'paid', network: true },
  'cloud-free': { name: '云端免费', nameEn: 'Cloud, free', cost: 'free', network: true },
  local: { name: '本机', nameEn: 'On this computer', cost: 'free', network: false },
}

/** 能力清单。没声明的按 false */
export const CAPABILITIES = {
  readings: '合成后返回实际读音，模型能查多音字',
  annotate: '支持 字[=拼音] 标注改读音',
  speed: '能调语速',
  speedSteps: '按档位调语速',
  design: '能从文字描述设计声音',
  emotion: '能控制情绪',
  samples: '有免费样音，不合成就能听',
  licensing: '音色要单独开通，有「未授权」状态',
  scan: '能一次试遍音色，找出能用的',
  timeline: '能给出逐字时间，用来做字幕',
  clone: '能克隆用户自己的声音',
  scopedDelivery: '在选定词语或位置使用模型原生演绎标记',
  cloneDelivery: '单人配音支持用自然语言逐句控制克隆声音的演绎风格',
  stream: '能边合成边播放，给实时对话用',
}

// 讯飞排第一：不带前缀的名字先在讯飞里找，和以前一样。免费的排在收费的前面：默认音色要换时先换免费的
// 用到时才取：几个来源和注册表互相引用，模块加载顺序不同时，这里还没初始化完
const BUILTIN = () => [xfyun, edge, ming, moss, kokoro, voxcpm2, voicestudio, mimo, deepseek, volc, mossPro, fish, ...(supportsSapi() ? [createWindowsProvider()] : []), ...(windowsX64 || macNative ? [qwen] : [])]
const registry = new Map()
const ensure = () => {
  if (!registry.size) for (const p of BUILTIN()) registry.set(p.id, p)
  return registry
}

/** 加一家。给测试和以后的外部来源用；编号重复会报错 */
export function registerProvider(provider) {
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(provider?.id ?? '')) throw new Error(`来源编号不对：${provider?.id}`)
  if (!Object.hasOwn(KINDS, provider.kind)) throw new Error(`来源 ${provider.id} 的 kind 只能是 ${Object.keys(KINDS).join('、')}`)
  if (getProvider(provider.id)) throw new Error(`已经有来源 ${provider.id}`)
  registry.set(provider.id, provider)
  const id = provider.id
  return () => registry.get(id) === provider && registry.delete(id)
}

// 用户加的来源（lib/sources.js）：定义存在 state 里，取的时候变成来源；定义没变就用上次的
let customCache = { key: '', list: [] }
function customProviders() {
  const defs = getState().customSources ?? []
  const key = JSON.stringify(defs)
  if (key !== customCache.key) customCache = { key, list: defs.filter((d) => !ensure().has(d.id)).map(makeOpenAiSpeechProvider) }
  return customCache.list
}

export const providers = () => [...ensure().values(), ...customProviders()]
export const providerIds = () => providers().map((p) => p.id)
export const getProvider = (id) => ensure().get(String(id ?? '')) ?? customProviders().find((p) => p.id === String(id ?? '')) ?? null
export const isPaid = (id) => KINDS[getProvider(id)?.kind]?.cost === 'paid'
export const chargeChars = (id, text) => getProvider(id)?.billableChars?.(text) ?? countChars(text)
export const hasCapability = (id, name) => Boolean(getProvider(id)?.capabilities?.[name])

// —— 用户的选择 ——

/** 用户勾没勾这个来源。没勾的哪里都不用：AI 工具、音色库、命令、对外接口 */
export function isOn(id, env = process.env) {
  const p = getProvider(id)
  if (!p) return false
  if (p.detect) return sourceSetting(id) === true && p.detect(env)
  return sourceSetting(id) ?? (p.onWhenInstalled ? p.status(env).ready : p.defaultOn !== false)
}
export const onIds = (env) => providerIds().filter((id) => isOn(id, env))

// 保留内部注册和旧作品的音色前缀。未接入的本机软件只在设置里提供接入选项。
export function listedProviders(env = process.env, { includeDetected = false } = {}) {
  return providers().filter((p) => !p.detect || (includeDetected ? p.detect(env) : isOn(p.id, env)))
}

/** 别的插件和产品能不能用：要勾选了；收费的还要用户另外允许，免得别的程序花用户的钱 */
export const isOpen = (id, env) => isOn(id, env) && (!isPaid(id) || shareSetting(id))
export const openIds = (env) => providerIds().filter((id) => isOpen(id, env))

const names = (ids) => ids.map((id) => getProvider(id).name).join('、')
const SETTINGS_PLACE = '「声音工作台 → 设置 → 本机与在线服务」'
const OUTLET_PLACE = '「声音工作台 → 设置 → 对外接口」'

/** 用户没勾选这个来源时拦下来，并告诉模型换哪家 */
export function assertOn(id, env) {
  if (isOn(id, env)) return
  const p = getProvider(id)
  if (p?.detect) {
    const found = p.detect(env)
    throw new SpeakError({
      kind: 'source-off',
      summary: found ? `尚未接入 ${p.name}` : '原来的本机声音来源已不可用',
      hint: found ? `请在${SETTINGS_PLACE}中选择「接入 ${p.name}」，或另选声音` : '请另选可用的声音',
    })
  }
  const name = p?.name ?? id
  const on = onIds(env)
  throw new SpeakError({
    kind: 'source-off',
    summary: `用户没有启用${name}`,
    hint: `${on.length ? `换已启用的来源：${names(on)}` : '现在一个来源都没启用'}；要用${name}，请用户到${SETTINGS_PLACE}勾选`,
  })
}

/** 别的插件和产品要用这个来源时的拒绝理由；能用返回 null */
export function closedReason(id, env) {
  if (isOpen(id, env)) return null
  const p = getProvider(id)
  if (p?.detect) return { kind: 'engine-closed', summary: '本机声音来源未接入', hint: '请另选已接入的声音' }
  if (!p) return { kind: 'engine-closed', summary: '来源已经下线', hint: '请重新启用来源插件或另选声音' }
  const open = openIds(env)
  const instead = open.length ? `；或者换已开放的：${names(open)}` : ''
  if (!isOn(id, env)) {
    return { kind: 'engine-closed', summary: `${p.name} 现在没有对外开放`, hint: `要用的话，到 DSH ${SETTINGS_PLACE}勾选 ${p.name}${instead}` }
  }
  return {
    kind: p.closedKind ?? 'paid-closed',
    summary: `${p.name}会扣用户的额度，现在没有对外开放`,
    hint: `要用的话，到 DSH ${OUTLET_PLACE}展开详细，打开「允许别的软件用${p.name}」${instead}`,
  }
}

// —— 音色 ——

export const codeOf = (p, voice) => (p.code ? p.code(voice) : `${p.id}:${voice.id}`)

/** 试听用的句子：跟着声音的语种走 */
export const trialTextFor = (lang) => (lang === 'en' ? 'Hello, this is my voice.' : lang === 'yue' ? '你好，呢个系我嘅声音。' : '你好，这是我的声音。')

const paramError = (summary, hint) => new SpeakError({ kind: 'param', summary, hint })

/** 「edge:xxx」这类带来源前缀的编号；前缀不是已注册的来源就返回 null */
export function splitCode(input) {
  const m = String(input ?? '').trim().match(/^([a-z][a-z0-9-]*):(.+)$/i)
  if (!m || !getProvider(m[1].toLowerCase())) return null
  return { provider: m[1].toLowerCase(), id: m[2].trim() }
}

/**
 * 编号或名字 → { engine, provider, id, name, voice }。engine 和 provider 一样，是来源编号（旧字段名留着兼容）。
 * 带前缀的只在那一家找；不带前缀的按注册顺序找名字；都找不到交给 catchAll 的来源（讯飞），让它自己报错。
 */
export function parseVoice(input) {
  const text = String(input ?? '').trim()
  const split = splitCode(text)
  // catchAll 只兼容旧的裸编号，不能把已下线来源的内容送给讯飞。
  if (!split && text.includes(':')) throw paramError('来源插件未登记或音色编号不完整', '请启用原来的声音来源，或用 voices 查询音色')
  const hit = (p, v) => ({ engine: p.id, provider: p.id, id: v.id, name: v.name, ...(v.raw ? { voice: v.raw } : {}) })
  if (split) {
    const p = getProvider(split.provider)
    const v = p.findVoice(split.id, { prefixed: true })
    if (v) return hit(p, v)
    throw paramError(`没有这个音色：${text}`, '用 voices 接口或 voice_voices 查可用的编号')
  }
  if (text) {
    for (const p of providers()) {
      const v = p.findVoice(text, { prefixed: false })
      if (v) return hit(p, v)
    }
  }
  const fallback = providers().find((p) => p.catchAll)
  if (!fallback) throw paramError(`没有这个音色：${text}`, '用 voices 接口或 voice_voices 查可用的编号')
  return { engine: fallback.id, provider: fallback.id, id: text, name: text }
}

/**
 * 按编号或名字在指定的几家里找，只认目录里真有的音色。
 * @returns {{ provider, voice: { id, name, raw? }, code: string } | null}
 */
export function findVoiceAnywhere(input, ids = providerIds()) {
  const text = String(input ?? '').trim()
  if (!text) return null
  const split = splitCode(text)
  const list = split ? [getProvider(split.provider)] : providers()
  for (const p of list) {
    if (!ids.includes(p.id)) continue
    const voice = p.findVoice(split ? split.id : text, { prefixed: Boolean(split && !p.catchAll) })
    if (voice) return { provider: p, voice, code: codeOf(p, voice) }
  }
  return null
}

/** 一家的一个音色 → 界面和接口用的统一格式 */
export function describeProviderVoice(p, v, status = p.status()) {
  return {
    code: codeOf(p, v),
    name: v.name,
    engine: p.id,
    provider: p.id,
    kind: p.kind,
    gender: v.gender,
    lang: v.lang,
    ...(p.languages ? { languages: p.languages } : {}),
    ...(v.dialect ? { dialect: v.dialect } : {}),
    ...(v.style ? { style: v.style } : {}),
    ...(v.clone ? { clone: true } : {}),
    ...(v.designed ? { designed: true } : {}),
    hasSample: false,
    free: !isPaid(p.id),
    status: status.ready ? 'ok' : 'unavailable',
    trialText: trialTextFor(v.lang),
  }
}

/** 没有自己目录的来源，用这个通用搜索 */
export function searchGeneric(p, { query, gender, lang } = {}, env = process.env) {
  const q = String(query ?? '').trim().toLowerCase()
  const status = p.status(env)
  const voices = p.voices(env)
    .filter((v) => (!gender || v.gender === gender) && (!lang || v.lang === lang || p.languages?.includes(lang)))
    .filter((v) => !q || [v.id, v.name, v.style, v.dialect, p.name].some((s) => String(s ?? '').toLowerCase().includes(q)))
    .map((v) => describeProviderVoice(p, v, status))
  return { total: voices.length, voices }
}

/** 查一家的音色。用户没勾选的返回空，并标 off */
export function searchProvider(id, filter = {}, env = process.env) {
  const p = getProvider(id)
  if (!p) throw paramError(`没有这个来源：${id}`, `可用的来源：${onIds(env).join('、')}`)
  if (!isOn(id, env)) return { total: 0, voices: [], off: true }
  return p.search ? p.search(filter, env) : searchGeneric(p, filter, env)
}

// —— 克隆 ——

/** 克隆出来的声音怎么称呼「谁克隆的」：本机的、云端的 */
const CLONE_ENGINE = { ming: { zh: 'Ming 本机克隆', en: 'Ming, on this computer' }, volc: { zh: '火山引擎云端克隆', en: 'Volcengine, cloud' }, mimo: { zh: '小米 MiMo 克隆', en: 'Xiaomi MiMo' } }

/**
 * 所有勾选了的来源里克隆出来的声音（同一段录音在不同的来源各有一个），标明是哪家克隆的、收不收费。
 * 界面单独列一栏「克隆声音」，各家自己那一栏就不再重复列
 */
export function clonedVoices(env = process.env) {
  const out = []
  for (const id of onIds(env)) {
    const p = getProvider(id)
    let voices = []
    try {
      voices = p.voices?.(env) ?? []
    } catch {
      voices = []
    }
    const status = p.status(env)
    for (const v of voices.filter((x) => x.clone)) {
      const by = CLONE_ENGINE[p.id] ?? { zh: `${p.name} 克隆`, en: p.nameEn ?? p.name }
      out.push({ ...describeProviderVoice(p, v, status), style: by.zh, cloneBy: by, cloneEngine: p.id, profileId: v.profileId ?? String(v.id).replace(/^clone-/, '') })
    }
  }
  return out
}

export const cloneProviders = env => providers().filter((p) => p.capabilities?.clone && isOn(p.id, env))

/** 一个「克隆声音」在各家能用的音色编号：本机的直接能用，云端的要训练好 */
export function cloneCodes(profileId, env) {
  const profile = getProfile(profileId)
  return profile ? cloneProviders(env).map((p) => p.clone?.code?.(profile)).filter(Boolean) : []
}

/** 一个「克隆声音」在各家云端来源的训练情况：{ 来源编号: {...} } */
export function cloneCloud(profileId) {
  const profile = getProfile(profileId)
  if (!profile) return {}
  return Object.fromEntries(cloneProviders().filter((p) => p.clone?.needsTraining).map((p) => [p.id, p.clone.describe(profile)]))
}

/** 设置页打开、插件启动时先把各家凭据读进内存：来源的 status() 是同步的 */
export async function warmProviders(env = process.env) {
  await Promise.all(providers().map((p) => p.setup?.load?.(env)))
}

// —— 状态 ——

/** 每家现在能不能用，加上方向、花不花钱。对外接口和界面都用 */
export function providerStatus(p, env = process.env) {
  const kind = KINDS[p.kind]
  return { name: p.name, kind: p.kind, cost: kind.cost, network: kind.network, readings: Boolean(p.capabilities?.readings), note: p.note, ...p.status(env) }
}

/** { 来源编号: 状态 } */
export function engineStatus(env = process.env) {
  return Object.fromEntries(listedProviders(env).map((p) => [p.id, providerStatus(p, env)]))
}

/** 设置页和音色库用：每家一条，带勾选和对外开放的情况 */
export function providerSummaries(env = process.env, { includeDetected = true } = {}) {
  return listedProviders(env, { includeDetected }).map((p) => {
    const status = p.status(env)
    const on = isOn(p.id, env)
    return {
      id: p.id,
      name: p.name,
      nameEn: p.nameEn ?? p.name,
      kind: p.kind,
      cost: KINDS[p.kind].cost,
      network: KINDS[p.kind].network,
      note: p.note,
      ...(p.costNote ? { costNote: p.costNote } : {}),
      // 三档：免费、限时免费（或有额度）、收费
      tier: p.definition?.tier ?? (p.costNote ? 'limited' : KINDS[p.kind].cost === 'paid' ? 'paid' : 'free'),
      ...(p.custom ? { custom: true, baseUrl: p.definition.baseUrl, model: p.definition.model, preset: p.definition.preset ?? null } : {}),
      ...(p.kind === 'local' && p.installInfo ? { supported: p.installInfo(env).supported !== false } : {}),
      ...(p.modelBytes ? { modelBytes: p.modelBytes } : {}),
      voiceCount: p.detect && !on ? 0 : p.voices(env).length,
      stats: statsOf(p.id),
      capabilities: Object.fromEntries(Object.keys(CAPABILITIES).map((c) => [c, Boolean(p.capabilities?.[c])])),
      setup: { type: p.setup?.type ?? 'external', ...(p.setup?.fields ? { fields: p.setup.fields } : {}), ...(p.setup?.actions ? { actions: p.setup.actions } : {}), ...(p.setup?.optional ? { optional: true } : {}), ...(typeof p.install === 'function' ? { installable: true } : {}) },
      ready: Boolean(status.ready),
      ...(status.reason ? { reason: status.reason } : {}),
      ...(status.fix ? { fix: status.fix } : {}),
      on,
      open: isOpen(p.id, env),
      share: isPaid(p.id) ? Boolean(settingsCached().share?.[p.id]) : null,
    }
  })
}
