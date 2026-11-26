// lib/engine/compat.js — 声音引擎出口：照别家的格式对外，别的软件不用改代码就能接上
//
//   OpenAI 格式   POST /v1/audio/speech、GET /v1/models
//                 很多软件、dsh-her 的「OpenAI」外接声音都认：Base URL 填 http://127.0.0.1:<端口>/v1，API Key 填令牌
//   MiMo 格式     POST /v1/chat/completions（要念的字在 assistant 消息里，返回 base64 的 wav）
//                 any-audio 就是这样接：它的 MiMo 的「API 地址」填 http://127.0.0.1:<端口>/v1，「API Key」填令牌
//
// 规则和自家的 /v1/speak 一样（走 voiceEngine 服务）：只用对外开放的来源，收费的一次不超过确认阈值。
// 音色填我们的编号（ming:灵小雅、我的声音的 ming:clone-…、讯飞的编码……）；
// 对方软件自带的音色名（alloy、mimo_default……）换成用户选的默认音色。

import { randomBytes } from 'node:crypto'
import { SpeakError } from '../speak.js'
import { decodeWav } from './providers/http.js'
import { findVoiceAnywhere } from './registry.js'

// 对方软件自带的音色名：我们没有，就用默认音色
const FOREIGN_VOICES = new Set([
  'alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'onyx', 'nova', 'sage', 'shimmer', 'verse', // OpenAI
  'mimo_default', // MiMo 的默认音色
])

/** 最近被哪个出口用过：设置页显示「谁接上了」 */
const usage = new Map()
export function noteUsage(kind, req, extra = {}) {
  const old = usage.get(kind)
  usage.set(kind, { kind, calls: (old?.calls ?? 0) + 1, at: new Date().toISOString(), client: String(req?.headers?.['user-agent'] ?? '').slice(0, 80), ...extra })
}
export const outletUsage = () => Object.fromEntries(usage)
export const _resetUsage = () => usage.clear()

/** 对方给的音色名 → 我们的编号；空的、对方自带的 → undefined（用默认音色） */
export function mapVoice(name) {
  const text = String(name ?? '').trim()
  if (!text || FOREIGN_VOICES.has(text.toLowerCase())) return undefined
  const found = findVoiceAnywhere(text)
  if (found) return found.code
  throw new SpeakError({ kind: 'param', summary: `没有这个音色：${text}`, hint: '填声音引擎的音色编号，比如 ming:灵小雅、edge:zh-CN-XiaoxiaoNeural；全部编号用 GET /v1/voices 查' })
}

const clampSpeed = (speed) => Math.min(2, Math.max(0.5, Number(speed) || 1))

/** 16 位 PCM 线性重采样（OpenAI 的 pcm 格式固定 24 kHz） */
function resample(pcm, from, to) {
  if (from === to) return pcm
  const inCount = Math.floor(pcm.length / 2)
  const outCount = Math.round((inCount * to) / from)
  const out = Buffer.alloc(outCount * 2)
  for (let i = 0; i < outCount; i += 1) {
    const pos = (i * from) / to
    const left = Math.min(Math.floor(pos), inCount - 1)
    const right = Math.min(left + 1, inCount - 1)
    const a = pcm.readInt16LE(left * 2)
    const b = pcm.readInt16LE(right * 2)
    out.writeInt16LE(Math.round(a + (b - a) * (pos - left)), i * 2)
  }
  return out
}

/** 要 wav 却只拿到 mp3（Edge 没有 ffmpeg 时）：说清楚 */
function needWav(r) {
  if (r.format !== 'wav') throw new SpeakError({ kind: 'engine', summary: '这个音色只能给 mp3，转 wav 要 ffmpeg', hint: '装 ffmpeg（brew install ffmpeg），或者请求 mp3' })
  return r.audio
}

/** OpenAI：POST /v1/audio/speech → 音频本身 */
export async function openaiSpeech(body, service) {
  const text = String(body?.input ?? '').trim()
  if (!text) throw new SpeakError({ kind: 'param', summary: 'input 是空的', hint: '把要念的字放在 input 里' })
  const wanted = String(body?.response_format ?? 'mp3').toLowerCase()
  const voice = mapVoice(body?.voice)
  const speed = clampSpeed(body?.speed)
  if (wanted === 'wav' || wanted === 'pcm') {
    const r = await service.speak(text, { voice, speed, format: 'wav' })
    const wav = needWav(r)
    if (wanted === 'wav') return { audio: wav, contentType: 'audio/wav', result: r }
    const decoded = decodeWav(wav)
    return { audio: resample(decoded.pcm, decoded.sampleRate, 24000), contentType: 'audio/pcm', result: r }
  }
  // mp3、opus、aac、flac 都给 mp3：大多数播放器和软件都认
  const r = await service.speak(text, { voice, speed, format: 'mp3' })
  return { audio: r.audio, contentType: r.contentType, result: r }
}

/** MiMo：POST /v1/chat/completions → OpenAI 聊天的回应格式，音频在 choices[0].message.audio.data */
export async function mimoChat(body, service) {
  if (!body?.audio) throw new SpeakError({ kind: 'param', summary: '这里只做语音合成', hint: '请求里要有 audio: { format, voice }，要念的字放在 assistant 消息里' })
  const messages = Array.isArray(body.messages) ? body.messages : []
  const said = [...messages].reverse().find((m) => m?.role === 'assistant') ?? messages.at(-1)
  const text = String(typeof said?.content === 'string' ? said.content : Array.isArray(said?.content) ? said.content.map((p) => p?.text ?? '').join('') : '').trim()
  if (!text) throw new SpeakError({ kind: 'param', summary: '没有要念的字', hint: '要念的字放在 role 为 assistant 的消息里' })
  const wanted = String(body.audio.format ?? 'wav').toLowerCase() === 'mp3' ? 'mp3' : 'wav'
  const r = await service.speak(text, { voice: mapVoice(body.audio.voice), format: wanted })
  const audio = wanted === 'wav' ? needWav(r) : r.audio
  return {
    payload: {
      id: `chatcmpl-${randomBytes(8).toString('hex')}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: String(body.model ?? 'dsh-voice-engine'),
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: '', audio: { id: `audio-${randomBytes(6).toString('hex')}`, data: audio.toString('base64') } } }],
    },
    result: r,
  }
}

/** GET /v1/models：有的软件连上时先查这个 */
export const models = () => ({ object: 'list', data: [{ id: 'dsh-voice-engine', object: 'model', owned_by: 'dsh-voice-engine' }, { id: 'tts-1', object: 'model', owned_by: 'dsh-voice-engine' }] })
