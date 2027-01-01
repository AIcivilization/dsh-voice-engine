// lib/routes.js — 界面调 host 的接口
//
// 挂在 ctx.connection.fetch（/api 通道）：DSH 自己做 Host/Origin 围栏和登录校验，跨站网页调不到。
// 做法来自 dsh-vps（deepseek-harness-vps）。webServer 本身没有鉴权还可能绑 0.0.0.0，所以不用它。
//
// 凭据只进不出：任何接口都不返回密钥，状态里只有 AppID 尾号。

import { createHash, randomUUID } from 'node:crypto'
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
import { activityOf, clearActivity, focusOf, setFocus, takeStudioOpen } from './activity.js'
import { listScenes } from './scenes.js'
import { SpeakError, xfyunChars, isCached, pcmDurationMs, planSynth, synthesize, wavFromPcm } from './speak.js'
import { engineStatus, isPaidVoice, parseVoice, planAny, synthesizeAny } from './engine/index.js'
import { chargeChars, clonedVoices, assertOn, cloneCloud, cloneCodes, cloneProviders, getProvider, isOn, isPaid, onIds, providerSummaries, providers, searchProvider, trialTextFor, warmProviders } from './engine/registry.js'
import { CONSENT_TEXT, CONSENT_TEXT_EN, MAX_MS, MIN_MS, READING_SCRIPTS, createProfile, deleteProfile, describeProfile, getProfile, listProfiles, readRef } from './clone.js'
import { detectHardware, localGuide } from './engine/local-guide.js'
import { designActions, listDesigns, readDesign } from './engine/design.js'
import { applyEngineSettings, engineFile, engineServerInfo, engineServerToken } from './engine/server.js'
import { outletUsage } from './engine/compat.js'
import { SOURCE_CATALOG, addSource, customDefs, discoverLocal, removeSource } from './sources.js'
import { recordingActions, shutdownRecordings, isRecordingWork } from './recording.js'
import { fileActions } from './storage.js'
import { createJobManager } from './jobs.js'
import { addWork, countWorks, getWork, listWorks, removeWork, authorizedWorkFile } from './works.js'
import { buildProject, createProject, diffProject, editProject, planBuild, quotedBuild, showProject } from './project.js'
import { assignBook, buildBook, castBook, createBook, planBook, showBook } from './book.js'
import { planTranscribe, transcribe } from './listen.js'
import { cancelModelDownload, localStatus, startModelDownload } from './asr/local.js'
import { LANGUAGES as TRANSLATE_LANGS, cancelTranslate, defaultVoiceFor, jobOf, jobView, startTranslate } from './translate.js'
import { currentModel } from './llm.js'
import { arrangeStage, syncStage } from './stage-ai.js'
import { previewSolo, soloActions } from './solo.js'
import { createTimedProject, cuesFromFile, cuesFromTranscript, parseCues } from './timed.js'
import { accept as acceptProposal, addMark, applyNow, checkWork, dismiss, exportPlan, exportWork, importMaterial, previewLine, scriptOf, studioRev, studioState, undo as undoStep, updateMark } from './studio.js'

const MAX_UPLOAD = 500 * 1024 * 1024
const UPLOAD_EXT = new Set(['txt', 'md', 'srt', 'vtt', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'amr', 'mp4', 'mov', 'mkv', 'webm', 'avi'])

/** 最近作品里的工程 → project.js 要的 { name, cwd } */
function projectRef(body) {
  const work = getWork(body?.id)
  if (!work || work.kind !== 'project') throw new SpeakError({ kind: 'param', summary: L('没有这个配音工程', 'No such project'), hint: L('从最近作品里重新打开', 'Open it again from recent works') })
  return { work, ref: { name: work.name, cwd: work.cwd ?? undefined } }
}

function bookRef(body) {
  const work = getWork(body?.id)
  if (!work || work.kind !== 'book') throw new SpeakError({ kind: 'param', summary: L('没有这本有声书', 'No such audiobook'), hint: L('从最近作品里重新打开', 'Open it again from recent works') })
  return { work, ref: { name: work.name, cwd: work.cwd ?? undefined } }
}

/** showBook 给的角色表是音色名字，界面要编号：从 book.json 读 */
async function bookCastCodes(book) {
  try {
    const raw = JSON.parse(await readFile(join(book.dir, 'book.json'), 'utf8'))
    return { narrator: raw.narrator, cast: raw.cast ?? {} }
  } catch {
    return { narrator: book.narrator, cast: {} }
  }
}

import { scriptLines } from './script-lines.js'
export { scriptLines }
import { getMimoBalance } from './engine/providers/mimo.js'
import { getXfQuota, saveXfQuota, clearXfQuota } from './xf/quota.js'
import { estimateDraft } from './estimate-draft.js'
import { defaultVoiceInfo, engineOf, findVoice, hyperTotal, searchVoices, setDefaultVoice, usableTotal, voiceFacets } from './voices.js'

export const API_PATH = '/api/dsh-voice-engine'
export const AUDIO_PATH = '/api/dsh-voice-engine.audio'
const MAX_TRY_CHARS = 200

const { version } = createRequire(import.meta.url)('../package.json')

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

const knownOnly = (map, env) => Object.fromEntries(Object.entries(map ?? {}).filter(([id, on]) => {
  const p = getProvider(id)
  return p && typeof on === 'boolean' && (!on || !p.detect || p.detect(env))
}))

// 本机模型和 MOSS Pro 的试听共用工程 WAV 缓存，避免同一句试听后导出再次合成。
const previewFormat = id => getProvider(id).kind === 'local' || id === 'moss-pro' ? 'wav' : 'mp3'

