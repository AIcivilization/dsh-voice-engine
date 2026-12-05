// lib/engine/voicestudio.js — 本机：VoiceStudio（用户自己装的桌面程序）
//
// VoiceStudio 自带一个只在本机能连的后台服务（默认 127.0.0.1:3900，不要密钥），说 OpenAI 的语音格式：
//   GET  /health                 { status: 'ok', version }，回应头带 X-OmniVoice-Backend
//   GET  /v1/audio/voices        { voices: [{ voice_id, name, type: 'profile'|'openai_alias', language }] }
//   POST /v1/audio/speech        { input, voice, response_format, speed } → 音频
// 它把后台的地址写在「用户数据目录/backend.json」：{ schema: 1, url, stage?, window?, remote? }。
// 后台没开时，用 `open -a VoiceStudio.app --args --voicestudio-background` 在后台拉起来：不弹窗口，
// 只在菜单栏有个图标，空闲 10 分钟自己退出。第一次要用户自己打开它、完成设置（下载模型、接受许可）。
//
// 我们只连它的本机接口，不带它的代码，也不碰它的模型。

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import http from 'node:http'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { SpeakError } from '../speak.js'
import { decodeWav, messageOf, postJson } from './providers/http.js'

export const DEFAULT_URL = 'http://127.0.0.1:3900'
export const DOWNLOAD_URL = 'https://github.com/debpalash/VoiceStudio/releases/latest'
export const HOME_URL = 'https://voicestudio.sh'
const BACKGROUND_FLAG = '--voicestudio-background'
const START_BUDGET_MS = 180000 // 冷启动要加载模型，慢的电脑一两分钟
const HEALTH_TTL_MS = 15000
const VOICES_TTL_MS = 60000

const home = (env) => env.HOME || homedir()

/** VoiceStudio 的用户数据目录（backend.json 在这里） */
export function userDataDir(env = process.env, platform = process.platform) {
  if (env.VOICESTUDIO_USER_DATA) return env.VOICESTUDIO_USER_DATA
  if (platform === 'darwin') return join(home(env), 'Library/Application Support/VoiceStudio')
  if (platform === 'win32') return join(env.APPDATA || join(home(env), 'AppData/Roaming'), 'VoiceStudio')
  return join(env.XDG_CONFIG_HOME || join(home(env), '.config'), 'VoiceStudio')
}

/** 装在哪：找得到就返回路径 */
export function findApp(env = process.env, platform = process.platform, exists = existsSync) {
  const candidates = env.VOICESTUDIO_DESKTOP_APP ? [env.VOICESTUDIO_DESKTOP_APP]
    : platform === 'darwin' ? [join(home(env), 'Applications/VoiceStudio.app'), '/Applications/VoiceStudio.app']
      : platform === 'win32' ? [join(env.LOCALAPPDATA || join(home(env), 'AppData/Local'), 'Programs/VoiceStudio/VoiceStudio.exe')]
        : ['/usr/bin/voicestudio', '/opt/VoiceStudio/voicestudio', join(home(env), '.local/bin/voicestudio')]
  return candidates.find((p) => exists(p)) ?? null
}

/** 读 backend.json；本机记录只认 127.0.0.1 这类地址，别的一律不认 */
export async function readDiscovery(env = process.env, platform = process.platform) {
  try {
    const record = JSON.parse(await readFile(join(userDataDir(env, platform), 'backend.json'), 'utf8'))
    if (!record || record.schema !== 1 || typeof record.url !== 'string') return null
    const url = new URL(record.url)
    if (record.remote || url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]', '::1'].includes(url.hostname)) return { ...record, usable: false }
    return { ...record, usable: true }
  } catch {
    return null
  }
}

/** GET 一个本机地址，返回 { status, headers, body } */
function getLocal(url, { timeoutMs = 2000, fetchImpl } = {}) {
  if (fetchImpl) {
    return fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) })
      .then(async (res) => ({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) }))
  }
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }))
      res.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', reject)
  })
}

/** 这个地址上是不是一个正常的 VoiceStudio 后台；是就返回版本号 */
export async function healthOf(url, deps = {}) {
  try {
    const res = await getLocal(`${url.replace(/\/+$/, '')}/health`, { fetchImpl: deps.fetchImpl })
    const marker = res.headers['x-omnivoice-backend']
    const data = JSON.parse(res.body.toString('utf8'))
    return res.status === 200 && marker && data?.status === 'ok' ? String(data.version ?? '') || 'ok' : null
  } catch {
    return null
  }
}

