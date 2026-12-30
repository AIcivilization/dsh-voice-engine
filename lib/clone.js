// lib/clone.js — 克隆声音：用户自己的声音样本、文字稿和同意记录
//
// 一个「克隆声音」= 一段 4–40 秒的录音（单声道 16 位 wav）+ 录音里说的那段话 + 用户的同意记录。
// 能克隆的来源（registry 里 capabilities.clone）拿它合成：本机 Ming 直接拿录音当参考，不用训练；
// 以后的云端来源要先上传训练，结果记在 providers 里。
//
// 存放：$DSH_HOME/dsh-voice-engine/voices/<编号>/ref.wav，其余信息在 state.json 的 profiles 里（工具守卫是同步的，要内存里有）。
// 同意是硬要求：国内对深度合成有规定，用别人的声音要本人同意，生成的内容要标明是 AI 合成。
// 这里只接受用户在界面上亲自勾选、或在审批框里亲自同意的；模型不能替用户同意。

import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getState, paths, saveState } from './config.js'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { SpeakError, findFfmpeg, wavFromPcm } from './speak.js'
import { decodeWav } from './engine/providers/http.js'

export const MIN_MS = 4000
export const MAX_MS = 40000
export const CLONE_PREFIX = 'clone-'

export const CONSENT_TEXT = '这是我本人的声音，或者我已经得到声音主人的明确同意；用它生成的内容发布时，我会标明是 AI 合成的。'
export const CONSENT_TEXT_EN = 'This is my own voice, or I have clear permission from its owner. When I publish content made with it, I will label it as AI-generated.'

/** 引导录音读的稿子：十几秒，声调和常见音都有 */
export const READING_SCRIPTS = [
  '今天天气不错，我想出去走走。路过街角那家面包店，买了一个刚出炉的面包，香味一直跟着我回到家。',
  '大家好，欢迎收听。这一期我们聊聊怎么把一件小事坚持下去：先定一个很小的目标，每天做一点，慢慢就成了习惯。',
  '春天的早晨，河边的柳树刚刚发芽。几个孩子在草地上放风筝，老人们坐在长椅上聊天，一切都很安静。',
]

const paramError = (summary, hint) => new SpeakError({ kind: 'param', summary, hint })
const profiles = () => {
  const state = getState()
  state.profiles ??= {}
  return state.profiles
}
const dirOf = (id, env) => join(paths(env).root, 'voices', id)
export const refFile = (id, env = process.env) => join(dirOf(id, env), 'ref.wav')

/** 全部「克隆声音」，新的在前 */
export function listProfiles() {
  return Object.values(profiles()).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
}

export const getProfile = (id) => profiles()[String(id ?? '').replace(CLONE_PREFIX, '')] ?? null

/** 合成要的参考：录音文件和它的文字稿 */
export function refOf(id, env = process.env) {
  const p = getProfile(id)
  if (!p) throw paramError(`没有这个「克隆声音」：${id}`, '用 voice_clone 的 list 看有哪些')
  return { wav: refFile(p.id, env), text: p.text }
}

/**
 * 读 wav，算时长和音量，找出会让克隆效果变差的问题。
 * problems 是硬伤（不收），warnings 是提醒（收，但告诉用户）。只认 PCM 16 位。
 */
export function analyzeWav(buf) {
  const problems = []
  const warnings = []
  if (!Buffer.isBuffer(buf) || buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    return { ok: false, problems: ['不是 wav 录音'], warnings }
  }
  let offset = 12
  let fmt = null
  let data = null
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4)
    const size = buf.readUInt32LE(offset + 4)
    const body = offset + 8
    if (id === 'fmt ') fmt = { format: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), sampleRate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) }
    if (id === 'data') data = buf.subarray(body, Math.min(buf.length, body + size))
    offset = body + size + (size % 2)
  }
  if (!fmt || !data || fmt.format !== 1 || fmt.bits !== 16) return { ok: false, problems: ['只收 16 位 PCM 的 wav'], warnings }
  const frames = Math.floor(data.length / (2 * fmt.channels))
  const durationMs = Math.round((frames / fmt.sampleRate) * 1000)
  if (durationMs < MIN_MS) problems.push(`录音太短（${(durationMs / 1000).toFixed(1)} 秒），至少要 ${MIN_MS / 1000} 秒`)
  if (durationMs > MAX_MS) problems.push(`录音太长（${(durationMs / 1000).toFixed(1)} 秒），最多 ${MAX_MS / 1000} 秒，剪一段就够了`)

  // 按 20 毫秒一段看音量：太小、削顶、静音太多都会让克隆出来的声音不像
  let peak = 0
  let sum = 0
  let clipped = 0
  const win = Math.max(1, Math.round(fmt.sampleRate / 50))
  let quiet = 0
  let windows = 0
  let winSum = 0
  for (let i = 0; i < frames; i += 1) {
    let v = 0
    for (let c = 0; c < fmt.channels; c += 1) v += data.readInt16LE((i * fmt.channels + c) * 2)
    v /= fmt.channels * 32768
    const a = Math.abs(v)
    if (a > peak) peak = a
    if (a > 0.99) clipped += 1
    sum += v * v
    winSum += v * v
    if ((i + 1) % win === 0) {
      windows += 1
      if (Math.sqrt(winSum / win) < 0.01) quiet += 1
      winSum = 0
    }
  }
  const rms = frames ? Math.sqrt(sum / frames) : 0
  if (rms < 0.01) problems.push('几乎听不到声音：检查麦克风有没有选对、离嘴近一点')
  else if (rms < 0.03) warnings.push('声音偏小，克隆效果可能差一些。可以离麦克风近一点再录')
  if (clipped / Math.max(1, frames) > 0.001) warnings.push('有破音（声音太大削顶了），离麦克风远一点效果更好')
  if (windows && quiet / windows > 0.5) warnings.push('一半以上是静音，开头结尾空白太长，或者中间停顿太多')
  return { ok: problems.length === 0, durationMs, sampleRate: fmt.sampleRate, channels: fmt.channels, rms: Number(rms.toFixed(4)), peak: Number(peak.toFixed(4)), problems, warnings }
}

