// lib/engine/server.js — 对外接口：别的插件、别的产品通过本机 HTTP 用这个声音引擎
//
// 说明文档：docs/声音引擎接口.md
//   - 只监听 127.0.0.1，别的电脑连不上
//   - 要带令牌。地址和令牌写在 ~/.dsh/dsh-voice-engine/engine.json（权限 600），只有本机这个用户读得到
//   - 检查 Host 头，网页用 DNS 重绑定也打不进来
//   - 用户在设置页勾选用哪几家，没勾的不对外；收费的（讯飞）还要用户另外打开「允许别的产品用」

import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { atomicWrite, paths, settingsCached } from '../config.js'
import { SpeakError } from '../speak.js'
import { defaultVoiceAny } from '../voices.js'
import { closedEngine, engineStatusOpen, listAllVoices, openIds, parseVoice, synthesizeAny } from './index.js'
import { isPaid } from './registry.js'
import { createVoiceService, streamGuard } from './service.js'
import { mimoChat, models, noteUsage, openaiSpeech } from './compat.js'
import { createSpeechStream } from '../stream.js'

export const DEFAULT_PORT = 18321
const MAX_BODY = 64 * 1024
const { version } = createRequire(import.meta.url)('../../package.json')

export const engineFile = (env = process.env) => join(paths(env).root, 'engine.json')

/** 令牌一直用同一个，别的产品配置一次就行；要换就删掉 engine.json 再重启 */
async function loadToken(env) {
  try {
    const saved = JSON.parse(await readFile(engineFile(env), 'utf8'))
    if (typeof saved.token === 'string' && saved.token.length >= 32) return saved.token
  } catch {
    // 第一次
  }
  return randomBytes(24).toString('base64url')
}

const sameToken = (a, b) => {
  const x = Buffer.from(String(a ?? ''))
  const y = Buffer.from(String(b ?? ''))
  return x.length === y.length && timingSafeEqual(x, y)
}

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

const fail = (res, status, kind, error, hint) => json(res, status, { ok: false, kind, error, ...(hint ? { hint } : {}) })

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('请求太大'), { status: 413 }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/** 兼容接口的错误：照 OpenAI 的 { error: { message, type, code } }，对方软件能读出原因 */
const compatFail = (res, status, kind, message, hint) => json(res, status, { error: { message: hint ? `${message}。${hint}` : message, type: kind, code: kind } })

/** 读 JSON 请求体；不对就直接回错误，返回 null */
async function jsonBody(req, res) {
  try {
    const raw = await readBody(req)
    return raw.trim() ? JSON.parse(raw) : {}
  } catch (error) {
    fail(res, error.status ?? 400, 'param', error.status ? error.message : '请求体要是 JSON')
    return null
  }
}

/** 请求处理，单独导出方便测试 */
// —— 实时发音的会话 ——
const MAX_SESSIONS = 8
const IDLE_MS = 2 * 60 * 1000 // 两分钟没动静就关掉

/** 一个会话 = 一路实时发音（lib/stream.js）：文字分几次 POST 进来，音频从一个 SSE 连接出去 */
function createSessions(deps) {
  const sessions = new Map()
  const sweep = () => {
    const now = Date.now()
    for (const [id, s] of sessions) {
      if (now - s.at > IDLE_MS) {
        s.stream.cancel()
        sessions.delete(id)
      }
    }
  }
  const timer = setInterval(sweep, 30000)
  timer.unref?.()
  return {
    open(options) {
      sweep()
      if (sessions.size >= MAX_SESSIONS) throw new SpeakError({ kind: 'busy', summary: `同时最多 ${MAX_SESSIONS} 路实时发音`, hint: '先 cancel 不用的' })
      const check = streamGuard(options.voice) // 不开放的来源这里就报错
      const id = randomBytes(9).toString('base64url')
      const stream = createSpeechStream({ voice: options.voice, speed: options.speed ?? 1, format: options.format === 'wav' ? 'wav' : 'mp3', check }, deps)
      sessions.set(id, { stream, at: Date.now(), reading: false })
      return { id, stream }
    },
    get(id) {
      const s = sessions.get(id)
      if (s) s.at = Date.now()
      return s ?? null
    },
    close(id) {
      sessions.get(id)?.stream.cancel()
      sessions.delete(id)
    },
    closeAll() {
      clearInterval(timer)
      for (const id of [...sessions.keys()]) this.close(id)
    },
  }
}