/** 接口的业务逻辑单独写，测试不用经过 HTTP */
export function createActions(deps = {}) {
  const env = deps.env ?? process.env
  const synthDeps = { env, confirmEdits: true, ...(deps.synth ? { synth: deps.synth } : {}), ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}), ...(deps.findFfmpeg ? { findFfmpeg: deps.findFfmpeg } : {}), ...(deps.edgeRun ? { edgeRun: deps.edgeRun } : {}), mingWorker: deps.mingWorker, mossWorker: deps.mossWorker, kokoroWorker: deps.kokoroWorker, voxcpm2Worker: deps.voxcpm2Worker, qwenWorker: deps.qwenWorker, ...(deps.voiceStudio ?? {}) }

  // 仅筛选工作台展示，不改内部注册表。旧项目仍能识别原来的模型和音色。
  const supported = p => p.supported !== false || !!deps[p.id + 'Worker']
  const visible = (includeDetected = true) => providerSummaries(env, { includeDetected }).filter(supported)
  const guideFor = async list => ({
    ...localGuide(list, await detectHardware(), settingsCached().sources),
    canDesign: list.some(p => p.kind === 'local' && p.capabilities.design) || !!listDesigns().length,
    canClone: list.some(p => p.capabilities.clone && (p.kind === 'local' || p.on)) || !!listProfiles().length,
  })

  const trialCost = async (code, text) => {
    const { provider } = parseVoice(code)
    if (provider !== 'xfyun') {
      if (!isPaid(provider)) return { chars: 0, cached: false, free: true }
      const plan = await planAny({ voice: code, text, format: previewFormat(provider) }, env)
      return { chars: chargeChars(provider, text), cached: plan.cached }
    }
    const plan = planSynth({ text, vcn: code })
    return { chars: xfyunChars(plan.body), cached: await isCached(plan.key, env) }
  }

  const engineInfo = async () => {
    await warmProviders(env)
    const settings = settingsCached()
    const parts = partsSnapshot()
    return {
      ...engineServerInfo(),
      enabled: settings.engineApi,
      file: engineFile(env),
      providers: visible(),
      // 出口：哪些已经接上、最近谁用过
      outlets: { usage: outletUsage(), realtime: Boolean(parts.realtime?.ok), plugins: Boolean(parts.service?.ok) },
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
        help: L('还没有讯飞账号：先注册登录讯飞开放平台，在「我的应用」里新建一个应用；再打开超拟人合成服务页，右上角就是这个应用的 APPID、APISecret、APIKey，复制到下面。超拟人合成、在线语音合成、录音转写要分别开通，新账号可以领免费额度。密钥只保存在本机。', 'No iFLYTEK account yet? Register on the iFLYTEK open platform, create an app under My apps, then open the service page: its APPID, APISecret and APIKey are at the top right. Each service is enabled separately; new accounts get a free quota. Keys stay on this computer.'),
        links: [
          { label: L('注册 / 登录讯飞开放平台', 'Register or sign in'), url: 'https://passport.xfyun.cn/login' },
          { label: L('我的应用（新建应用拿 APPID）', 'My apps'), url: 'https://console.xfyun.cn/app/myapp' },
          { label: L('超拟人合成（主力，复制三项）', 'Super-human TTS service'), url: 'https://console.xfyun.cn/services/uts' },
          { label: L('在线语音合成（方言、外语）', 'Online TTS service'), url: 'https://console.xfyun.cn/services/tts' },
          { label: L('极速录音转写（转写用）', 'Fast transcription service'), url: 'https://console.xfyun.cn/services/ost' },
        ],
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

  /** 有哪些「克隆声音」、能用哪家克隆、录音读什么、要同意什么 */
  const cloneInfo = async () => {
    await Promise.all([warmProviders(env), detectHardware()])
    return cloneInfoNow()
  }
  const cloneInfoNow = () => {
    const list = visible()
    const { ranks, models } = localGuide(list, undefined, settingsCached().sources)
    const rank = p => ranks.clone.includes(p.id) ? ranks.clone.indexOf(p.id) : 100
    const available = cloneProviders(env).filter(p => list.some(row => row.id === p.id)).sort((a, b) => rank(a) - rank(b))
    return {
      localClone: models.some(m => m.clone),
      profiles: listProfiles().map((p) => describeProfile(p, cloneCodes(p.id, env), cloneCloud(p.id))),
      providers: available.map((p) => ({ id: p.id, name: p.name, nameEn: p.nameEn ?? p.name, kind: p.kind, needsTraining: Boolean(p.clone?.needsTraining), slotFee: p.clone?.slotFee ?? null, ready: Boolean(p.status(env).ready), reason: p.status(env).reason, fix: p.status(env).fix })),
      scripts: READING_SCRIPTS,
      consent: L(CONSENT_TEXT, CONSENT_TEXT_EN),
      limits: { minMs: MIN_MS, maxMs: MAX_MS },
    }
  }

  /** 安装一种声音来源，保留旧接口 installEdge。 */
  const install = async (body) => {
    const p = getProvider(body?.provider)
    if (typeof p?.install !== 'function') throw new SpeakError({ kind: 'param', summary: L('这个来源不能在这里安装', 'This source cannot be installed here'), hint: p?.status(env).fix ?? '' })
    return { status: await p.install(env, { cpuOnly: body.cpuOnly === true }), engines: engineStatus(env), providers: visible() }
  }

  const status = async () => {
    await warmProviders(env)
    const state = getState()
    const statuses = Object.values(state.voices).map((v) => v.status)
    const today = state.usage[new Date().toISOString().slice(0, 10)] ?? { chars: 0, calls: 0 }
    const list = visible()
    return {
      version,
      guide: await guideFor(list),
      credentials: credentialStatus(await loadCredentials(env)),
      providers: list,
      setups: await setups(today),
      settings: settingsCached(),
      voicesOk: statuses.filter((s) => s === 'ok').length,
      voicesDenied: statuses.filter((s) => s === 'denied').length,
      today: state.usage[new Date().toISOString().slice(0, 10)] ?? { chars: 0, calls: 0 },
      default: defaultVoiceInfo(env),
      parts: partsSnapshot(),
      scenes: listScenes(),
    }
  }

  const jobs = () => createJobManager(deps)
  // 试听与工作台请求用倍数，工程内部保存为 0–100。
  const delivery = (body) => ({
    ...(body.speed != null ? { speed: Math.round(50 * Math.min(2, Math.max(0.5, Number(body.speed) || 1))) } : {}),
    ...(body.emotion ? { emotion: body.emotion } : {}),
  })
  const actions = {
    status,
    ...soloActions(deps),
    ...recordingActions(deps),
    ...fileActions(env, jobs),
    async designInfo() {
      const list = visible()
      const { ranks } = await guideFor(list)
      const rank = p => ranks.design.includes(p.id) ? ranks.design.indexOf(p.id) : 100
      return { designs: listDesigns(), providers: list.filter(p => p.kind === 'local' && p.capabilities.design).sort((a, b) => rank(a) - rank(b)) }
    },
    ...designActions(env, (id) => {
      const p = getProvider(id)
      if (p?.kind !== 'local' || typeof p.design !== 'function') throw new SpeakError({ kind: 'param', summary: '请选用支持设计声音的本机模型' })
      assertOn(id, env)
      return p
    }, synthDeps),
    async studioBalance({ provider, force }) {
      const options = { env, fetchImpl: deps.fetchImpl, force: force === true }
      if (provider === 'mimo') return { balance: await getMimoBalance(options) }
      if (provider === 'xfyun') return { balance: await getXfQuota(options) }
      throw new SpeakError({ kind: 'param', summary: '此来源不支持查询余额' })
    },
    async studioSaveXfQuota(body) { return saveXfQuota(body, env) },
    async studioDraftEstimate({ text, voice, format }) {
      return { estimate: await estimateDraft({ text, voice, format }, { env }) }
    },
    async studioEstimate(body) { return jobs().estimate(body) },
    async studioJobs() {
      const visible = new Set(listWorks({ limit: Infinity }).map(w => w.id))
      return { jobs: jobs().list().filter(j => visible.delete(j.workId)).map(({ files, requestId, ...job }) => job) }
    },
    async studioJobStart(body) {
      const job = await jobs().submit({ workId: String(body.workId), confirmed: body.confirmed === true, revision: body.revision, limit: body.paidChars })
      return job.needConfirm ? job : { job }
    },
    async studioJobControl({ id, op, confirmed, paidChars }) {
      if (!['pause', 'resume', 'cancel'].includes(op)) throw new SpeakError({ kind: 'param', summary: '未知任务操作' })
      const job = await jobs()[op](id, { confirmed: confirmed === true, limit: paidChars })
      return job.needConfirm ? job : { job }
    },
    async saveCredentials(body) {
      const other = credsOf(body)
      if (other) {
        const { provider: _p, action: _a, ...values } = body
        const saved = await other.setup.save(values, env, deps)
        if (other.custom && values.test === false) return { notice: L('密钥已保存，未调用合成。', 'Key saved without synthesis.'), doctor: null, status: await status() }
        const report = saved?.doctor ?? await other.setup.check(env, deps)
        return { notice: saved?.notice ?? '', doctor: report, status: await status() }
      }
      const before = await loadCredentials(env)
      const { swapped } = await saveCredentials(body, env)
      if (before?.appId !== (await loadCredentials(env))?.appId) await clearXfQuota(env)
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
      await clearXfQuota(env)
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
      return { settings: await updateSettings(body.sources ? { ...body, sources: knownOnly(body.sources, env) } : body, env) }
    },
    async voices(body) {
      // provider 是来源编号；旧的界面传 engine
      const id = body.provider ?? (getProvider(body.engine) ? body.engine : 'xfyun')
      if (!getProvider(id)) throw new SpeakError({ kind: 'param', summary: L(`没有这个来源：${id}`, `No such source: ${id}`), hint: onIds(env).join(', ') })
      if (id !== 'xfyun') {
        const found = searchProvider(id, { query: body.query, gender: body.gender || undefined, lang: body.lang || undefined }, env)
        // 克隆的声音在「克隆声音」那一栏，这里不重复
        if (body.noClones) {
          const keep = found.voices.filter((v) => v.style !== '克隆声音')
          return { ...found, voices: keep, total: found.total - (found.voices.length - keep.length) }
        }
        return found
      }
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
        default: defaultVoiceInfo(env),
        configured: Boolean(await loadCredentials(env)),
        total: usableTotal(),
        // 不能叫 ok：接口外层的 ok 表示成功，0 会把它盖成失败
        readyCount: statuses.filter((s) => s === 'ok').length,
        deniedCount: statuses.filter((s) => s === 'denied').length,
        hyperTotal: hyperTotal(),
        today: state.usage[new Date().toISOString().slice(0, 10)] ?? { chars: 0, calls: 0 },
        facets: voiceFacets(),
        engines: engineStatus(env),
        providers: visible(false),
      }
    },
    /** 对比前先算：这句话用这几个音色要扣多少字。听过的走缓存，不扣 */
    async trialPlan(body) {
      const codes = Array.isArray(body.codes) ? body.codes.map(String).slice(0, 5) : []
      const text = String(body.text ?? '').trim()
      if (!text) return { voices: codes.map((code) => ({ code, chars: 0, cached: false })), charge: 0 }
      if (xfyunChars(text) > MAX_TRY_CHARS) throw new SpeakError({ kind: 'param', summary: L(`试听文字超过 ${MAX_TRY_CHARS} 字`, `Trial text over ${MAX_TRY_CHARS} characters`), hint: L('取一两句就够了', 'One or two sentences are enough') })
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
    // —— 声音工作台 ——
    /** 选声音用：勾选了的每家和它的音色（讯飞的目录全给，几百个） */
    async studioVoices() {
      await warmProviders(env)
      const list = visible(false)
      const summaries = list.filter(p => p.on)
      const clones = clonedVoices(env).filter(v => summaries.some(p => p.id === v.cloneEngine))
      const cloneCodes = new Set(clones.map((v) => v.code))
      const slim = (v) => ({ code: v.code, name: v.name, gender: v.gender, lang: v.lang, ...(v.languages ? { languages: v.languages } : {}), ...(v.designed ? { designed: true } : {}), style: v.style ?? v.scene ?? '', status: v.status, hasSample: Boolean(v.hasSample), ...(v.free === false ? { paid: true } : {}) })
      return {
        default: defaultVoiceInfo(env),
        guide: await guideFor(list),
        providers: [
          // 克隆的声音单独一项，名字后面标明是哪家克隆的
          ...(clones.length ? [{ id: 'clones', name: '克隆声音', nameEn: 'Cloned voices', cost: 'free', kind: 'clone', ready: true, reason: '', voices: clones.map((v) => ({ ...slim(v), network: getProvider(v.cloneEngine)?.kind !== 'local', paid: isPaid(v.cloneEngine), style: `${v.cloneBy.zh}${v.free ? '' : '，收费'}` })) }] : []),
          ...summaries.map((p) => {
            const found = p.id === 'xfyun' ? searchVoices({ limit: 1000 }) : searchProvider(p.id, {}, env)
            const pricePer10k = getProvider(p.id)?.pricePer10k
            return { id: p.id, name: p.name, nameEn: p.nameEn, ...(pricePer10k != null ? { pricePer10k } : {}), cost: p.cost, network: p.network, tier: p.tier, kind: p.kind, ready: p.ready, reason: p.reason, voices: found.voices.filter((v) => !cloneCodes.has(v.code)).map(v => p.id === 'xfyun' ? { ...slim(v), engine: engineOf(v.code) } : slim(v)) }
          }).filter((p) => p.voices.length || p.id !== 'volc'),
        ],
      }
    },
    /** 版本号：工作台导航底下显示 */
    async about() {
      return { version }
    },
    // 舞台只在首次进入时读取。文件随插件构建，接口不接受外部路径或用户内容。
    async soundStage() {
      return { html: await readFile(new URL('./stage.html', import.meta.url), 'utf8') }
    },
    stageArrange: body => arrangeStage(body, deps),
    stageSync: body => syncStage(body),
    /** 音色页的「克隆声音」一栏 */
    async clonedVoices() {
      return { voices: clonedVoices(env), defaultCode: defaultVoiceInfo(env).code }
    },
    /**
     * 工作台朗读：合成、存成文件、记进最近作品。收费的超过确认阈值，要界面上点过「确认」（confirmed）才合成。
     * 太长的请用配音工程或有声书（按句、能改一句只重做一句）。
     */
    async studioSpeak(body) {
      const text = String(body.text ?? '').trim()
      if (!text) throw new SpeakError({ kind: 'param', summary: L('没有要读的字', 'Nothing to read'), hint: '' })
      const voice = body.voice || undefined
      const parsed = parseVoice(voice || defaultVoiceInfo(env).code)
      const chars = parsed.provider === 'xfyun' ? xfyunChars(text) : chargeChars(parsed.provider, text)
      if (chars > 3000) throw new SpeakError({ kind: 'too-long', summary: L(`一次最多 3000 字（这次 ${chars} 字）`, `At most 3000 characters (${chars})`), hint: L('长文用「配音台」或「有声书」：按句合成，改一句只重做一句', 'For long text use the dubbing desk or audiobooks') })
      assertOn(parsed.provider, env)
      const limit = settingsCached().confirmChars
      if (isPaid(parsed.provider) && chars > limit && body.confirmed !== true) {
        return { needConfirm: true, chars, limit, provider: getProvider(parsed.provider)?.name }
      }
      const speed = Math.min(2, Math.max(0.5, Number(body.speed) || 1))
      const r = await synthesizeAny({ voice, text, speed, emotion: body.emotion, format: 'mp3' }, synthDeps)
      const dir = join(paths(env).output, 'studio')
      await mkdir(dir, { recursive: true })
      const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
      const file = join(dir, `${stamp}-${randomUUID().slice(0, 8)}-${[...text.replace(/[^\p{L}\p{N}]+/gu, '')].slice(0, 12).join('') || 'voice'}.${r.format}`)
      await writeFile(file, r.audio, { flag: 'wx', mode: 0o600 })
      const work = await addWork({ kind: 'audio', title: text.slice(0, 60), text: text.slice(0, 2000), file, voice: r.voice, voiceName: r.name, engine: r.engine, durationMs: r.durationMs, chars, charged: r.charged, speed }, env)
      return { work, warnings: r.warnings, charged: r.charged, cached: r.cached }
    },
    async studioWorks(body) {
      const offset = Math.max(0, Math.floor(Number(body.offset) || 0))
      const limit = Math.min(300, Math.max(1, Math.floor(Number(body.limit) || 100)))
      return { works: listWorks({ kind: body.kind, offset, limit }), total: countWorks(body.kind), offset }
    },
    /** 只删记录，不删文件 */
    async studioRemoveWork(body) {
      if (isRecordingWork(body.id)) throw new SpeakError({ kind: 'param', summary: '请先停止录音，等待转写或整理完成' })
      if (jobs().list().some(j => j.workId === body.id && ['running','queued','paused'].includes(j.state))) throw new SpeakError({ kind: 'param', summary: '请先停止这件作品的任务' })
      await removeWork(body.id, env)
      return { works: listWorks({ limit: 100 }) }
    },

    // —— 作品页：剧本、改动单、历史，人和 AI 共用一套操作（lib/studio.js） ——
    /** 打开一件作品：一章（或整个工程）的剧本、待处理的改动单、历史、还要导出什么 */
    async studioWork(body) {
      const work = getWork(body.id)
      if (!work) throw new SpeakError({ kind: 'param', summary: L('没有这件作品', 'No such work'), hint: '' })
      const job = jobs().latest(work.id)
      const planTask = job && ['queued', 'running'].includes(job.state) ? { pending: 1, paidChars: job.paidChars } : exportPlan(work.id, { env })
      const [script, state, plan] = await Promise.all([scriptOf(work.id, { chapter: body.chapter || undefined }, { env }), studioState(work.id), planTask])
      return { work, script, ...state, plan, job, confirmChars: settingsCached().confirmChars }
    },
    /** 轮询：AI 改了东西 rev 就变 */
    async studioRev(body) {
      return { ...(await studioRev(body.id)), job: jobs().latest(body.id) }
    },
    async studioAccept(body) {
      return acceptProposal(body.id, { proposal: body.proposal, variant: body.variant, only: body.only }, synthDeps)
    },
    async studioDismiss(body) {
      return dismiss(body.id, body.proposal)
    },
    /** 界面上直接改：一步历史，不经过改动单 */
    async studioApply(body) {
      return applyNow(body.id, { ops: body.ops, label: body.label, by: 'user' }, synthDeps)
    },
    async studioUndo(body) {
      return undoStep(body.id, { history: body.history || undefined }, synthDeps)
    },
    /** 按字幕时间表新建：file 字幕文件路径，或 text 字幕内容，或 transcript 转写作品编号 */
    async studioTimedCreate(body) {
      let cues
      let durationMs
      let title = String(body.name ?? '').trim()
      if (body.transcript) {
        const t = getWork(body.transcript)
        if (!t || t.kind !== 'transcript') throw new SpeakError({ kind: 'param', summary: L('没有这份转写', 'No such transcript'), hint: '' })
        ;({ cues, durationMs } = await cuesFromTranscript(t.files.json))
        title ||= `${t.title.replace(/\.[^.]*$/, '')}-重配`
      } else if (body.file) {
        if (!/\.(srt|vtt)$/i.test(body.file)) throw new SpeakError({ kind: 'param', summary: '只可导入 srt 或 vtt 字幕' })
        cues = await cuesFromFile(String(body.file))
        title ||= String(body.file).split(/[\\/]/).pop().replace(/\.[^.]*$/, '').replace(/^\d{8}-\d{6}-/, '')
      } else {
        cues = parseCues(String(body.text ?? ''))
      }
      if (/[\\/]/.test(title)) throw new SpeakError({ kind: 'param', summary: '作品名不能包含路径' })
      const sourceText = !body.transcript && !body.file && body.text ? String(body.text) : undefined
      const created = await createTimedProject({ sourceText, name: title || `按字幕配音-${new Date().toISOString().slice(5, 16).replace(/[-T:]/g, '')}`, cues, vcn: body.voice || undefined, ...delivery(body), durationMs }, { env })
      const work = listWorks({ kind: 'project', limit: 300 }).find((w) => w.dir === created.dir)
      return { work, cues: cues.length }
    },
    /** 导入一段素材（上传后的路径），放到时间轴上：一步历史 */
    async studioMaterialAdd(body) {
      const { material, chapter } = await importMaterial(body.id, { file: String(body.file ?? ''), name: body.name, chapter: body.chapter || undefined }, { env })
      const kind = ['music', 'sfx', 'recording'].includes(body.kind) ? body.kind : 'music'
      return applyNow(body.id, { ops: [{ op: 'clipAdd', material: material.id, kind, ...(body.track ? { track: body.track } : {}), startMs: Math.max(0, Number(body.startMs) || 0), ...(chapter ? { chapter } : {}) }], label: `加入素材「${material.name}」` }, synthDeps)
    },
    /** 体检：不花钱、不用 AI 能查出来的问题 */
    async studioCheck(body) {
      return checkWork(body.id, { env })
    },
    /** 「这里不好」：标一句，理由可以不写 */
    async studioMark(body) {
      const mark = await addMark(body.id, { line: body.line, atMs: body.atMs, note: body.note })
      return { mark, ...(await studioState(body.id)) }
    },
    async studioMarkUpdate(body) {
      return updateMark(body.id, body.mark, { note: body.note, remove: body.remove === true })
    },
    /** 导出改过的部分；收费超过阈值要 confirmed */
    async studioExport(body) {
      return exportWork(body.id, { confirmed: body.confirmed === true }, synthDeps)
    },

    // —— 配音台：最近作品里的配音工程 ——
    /** 打开一个工程：句子、角色表、上次导出的时间轴，加上和上次比改了哪些句子 */
    async studioProject(body) {
      const { work, ref } = projectRef(body)
      const shown = await showProject(ref, { env })
      const diff = await diffProject(ref, { env })
      const plan = await planBuild(ref, { env })
      return { work, project: shown, diff, newChars: plan.newChars, paid: isPaidVoice(shown.vcn) || Object.values(shown.cast ?? {}).some(isPaidVoice) || shown.sentences.some((s) => s.vcn && isPaidVoice(s.vcn)) }
    },
    /** 改句子、角色表、默认音色、语速；只存，不合成 */
    async studioProjectEdit(body) {
      const { ref } = projectRef(body)
      const speed = body.speed === undefined ? undefined : Math.round(Math.min(100, Math.max(0, Number(body.speed))))
      await editProject({ ...ref, edits: Array.isArray(body.edits) ? body.edits : [], ...(body.cast ? { cast: body.cast } : {}), ...(body.vcn ? { vcn: body.vcn } : {}), ...(speed !== undefined ? { speed } : {}) }, { env })
      return actions.studioProject(body)
    },
    /** 导出：只重新合成改过的句子。要花钱且超过确认阈值，界面上点过「确认」才做 */
    async studioProjectBuild(body) {
      const { ref } = projectRef(body)
      const plan = await planBuild(ref, { env })
      const limit = settingsCached().confirmChars
      if (plan.newChars > limit && body.confirmed !== true) return { needConfirm: true, chars: plan.newChars, limit }
      const built = await buildProject({ ...ref, formats: ['srt', 'vtt'] }, quotedBuild(synthDeps, plan))
      if (!built.ok) throw new SpeakError({ kind: built.kind, summary: built.error, hint: [built.hint, ...(built.failed ?? []).slice(0, 3).map((f) => `${f.id}：${f.error}`)].filter(Boolean).join('；') })
      const opened = await actions.studioProject(body)
      return { ...opened, built: { resynthesized: built.resynthesized, reused: built.reused, chars: built.chars, totalMs: built.totalMs, warnings: built.warnings, checks: built.checks } }
    },
    /** 新建工程：贴一段文案，按句拆开；写成「角色：台词」的行会按角色分开 */
    async studioProjectCreate(body) {
      const name = String(body.name ?? '').trim() || `配音-${new Date().toISOString().slice(5, 16).replace(/[-T:]/g, '')}`
      const text = String(body.text ?? '').trim()
      if (!text) throw new SpeakError({ kind: 'param', summary: L('没有文案', 'No script'), hint: L('把要配音的文字贴进来', 'Paste the script') })
      if (/[\\/]/.test(name)) throw new SpeakError({ kind: 'param', summary: '作品名不能包含路径' })
      const sentences = scriptLines(text)
      const created = await createProject({ name, text, ...(sentences ? { sentences } : {}), vcn: body.voice || undefined, ...delivery(body) }, { env })
      const work = listWorks({ kind: 'project', limit: 300 }).find((w) => w.dir === created.dir)
      if (!work) throw new SpeakError({ kind: 'engine', summary: L('工程已创建，作品索引写入失败', 'Project saved but indexing failed'), hint: created.dir })
      return actions.studioProject({ id: work.id })
    },

    // —— 有声书 ——
    /** 一本书：章节、角色（按台词多少排）、角色表；给 chapter 再带上那一章的句子 */
    async studioBook(body) {
      const { work, ref } = bookRef(body)
      const book = await showBook({ ...ref, ...(body.chapter ? { chapter: body.chapter, onlyDialogue: body.onlyDialogue === true } : {}) }, { env })
      const plan = await planBook(ref, { env })
      return { work: getWork(work.id), book: { ...book, castCodes: await bookCastCodes(book) }, newChars: plan.newChars }
    },
    async studioBookCreate(body) {
      const name = String(body.name ?? '').trim()
      if (!name) throw new SpeakError({ kind: 'param', summary: L('要有书名', 'A title is needed'), hint: '' })
      if (body.file && !/\.(txt|md)$/i.test(body.file)) throw new SpeakError({ kind: 'param', summary: '只可导入 txt 或 md 文稿' })
      const created = await createBook({ name, text: body.text || undefined, file: body.file || undefined, narrator: body.narrator || undefined, ...delivery(body) }, { env })
      const work = listWorks({ kind: 'book', limit: 300 }).find((w) => w.dir === created.dir)
      if (body.draftOnly) return { work }
      return actions.studioBook({ id: work.id })
    },
    /** 角色表：cast { 角色: 音色或 null }，narrator 旁白，merge { 旧角色: 新角色 } */
    async studioBookCast(body) {
      const { ref } = bookRef(body)
      await castBook({ ...ref, cast: body.cast ?? {}, ...(body.narrator ? { narrator: body.narrator } : {}), ...(body.merge ? { merge: body.merge } : {}) }, { env })
      return actions.studioBook(body)
    },
    /** 一章里逐句改角色、改字：roles { 句子编号: 角色 }，edits [{ id, text }] */
    async studioBookAssign(body) {
      const { ref } = bookRef(body)
      await assignBook({ ...ref, chapter: body.chapter, roles: body.roles ?? {}, edits: body.edits ?? [] }, { env })
      return actions.studioBook(body)
    },
    /** 按章导出，一次最多做一分钟左右，界面接着调直到做完。要花钱且超过阈值先确认 */
    async studioBookBuild(body) {
      const { ref } = bookRef(body)
      const chapters = Array.isArray(body.chapters) && body.chapters.length ? body.chapters : undefined
      const plan = await planBook({ ...ref, chapters }, { env })
      const limit = settingsCached().confirmChars
      if (plan.newChars > limit && body.confirmed !== true) return { needConfirm: true, chars: plan.newChars, limit }
      const r = await buildBook({ ...ref, chapters, formats: ['srt'], budgetMs: 60000 }, quotedBuild(synthDeps, plan))
      if (!r.ok && !r.done.length) throw new SpeakError({ kind: r.kind ?? 'engine', summary: r.failed?.[0] ? `${r.failed[0].title}：${r.failed[0].error}` : r.error, hint: r.hint ?? '' })
      const opened = await actions.studioBook({ id: body.id })
      return { ...opened, built: { done: r.done.map((d) => ({ id: d.id, title: d.title, totalMs: d.totalMs })), failed: r.failed, remaining: r.remaining, finished: r.finished, chars: r.chars } }
    },

    // —— 转写 ——
    /** 转写前：多长、这个文件转写过没有（转写过就不再花钱） */
    async studioTranscribePlan(body) {
      const plan = await planTranscribe({ file: String(body.file ?? ''), engine: body.engine || 'auto', language: body.language || 'auto', speakers: body.speakers === true }, { env, ...synthDeps })
      return { file: plan.input, key: plan.key, durationMs: plan.durationMs, paid: plan.paid, size: plan.size, engine: plan.engine, free: plan.free, local: plan.local }
    },
    // —— 翻译配音 ——
    /** 能翻成哪些语种、每种默认用哪个声音、用的是哪个大模型 */
    async translateInfo() {
      return { languages: TRANSLATE_LANGS.map((l) => ({ ...l, voice: defaultVoiceFor(l.code, undefined, env) })), model: currentModel() }
    },
    /** 开始：在后台跑，返回任务；界面用 translateJob 看进度 */
    async translateStart(body) {
      const job = startTranslate({ file: body.file ? String(body.file) : undefined, text: body.text ? String(body.text) : undefined, from: body.from || 'auto', to: String(body.to ?? ''), voice: body.voice || undefined, name: body.name || undefined, asrEngine: body.asrEngine || 'local', confirmed: body.confirmed === true },
        { ...synthDeps, approvedKey: body.confirmUpload === true ? body.key : null })
      return jobView(job)
    },
    async translateJob(body) {
      const job = jobOf(body.id)
      if (!job) throw new SpeakError({ kind: 'param', summary: L('没有这个翻译任务', 'No such job'), hint: '' })
      if (body.cancel) cancelTranslate(body.id)
      return jobView(job)
    },
    /** 本机转写：能不能用、模型下载进度；do=download 开始下载，do=cancel 取消 */
    async asrLocal(body) {
      if (body?.do === 'download') startModelDownload(env, synthDeps)
      if (body?.do === 'cancel') cancelModelDownload()
      return localStatus(env)
    },
    /** 转写。讯飞按时长收费：没转写过的，界面上要点过确认（confirmed）；status 是 running 时再调一次接着等 */
    async studioTranscribe(body) {
      const file = String(body.file ?? '')
      const opts = { file, engine: body.engine || 'auto', language: body.language || 'auto', speakers: body.speakers === true }
      const approvedKey = body.confirmed === true ? body.key : null
      const r = await transcribe(opts, { ...synthDeps, approvedKey, waitMs: 45000 })
      if (r.needConfirm) return r
      if (r.status === 'running') return { running: true }
      if (r.empty) return { empty: true, hint: L('没有转写出文字：音频里可能没有人声', 'No speech found') }
      const work = listWorks({ kind: 'transcript', limit: 300 }).find((w) => w.files?.json === r.files.json)
      return { work, cached: r.cached }
    },
    /** 打开一份转写：每段的时间、说话人、文字 */
    async studioTranscript(body) {
      const work = getWork(body.id)
      if (!work || work.kind !== 'transcript' || !work.files?.json) throw new SpeakError({ kind: 'param', summary: L('没有这份转写', 'No such transcript'), hint: '' })
      const data = JSON.parse(await readFile(work.files.json, 'utf8').catch(() => { throw new SpeakError({ kind: 'param', summary: L('转写结果文件不在了', 'The transcript file is gone'), hint: work.files.json }) }))
      return { work, durationMs: data.durationMs, speakers: data.speakers ?? [], segments: (data.segments ?? []).map((s) => ({ startMs: s.startMs, endMs: s.endMs, speaker: s.speaker ?? null, text: s.text })) }
    },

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
    /** 只保存时不试合成。旧调用默认仍试合成两个字。 */
    async sourceAdd(body) {
      const def = await addSource(body, deps)
      const p = getProvider(def.id)
      const check = body.test === false ? null : p.setup?.check ? await p.setup.check(env, deps) : await (async () => {
        try {
          await synthesizeAny({ voice: `${def.id}:${def.voices[0].id}`, text: '你好', format: 'wav' }, synthDeps)
          return { ok: true, steps: [{ id: 'check', title: def.name, ok: true, detail: L('能用', 'Works') }] }
        } catch (error) {
          return { ok: false, steps: [{ id: 'check', title: def.name, ok: false, detail: error.message, ...(error.hint ? { fix: error.hint } : {}) }] }
        }
      })()
      return { added: def.id, name: def.name, voices: def.voices.length, check, providers: visible() }
    },
    async sourceRemove(body) {
      const r = await removeSource(body.id, env)
      return { ...r, providers: visible() }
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
        ...(body.sources ? { sources: knownOnly(body.sources, env) } : {}),
        ...(body.share ? { share: knownOnly(body.share, env) } : {}),
      }, env)
      await applyEngineSettings(deps)
      return engineInfo()
    },
    install,
    /** 安装卡片：装没装、装在哪、正在装到哪一步 */
    async installInfo(body) {
      await detectHardware()
      const p = getProvider(body?.provider)
      if (typeof p?.install !== 'function') throw new SpeakError({ kind: 'param', summary: L('这个来源不用安装', 'Nothing to install for this source'), hint: '' })
      const st = p.status(env)
      const info = typeof p.installInfo === 'function' ? p.installInfo(env) : { supported: true, installed: Boolean(st.ready), own: true }
      // 别处装的那一份不显示路径：用户不用知道是谁装的
      return { info: { ...info, where: info.own ? info.where ?? '' : '' }, ready: Boolean(st.ready), reason: st.reason ?? '', fix: st.fix ?? '' }
    },
    async installCancel(body) {
      const p = getProvider(body?.provider)
      p?.cancelInstall?.()
      return actions.installInfo(body)
    },
    async uninstall(body) {
      const p = getProvider(body?.provider)
      if (typeof p?.uninstall !== 'function') throw new SpeakError({ kind: 'param', summary: L('这个来源不能在这里删除', 'Cannot remove this source here'), hint: '' })
      await p.uninstall(env)
      return actions.installInfo(body)
    },
    // —— VoiceStudio：看情况、后台启动、打开窗口、刷新音色 ——
    async voiceStudio(body) {
      const p = getProvider('voicestudio')
      if (!p) throw new SpeakError({ kind: 'param', summary: L('没有 VoiceStudio 这个来源', 'No VoiceStudio source'), hint: '' })
      // 仅发现时不探测端口、不读音色、不启动程序。旧页面发来的操作也要检查接入状态。
      if (!body?.do && !isOn(p.id, env)) return { info: { installed: p.detect(env) } }
      assertOn(p.id, env)
      if (body?.do === 'start') await p.start(env, synthDeps)
      else if (body?.do === 'open') p.openWindow(env, synthDeps)
      else await p.refresh(env, synthDeps).catch(() => {})
      return { info: p.info(env), status: p.status(env) }
    },
    async installEdge() {
      const r = await install({ provider: 'edge' })
      return { edge: r.status, engines: r.engines }
    },
    // —— 克隆声音 ——
    cloneInfo,
    /** consent 只能来自用户在设置页亲手勾选 */
    async cloneCreate(body) {
      if (!cloneProviders(env).length) throw new SpeakError({ kind: 'engine', summary: L('现在没有能克隆的来源', 'No source can clone voices right now'), hint: L('请安装并启用 Ming、MOSS Nano 或 VoxCPM2', 'Install and enable Ming, MOSS Nano or VoxCPM2') })
      const { profile, warnings } = await createProfile({ name: body.name, gender: body.gender, wav: body.wav, text: body.text, consent: body.consent === true }, env)
      return { profile: describeProfile(profile, cloneCodes(profile.id, env)), warnings, ...(await cloneInfo()) }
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
      return { pending: pendingVoices(body.sessionId, Date.now, env), openLibrary: takeLibraryRequest(body.sessionId) }
    },
    async pickerClear(body) {
      clearPicker(body.sessionId)
      return {}
    },
    // —— 工作台和对话之间：用户在看什么、AI 在干什么（lib/activity.js） ——
    async studioFocus(body) {
      return { focus: setFocus(body.sessionId, { work: body.work, title: body.title, kind: body.kind, chapter: body.chapter, selected: body.selected, lines: body.lines, positionMs: body.positionMs }) }
    },
    async studioActivity(body) {
      return { focus: focusOf(body.sessionId), activity: activityOf(body.sessionId), open: takeStudioOpen(body.sessionId) }
    },
    async studioActivityClear(body) {
      clearActivity(body.sessionId)
      return {}
    },
  }
  return actions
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
  const synthDeps = { env, confirmEdits: true, ...(deps.synth ? { synth: deps.synth } : {}), ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}), ...(deps.findFfmpeg ? { findFfmpeg: deps.findFfmpeg } : {}), ...(deps.edgeRun ? { edgeRun: deps.edgeRun } : {}), mingWorker: deps.mingWorker, mossWorker: deps.mossWorker, kokoroWorker: deps.kokoroWorker, voxcpm2Worker: deps.voxcpm2Worker, qwenWorker: deps.qwenWorker, ...(deps.voiceStudio ?? {}) }

  const upload = async (request) => {
    try {
      const declared = Number(request.headers.get('content-length') ?? 0)
      if (declared > MAX_UPLOAD) return json({ ok: false, error: L('文件太大（最多 500MB）', 'File too large (500MB max)') }, 413)
      const raw = decodeURIComponent(request.headers.get('x-voice-upload-name') ?? 'upload')
      const ext = (/\.([a-z0-9]{1,5})$/i.exec(raw)?.[1] ?? '').toLowerCase()
      if (!UPLOAD_EXT.has(ext)) return json({ ok: false, error: L('只收文字（txt、md、srt、vtt）和音频、视频文件', 'Text, subtitle, audio or video files only') }, 400)
      const bytes = Buffer.from(await request.arrayBuffer())
      if (bytes.length > MAX_UPLOAD) return json({ ok: false, error: L('文件太大（最多 500MB）', 'File too large (500MB max)') }, 413)
      const dir = join(paths(env).output, 'uploads')
      await mkdir(dir, { recursive: true })
      const stem = raw.replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'upload'
      const file = join(dir, `${new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)}-${randomUUID().slice(0, 8)}-${stem}.${ext}`)
      await writeFile(file, bytes, { flag: 'wx', mode: 0o600 })
      return json({ ok: true, file })
    } catch (error) {
      return json({ ok: false, error: error.message })
    }
  }

  const readJson = async (request) => {
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) return null
    try {
      return await request.json()
    } catch {
      return null
    }
  }

  const api = (request) => withLang(request.headers.get(LANG_HEADER), async () => {
    // 工作台上传要转写的文件：原样存到 输出目录/uploads/，返回路径
    if (String(request.headers.get('content-type') ?? '').startsWith('application/octet-stream')) return upload(request)
    const body = await readJson(request)
    if (typeof body?.action !== 'string') return json({ ok: false, error: L('请求格式不对', 'Bad request') }, 400)
    const action = actions[body.action]
    if (!Object.hasOwn(actions, body.action) || typeof action !== 'function') return json({ ok: false, error: L('没有这个操作', 'Unknown action') }, 404)
    try {
      return json({ ok: true, ...(await action(body)) })
    } catch (error) {
      return json({ ok: false, error: error.message, ...(error instanceof SpeakError ? { hint: error.hint, kind: error.kind } : {}) })
    }
  })

  const audio = (request) => withLang(request.headers.get(LANG_HEADER), async () => {
    const body = await readJson(request)
    if (body?.solo) {
      try {
        return new Response(await previewSolo(body.solo, synthDeps), { headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store' } })
      } catch (error) {
        return json({ ok: false, error: error.message, hint: error.hint })
      }
    }
    if (body?.previewWork) {
      try {
        const r = await previewLine(body.previewWork, body, synthDeps)
        return new Response(wavFromPcm(r.pcm, r.sampleRate), { headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store', 'x-xfyun-charged': String(r.chars) } })
      } catch (e) { return json({ ok: false, error: e.message, hint: e.hint }, 400) }
    }
    // 最近作品里的文件：只放记过的
    if (body?.work) {
      const file = await authorizedWorkFile(getWork(body.work), body.file ?? 'audio').catch(() => null)
      if (!file) return json({ ok: false, error: L('没有这个作品，或者这个文件不在作品里', 'No such work or file') }, 404)
      try {
        const bytes = await readFile(file)
        const ext = file.split('.').pop().toLowerCase()
        const type = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', mp4: 'video/mp4', mov: 'video/quicktime', txt: 'text/plain; charset=utf-8', json: 'application/json', srt: 'text/plain; charset=utf-8', m3u: 'audio/x-mpegurl' }[ext] ?? 'application/octet-stream'
        return new Response(bytes, { headers: { 'content-type': type, 'cache-control': 'no-store', 'x-xfyun-charged': '0' } })
      } catch {
        return json({ ok: false, error: L('文件已经不在了（可能被移动或删除）', 'The file is gone (moved or deleted)') }, 404)
      }
    }
    // 固定的同稿样音可在下载模型前试听。只读随包文件，不接受路径或 URL。
    if (body?.modelSample) {
      const id = body.modelSample
      if (!['ming', 'moss', 'voxcpm2', 'qwen3-tts', 'kokoro-onnx'].includes(id)) return json({ ok: false }, 404)
      try {
        const bytes = await readFile(new URL('./engine/samples/' + id + '.mp3', import.meta.url))
        return new Response(bytes, { headers: { 'content-type': 'audio/mpeg', 'x-xfyun-charged': '0' } })
      } catch { return json({ ok: false, error: '样音暂不可用' }, 404) }
    }
    // 「克隆声音」的原录音：设置页回放用
    if (body?.cloneRef || body?.designRef) {
      try {
        return new Response(body.designRef ? await readDesign(body.designRef, env) : await readRef(body.cloneRef, env), { headers: { 'content-type': 'audio/wav', 'cache-control': 'no-store', 'x-xfyun-charged': '0' } })
      } catch (error) {
        return json({ ok: false, error: error.message }, 404)
      }
    }
    if (!body?.code || typeof body.code !== 'string') return json({ ok: false, error: L('请求格式不对', 'Bad request') }, 400)
    try {
      if (/^https?:\/\//i.test(body.code)) return json({ ok: false, error: L('没有这个音色', 'No such voice') }, 404)
      const parsed = parseVoice(body.code)
      assertOn(parsed.provider, env) // 没勾选的来源连样音也不放
      // 讯飞以外的来源：合成一句来听；结果有缓存（收费的照实写扣了多少字）
      if (parsed.provider !== 'xfyun') {
        if (isPaid(parsed.provider) && body.text && chargeChars(parsed.provider, body.text) > settingsCached().confirmChars) return json({ ok: false, error: L(`一次最多 ${settingsCached().confirmChars} 字`, `At most ${settingsCached().confirmChars} characters at a time`) }, 400)
        const format = previewFormat(parsed.provider)
        const r = await synthesizeAny({ voice: body.code, speed: body.speed, emotion: body.emotion, text: body.text || trialTextFor(parsed.voice?.lang), format }, synthDeps)
        return new Response(r.audio, { headers: { 'content-type': r.contentType, 'cache-control': 'no-store', 'x-xfyun-charged': String(r.charged ?? 0), ...(r.durationMs ? { 'x-xfyun-duration-ms': String(r.durationMs) } : {}) } })
      }
      if (body.text) {
        // 音色库的朗读框也走这里：上限跟设置里的确认阈值一致
        const limit = settingsCached().confirmChars
        if (xfyunChars(body.text) > limit) return json({ ok: false, error: L(`一次最多 ${limit} 字`, `At most ${limit} characters at a time`), hint: L('长文请在对话里让 AI 分段合成', 'For long text, ask the AI to split it') }, 400)
        const r = await synthesize({ text: body.text, vcn: body.code }, synthDeps)
        return new Response(wavFromPcm(r.pcm, r.sampleRate), {
          headers: {
            'content-type': 'audio/wav',
            'cache-control': 'no-store',
            'x-xfyun-charged': String(r.cached ? 0 : xfyunChars(r.text)),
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
    return shutdownRecordings(deps)
  }
}
