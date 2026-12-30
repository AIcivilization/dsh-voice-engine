// lib/volc.js — 火山引擎（豆包语音）声音复刻的接口调用
//
// 用的是新版控制台的 V3 接口，只要一个 API Key（控制台「API Key管理」）：
//   训练   POST /api/v3/tts/voice_clone        音色注册：上传录音，训练一个音色
//   查询   POST /api/v3/tts/get_voice          训练状态和免费的试听样音（一小时内有效）
//   合成   POST /api/v3/tts/unidirectional     X-Api-Resource-Id: seed-icl-2.0（声音复刻 2.0），流式返回 base64 音频
// 文档：docs.volcengine.com/docs/6561/2534906（音色注册）、2535742（音色查询）、1598757（V3 HTTP）、2534853（错误码）
//
// 音色槽位两种：
//   预付费  用户在控制台买好槽位（138 元/个起，每个可训练 15 次），把 S_ 开头的编号填进来
//   后付费  不用下单，我们起一个名字（custom_speaker_id）；第一次正式合成时收槽位费（138 元）
// 后付费试用的音色 7 天不转正会被删掉。

import { randomUUID } from 'node:crypto'
import { SpeakError } from './speak.js'

export const HOST = 'https://openspeech.bytedance.com'
export const RESOURCE_ID = 'seed-icl-2.0'
const DONE = 20000000

export const STATUS = { 0: 'notfound', 1: 'training', 2: 'success', 3: 'failed', 4: 'active' }
export const usable = (status) => status === 'success' || status === 'active'

/** 错误码 → 给用户和模型的话。来源：错误码参考（2534853） */
const ERRORS = {
  45000000: ['火山引擎没有授权用这个音色', '检查 API Key 是否属于开通了「声音复刻 2.0」的项目，音色编号有没有填错、有没有过期'],
  45001001: ['请求参数有误', '可能是音色编号格式不对'],
  45001101: ['录音上传失败', '再试一次'],
  45001102: ['火山引擎没听清录音里说了什么', '换一段更清楚的录音'],
  45001104: ['声纹检测没通过', '换一段录音，或换一个音色编号'],
  45001107: ['火山引擎找不到这个音色编号', '编号填错了，或者已经被删掉；后付费试用的音色 7 天不转正会被删'],
  45001109: ['录音和文字对不上', '「录音里说的话」要和录音一字不差'],
  45001112: ['录音噪音太大', '在安静的地方重录'],
  45001114: ['录音质量太差', '在安静的地方、离麦克风近一点重录'],
  45001122: ['录音里没检测到人声', '检查录音'],
  45001123: ['这个音色编号的训练次数用完了（每个最多 15 次）', '换一个还有次数的音色编号'],
  45001124: ['录音内容没通过审核', '换一段读稿'],
  45001127: ['录音没通过审核', '换一段录音'],
  45002000: ['音色编号是空的', '先训练'],
  45002001: ['没有可以读的文字', '检查要合成的内容'],
  40402003: ['文字太长', '分段合成'],
  55000000: ['火山引擎服务出错', '稍后再试'],
}

export function volcError(code, message, { status } = {}) {
  const known = ERRORS[code]
  if (known) return new SpeakError({ kind: 'volc', summary: `${known[0]}（${code}）`, hint: known[1] }, { code })
  if (status === 401 || status === 403 || /api.?key|unauthori|auth/i.test(String(message))) {
    return new SpeakError({ kind: 'credentials', summary: '火山引擎不认这个 API Key', hint: '到火山引擎控制台「API Key管理」复制一个新的，填到「声音工作台 → 设置 → 本机与在线服务 → 火山引擎」' }, { code })
  }
  if (/resource ID is mismatched/i.test(String(message))) {
    return new SpeakError({ kind: 'volc', summary: '这个音色不是声音复刻 2.0 的', hint: '控制台要开通「豆包声音复刻模型2.0」，音色要用 2.0 训练' }, { code })
  }
  return new SpeakError({ kind: 'volc', summary: `火山引擎出错：${message || code || status}`, hint: '稍后再试；一直不行就看火山引擎控制台' }, { code })
}

