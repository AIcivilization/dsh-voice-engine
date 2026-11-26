// lib/routes.js — 界面调 host 的接口
//
// 挂在 ctx.connection.fetch（/api 通道）：DSH 自己做 Host/Origin 围栏和登录校验，跨站网页调不到。
// 做法来自 dsh-vps（deepseek-harness-vps）。webServer 本身没有鉴权还可能绑 0.0.0.0，所以不用它。
//
// 凭据只进不出：任何接口都不返回密钥，状态里只有 AppID 尾号。

import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  credentialStatus, getState, loadCredentials, markCredentials, paths, saveCredentials, settingsCached, updateSettings,
} from './config.js'
import { formatDoctor, runDoctor, scanVoices } from './doctor.js'
import { partsSnapshot } from './health.js'
import { LANG_HEADER, L, withLang } from './i18n.js'
import { clearPicker, pendingVoices, takeLibraryRequest } from './picker.js'
import { listScenes } from './scenes.js'
import { SpeakError, countChars, isCached, pcmDurationMs, planSynth, synthesize, wavFromPcm } from './speak.js'
import { engineStatus, isOtherEngineVoice, isPaidVoice, parseVoice, synthesizeAny } from './engine/index.js'
import { assertOn, cloneCloud, cloneCodes, cloneProviders, getProvider, providerIds, providerSummaries, providers, searchProvider, trialTextFor, warmProviders } from './engine/registry.js'
import { CONSENT_TEXT, CONSENT_TEXT_EN, MAX_MS, MIN_MS, READING_SCRIPTS, createProfile, deleteProfile, describeProfile, getProfile, listProfiles, readRef } from './clone.js'
import { applyEngineSettings, engineFile, engineServerInfo, engineServerToken } from './engine/server.js'
import { outletUsage } from './engine/compat.js'
import { SOURCE_CATALOG, addSource, customDefs, discoverLocal, removeSource } from './sources.js'
import { defaultVoiceInfo, findVoice, hyperTotal, searchVoices, setDefaultVoice, usableTotal, voiceFacets } from './voices.js'

export const API_PATH = '/api/dsh-voice-engine'
export const AUDIO_PATH = '/api/dsh-voice-engine.audio'
const MAX_TRY_CHARS = 200

const { version } = createRequire(import.meta.url)('../package.json')

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

const knownOnly = (map) => Object.fromEntries(Object.entries(map ?? {}).filter(([id, on]) => getProvider(id) && typeof on === 'boolean'))

