// lib/engine/index.js — 声音引擎：各家声音用同一种方式调用
//
// 插件自己的工具、音色库界面、对外接口（lib/engine/server.js）都走这里。有哪几家、各家能做什么，
// 看 lib/engine/registry.js；这里只管统一的调用约定：
//   voice   音色编号。讯飞用原编码（x6_lingfeihan_pro），其他写成「来源:声音」，如 edge:zh-CN-XiaoxiaoNeural、ming:灵小雅；名字也认
//   speed   语速倍数，1 是正常，0.5–2
//   format  mp3 或 wav（没有 ffmpeg 时只能给 wav）
// 收费的来源自己管缓存和扣费；免费的结果由这里缓存在本机，同样的内容第二次直接给。

import { createHash, randomUUID } from 'node:crypto'
import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { atomicWrite, paths } from '../config.js'
import { MING_EMOTIONS } from './ming-controls.js'
import { recordResult } from './stats.js'
import { addWork } from '../works.js'
import { probeDuration } from '../listen.js'
import { SpeakError, countChars, findFfmpeg, pcmDurationMs, resolveOutput, wavFromPcm, writeOutput } from '../speak.js'
import { defaultVoiceAny } from '../voices.js'
import {
  assertOn, closedReason, codeOf, describeProviderVoice, engineStatus, getProvider, isOpen, isPaid, openIds, parseVoice, providerIds, providers, searchProvider,
} from './registry.js'

export { engineStatus, parseVoice } from './registry.js'
export { xfyunSpeed } from './providers/xfyun.js'

export const MAX_FREE_CHARS = 3000
const CACHE_VERSION = 1

/** 不是讯飞的音色：走通用合成（讯飞有自己的配音、读音那一套）。收费与否另看 isPaidVoice */
export const isOtherEngineVoice = (input) => Boolean(input) && parseVoice(input).provider !== 'xfyun'
/** 这个音色合成要花钱：花钱前要按确认阈值问用户 */
export const isPaidVoice = (input) => Boolean(input) && isPaid(parseVoice(input).provider)

/** 对外接口用：每家再带上 open，表示别的插件和产品现在能不能用这一家 */
export function engineStatusOpen(env = process.env) {
  const status = engineStatus(env)
  for (const id of Object.keys(status)) {
    status[id].open = isOpen(id, env)
    delete status[id].where // 本机模型目录、私有服务地址不对外
  }
  return status
}

/** 来源没对外开放时的拒绝理由；开放了返回 null */
export const closedEngine = closedReason

/** 旧接口：Edge、Ming 一个音色的统一格式 */
export const describeOtherVoice = (id, v, status) => describeProviderVoice(getProvider(id), v, status)

/** 查没有自己目录的几家（不带 engine 时查全部免费来源）。没勾选的不列 */
export function searchOtherVoices({ engine, query, gender, lang } = {}, env = process.env) {
  const ids = engine ? [engine] : providers().filter((p) => !p.search).map((p) => p.id)
  const voices = ids.flatMap((id) => searchProvider(id, { query, gender, lang }, env).voices)
  return { total: voices.length, voices }
}

/** 各家一起查，给对外接口用：编号一律带来源前缀，免得别的产品分不清。only 是对外开放的来源，没开放的不列 */
export function listAllVoices({ engine, query, gender, lang, limit = 500, only } = {}, env = process.env) {
  const ids = (engine ? [engine] : providerIds()).filter((id) => getProvider(id) && (!only || only.includes(id)))
  const out = []
  for (const id of ids) {
    const found = searchProvider(id, { query, gender, lang, limit: 1000 }, env)
    out.push(...found.voices.map((v) => ({ ...v, provider: id, id: String(v.code).startsWith(`${id}:`) ? v.code : `${id}:${v.code}`, free: !isPaid(id) })))
  }
  return { total: out.length, voices: out.slice(0, limit) }
}

export { openIds }

// —— 合成 ——

const paramError = (summary, hint) => new SpeakError({ kind: 'param', summary, hint })

/** 真的去合成一次：记下成功、失败、用了多久（lib/engine/stats.js） */
async function timed(provider, run) {
  const started = Date.now()
  try {
    const r = await run()
    recordResult(provider.id, { ok: true, ms: Date.now() - started })
    return r
  } catch (error) {
    if (error?.name !== 'AbortError' && error?.message !== 'aborted') recordResult(provider.id, { ok: false, error })
    throw error
  }
}

// tag：来源说「这个音色变过」（克隆的录音重新清理过），旧缓存就不再用
const cacheOf = ({ provider, id, body, rate, target, emotion, instruct }, env) => {
  // 旧版 Ming 忽略了变速请求，那些音频不能继续命中。未调节的旧缓存继续复用。
  const delivery = provider === 'ming' && (emotion || rate !== 1) ? [{ emotion: emotion || '', speedSteps: 1 }] : []
  if (instruct) delivery.push({ instruct })
  const tag = getProvider(provider)?.cacheTag?.(id) ?? ''
  const key = createHash('sha256').update(JSON.stringify([CACHE_VERSION, provider, id, body, rate, target, ...delivery, ...(tag ? [tag] : [])])).digest('hex')
  return { key, file: join(paths(env).cache, 'engine', key.slice(0, 2), `${key}.${target}`) }
}