// —— 现在的情况：缓存一下，免得每句话都去问 ——
const state = { url: null, version: '', checkedAt: 0, stage: '', starting: null, voices: null, voicesAt: 0, voicesLoading: null, error: '' }
export function _resetVoiceStudio() {
  Object.assign(state, { url: null, version: '', checkedAt: 0, stage: '', starting: null, voices: null, voicesAt: 0, voicesLoading: null, error: '' })
}

/** 找正在运行的后台：先看 backend.json 里的地址，再试默认端口 */
export async function findBackend(env = process.env, deps = {}) {
  const record = await readDiscovery(env, deps.platform)
  state.stage = record?.stage ?? ''
  const urls = [...(record?.usable ? [record.url] : []), ...(env.VOICESTUDIO_USER_DATA ? [] : [DEFAULT_URL])]
  for (const url of [...new Set(urls)]) {
    const version = await healthOf(url, deps)
    if (version) {
      Object.assign(state, { url, version, checkedAt: Date.now(), error: '' })
      return { url, version, record }
    }
  }
  Object.assign(state, { url: null, version: '', checkedAt: Date.now() })
  return { url: null, record }
}

const setupError = () => new SpeakError({ kind: 'engine', summary: 'VoiceStudio 还没完成设置', hint: '请用户打开 VoiceStudio 一次，完成设置、下载模型；之后就能在后台自动用了' })

/** 拉起后台（不弹窗口）并等它就绪。几处同时要用时只拉一次 */
export function startBackend(env = process.env, deps = {}) {
  if (state.starting) return state.starting
  state.starting = (async () => {
    const app = findApp(env, deps.platform, deps.exists)
    if (!app) throw new SpeakError({ kind: 'engine', summary: '这台电脑上没装 VoiceStudio', hint: `到 ${DOWNLOAD_URL} 下载安装，打开一次完成设置` })
    const before = await readDiscovery(env, deps.platform)
    const platform = deps.platform ?? process.platform
    const [cmd, args] = platform === 'darwin' && app.endsWith('.app') ? ['/usr/bin/open', ['-g', '-a', app, '--args', BACKGROUND_FLAG]] : [app, [BACKGROUND_FLAG]]
    const child = (deps.spawnImpl ?? spawn)(cmd, args, { detached: true, stdio: 'ignore' })
    child?.unref?.()
    const budget = deps.startBudgetMs ?? START_BUDGET_MS
    const sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
    for (const started = Date.now(); Date.now() - started < budget;) {
      const found = await findBackend(env, deps)
      if (found.url) return found
      const record = found.record
      const changed = record && JSON.stringify(record) !== JSON.stringify(before)
      if (changed && record.stage === 'setup_required') throw setupError()
      if (changed && ['failed', 'crashed', 'port_in_use'].includes(record.stage)) throw new SpeakError({ kind: 'engine', summary: 'VoiceStudio 的后台没起来', hint: '请用户打开 VoiceStudio 看看哪里出了问题' })
      await sleep(deps.pollMs ?? 500)
    }
    throw new SpeakError({ kind: 'engine', summary: `VoiceStudio ${Math.round(budget / 1000)} 秒还没启动好`, hint: '请用户打开 VoiceStudio 看看进度' })
  })().finally(() => { state.starting = null })
  return state.starting
}

/** 要用时：开着就用，没开就在后台拉起来 */
export async function ensureBackend(env = process.env, deps = {}) {
  if (state.url && Date.now() - state.checkedAt < HEALTH_TTL_MS) return state.url
  const found = await findBackend(env, deps)
  if (found.url) return found.url
  // 装了但上次就停在「还没设置」：拉起来也没用，直接请用户打开它。没装的话 startBackend 会说没装
  if (found.record?.stage === 'setup_required' && findApp(env, deps.platform, deps.exists)) throw setupError()
  return (await startBackend(env, deps)).url
}

const voiceCacheFile = (env) => join(env.DSH_HOME || join(home(env), '.dsh'), 'dsh-voice-engine', 'cache', 'voicestudio-voices.json')

/** 音色：「默认声音」加上用户在 VoiceStudio 里克隆、设计的声音（voice profile） */
export const DEFAULT_VOICE = { id: 'default', name: '默认声音', gender: 'unknown', lang: 'multi', style: 'VoiceStudio 当前引擎的默认声音' }
export function cachedVoices() {
  return [DEFAULT_VOICE, ...(state.voices ?? [])]
}

