// lib/asr/local.js — 本机转写：SenseVoice + Silero VAD（sherpa-onnx），音频不出这台电脑、不花钱
//
// 和 DSH 自带的「语音输入」用同一套模型、同一个固定版本（sha256 一致）：用过 DSH 语音输入的电脑上已经有了
// （~/.dsh/speech-to-text/sensevoice/models），直接用，不再下载约 240 MB。没有就下载到本插件自己的目录，
// 先试 huggingface.co，连不上换 hf-mirror.com，逐个文件校验 sha256。
// 识别引擎 sherpa-onnx-node：先找本插件自己装的，再找 DSH 自带的那份（DSH 桌面版一定有）。
// 认得的语种：普通话、英语、粤语、日语、韩语；不分说话人。

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { mkdir, rename, rm, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { StringDecoder } from 'node:string_decoder'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { dshHome, paths } from '../config.js'
import { SpeakError } from '../speak.js'

const WORKER = fileURLToPath(new URL('./worker.js', import.meta.url))
export const LANGUAGES = ['auto', 'zh', 'en', 'yue', 'ja', 'ko']

const HF = 'https://huggingface.co'
const SV = '/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/2365baeacb507f821a0c8120fcee3d484dba7a07'
export const ASSETS = {
  model: { dir: 'sensevoice-onnx', name: 'model.int8.onnx', path: `${SV}/model.int8.onnx`, bytes: 239233841, sha256: 'c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51' },
  tokens: { dir: 'sensevoice-onnx', name: 'tokens.txt', path: `${SV}/tokens.txt`, bytes: 315894, sha256: 'f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc' },
  vad: { dir: 'silero', name: 'silero_vad.onnx', path: '/csukuangfj/vad/resolve/fba88cd2e921609e7675c3aaf51e0b9b295da4bc/silero_vad.onnx', bytes: 1807522, sha256: 'a35ebf52fd3ce5f1469b2a36158dba761bc47b973ea3382b3186ca15b1f5af28' },
}
export const MODEL_BYTES = Object.values(ASSETS).reduce((n, a) => n + a.bytes, 0)
const ORIGINS = [HF, 'https://hf-mirror.com']

// —— 识别引擎 ——

/** sherpa-onnx-node 的入口文件：本插件的、DSH 自带的。找不到返回 null */
export function findSherpa(env = process.env) {
  if (env.VOICE_ENGINE_SHERPA) return existsSync(env.VOICE_ENGINE_SHERPA) ? env.VOICE_ENGINE_SHERPA : null
  const tryFrom = (base) => {
    try {
      return createRequire(base).resolve('sherpa-onnx-node')
    } catch {
      return null
    }
  }
  const bases = [import.meta.url]
  // DSH 桌面版：…/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness → …/Contents/Resources/app/dsh/node_modules
  const exe = process.execPath
  bases.push(join(dirname(exe), '../Resources/app/dsh/package.json'))
  if (process.resourcesPath) {
    bases.push(join(process.resourcesPath, 'app/dsh/package.json'))
    bases.push(join(process.resourcesPath, 'app.asar/dsh/package.json'))
  }
  if (process.argv[1]) bases.push(process.argv[1])
  for (const base of bases) {
    const found = tryFrom(base)
    if (found) return found
  }
  return null
}

// —— 模型 ——

const modelRoots = (env) => [join(dshHome(env), 'speech-to-text', 'sensevoice', 'models'), join(paths(env).root, 'models')]

async function sizeMatches(path, asset) {
  try {
    return (await stat(path)).size === asset.bytes
  } catch {
    return false
  }
}

/** 三个文件都在才算（只比大小，下载时校验过 sha256） */
export async function findModels(env = process.env) {
  const found = {}
  for (const [key, asset] of Object.entries(ASSETS)) {
    for (const root of modelRoots(env)) {
      const p = join(root, asset.dir, asset.name)
      if (await sizeMatches(p, asset)) {
        found[key] = p
        break
      }
    }
    if (!found[key]) return null
  }
  return found
}

async function sha256(path) {
  const h = createHash('sha256')
  for await (const c of createReadStream(path)) h.update(c)
  return h.digest('hex')
}

async function download(asset, root, onBytes, signal, fetchImpl = fetch) {
  const dir = join(root, asset.dir)
  const dest = join(dir, asset.name)
  if (await sizeMatches(dest, asset)) {
    onBytes(asset.bytes)
    return dest
  }
  await mkdir(dir, { recursive: true })
  let lastError
  for (const origin of ORIGINS) {
    const part = `${dest}.${process.pid}.part`
    let done = 0
    try {
      const res = await fetchImpl(origin + asset.path, { signal, redirect: 'follow' })
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
      const meter = new Transform({
        transform(chunk, _enc, cb) {
          done += chunk.length
          onBytes(done)
          cb(null, chunk)
        },
      })
      await pipeline(Readable.fromWeb(res.body), meter, createWriteStream(part), { signal })
      if (await sha256(part) !== asset.sha256) throw new Error('文件校验不通过')
      await rename(part, dest)
      return dest
    } catch (e) {
      lastError = e
      onBytes(0)
      await rm(part, { force: true })
      if (signal?.aborted) throw e
    }
  }
  throw new Error(`下载 ${asset.name} 失败：${lastError?.message}`)
}

// 下载进度：设置页轮询
const install = { running: null, done: 0, total: MODEL_BYTES, error: '', abort: null }
export function modelInstallState() {
  return { installing: install.running ? { done: install.done, total: install.total, step: '下载识别模型' } : null, error: install.error }
}

/** 在后台下载模型（约 241 MB）；已经在下就不再开一份 */
export function startModelDownload(env = process.env, deps = {}) {
  if (install.running) return install.running
  install.error = ''
  install.done = 0
  install.abort = new AbortController()
  install.running = (async () => {
    const root = join(paths(env).root, 'models')
    let base = 0
    for (const asset of Object.values(ASSETS)) {
      await download(asset, root, (n) => { install.done = base + n }, install.abort.signal, deps.fetchImpl)
      base += asset.bytes
    }
    return findModels(env)
  })().catch((e) => {
    install.error = install.abort?.signal.aborted ? '' : e.message
    return null
  }).finally(() => {
    install.running = null
    install.abort = null
  })
  return install.running
}
export function cancelModelDownload() {
  install.abort?.abort()
}

/** 本机转写现在能不能用；不能的话差什么 */
export async function localStatus(env = process.env) {
  const sherpa = findSherpa(env)
  const models = await findModels(env)
  return {
    ready: Boolean(sherpa && models),
    sherpa: Boolean(sherpa),
    models: Boolean(models),
    modelBytes: MODEL_BYTES,
    reason: !sherpa ? '这台电脑上找不到本机识别引擎（DSH 桌面版自带；单独运行时没有）' : !models ? '还没有识别模型（约 240 MB）' : '',
    ...modelInstallState(),
  }
}

// —— 识别 ——

/**
 * 在子进程里识别一个文件，返回 { durationMs, segments: [{ startMs, endMs, text }] }（已经拼成句子）
 * deps.spawnImpl 给测试用
 */
export async function transcribeLocal(file, { language = 'auto', threads = 2, signal, onEvent, ffmpeg } = {}, deps = {}) {
  const env = deps.env ?? process.env
  const sherpa = findSherpa(env)
  if (!sherpa) throw new SpeakError({ kind: 'engine', summary: '这台电脑上找不到本机识别引擎', hint: '在 DSH 桌面版里用；或者改用讯飞转写' })
  const models = await findModels(env)
  if (!models) throw new SpeakError({ kind: 'engine', summary: '还没有本机识别模型', hint: '请用户到「声音工作台 → 创作 → 文件转写」点「下载识别模型」（约 240 MB），或者改用讯飞转写' })
  if (!ffmpeg) throw new SpeakError({ kind: 'engine', summary: '本机转写要 ffmpeg 读音频', hint: 'macOS 上运行 brew install ffmpeg；或者改用讯飞转写' })
  if (!LANGUAGES.includes(language)) throw new SpeakError({ kind: 'param', summary: `本机转写不认识这个语种：${language}`, hint: `可选：${LANGUAGES.join('、')}` })
  signal?.throwIfAborted()
  const args = { file, ffmpeg, sherpa, models, language, threads }
  const segments = []
  let duration = 0
  await new Promise((resolve, reject) => {
    const child = (deps.spawnImpl ?? spawn)(process.execPath, [WORKER, JSON.stringify(args)], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
    let failure = null
    let buf = ''
    const decoder = new StringDecoder('utf8')
    let stderr = ''
    let forceKill
    const onAbort = () => {
      child.kill('SIGTERM')
      forceKill = setTimeout(() => child.kill('SIGKILL'), 1000)
      forceKill.unref()
    }
    if (signal) {
      if (signal.aborted) onAbort()
      else signal.addEventListener('abort', onAbort, { once: true })
    }
    child.stdout.on('data', (d) => {
      if (signal?.aborted) return
      buf += decoder.write(d)
      let nl
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl)
        buf = buf.slice(nl + 1)
        let ev
        try {
          ev = JSON.parse(line)
        } catch {
          continue
        }
        if (ev.type === 'segment') segments.push({ startMs: Math.round(ev.start * 1000), endMs: Math.round(ev.end * 1000), text: ev.text })
        else if (ev.type === 'duration') duration = ev.seconds
        else if (ev.type === 'error') failure = ev.message
        try {
          onEvent?.(ev)
        } catch {
          // 进度回调出错不影响识别
        }
      }
    })
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-4000) })
    child.on('error', (error) => {
      signal?.removeEventListener('abort', onAbort)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(forceKill)
      signal?.removeEventListener('abort', onAbort)
      if (signal?.aborted) return reject(new SpeakError({ kind: 'aborted', summary: '已取消', hint: '' }))
      if (code !== 0 || failure) return reject(new SpeakError({ kind: 'engine', summary: `本机转写失败：${failure || `识别进程退出（${code}）：${stderr.trim().split('\n').slice(-3).join(' ')}`}`, hint: '确认文件能正常播放；还不行就改用讯飞转写' }))
      return resolve()
    })
  })
  const merged = mergeSegments(segments.map(cleanText))
  return { durationMs: Math.round(duration * 1000) || merged.at(-1)?.endMs || 0, segments: merged }
}