/** SSE：一句一个 segment 事件（音频 base64），最后 done；某句失败是 error 事件，后面的照常 */
async function streamAudio(req, res, session, sessions, id) {
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' })
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  let finished = false
  // 客户端断开 = 打断
  req.on('close', () => {
    if (!finished) sessions.close(id)
  })
  let count = 0
  let charged = 0
  for await (const seg of session.stream) {
    if (seg.error) {
      send('error', { index: seg.index, text: seg.text, kind: seg.error.kind ?? 'unknown', error: seg.error.message, ...(seg.error.hint ? { hint: seg.error.hint } : {}) })
      continue
    }
    count += 1
    charged += seg.charged ?? 0
    send('segment', { index: seg.index, text: seg.text, format: seg.format, durationMs: seg.durationMs, engine: seg.engine, voice: seg.voice, charged: seg.charged, cached: seg.cached, readyMs: seg.readyMs, audio: seg.audio.toString('base64') })
  }
  finished = true
  send('done', { segments: count, charged, cancelled: session.stream.cancelled })
  res.end()
  sessions.close(id)
}

export function createEngineHandler({ token, port, deps = {}, sessions = createSessions(deps) }) {
  const env = deps.env ?? process.env
  const service = createVoiceService(deps, { usage: 'http' })
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`])

  return async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (!allowedHosts.has(String(req.headers.host ?? ''))) return fail(res, 403, 'host', '只接受本机地址的请求')
      if (url.pathname === '/v1/health') return json(res, 200, { ok: true, name: 'dsh-voice-engine', version })

      // 令牌：Authorization: Bearer、x-voice-token，或 MiMo 客户端用的 api-key
      const given = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '') || req.headers['x-voice-token'] || req.headers['api-key']
      const compat = ['/v1/audio/speech', '/v1/chat/completions', '/v1/models'].includes(url.pathname)
      if (!sameToken(given, token)) {
        if (compat) return compatFail(res, 401, 'token', '令牌不对：API Key 要填声音引擎的令牌', `在 DSH「设置 → 声音引擎 → 声音引擎出口」复制，或看 ${engineFile(env)}`)
        return fail(res, 401, 'token', '令牌不对', `令牌在 ${engineFile(env)} 的 token 字段`)
      }

      // 出口：照 OpenAI、MiMo 的格式（lib/engine/compat.js），别的软件不用改代码就能接上
      if (compat) {
        try {
          if (url.pathname === '/v1/models') return json(res, 200, models())
          if (req.method !== 'POST') return compatFail(res, 405, 'method', '要用 POST')
          const body = await jsonBody(req, res)
          if (!body) return undefined
          if (url.pathname === '/v1/audio/speech') {
            const r = await openaiSpeech(body, service)
            noteUsage('openai', req, { voice: r.result.voice })
            res.writeHead(200, { 'content-type': r.contentType, 'cache-control': 'no-store', 'x-voice-engine': r.result.engine, 'x-voice-id': encodeURIComponent(r.result.voice), 'x-voice-charged-chars': String(r.result.charged ?? 0) })
            return res.end(r.audio)
          }
          const r = await mimoChat(body, service)
          noteUsage('mimo', req, { voice: r.result.voice })
          return json(res, 200, r.payload)
        } catch (error) {
          if (!(error instanceof SpeakError)) throw error
          const status = error.kind === 'param' || error.kind === 'too-long' ? 400 : /-closed$/.test(error.kind) ? 403 : error.kind === 'source-off' ? 403 : 502
          return compatFail(res, status, error.kind, error.message, error.hint)
        }
      }

      if (req.method === 'GET' && url.pathname === '/v1/engines') {
        return json(res, 200, { ok: true, engines: engineStatusOpen(env) })
      }
      if (req.method === 'GET' && url.pathname === '/v1/voices') {
        const q = Object.fromEntries(url.searchParams)
        const list = listAllVoices({ engine: q.engine || undefined, query: q.q, gender: q.gender || undefined, lang: q.lang || undefined, limit: Math.min(Number(q.limit) || 500, 1000), only: openIds() }, env)
        return json(res, 200, { ok: true, ...list })
      }
      if (req.method === 'POST' && url.pathname === '/v1/speak') {
        let body
        try {
          body = JSON.parse(await readBody(req))
        } catch (error) {
          return fail(res, error.status ?? 400, 'param', error.status ? error.message : '请求体要是 JSON')
        }
        const text = String(body?.text ?? '')
        let voice
        try {
          voice = parseVoice(body?.voice || defaultVoiceAny())
        } catch (error) {
          return fail(res, 400, 'param', error.message, error.hint)
        }
        const closed = closedEngine(voice.engine)
        if (closed) return fail(res, 403, closed.kind, closed.summary, closed.hint)
        if (isPaid(voice.provider)) {
          const limit = settingsCached().confirmChars
          if ([...text].length > limit) return fail(res, 400, 'too-long', `收费来源一次最多 ${limit} 字（设置页的确认阈值）`, '请分段')
        }
        const r = await synthesizeAny({ voice: body.voice, text, speed: body.speed ?? 1, format: body.format }, deps)
        noteUsage('http', req, { voice: r.voice })
        res.writeHead(200, {
          'content-type': r.contentType,
          'cache-control': 'no-store',
          'x-voice-engine': r.engine,
          'x-voice-id': encodeURIComponent(r.voice),
          'x-voice-format': r.format,
          'x-voice-duration-ms': String(r.durationMs ?? ''),
          'x-voice-charged-chars': String(r.charged),
          'x-voice-cached': String(r.cached),
        })
        return res.end(r.audio)
      }
      // 实时发音：开会话 → 分几次送文字 → 一个 SSE 连接收音频；随时 cancel
      if (url.pathname === '/v1/stream' && req.method === 'POST') {
        const body = await jsonBody(req, res)
        if (!body) return undefined
        const { id, stream } = sessions.open(body)
        noteUsage('stream', req)
        if (body.text) stream.push(String(body.text))
        if (body.final) stream.end()
        return json(res, 200, { ok: true, id, audio: `/v1/stream/${id}/audio`, text: `/v1/stream/${id}/text`, cancel: `/v1/stream/${id}/cancel` })
      }
      const m = url.pathname.match(/^\/v1\/stream\/([\w-]+)\/(text|audio|cancel)$/)
      if (m) {
        const session = sessions.get(m[1])
        if (!session) return fail(res, 404, 'no-session', '没有这个会话，或者已经结束、超时', '重新 POST /v1/stream 开一个')
        if (m[2] === 'cancel' && req.method === 'POST') {
          sessions.close(m[1])
          return json(res, 200, { ok: true, cancelled: true })
        }
        if (m[2] === 'text' && req.method === 'POST') {
          const body = await jsonBody(req, res)
          if (!body) return undefined
          try {
            if (body.text) session.stream.push(String(body.text))
          } catch (error) {
            return fail(res, 409, 'ended', error.message, '这一路已经 final 了，新开一路')
          }
          if (body.final) session.stream.end()
          return json(res, 200, { ok: true })
        }
        if (m[2] === 'audio' && req.method === 'GET') {
          if (session.reading) return fail(res, 409, 'reading', '这一路的音频已经有人在收了', '一路只能有一个接收方')
          session.reading = true
          return streamAudio(req, res, session, sessions, m[1])
        }
      }
      return fail(res, 404, 'not-found', '没有这个接口', '可用：GET /v1/health、GET /v1/engines、GET /v1/voices、POST /v1/speak、POST /v1/stream（实时发音）')
    } catch (error) {
      if (error instanceof SpeakError) {
        const status = error.kind === 'param' || error.kind === 'too-long' ? 400 : /-closed$/.test(error.kind) ? 403 : error.kind === 'busy' ? 429 : 502
        return fail(res, status, error.kind, error.message, error.hint)
      }
      return fail(res, 500, 'unknown', error.message ?? String(error))
    }
  }
}

/** 启动。端口被占就往后找；地址和令牌写进 engine.json */
export async function startEngineServer({ port = DEFAULT_PORT, deps = {}, tries = 10 } = {}) {
  const env = deps.env ?? process.env
  const token = await loadToken(env)
  let lastError
  for (let p = port; p < port + tries; p += 1) {
    const sessions = createSessions(deps)
    const server = createServer(createEngineHandler({ token, port: p, deps, sessions }))
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(p, '127.0.0.1', resolve)
      })
      server.unref() // 不因为它而不让进程退出：DSH 自己会一直开着，测试和命令行跑完就该退出
      const url = `http://127.0.0.1:${p}`
      await atomicWrite(engineFile(env), `${JSON.stringify({ url, port: p, token, pid: process.pid, startedAt: new Date().toISOString(), docs: 'docs/声音引擎接口.md' }, null, 2)}\n`)
      return { url, port: p, token, close: () => new Promise((done) => { sessions.closeAll(); server.closeAllConnections?.(); server.close(() => done()) }) }
    } catch (error) {
      lastError = error
      server.close()
      if (error.code !== 'EADDRINUSE') break
    }
  }
  throw lastError ?? new Error('启动失败')
}

// —— 插件里用：按设置开关，只跑一份 ——

let current = null
let starting = null

export const engineServerInfo = () => (current ? { running: true, url: current.url, port: current.port } : { running: false })
/** 设置页「复制令牌」用；只在 DSH 自己的界面里给 */
export const engineServerToken = () => current?.token ?? null

export async function applyEngineSettings(deps = {}) {
  await starting
  const want = settingsCached().engineApi
  if (want && !current) {
    starting = startEngineServer({ port: settingsCached().enginePort, deps }).then((s) => { current = s }).finally(() => { starting = null })
    await starting
  } else if (!want && current) {
    const s = current
    current = null
    await s.close()
  }
  return engineServerInfo()
}

export async function stopEngineServer() {
  await starting?.catch(() => {})
  const s = current
  current = null
  if (s) await s.close()
}