/** 后台开着才刷新；没开就用上次存下的（不为了列音色去拉起它） */
export function refreshVoices(env = process.env, deps = {}, { force = false } = {}) {
  if (state.voicesLoading) return state.voicesLoading
  if (!force && state.voices && Date.now() - state.voicesAt < VOICES_TTL_MS) return Promise.resolve(cachedVoices())
  state.voicesLoading = (async () => {
    if (!state.voices) {
      try {
        state.voices = JSON.parse(await readFile(voiceCacheFile(env), 'utf8'))
      } catch {
        state.voices = []
      }
    }
    const url = state.url && Date.now() - state.checkedAt < HEALTH_TTL_MS ? state.url : (await findBackend(env, deps)).url
    if (url) {
      const res = await getLocal(`${url}/v1/audio/voices`, { fetchImpl: deps.fetchImpl, timeoutMs: 4000 }).catch(() => null)
      if (res?.status === 200) {
        const list = (JSON.parse(res.body.toString('utf8'))?.voices ?? [])
          .filter((v) => v?.type === 'profile' && v.voice_id)
          .slice(0, 300)
          .map((v) => ({ id: String(v.voice_id), name: String(v.name || v.voice_id), gender: 'unknown', lang: String(v.language || 'multi'), style: 'VoiceStudio 里的声音' }))
        state.voices = list
        await mkdir(dirname(voiceCacheFile(env)), { recursive: true }).then(() => writeFile(voiceCacheFile(env), JSON.stringify(list))).catch(() => {})
      }
    }
    state.voicesAt = Date.now()
    return cachedVoices()
  })().finally(() => { state.voicesLoading = null })
  return state.voicesLoading
}

/** 合成一段，返回 { pcm, sampleRate } */
export async function voiceStudioSpeak({ text, voice = 'default', speed = 1, signal }, deps = {}) {
  const env = deps.env ?? process.env
  const url = await ensureBackend(env, deps)
  const body = { input: text, voice: voice || 'default', response_format: 'wav', speed: Math.max(0.25, Math.min(4, speed)) }
  // 第一次合成要加载模型，给足时间
  const res = await postJson(`${url}/v1/audio/speech`, body, { timeoutMs: 300000, signal, fetchImpl: deps.fetchImpl })
  if (res.status === 404 && /voice|profile/i.test(messageOf(res.body))) throw new SpeakError({ kind: 'param', summary: `VoiceStudio 里没有这个声音：${voice}`, hint: '用 voice_voices 查 VoiceStudio 现有的声音' })
  if (res.status === 409) throw new SpeakError({ kind: 'param', summary: `VoiceStudio 里有几个声音都叫「${voice}」`, hint: messageOf(res.body) })
  if (res.status === 503 || res.status === 424) throw new SpeakError({ kind: 'engine', summary: `VoiceStudio 现在合成不了：${messageOf(res.body)}`, hint: '多半是还没下载模型：请用户打开 VoiceStudio 看看' })
  if (res.status < 200 || res.status >= 300) throw new SpeakError({ kind: 'engine', summary: `VoiceStudio 出错（HTTP ${res.status}）：${messageOf(res.body)}`, hint: '请用户打开 VoiceStudio 看看' })
  const decoded = decodeWav(res.body)
  if (!decoded?.pcm.length) throw new SpeakError({ kind: 'engine', summary: 'VoiceStudio 返回的不是音频', hint: '请用户打开 VoiceStudio 看看' })
  state.checkedAt = Date.now()
  return decoded
}

/** 给声音来源页和 status 用的现在情况（同步：只看缓存和文件在不在） */
export function voiceStudioSnapshot(env = process.env, deps = {}) {
  const app = findApp(env, deps.platform, deps.exists)
  return {
    installed: Boolean(app),
    app: app ?? '',
    running: Boolean(state.url && Date.now() - state.checkedAt < HEALTH_TTL_MS * 4),
    url: state.url ?? '',
    version: state.version,
    setupRequired: state.stage === 'setup_required',
    starting: Boolean(state.starting),
    voices: (state.voices ?? []).length,
  }
}

/** 打开 VoiceStudio 的窗口（第一次设置、看模型） */
export function openVoiceStudioWindow(env = process.env, deps = {}) {
  const app = findApp(env, deps.platform, deps.exists)
  if (!app) throw new SpeakError({ kind: 'engine', summary: '这台电脑上没装 VoiceStudio', hint: `到 ${DOWNLOAD_URL} 下载安装` })
  const platform = deps.platform ?? process.platform
  const [cmd, args] = platform === 'darwin' && app.endsWith('.app') ? ['/usr/bin/open', ['-a', app]] : [app, []]
  const child = (deps.spawnImpl ?? spawn)(cmd, args, { detached: true, stdio: 'ignore' })
  child?.unref?.()
  return true
}
