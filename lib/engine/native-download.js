// audio.cpp 的压缩包和 GGUF 都是固定版本。分段只用于传输，校验整份文件后才可使用。
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, statSync } from 'node:fs'
import { mkdir, open, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const chunkSize = 8 * 1024 * 1024
const parallel = 3
const systemCurl = process.platform === 'win32'
  ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'curl.exe') : '/usr/bin/curl'

const sizeOf = file => statSync(file, { throwIfNoEntry: false })?.size ?? 0
export const remaining = (file, asset) => {
  const bytes = sizeOf(file + '.part')
  return asset.size - (bytes <= asset.size ? bytes : 0)
}
const assetName = asset => basename(new URL(asset.url).pathname)
export function offlineFile(env, asset) {
  const dir = env.DSH_VOICE_OFFLINE_DIR || (process.platform === 'win32' ? join(homedir(), 'Downloads', 'DSH-Voice') : '')
  if (!dir) return null
  const file = join(dir, assetName(asset))
  try { return sizeOf(file) === asset.size ? file : null } catch { return null }
}
const alternatives = asset => asset.assetId
  ? [asset.url, 'https://api.github.com/repos/0xShug0/audio.cpp/releases/assets/' + asset.assetId]
  : [asset.url, asset.url.replace('huggingface.co/', 'hf-mirror.com/')]

function reason(error) {
  const code = error.cause?.code || error.code
  if (error.name === 'TimeoutError' || error.killed || code === 28 || /TIMEOUT/.test(code)) return '连接或下载超时'
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 6) return '域名解析失败'
  if (code === 'ECONNRESET' || code === 'UND_ERR_SOCKET' || code === 'UND_ERR_RES_CONTENT_LENGTH_MISMATCH') return '传输中断'
  if (code === 'ENOENT') return '未找到系统下载工具'
  if (typeof code === 'number') return 'curl ' + code
  return code || (error.message === 'fetch failed' ? '网络连接失败' : error.message)
}

// 使用系统自带的 curl 作后备。禁用个人配置，下载地址仅来自固定清单，无账号信息。
async function curlRange(url, start, end, signal) {
  const { stdout } = await exec(systemCurl, ['--disable', '--silent', '--show-error', '--fail', '--location',
    '--proto', '=https', '--proto-redir', '=https', '--connect-timeout', '12', '--max-time', '180',
    '--header', 'Accept: application/octet-stream', '--range', start + '-' + end, '--write-out', '%{http_code}', url],
  { windowsHide: true, signal, encoding: 'buffer', maxBuffer: end - start + 4096, timeout: 185000 })
  if (stdout.subarray(-3).toString() !== '206' || stdout.length !== end - start + 4) throw Error('分段响应不完整')
  return stdout.subarray(0, -3)
}

async function fetchRange(url, start, end, signal, total, wholeFile, onBytes) {
  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(new DOMException('连接超时', 'TimeoutError')), 14000)
  let res
  try {
    res = await fetch(url, { headers: { Range: 'bytes=' + start + '-' + end, Accept: 'application/octet-stream', 'Accept-Encoding': 'identity' },
      signal: AbortSignal.any([signal, timeout.signal]) })
    clearTimeout(timer)
    if (!res.ok || !res.body) throw Error('HTTP ' + res.status)
    // 部分代理忽略 Range。仅在从零下载时接受整包，按流写盘，避免把 GB 级权重读入内存。
    if (res.status === 200 && wholeFile) return await wholeFile(res.body)
    if (res.status !== 206 || res.headers.get('content-range') !== `bytes ${start}-${end}/${total}`) throw Error('服务器未按请求范围返回文件')
    const bytes = Buffer.allocUnsafe(end - start + 1)
    let pos = 0
    const bodyTimer = setTimeout(() => timeout.abort(new DOMException('下载超时', 'TimeoutError')), 180000)
    try {
      for await (const chunk of res.body) {
        if (pos + chunk.length > bytes.length) throw Error('分段大小异常')
        bytes.set(chunk, pos)
        pos += chunk.length
        onBytes(pos)
      }
    } finally { clearTimeout(bodyTimer) }
    if (pos !== bytes.length) throw Error('分段下载不完整')
    return bytes
  } finally {
    clearTimeout(timer)
    if (res?.body && !res.body.locked) await res.body.cancel().catch(() => {})
  }
}