/** SenseVoice 偶尔输出 <|zh|> 这类标记，去掉 */
const cleanText = (s) => ({ ...s, text: String(s.text).replace(/<\|[^|]*\|>/g, '').trim() })

const ENDS = /[.!?。！？…"”'」』]$/
const CJK = /[　-鿿가-힯]/

/**
 * VAD 切出来的片段拼成句子：前一段很短（<1.6 秒）或没说完（没有句末标点），停顿 <1.2 秒、拼完不超过 14 秒，就接上
 */
export function mergeSegments(segs, { maxGap = 1200, maxLen = 14000, short = 1600 } = {}) {
  const out = []
  for (const s of segs) {
    const text = String(s.text || '').trim()
    if (!text) continue
    const prev = out.at(-1)
    if (prev) {
      const gap = s.startMs - prev.endMs
      const prevShort = prev.endMs - prev.startMs < short
      const unfinished = !ENDS.test(prev.text)
      if (gap < maxGap && (prevShort || unfinished) && s.endMs - prev.startMs <= maxLen) {
        prev.endMs = s.endMs
        // 中日韩文字直接接上，其他语言加空格
        prev.text = CJK.test(prev.text.at(-1)) && CJK.test(text[0]) ? `${prev.text}${text}` : `${prev.text} ${text}`.replace(/\s+/g, ' ')
        continue
      }
    }
    out.push({ startMs: s.startMs, endMs: s.endMs, text })
  }
  return out
}
