// lib/engine/providers/http.js — 云端来源共用：直接用 node:https 发请求
//
// DSH 会按启动环境给全局 fetch 装代理，桌面版的代理可能改坏请求。这里绕开它。

import http from 'node:http'
import https from 'node:https'
import { SpeakError } from '../../speak.js'

/** POST JSON，返回 { status, type, body: Buffer }。fetchImpl 给测试用 */
export async function postJson(url, payload, { headers = {}, timeoutMs = 120000, signal, fetchImpl } = {}) {
  const data = Buffer.from(JSON.stringify(payload))
  if (fetchImpl) {
    const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: data, signal })
    return { status: res.status, type: res.headers.get('content-type') ?? '', body: Buffer.from(await res.arrayBuffer()) }
  }
  const target = new URL(url)
  const transport = target.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const req = transport.request({
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || (target.protocol === 'https:' ? 443 : 80),
      path: `${target.pathname}${target.search}`,
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': data.length, ...headers },
      timeout: timeoutMs,
    }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, type: String(res.headers['content-type'] ?? ''), body: Buffer.concat(chunks) }))
      res.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error(`${Math.round(timeoutMs / 1000)} 秒没有回应`)))
    req.on('error', (error) => reject(new SpeakError({ kind: 'network', summary: `连不上 ${target.hostname}：${error.message}`, hint: '检查网络；开了代理的话试试关掉' })))
    if (signal) {
      if (signal.aborted) req.destroy(new Error('aborted'))
      else signal.addEventListener('abort', () => req.destroy(new Error('aborted')), { once: true })
    }
    req.end(data)
  })
}

/**
 * wav → 16 位单声道 PCM。流式返回的 wav 头里长度是占位的 0xFFFFFFFF，按实际收到的算；
 * 立体声取平均，32 位浮点转 16 位。认不出返回 null。
 */
export function decodeWav(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null
  let offset = 12
  let fmt = null
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4)
    const size = buf.readUInt32LE(offset + 4)
    const body = offset + 8
    if (id === 'fmt ' && (size < 16 || body + 16 > buf.length)) return null
    if (id === 'fmt ') fmt = { format: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), sampleRate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) }
    if (id === 'data') {
      if (!fmt?.channels || !fmt.sampleRate || ![16, 24, 32].includes(fmt.bits)) return null
      const raw = buf.subarray(body, size === 0xffffffff || body + size > buf.length ? buf.length : body + size)
      const width = fmt.bits / 8
      const frames = Math.floor(raw.length / (width * fmt.channels))
      const pcm = Buffer.alloc(frames * 2)
      for (let i = 0; i < frames; i += 1) {
        let sum = 0
        for (let c = 0; c < fmt.channels; c += 1) {
          const at = (i * fmt.channels + c) * width
          if (fmt.format === 3 && fmt.bits === 32) sum += raw.readFloatLE(at)
          else if (fmt.bits === 16) sum += raw.readInt16LE(at) / 32768
          else if (fmt.bits === 24) sum += raw.readIntLE(at, 3) / 8388608
          else if (fmt.bits === 32) sum += raw.readInt32LE(at) / 2147483648
          else return null
        }
        pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sum / fmt.channels)) * 32767), i * 2)
      }
      return { pcm, sampleRate: fmt.sampleRate }
    }
    offset = body + size + (size % 2)
  }
  return null
}

/** 错误回应里的说明 */
export const messageOf = (body) => {
  const text = body.toString('utf8')
  try {
    const json = JSON.parse(text)
    return json?.error?.message ?? json?.message ?? text.slice(0, 200)
  } catch {
    return text.slice(0, 200)
  }
}