/**
 * 通用合成（讯飞以外）这一句的缓存编号，不合成。配音工程靠它判断哪些句子变了、要不要花钱。
 * @returns {{ key: string, cached: boolean, provider: string, voice: string, body: string }}
 */
export async function planAny({ voice, text, emotion, instruct, speed = 1, format = 'mp3' }, env = process.env) {
  const parsed = parseVoice(voice)
  const body = String(text ?? '').trim()
  const { key, file } = cacheOf({ provider: parsed.provider, id: parsed.id, body, emotion, instruct, rate: Number(speed) || 1, target: format === 'wav' ? 'wav' : 'mp3' }, env)
  const cached = await Promise.all([access(file), access(`${file}.json`)]).then(() => true, () => false)
  return { key, cached, provider: parsed.provider, voice: codeOf(getProvider(parsed.provider), { id: parsed.id }), body }
}

/** wav → 16 位 PCM 和采样率（拼接用）。不是 16 位单声道 PCM 的 wav 返回 null */
export function wavToPcm(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF') return null
  let offset = 12
  let fmt = null
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4)
    const size = buf.readUInt32LE(offset + 4)
    if (id === 'fmt ') fmt = { format: buf.readUInt16LE(offset + 8), channels: buf.readUInt16LE(offset + 10), sampleRate: buf.readUInt32LE(offset + 12), bits: buf.readUInt16LE(offset + 22) }
    if (id === 'data') {
      if (!fmt || fmt.format !== 1 || fmt.bits !== 16 || fmt.channels !== 1) return null
      return { pcm: buf.subarray(offset + 8, Math.min(buf.length, offset + 8 + size)), sampleRate: fmt.sampleRate }
    }
    offset += 8 + size + (size % 2)
  }
  return null
}

async function viaTemp(ext, write, env) {
  const file = join(tmpdir(), `dsh-voice-${process.pid}-${randomUUID()}.${ext}`)
  try {
    const written = await write(file)
    return { ...written, audio: await readFile(written.file) }
  } finally {
    await rm(file, { force: true })
    await rm(file.replace(/\.[^.]+$/, '.wav'), { force: true })
  }
}

/** PCM → 想要的格式。没有 ffmpeg 时给 wav，并说明 */
async function encodePcm(pcm, sampleRate, format, env) {
  if (format === 'wav') return { audio: wavFromPcm(pcm, sampleRate), format: 'wav' }
  const r = await viaTemp('mp3', (file) => writeOutput({ pcm, sampleRate }, { file, format: 'mp3' }, env), env)
  return { audio: r.audio, format: r.format, note: r.note }
}