/** 接口的业务逻辑单独写，测试不用经过 HTTP */
export function createActions(deps = {}) {
  const env = deps.env ?? process.env
  const synthDeps = { env, ...(deps.synth ? { synth: deps.synth } : {}), ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}), ...(deps.findFfmpeg ? { findFfmpeg: deps.findFfmpeg } : {}), ...(deps.edgeRun ? { edgeRun: deps.edgeRun } : {}), ...(deps.mingWorker ? { mingWorker: deps.mingWorker } : {}) }

  const trialCost = async (code, text) => {
    if (isOtherEngineVoice(code)) return isPaidVoice(code) ? { chars: countChars(text), cached: false } : { chars: 0, cached: false, free: true }
    const plan = planSynth({ text, vcn: code })
    return { chars: countChars(plan.body), cached: await isCached(plan.key, env) }
  }

  const engineInfo = async () => {
    await warmProviders(env)
    const settings = settingsCached()
    const parts = partsSnapshot()
    return {
      ...engineServerInfo(),
      enabled: settings.engineApi,
      file: engineFile(env),
      providers: providerSummaries(env),
      // 出口：哪些已经接上、最近谁用过
      outlets: { usage: outletUsage(), her: Boolean(parts.her?.ok), plugins: Boolean(parts.service?.ok) },
    }
  }

  /**
   * 各家凭据的情况，给设置页的凭据卡片用。现在只有讯飞要填凭据；
   * 以后加一家要填凭据的来源，在这里加一项、在下面的凭据操作里接上它自己的保存和检测。
   */
  const setups = async (today) => {
    const xf = credentialStatus(await loadCredentials(env))
    return {
      xfyun: {
        configured: Boolean(xf.configured),
        summary: xf.configured ? L(`已配置（AppID 尾号 ${xf.appIdTail}）`, `Configured (AppID ends in ${xf.appIdTail})`) : L('还没填，讯飞用不了', 'Not set. iFLYTEK is unavailable'),
        detail: xf.configured ? L(`已配置（AppID 尾号 ${xf.appIdTail}）${xf.source === 'env' ? '，来自环境变量' : ''}。今天本机合成 ${today.chars} 字。`, `Configured (AppID ends in ${xf.appIdTail})${xf.source === 'env' ? ' from environment variables' : ''}. ${today.chars} characters synthesized here today.`) : '',
        help: L('在讯飞控制台的语音服务页右上角复制这三项，密钥只保存在本机。', 'Copy these three from the speech service page in the iFLYTEK console. They stay on this computer.'),
        links: [{ label: L('打开讯飞控制台（超拟人合成服务页）', 'Open the iFLYTEK console'), url: 'https://console.xfyun.cn/services/uts' }],
        ...(xf.problem ? { problem: xf.problem } : {}),
        canClear: Boolean(xf.configured) && xf.source !== 'env',
      },
      // 别家要填凭据的来源：它自己说明现在的情况
      ...Object.fromEntries(providers().filter((p) => p.id !== 'xfyun' && p.setup?.type === 'credentials' && p.setup.state).map((p) => [p.id, p.setup.state(env)])),
    }
  }

  /**
   * 凭据操作：讯飞走原来那一套；别家用它声明里的 setup（save、check、clear、state）。
   * 返回 null 表示是讯飞，调用方走讯飞的逻辑。
   */
  const credsOf = (body) => {
    const id = body?.provider ?? 'xfyun'
    if (id === 'xfyun') return null
    const p = getProvider(id)
    if (p?.setup?.type !== 'credentials') throw new SpeakError({ kind: 'param', summary: L(`${p?.name ?? id} 不用在这里填凭据`, `${id} has no credentials to set here`), hint: '' })
    return p
  }

  /** 有哪些「我的声音」、能用哪家克隆、录音读什么、要同意什么 */
  const cloneInfo = async () => {
    await warmProviders(env)
    return cloneInfoNow()
  }
  const cloneInfoNow = () => ({
    profiles: listProfiles().map((p) => describeProfile(p, cloneCodes(p.id), cloneCloud(p.id))),
    providers: cloneProviders().map((p) => ({ id: p.id, name: p.name, nameEn: p.nameEn ?? p.name, kind: p.kind, needsTraining: Boolean(p.clone?.needsTraining), slotFee: p.clone?.slotFee ?? null, ready: Boolean(p.status(env).ready), reason: p.status(env).reason, fix: p.status(env).fix })),
    scripts: READING_SCRIPTS,
    consent: L(CONSENT_TEXT, CONSENT_TEXT_EN),
    limits: { minMs: MIN_MS, maxMs: MAX_MS },
  })

  /** 装好一家来源（现在只有 Edge 能一键装）。旧名字 installEdge 留着 */
  const install = async (body) => {
    const p = getProvider(body?.provider)
    if (typeof p?.install !== 'function') throw new SpeakError({ kind: 'param', summary: L('这个来源不能在这里安装', 'This source cannot be installed here'), hint: p?.status(env).fix ?? '' })
    return { status: await p.install(env), engines: engineStatus(env), providers: providerSummaries(env) }
  }

  const status = async () => {
    await warmProviders(env)
    const state = getState()
    const statuses = Object.values(state.voices).map((v) => v.status)
    const today = state.usage[new Date().toISOString().slice(0, 10)] ?? { chars: 0, calls: 0 }
    return {
      version,
      credentials: credentialStatus(await loadCredentials(env)),
      providers: providerSummaries(env),
      setups: await setups(today),
      settings: settingsCached(),
      voicesOk: statuses.filter((s) => s === 'ok').length,
      voicesDenied: statuses.filter((s) => s === 'denied').length,
      today: state.usage[new Date().toISOString().slice(0, 10)] ?? { chars: 0, calls: 0 },
      default: defaultVoiceInfo(),
      parts: partsSnapshot(),
      scenes: listScenes(),
    }
  }

  return {
    status,
    async saveCredentials(body) {
      const other = credsOf(body)
      if (other) {
        const { provider: _p, action: _a, ...values } = body
        const saved = await other.setup.save(values, env)
        const report = await other.setup.check(env, deps)
        return { notice: saved?.notice ?? '', doctor: report, status: await status() }
      }
      const { swapped } = await saveCredentials(body, env)
      const report = await runDoctor(synthDeps)
      const notice = swapped ? L('APIKey 和 APISecret 填反了，已自动调回', 'APIKey and APISecret were swapped. Fixed automatically') : ''
      return { swapped, notice, doctor: report, doctorText: formatDoctor(report), status: await status() }
    },
    async clearCredentials(body) {
      const other = credsOf(body)
      if (other) {
        await other.setup.clear(env)
        return { status: await status() }
      }
      await rm(paths(env).credentials, { force: true })
      markCredentials(false)
      return { status: await status() }
    },
    async doctor(body) {
      const other = credsOf(body)
      if (other) return { doctor: await other.setup.check(env, deps) }
      const report = await runDoctor(synthDeps)
      return { doctor: report, doctorText: formatDoctor(report) }
    },
    async scan(body) {
      if (credsOf(body)) throw new SpeakError({ kind: 'param', summary: L('这个来源不能一次试遍音色', 'This source has no voice scan'), hint: '' })
      const scan = await scanVoices(synthDeps)
      return { scan, status: await status() }
    },
    async settings(body) {
      return { settings: await updateSettings(body, env) }
    },
    async voices(body) {
      // provider 是来源编号；旧的界面传 engine
      const id = body.provider ?? (getProvider(body.engine) ? body.engine : 'xfyun')
      if (!getProvider(id)) throw new SpeakError({ kind: 'param', summary: L(`没有这个来源：${id}`, `No such source: ${id}`), hint: providerIds().join(', ') })
      if (id !== 'xfyun') return searchProvider(id, { query: body.query, gender: body.gender || undefined, lang: body.lang || undefined }, env)
      const found = searchVoices({
        query: body.query,
        gender: body.gender || undefined,
        lang: body.lang || undefined,
        dialect: body.dialect || undefined,
        status: body.status || undefined,
        sample: Boolean(body.sample),
        limit: Math.min(Number(body.limit) || 60, 400),
      })
      // 没有样音的音色要合成才能听：告诉界面要不要花钱
      if (body.trialText) {
        found.voices = await Promise.all(found.voices.map(async (v) => (v.hasSample ? v : { ...v, trial: await trialCost(v.code, body.trialText) })))
      }
      return found
    },
    async voiceMeta() {
      const state = getState()
      const statuses = Object.values(state.voices).map((v) => v.status)
      return {
        default: defaultVoiceInfo(),
        configured: Boolean(await loadCredentials(env)),
        total: usableTotal(),
        // 不能叫 ok：接口外层的 ok 表示成功，0 会把它盖成失败
        readyCount: statuses.filter((s) => s === 'ok').length,
        deniedCount: statuses.filter((s) => s === 'denied').length,
        hyperTotal: hyperTotal(),
        today: state.usage[new Date().toISOString().slice(0, 10)] ?? { chars: 0, calls: 0 },
        facets: voiceFacets(),
        engines: engineStatus(env),
        providers: providerSummaries(env),
      }
    },
    /** 对比前先算：这句话用这几个音色要扣多少字。听过的走缓存，不扣 */
    async trialPlan(body) {
      const codes = Array.isArray(body.codes) ? body.codes.map(String).slice(0, 5) : []
      const text = String(body.text ?? '').trim()
      if (!text) return { voices: codes.map((code) => ({ code, chars: 0, cached: false })), charge: 0 }
      if (countChars(text) > MAX_TRY_CHARS) throw new SpeakError({ kind: 'param', summary: L(`试听文字超过 ${MAX_TRY_CHARS} 字`, `Trial text over ${MAX_TRY_CHARS} characters`), hint: L('取一两句就够了', 'One or two sentences are enough') })
      const voices = await Promise.all(codes.map(async (code) => ({ code, ...(await trialCost(code, text)) })))
      return { voices, charge: voices.reduce((n, v) => n + (v.cached ? 0 : v.chars), 0) }
    },
    async setDefault(body) {
      try {
        return { default: await setDefaultVoice(body.code, env) }
      } catch (error) {
        throw new SpeakError({ kind: 'param', summary: error.message, hint: L('用音色库里的音色', 'Use a voice from the library') })
      }
    },
    engineInfo,
    // —— 加声音来源 ——
    /** 目录里能加的（按 免费 / 限时 / 收费），哪些已经加了，这台电脑上发现的本机服务 */
    async sourceCatalog() {
      const added = customDefs()
      return {
        presets: SOURCE_CATALOG.entries.map((e) => ({
          id: e.id, name: L(e.name, e.nameEn ?? e.name), kind: e.kind, tier: e.tier, pricing: L(e.pricing, e.pricingEn ?? e.pricing),
          keyUrl: e.keyUrl ?? null, docsUrl: e.docsUrl ?? null, noKey: Boolean(e.noKey), verifiedAt: e.verifiedAt, voices: e.voices?.length ?? 0,
          added: added.filter((d) => d.preset === e.id).map((d) => d.id),
        })),
        discovered: await discoverLocal(deps),
        updatedAt: SOURCE_CATALOG.updatedAt,
      }
    },
    /** 加一个来源，马上合成一句试试：能出声才算加好 */
    async sourceAdd(body) {
      const def = await addSource(body, deps)
      const p = getProvider(def.id)
      const check = p.setup?.check ? await p.setup.check(env, deps) : await (async () => {
        try {
          await synthesizeAny({ voice: `${def.id}:${def.voices[0].id}`, text: '你好', format: 'wav' }, synthDeps)
          return { ok: true, steps: [{ id: 'check', title: def.name, ok: true, detail: L('能用', 'Works') }] }
        } catch (error) {
          return { ok: false, steps: [{ id: 'check', title: def.name, ok: false, detail: error.message, ...(error.hint ? { fix: error.hint } : {}) }] }
        }
      })()
      return { added: def.id, name: def.name, voices: def.voices.length, check, providers: providerSummaries(env) }
    },
    async sourceRemove(body) {
      const r = await removeSource(body.id, env)
      return { ...r, providers: providerSummaries(env) }
    },
    /** 设置页「复制令牌」：接口没开时没有 */
    async engineToken() {
      const token = engineServerToken()
      if (!token) throw new SpeakError({ kind: 'param', summary: L('本机接口没开', 'The local API is off'), hint: L('先打开「给别的软件用的本机接口」', 'Turn on the local API first') })
      return { token }
    },
    async engineSettings(body) {
      await updateSettings({
        ...(typeof body.engineApi === 'boolean' ? { engineApi: body.engineApi } : {}),
        // { 来源编号: 勾没勾 }、{ 收费来源编号: 允不允许别的产品用 }；不认识的来源不收
        ...(body.sources ? { sources: knownOnly(body.sources) } : {}),
        ...(body.share ? { share: knownOnly(body.share) } : {}),
      }, env)
      await applyEngineSettings(deps)
      return engineInfo()
    },
    install,
    async installEdge() {
      const r = await install({ provider: 'edge' })
      return { edge: r.status, engines: r.engines }
    },
    // —— 我的声音（克隆） ——
    cloneInfo,
    /** consent 只能来自用户在设置页亲手勾选 */
    async cloneCreate(body) {
      if (!cloneProviders().length) throw new SpeakError({ kind: 'engine', summary: L('现在没有能克隆的来源', 'No source can clone voices right now'), hint: L('本机克隆要 Apple 芯片的 Mac 装好 Ming，并在「声音引擎接入口」里勾选', 'Local cloning needs Ming on an Apple silicon Mac, ticked under Voice sources') })
      const { profile, warnings } = await createProfile({ name: body.name, gender: body.gender, wav: body.wav, text: body.text, consent: body.consent === true }, env)
      return { profile: describeProfile(profile, cloneCodes(profile.id)), warnings, ...(await cloneInfo()) }
    },
    /** 训练到云端来源。mode、speakerId 由用户在设置页选；会花钱的是之后的合成，训练本身不收费 */
    async cloneTrain(body) {
      const p = getProvider(body.provider)
      const profile = getProfile(body.id)
      if (!p?.clone?.train) throw new SpeakError({ kind: 'param', summary: L('这个来源不用训练', 'This source needs no training'), hint: '' })
      if (!profile) throw new SpeakError({ kind: 'param', summary: L('没有这个声音', 'No such voice'), hint: '' })
      assertOn(p.id)
      const record = await p.clone.train(profile, { mode: body.mode, speakerId: body.speakerId }, deps)
      return { record: p.clone.describe(getProfile(profile.id)), status: record.status, ...cloneInfoNow() }
    },
    /** 用户亲手点「确认使用」 */
    async cloneActivate(body) {
      const p = getProvider(body.provider)
      const profile = getProfile(body.id)
      if (!p?.clone?.activate || !profile) throw new SpeakError({ kind: 'param', summary: L('没有这个声音', 'No such voice'), hint: '' })
      await p.clone.activate(profile, env)
      return cloneInfoNow()
    },
    /** 重新查训练状态、拿新的试听样音 */
    async cloneRefresh(body) {
      const p = getProvider(body.provider)
      const profile = getProfile(body.id)
      if (!p?.clone?.refresh || !profile) throw new SpeakError({ kind: 'param', summary: L('没有这个声音', 'No such voice'), hint: '' })
      await p.clone.refresh(profile, deps)
      return cloneInfoNow()
    },
    async cloneDelete(body) {
      const r = await deleteProfile(body.id, env)
      return { ...r, ...(await cloneInfo()) }
    },
    async picker(body) {
      return { pending: pendingVoices(body.sessionId), openLibrary: takeLibraryRequest(body.sessionId) }
    },
    async pickerClear(body) {
      clearPicker(body.sessionId)
      return {}
    },
  }
}