async function post(path, body, { apiKey, fetchImpl = fetch, headers = {}, signal, timeoutMs = 60000 }) {
  let res
  try {
    res = await fetchImpl(`${HOST}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Api-Key': apiKey, 'X-Api-Request-Id': randomUUID(), ...headers },
      body: JSON.stringify(body),
      signal: signal ?? AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    throw new SpeakError({ kind: 'network', summary: `连不上火山引擎：${error.message}`, hint: '检查网络' })
  }
  return res
}

async function postJson(path, body, options) {
  const res = await post(path, body, options)
  const text = await res.text()
  let data = null
  try {
    data = JSON.parse(text)
  } catch {
    throw volcError(undefined, text.slice(0, 200), { status: res.status })
  }
  // 训练和查询成功时带 status；没有 status 就是出错了
  if (!res.ok || data.status === undefined) throw volcError(data.code ?? data.BaseResp?.StatusCode, data.message ?? data.BaseResp?.StatusMessage, { status: res.status })
  return data
}

/** 训练要的身份：预付费给 speakerId，后付费给 customId */
const who = ({ speakerId, customId }) => (customId ? { speaker_id: 'custom_speaker_id', custom_speaker_id: customId } : { speaker_id: speakerId })

const describe = (data) => ({
  status: STATUS[data.status] ?? 'unknown',
  speakerId: data.speaker_id && data.speaker_id !== 'custom_speaker_id' ? data.speaker_id : undefined,
  trainingsLeft: data.available_training_times,
  demoAudio: data.speaker_status?.find((s) => s.demo_audio)?.demo_audio,
})

/** 上传录音开始训练。wav 是 Buffer */
export async function trainVoice({ apiKey, speakerId, customId, wav, text, demoText }, options = {}) {
  const data = await postJson('/api/v3/tts/voice_clone', {
    ...who({ speakerId, customId }),
    audio: { data: wav.toString('base64'), format: 'wav' },
    language: 0,
    ...(text ? { text } : {}),
    extra_params: { enable_audio_denoise: true, ...(demoText ? { demo_text: demoText } : {}) },
  }, { apiKey, ...options, timeoutMs: 120000 })
  return describe(data)
}

export async function getVoice({ apiKey, speakerId, customId }, options = {}) {
  return describe(await postJson('/api/v3/tts/get_voice', who({ speakerId, customId }), { apiKey, ...options }))
}

/** 训练要一会儿：每隔几秒查一次，直到成功、失败或超时 */
export async function waitTrained(ids, { apiKey, timeoutMs = 120000, intervalMs = 3000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), ...options } = {}) {
  const until = Date.now() + timeoutMs
  for (;;) {
    const r = await getVoice({ apiKey, ...ids }, options)
    if (r.status !== 'training' || Date.now() > until) return r
    await sleep(intervalMs)
  }
}

/**
 * 流式返回的是一个接一个的 JSON 对象（文档没说用什么分隔），按括号配对拆开，不依赖换行。
 * @returns {object[]}
 */
export function splitJsonStream(text) {
  const out = []
  let depth = 0
  let start = -1
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]
    if (inString) {
      if (escaped) escaped = false
      else if (c === '\\') escaped = true
      else if (c === '"') inString = false
      continue
    }
    if (c === '"') inString = true
    else if (c === '{') {
      if (depth === 0) start = i
      depth += 1
    } else if (c === '}' && depth > 0) {
      depth -= 1
      if (depth === 0) {
        try {
          out.push(JSON.parse(text.slice(start, i + 1)))
        } catch {
          // 坏的一段跳过
        }
      }
    }
  }
  return out
}

/** speed 是倍数：1 正常。火山的 speech_rate 是 -50（0.5 倍）到 100（2 倍） */
export const volcRate = (speed = 1) => Math.round(Math.min(100, Math.max(-50, (Number(speed) - 1) * 100)))

/** 用克隆的音色合成，返回 mp3 */
export async function volcSpeak({ apiKey, speaker, text, speed = 1, signal }, options = {}) {
  const res = await post('/api/v3/tts/unidirectional', {
    user: { uid: 'dsh-voice-engine' },
    req_params: { text, speaker, audio_params: { format: 'mp3', sample_rate: 24000, speech_rate: volcRate(speed) } },
  }, { apiKey, headers: { 'X-Api-Resource-Id': RESOURCE_ID }, signal, ...options, timeoutMs: 180000 })
  const body = await res.text()
  const parts = splitJsonStream(body)
  if (!parts.length) throw volcError(undefined, body.slice(0, 200), { status: res.status })
  const failed = parts.find((p) => p.code !== 0 && p.code !== DONE && p.code !== undefined)
  if (failed || !res.ok) throw volcError(failed?.code, failed?.message ?? body.slice(0, 200), { status: res.status })
  const audio = Buffer.concat(parts.filter((p) => typeof p.data === 'string' && p.data).map((p) => Buffer.from(p.data, 'base64')))
  if (!audio.length) throw new SpeakError({ kind: 'volc', summary: '火山引擎没有返回音频', hint: '再试一次' })
  return audio
}