// —— 录音清理 ——
// 真机实测（2026-11-26）：带持续嗡嗡声、开头结尾有长静音的录音，本机 Ming 五次里有三次克隆出啸叫或嗡嗡的长音，
// 不是人声。去掉 80 Hz 以下的低频、剪掉首尾静音后，五次都正常。所以录音在用之前先清理一遍。
export const CLEAN_VERSION = 1
const HIGHPASS_HZ = 80
const SILENCE = 0.01 // 约 -40 dBFS
const KEEP_HEAD_MS = 200
const KEEP_TAIL_MS = 300
const PEAK = 0.9

/**
 * 16 位单声道 PCM：去低频（二阶高通）、剪首尾静音、峰值压到 0.9。返回新的 PCM 和剪掉了多少毫秒。
 */
export function cleanPcm(pcm, sampleRate) {
  const n = Math.floor(pcm.length / 2)
  const x = new Float32Array(n)
  for (let i = 0; i < n; i += 1) x[i] = pcm.readInt16LE(i * 2) / 32768
  // RBJ 二阶高通，Q = 0.707
  const w = (2 * Math.PI * HIGHPASS_HZ) / sampleRate
  const alpha = Math.sin(w) / (2 * Math.SQRT1_2)
  const cos = Math.cos(w)
  const a0 = 1 + alpha
  const b0 = (1 + cos) / 2 / a0
  const b1 = -(1 + cos) / a0
  const b2 = (1 + cos) / 2 / a0
  const a1 = (-2 * cos) / a0
  const a2 = (1 - alpha) / a0
  let x1 = 0
  let x2 = 0
  let y1 = 0
  let y2 = 0
  for (let i = 0; i < n; i += 1) {
    const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    x2 = x1
    x1 = x[i]
    y2 = y1
    y1 = y
    x[i] = y
  }
  // 20 毫秒一段看音量，找第一段和最后一段有声的
  const win = Math.max(1, Math.round(sampleRate / 50))
  let first = -1
  let last = -1
  for (let start = 0; start < n; start += win) {
    let sum = 0
    const end = Math.min(n, start + win)
    for (let i = start; i < end; i += 1) sum += x[i] * x[i]
    if (Math.sqrt(sum / (end - start)) > SILENCE) {
      if (first < 0) first = start
      last = end
    }
  }
  if (first < 0) return { pcm, trimmedMs: 0 }
  const from = Math.max(0, first - Math.round((KEEP_HEAD_MS * sampleRate) / 1000))
  const to = Math.min(n, last + Math.round((KEEP_TAIL_MS * sampleRate) / 1000))
  let peak = 0
  for (let i = from; i < to; i += 1) peak = Math.max(peak, Math.abs(x[i]))
  const gain = peak > PEAK ? PEAK / peak : 1
  const out = Buffer.alloc((to - from) * 2)
  for (let i = from; i < to; i += 1) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i] * gain)) * 32767), (i - from) * 2)
  return { pcm: out, trimmedMs: Math.round(((n - (to - from)) / sampleRate) * 1000) }
}

/** wav → 清理过的 wav（单声道 16 位，采样率不变） */
export function cleanWav(wav) {
  const decoded = decodeWav(wav)
  if (!decoded) return { wav, trimmedMs: 0 }
  const { pcm, trimmedMs } = cleanPcm(decoded.pcm, decoded.sampleRate)
  return { wav: wavFromPcm(pcm, decoded.sampleRate), trimmedMs }
}

/** 老的「克隆声音」第一次用时清理一遍；原录音留着（ref.orig.wav） */
export async function ensureCleanRef(id, env = process.env) {
  const p = getProfile(id)
  if (!p || p.cleaned === CLEAN_VERSION) return
  const file = refFile(p.id, env)
  const raw = await readFile(file)
  await writeFile(join(dirOf(p.id, env), 'ref.orig.wav'), raw, { mode: 0o600 })
  await writeFile(file, cleanWav(raw).wav, { mode: 0o600 })
  p.cleaned = CLEAN_VERSION
  await saveState(env)
}

