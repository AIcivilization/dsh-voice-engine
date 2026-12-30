// DSH 服务内的统一选声规则。没有可信调用方身份时，全部插件共用用户授权，
// appId 等自报字段不能解锁任何能力。HTTP 的令牌不获得这些权限。
import { settingsCached } from '../config.js'
import { SpeakError } from '../speak.js'
import { listAllVoices } from './index.js'
import { closedReason, getProvider, isOpen, isPaid, parseVoice, providerStatus, listedProviders } from './registry.js'

const SOURCES = '到声音工作台的声音来源中检查设置，或另选已就绪的声音'
const ACCESS = '请用户在声音工作台设置中检查插件权限'
export function serviceError(kind, summary, hint = SOURCES, retryable = false) {
  return Object.assign(new SpeakError({ kind, summary, hint }), { retryable })
}

export function publicError(error, signal) {
  if (signal?.aborted || error?.name === 'AbortError' || error?.kind === 'aborted') {
    return serviceError('aborted', '已取消', '需要时重新开始')
  }
  // 供应商和子进程有时会在报错中回显 URL、请求内容或凭据，不透传原始响应。
  if (error?.retryable === undefined && error?.kind === 'engine') {
    return serviceError('engine', '声音来源未能完成请求')
  }
  if (error?.retryable === undefined && error?.kind === 'network') {
    return serviceError('network', '无法连接声音来源', '请检查网络。若涉及付费，先核对用量再重试')
  }
  if (error instanceof SpeakError) {
    error.retryable ??= ['busy', 'network', 'timeout'].includes(error.kind)
    error.hint ||= SOURCES
    return error
  }
  // 不把子进程 stderr、路径或供应商返回的原始响应当作公共错误。
  return serviceError('engine', '声音引擎未能完成请求')
}

// 个别本机模型无法中断正在运行的那一句。只停止本次等待，避免杀掉共享进程。
export async function waitForAudio(work, signal) {
  let cancel
  const cancelled = new Promise((_, reject) => {
    cancel = () => reject(signal.reason)
    if (signal.aborted) cancel()
    else signal.addEventListener('abort', cancel, { once: true })
  })
  try { return await Promise.race([work, cancelled]) }
  finally { signal.removeEventListener('abort', cancel) }
}

export function pluginAccess() {
  const a = settingsCached().pluginAccess
  return { network: a?.network !== false, clones: a?.clones === true, asr: a?.asr === true, tasks: a?.tasks === true }
}

export function assertAccess(key) {
  if (!pluginAccess()[key]) throw serviceError('permission', `插件尚未获准使用${{ tasks: '后台制作', asr: '本机识别', network: '联网声音', clones: '克隆声音' }[key]}`, ACCESS)
}

function policy(p, options) {
  // 即使在自定义来源中，限时免费、赠送额度都不算保证免费。
  const network = p.kind !== 'local' || Boolean(p.custom && !/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/i.test(p.definition.baseUrl))
  const tier = isPaid(p.id) ? 'paid' : (p.definition?.tier ?? (p.costNote ? 'limited' : 'free'))
  const free = tier === 'free'
  const excluded = (options.localOnly && network) || (options.freeOnly && !free)
  return { network, tier, free, excluded }
}

function status(p, options, deps, access = pluginAccess()) {
  // 白名单避免返回 where（模型目录、本机服务地址）、凭据来源等内部状态。
  const { name, kind, cost, note, readings, ready, reason, fix } = providerStatus(p, deps.env)
  const { network, tier, excluded } = policy(p, options)
  const open = isOpen(p.id, deps.env) && (!network || access.network) && !excluded
  const usable = ready || (p.id === 'ming' && Boolean(deps.mingWorker))
  const issue = !isOpen(p.id, deps.env) ? closedReason(p.id, deps.env) : excluded
    ? { kind: 'restricted', summary: '不符合本次请求的限制', hint: '改选符合联网和计费条件的声音' }
    : !open ? { kind: 'permission', summary: '插件未获联网授权', hint: ACCESS }
      : !usable ? { kind: 'not-ready', summary: reason || '来源尚未就绪', hint: fix || SOURCES } : null
  return {
    name, kind, cost, tier, network, readings, note, open, ready: Boolean(usable),
    ...(p.modelBytes ? { modelBytes: p.modelBytes } : {}),
    ...(issue ? { issue: issue.kind, reason: issue.summary, fix: issue.hint } : {}),
  }
}

export function publicEngines(options, deps, access = pluginAccess()) {
  return Object.fromEntries(listedProviders(deps.env).map((p) => [p.id, status(p, options, deps, access)]))
}