/** mp3 → wav 要 ffmpeg */
async function mp3To(audio, format, env) {
  if (format !== 'wav') return { audio, format: 'mp3' }
  const bin = await findFfmpeg(env)
  if (!bin) return { audio, format: 'mp3', note: '没有找到 ffmpeg，给的是 mp3' }
  const { spawnSync } = await import('node:child_process')
  const src = join(tmpdir(), `dsh-voice-${process.pid}-${randomUUID()}.mp3`)
  const out = src.replace(/\.mp3$/, '.wav')
  try {
    await writeFile(src, audio, { mode: 0o600, flag: 'wx' })
    const r = spawnSync(bin, ['-y', '-loglevel', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe', '-i', src, '-ac', '1', out])
    if (r.status !== 0) return { audio, format: 'mp3', note: 'ffmpeg 转 wav 失败，给的是 mp3' }
    return { audio: await readFile(out), format: 'wav' }
  } finally {
    await rm(src, { force: true })
    await rm(out, { force: true })
  }
}

const durationOf = async (audio, format, env) => {
  if (format === 'wav' && audio.length > 44) return Math.round(pcmDurationMs(audio.subarray(44), audio.readUInt32LE(24)))
  const file = join(tmpdir(), `dsh-voice-probe-${process.pid}-${randomUUID()}.${format}`)
  try {
    await writeFile(file, audio, { mode: 0o600, flag: 'wx' })
    return await probeDuration(file, { env })
  } finally {
    await rm(file, { force: true })
  }
}

/**
 * 合成一段，返回音频内容。
 * @returns {{ audio: Buffer, format: 'mp3'|'wav', contentType: string, engine: string, voice: string, name: string,
 *   durationMs: number|null, charged: number, cached: boolean, warnings: string[], readings?: string }}
 */
export async function synthesizeAny({ voice, text, emotion, instruct, speed = 1, format = 'mp3', signal }, deps = {}) {
  signal?.throwIfAborted()
  const env = deps.env ?? process.env
  const body = String(text ?? '').trim()
  if (!body) throw paramError('文本是空的', '请传入要合成的文字')
  const target = format === 'wav' ? 'wav' : 'mp3'
  const rate = Number(speed) || 1
  if (rate < 0.5 || rate > 2) throw paramError('speed 要在 0.5 到 2 之间', '1 是正常语速')
  // 没指定音色时用用户选的默认音色，哪家都行
  const parsed = parseVoice(voice || defaultVoiceAny(env))
  assertOn(parsed.provider, env)
  const provider = getProvider(parsed.provider)
  if (emotion != null && emotion !== '' && (!provider.capabilities?.emotion || !MING_EMOTIONS.includes(emotion))) {
    throw paramError('此音色不支持该情绪', 'Ming 可选 ' + MING_EMOTIONS.join('、'))
  }
  const contentType = (f) => (f === 'wav' ? 'audio/wav' : 'audio/mpeg')

  // 自己管缓存和扣费的（讯飞）：直接合成，再转格式
  if (provider.ownCache) {
    const r = await timed(provider, () => provider.synthesize({ text: body, voice: parsed.id, speed: rate, signal }, deps))
    signal?.throwIfAborted()
    const encoded = r.mp3 ? await mp3To(r.mp3, target, env) : await encodePcm(r.pcm, r.sampleRate, target, env)
    return {
      audio: encoded.audio,
      format: encoded.format,
      contentType: contentType(encoded.format),
      engine: provider.id,
      voice: r.voice ?? parsed.id,
      name: r.name ?? parsed.name,
      durationMs: r.durationMs ?? null,
      charged: r.charged ?? 0, // ownCache 的来源自己算
      cached: Boolean(r.cached),
      warnings: [...(r.warnings ?? []), ...(encoded.note ? [encoded.note] : [])],
      ...(r.readings ? { readings: r.readings } : {}),
    }
  }

  if (countChars(body) > MAX_FREE_CHARS) throw paramError(`一次最多 ${MAX_FREE_CHARS} 字`, '请分段合成')
  const { file: cacheFile } = cacheOf({ provider: provider.id, id: parsed.id, body, emotion, instruct, rate, target }, env)
  const meta = `${cacheFile}.json`
  try {
    const [audio, info] = await Promise.all([readFile(cacheFile), readFile(meta, 'utf8')])
    const saved = JSON.parse(info)
    return { audio, ...saved, charged: 0, cached: true, warnings: saved.warnings ?? [] }
  } catch {
    // 还没合成过
  }

  let r
  let encoded
  signal?.throwIfAborted()
  // 缓存读取期间来源可能被停用。自带缓存的来源在自己的缓存未命中时做同样的检查。
  assertOn(parsed.provider, env)
  deps.beforeSynthesis?.()
  try {
    r = await timed(provider, () => provider.synthesize({ text: body, voice: parsed.id, speed: rate, emotion, ...(instruct ? { instruct } : {}), signal }, deps))
    signal?.throwIfAborted()
    encoded = r.mp3 ? await mp3To(r.mp3, target, env) : await encodePcm(r.pcm, r.sampleRate, target, env)
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof SpeakError) throw error
    const kind = error.kind === 'missing' || error.kind === 'unsupported' ? 'engine' : (error.kind ?? 'engine')
    const status = provider.status(env)
    throw new SpeakError({ kind, summary: error.message, hint: status.fix ?? status.reason ?? '换一个来源试试' })
  }
  const warnings = [...(r.warnings ?? []), ...(encoded.note ? [encoded.note] : [])]
  if (!provider.capabilities?.readings) warnings.push(`${provider.name} 没有读音反馈，查不了多音字`)
  const result = {
    format: encoded.format,
    contentType: contentType(encoded.format),
    engine: provider.id,
    voice: codeOf(provider, { id: parsed.id }),
    name: parsed.name,
    durationMs: await durationOf(encoded.audio, encoded.format, env).catch(() => null),
    warnings,
  }
  if (encoded.format === target) {
    await mkdir(dirname(cacheFile), { recursive: true })
    await atomicWrite(cacheFile, encoded.audio)
    await atomicWrite(meta, JSON.stringify(result))
  }
  return { audio: encoded.audio, ...result, charged: r.charged ?? 0, cached: false } // 缓存命中的不再扣
}

/** 合成后存成文件，voice_speak 用 */
export async function speakAnyToFile({ voice, text, emotion, speed = 1, output, format = 'mp3', cwd, signal }, deps = {}) {
  const env = deps.env ?? process.env
  const r = await synthesizeAny({ voice, text, emotion, speed, format, signal }, deps)
  const key = createHash('sha256').update(`${r.voice}\n${text}\n${speed}${emotion || ''}`).digest('hex')
  const target = resolveOutput({ output, cwd, env, text, key, format: r.format })
  const file = target.file.replace(/\.[^.]+$/, `.${r.format}`)
  await mkdir(dirname(file), { recursive: true })
  await atomicWrite(file, r.audio)
  await addWork({ kind: 'audio', title: String(text ?? '').slice(0, 60), file, voice: r.voice, voiceName: r.name, durationMs: r.durationMs ?? 0, chars: countChars(text) }, env)
  return {
    ok: true,
    file,
    format: r.format,
    vcn: r.voice,
    voiceName: r.name,
    engine: r.engine,
    durationMs: r.durationMs ?? 0,
    chars: countChars(text),
    cached: r.cached,
    warnings: r.warnings,
  }
}