/** 样音首次播放后落盘：讯飞哪天给 CDN 加防盗链，已听过的还能放 */
async function sampleAudio(code, env, fetchImpl = fetch) {
  const voice = findVoice(code)
  if (!voice?.sample) return null // 只接受目录里的音色编码，不接受任意网址
  const file = join(paths(env).samples, `${createHash('sha256').update(voice.sample).digest('hex').slice(0, 24)}.bin`)
  try {
    return await readFile(file)
  } catch {
    // 还没缓存
  }
  const res = await fetchImpl(encodeURI(voice.sample), { signal: AbortSignal.timeout(20000) })
  if (!res.ok) throw new Error(L(`样音下载失败（HTTP ${res.status}）`, `Sample download failed (HTTP ${res.status})`))
  const bytes = Buffer.from(await res.arrayBuffer())
  await mkdir(paths(env).samples, { recursive: true })
  await writeFile(file, bytes)
  return bytes
}

export function createHandlers(deps = {}) {
  const env = deps.env ?? process.env
  const actions = createActions(deps)
  const synthDeps = { env, ...(deps.synth ? { synth: deps.synth } : {}), ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}), ...(deps.findFfmpeg ? { findFfmpeg: deps.findFfmpeg } : {}), ...(deps.edgeRun ? { edgeRun: deps.edgeRun } : {}), ...(deps.mingWorker ? { mingWorker: deps.mingWorker } : {}) }

  const readJson = async (request) => {
    if (!String(request.headers.get('content-type') ?? '').includes('application/json')) return null
    try {
      return await request.json()
    } catch {
      return null
    }
  }

  const api = (request) => withLang(request.headers.get(LANG_HEADER), async () => {
    const body = await readJson(request)
    if (!body) return json({ ok: false, error: L('请求格式不对', 'Bad request') }, 400)
    const action = actions[body.action]
    if (typeof action !== 'function') return json({ ok: false, error: L('没有这个操作', 'Unknown action') }, 404)
    try {
      return json({ ok: true, ...(await action(body)) })
    } catch (error) {
      return json({ ok: false, error: error.message, ...(error instanceof SpeakError ? { hint: error.hint, kind: error.kind } : {}) })
    }
  })

  const audio = (request) => withLang(request.headers.get(LANG_HEADER), async () => {
    const body = await readJson(request)
    // 「我的声音」的原录音：设置页回放用
    if (body?.cloneRef) {
      try {
        return new Response(await readRef(body.cloneRef, env), { headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store', 'x-xfyun-charged': '0' } })
      } catch (error) {
        return json({ ok: false, error: error.message }, 404)
      }
    }
    if (!body?.code) return json({ ok: false, error: L('请求格式不对', 'Bad request') }, 400)
    try {
      assertOn(parseVoice(body.code).provider) // 没勾选的来源连样音也不放
      // 讯飞以外的来源：合成一句来听；结果有缓存（收费的照实写扣了多少字）
      if (isOtherEngineVoice(body.code)) {
        if (isPaidVoice(body.code) && body.text && countChars(body.text) > settingsCached().confirmChars) return json({ ok: false, error: L(`一次最多 ${settingsCached().confirmChars} 字`, `At most ${settingsCached().confirmChars} characters at a time`) }, 400)
        const r = await synthesizeAny({ voice: body.code, text: body.text || trialTextFor(parseVoice(body.code).voice?.lang), format: 'mp3' }, synthDeps)
        return new Response(r.audio, { headers: { 'content-type': r.contentType, 'cache-control': 'no-store', 'x-xfyun-charged': String(r.charged ?? 0), ...(r.durationMs ? { 'x-xfyun-duration-ms': String(r.durationMs) } : {}) } })
      }
      if (body.text) {
        // 音色库的朗读框也走这里：上限跟设置里的确认阈值一致
        const limit = settingsCached().confirmChars
        if (countChars(body.text) > limit) return json({ ok: false, error: L(`一次最多 ${limit} 字`, `At most ${limit} characters at a time`), hint: L('长文请在对话里让 AI 分段合成', 'For long text, ask the AI to split it') }, 400)
        const r = await synthesize({ text: body.text, vcn: body.code }, synthDeps)
        return new Response(wavFromPcm(r.pcm, r.sampleRate), {
          headers: {
            'content-type': 'audio/wav',
            'cache-control': 'no-store',
            'x-xfyun-charged': String(r.cached ? 0 : countChars(r.text)),
            'x-xfyun-duration-ms': String(Math.round(pcmDurationMs(r.pcm, r.sampleRate))),
          },
        })
      }
      const bytes = await sampleAudio(body.code, env, deps.fetchImpl)
      if (!bytes) return json({ ok: false, error: L('这个音色没有样音，可以用文字试听', 'This voice has no sample. Try it with text') }, 404)
      return new Response(bytes, { headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store', 'x-xfyun-charged': '0' } })
    } catch (error) {
      return json({ ok: false, error: error.message, ...(error instanceof SpeakError ? { hint: error.hint, kind: error.kind } : {}) })
    }
  })

  return { api, audio, actions }
}

export function registerRoutes(fetchApi, deps = {}) {
  const { api, audio } = createHandlers(deps)
  const disposers = [
    fetchApi.register({ path: API_PATH, methods: ['POST'], requestBody: 'buffered', fetch: api }),
    fetchApi.register({ path: AUDIO_PATH, methods: ['POST'], requestBody: 'buffered', fetch: audio }),
  ]
  return () => {
    for (const dispose of disposers) {
      try {
        dispose?.()
      } catch {
        // 反注册失败不影响卸载
      }
    }
  }
}