/**
 * 新建一个「克隆声音」。consent 必须是用户亲自给的 true。
 * @returns {{ profile, warnings: string[] }}
 */
export async function createProfile({ name, gender, wav, text, consent }, env = process.env) {
  if (consent !== true) throw paramError('没有得到同意', `要先确认：${CONSENT_TEXT}`)
  const cleanName = String(name ?? '').trim().slice(0, 20)
  if (!cleanName) throw paramError('要给这个声音起个名字', '比如「克隆声音」「张老师」')
  if (listProfiles().some((p) => p.name === cleanName)) throw paramError(`已经有一个叫「${cleanName}」的声音`, '换个名字，或者先删掉原来的')
  const cleanText = String(text ?? '').trim()
  if (!cleanText) throw paramError('缺少录音里说的那段话', '克隆要知道录音里说了什么；照着稿子读最省事')
  const audio = Buffer.isBuffer(wav) ? wav : Buffer.from(String(wav ?? ''), 'base64')
  const checked = analyzeWav(audio)
  if (!checked.ok) throw paramError(`录音不能用：${checked.problems.join('；')}`, '重新录一段：安静的地方、正常音量、照着稿子读完')

  const id = randomBytes(4).toString('hex')
  await mkdir(dirOf(id, env), { recursive: true, mode: 0o700 })
  await writeFile(join(dirOf(id, env), 'ref.orig.wav'), audio, { mode: 0o600 })
  const cleaned = cleanWav(audio)
  if (analyzeWav(cleaned.wav).durationMs < MIN_MS) {
    await rm(dirOf(id, env), { recursive: true, force: true })
    throw paramError(`去掉开头结尾的静音后只剩 ${(analyzeWav(cleaned.wav).durationMs / 1000).toFixed(1)} 秒，至少要 ${MIN_MS / 1000} 秒`, '重录一段，多读几句')
  }
  await writeFile(refFile(id, env), cleaned.wav, { mode: 0o600 })
  const profile = {
    id,
    name: cleanName,
    gender: ['male', 'female', 'child'].includes(gender) ? gender : 'unknown',
    text: cleanText,
    durationMs: analyzeWav(cleaned.wav).durationMs,
    cleaned: CLEAN_VERSION,
    createdAt: new Date().toISOString(),
    consent: { statement: CONSENT_TEXT, at: new Date().toISOString() },
    providers: {}, // 云端来源训练好的结果：{ 来源编号: { voiceId, at } }
  }
  profiles()[id] = profile
  await saveState(env)
  return { profile, warnings: checked.warnings }
}

/** 删掉录音和记录 */
export async function deleteProfile(id, env = process.env) {
  const p = getProfile(id)
  if (!p) throw paramError(`没有这个「克隆声音」：${id}`, '用 voice_clone 的 list 看有哪些')
  await rm(dirOf(p.id, env), { recursive: true, force: true })
  delete profiles()[p.id]
  await saveState(env)
  return { deleted: p.id, name: p.name }
}

export const readRef = (id, env = process.env) => readFile(refOf(id, env).wav)

/** 记下这个声音在某家云端来源的情况（训练结果、是否确认使用） */
export async function setProfileProvider(id, providerId, record, env = process.env) {
  const p = getProfile(id)
  if (!p) throw paramError(`没有这个「克隆声音」：${id}`, '用 voice_clone 的 list 看有哪些')
  p.providers = { ...p.providers, [providerId]: record }
  await saveState(env)
  return p
}

/** 本机的录音文件 → 16 位单声道 wav。已经是这种 wav 就直接用，别的格式要 ffmpeg */
export async function loadAudioFile(file, env = process.env) {
  const raw = await readFile(file).catch(() => {
    throw paramError(`读不到文件：${file}`, '路径相对当前工作目录')
  })
  if (analyzeWav(raw).problems?.[0] !== '不是 wav 录音' && analyzeWav(raw).problems?.[0] !== '只收 16 位 PCM 的 wav') return raw
  const bin = await findFfmpeg(env)
  if (!bin) throw paramError('这个格式要 ffmpeg 才能转', '装 ffmpeg（brew install ffmpeg），或者在声音工作台的「克隆声音」里直接录')
  const out = join(tmpdir(), `dsh-voice-clone-${process.pid}-${Date.now()}.wav`)
  try {
    const r = spawnSync(bin, ['-y', '-loglevel', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe', '-i', file, '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', out])
    if (r.status !== 0) throw paramError('转换录音失败', String(r.stderr ?? '').trim().split('\n').pop() || '换一个文件试试')
    return await readFile(out)
  } finally {
    await rm(out, { force: true })
  }
}

/** 给界面和模型看的：不带录音本身。codes 是能用它合成的音色编号（每家能克隆的来源一个） */
export const describeProfile = (p, codes = [], cloud = {}) => ({ id: p.id, codes, cloud, name: p.name, gender: p.gender, text: p.text, durationMs: p.durationMs, createdAt: p.createdAt })