const privateVoice = (v) => v.clone || v.designed || (v.provider === 'voicestudio' && v.id !== 'voicestudio:default')

export function availableVoices(options, deps, engines = publicEngines(options, deps)) {
  const { engine, gender, lang, query, q, limit = 500 } = options
  const only = Object.keys(engines).filter((id) => engines[id].open && engines[id].ready)
  const { voices } = listAllVoices({ engine, gender, lang, query: query ?? q, only, limit: Infinity }, deps.env)
  const out = new Map()
  const { clones } = pluginAccess()
  for (const v of voices) {
    const { network, tier } = engines[v.provider]
    const clone = Boolean(privateVoice(v))
    // 外发克隆样本需要额外逐次确认；插件服务目前不提供这种授权。
    if (v.status === 'denied' || (clone && (!clones || network)) || out.has(v.id)) continue
    out.set(v.id, { ...v, clone, network, tier, free: tier === 'free', ready: true, status: v.status === 'unavailable' ? 'ok' : v.status })
  }
  return { total: out.size, voices: [...out.values()].slice(0, Math.max(0, Number(limit))) }
}

function explicitVoice(input, options, deps) {
  let parsed
  try { parsed = parseVoice(input) } catch (error) { throw publicError(error) }
  const p = getProvider(parsed.provider)
  const s = status(p, options, deps)
  if (s.issue) throw serviceError(s.issue, s.reason, s.fix)
  const id = `${p.id}:${parsed.id}`
  if (options.engine && options.engine !== p.id) throw serviceError('restricted', '音色与指定的来源不同')
  const { voices } = availableVoices({ engine: p.id, lang: options.lang, limit: Infinity }, deps, { [p.id]: s })
  const found = voices.find((v) => v.id === id)
  if (found) return found
  if (parsed.voice?.clone || parsed.voice?.designed || p.id === 'voicestudio') throw serviceError('permission', '此私有音色未对插件开放', ACCESS)
  throw serviceError('voice-unavailable', '指定音色未授权、语言不符或已下线', '请用 voices() 重新选声')
}

export function selectVoice(options, deps, engines) {
  if (options.voice) return explicitVoice(options.voice, options, deps)
  // 不让自动选择引发消费或切换到私有声音。用户设定的本机默认也不静默换成联网声音。
  const wanted = settingsCached().defaultVcn
  const prefix = String(wanted ?? '').match(/^([^:]+):/)?.[1]
  const source = prefix && getProvider(prefix)
  // 来源卸载后无从判定其原先的数据去向，仍只向本机回退。
  const localDefault = prefix && (!source || source.kind === 'local')
  const { voices } = availableVoices({ ...options, limit: Infinity }, deps, engines)
  const safe = voices.filter((v) => v.free && !v.clone && !(localDefault && v.network))
  const pick = safe.find((v) => v.id === wanted) ?? safe.find((v) => !v.network) ?? safe[0]
  if (!pick) throw serviceError('no-voice', '没有符合条件且已就绪的免费声音', '请启用可用的免费声音，或明确指定获准的音色')
  return pick
}

/** 旧 HTTP 的显式音色仍按原授权处理。未指定时只选择可用的免费声音。 */
export function httpVoice(voice, deps) {
  if (voice != null && typeof voice !== 'string') throw serviceError('param', 'voice 必须是音色编号或名称', '用 /v1/voices 查询音色')
  if (voice?.trim()) {
    const parsed = parseVoice(voice)
    return `${parsed.provider}:${parsed.id}`
  }
  const options = { freeOnly: true }
  return selectVoice(options, deps, publicEngines(options, deps, { network: true })).id
}

/** 任务提交及每次恢复都重新检查；决不拆开长文绕过收费确认。 */
export function assertTaskVoice(code, env, deps = {}, localOnly = false) {
  assertAccess('tasks')
  if (!code) throw serviceError('param', '后台任务缺少固定音色')
  const parsed = parseVoice(code)
  const s = status(getProvider(parsed.provider), { freeOnly: true, localOnly }, { ...deps, env })
  if (s.issue) throw serviceError(s.issue, s.reason, s.fix)
  if (code !== `${parsed.provider}:${parsed.id}`) throw serviceError('param', '制作任务需要稳定的音色编号')
  if (privateVoice({ provider: parsed.provider, id: code, clone: parsed.voice?.clone, designed: parsed.voice?.designed })) {
    assertAccess('clones')
    if (s.network) throw serviceError('permission', '后台任务不能外发克隆样本')
  }
  return code
}