async function transfer(stream, part, total, progress, signal) {
  let done = 0
  const meter = new Transform({ transform(data, enc, next) {
    done += data.length
    if (done > total) return next(Error('文件超过预期大小'))
    progress(done)
    next(null, data)
  } })
  await pipeline(stream, meter, createWriteStream(part), { signal })
  if (done !== total) throw Error('文件不完整')
}

async function verify(path, asset, signal) {
  if (sizeOf(path) !== asset.size) return false
  const hash = createHash('sha256')
  for await (const bytes of createReadStream(path, { signal })) hash.update(bytes)
  return hash.digest('hex') === asset.sha256
}

// 批内并行读取，按顺序追加，出错时保留已完成的连续前缀。重试按实际落盘长度续传。
async function online(asset, part, step, progress, signal, curl) {
  const urls = alternatives(asset)
  const sources = [fetchRange, curl].flatMap(read => urls.map(url => ({ read, url })))
  let first = 0
  const report = done => progress({ step, done, total: asset.size })
  async function piece(start, onBytes) {
    const end = Math.min(asset.size, start + chunkSize) - 1
    const errors = new Set()
    const initial = first
    for (let i = 0; i < sources.length; i++) {
      signal.throwIfAborted()
      const index = (initial + i) % sources.length
      const { url, read } = sources[index]
      const host = new URL(url).hostname
      if (i) progress({ step: step + ' · 重试 ' + host, done: sizeOf(part), total: asset.size })
      try {
        const bytes = await read(url, start, end, signal, asset.size, start === 0
          ? stream => transfer(stream, part, asset.size, report, signal) : undefined, onBytes)
        first = index
        if (bytes) onBytes(bytes.length)
        return bytes
      } catch (e) {
        signal.throwIfAborted()
        if (['ENOSPC', 'EPERM', 'EACCES'].includes(e.code)) throw e
        errors.add(host + ' ' + reason(e))
      }
    }
    throw Error([...errors].join('，') + '。请检查网络或代理，重试可续传' + (process.platform === 'win32' ? '。也可将原文件放入「下载」目录下的 DSH-Voice 文件夹' : ''))
  }
  let done = sizeOf(part)
  if (done > asset.size) { await rm(part); done = 0 }
  report(done)
  while (done < asset.size) {
    // 首段探测可用线路，后续复用。有限并发避免慢网大文件重复从头下载。
    const batch = []
    const received = []
    for (let pos = done; pos < asset.size && batch.length < (done ? parallel : 1); pos += chunkSize) {
      const slot = batch.length
      received.push(0)
      batch.push(piece(pos, n => {
        received[slot] = n
        report(done + received.reduce((sum, bytes) => sum + bytes, 0))
      }))
    }
    const results = await Promise.allSettled(batch)
    signal.throwIfAborted()
    if (results[0].status === 'fulfilled' && !results[0].value) return
    const file = await open(part, done ? 'a' : 'w')
    try {
      for (const result of results) {
        if (result.status === 'rejected') throw result.reason
        await file.writeFile(result.value)
        done += result.value.length
      }
    } finally { await file.close() }
  }
}

export async function downloadAsset(asset, target, { env, step, progress, signal, curl = curlRange }) {
  const part = target + '.part'
  const name = assetName(asset)
  try {
    signal.throwIfAborted()
    await mkdir(dirname(target), { recursive: true })
    const local = offlineFile(env, asset)
    for (let pass = 0; pass < 2; pass++) {
      if (local) {
        await transfer(createReadStream(local), part, asset.size, done => progress({ step: '读取离线文件 · ' + name, done, total: asset.size }), signal)
      } else {
        await online(asset, part, step, progress, signal, curl)
      }
      progress({ step: '校验文件 · ' + name })
      if (await verify(part, asset, signal)) {
        signal.throwIfAborted()
        await rename(part, target)
        return
      }
      await rm(part, { force: true })
      if (local || pass) throw Error(local ? '离线文件校验不通过，请移走该文件后重试' : '下载文件校验不通过，未使用')
    }
  } catch (e) {
    signal.throwIfAborted()
    const detail = e.code === 'ENOSPC' ? '磁盘空间不足' : ['EACCES', 'EPERM'].includes(e.code) ? '没有写入权限或文件被占用' : e.message
    throw Error(step + '（' + name + '）失败，' + detail)
  }
}
