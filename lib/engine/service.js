// lib/engine/service.js — 给别的 DSH 插件用的服务：voiceEngine
//
//   ctx.inject(['voiceEngine'], async (c) => {
//     const { audio, format } = await c.voiceEngine.speak('你好', { voice: 'edge:zh-CN-XiaoxiaoNeural' })
//
//     // 实时发音：文字一边来声音一边出，可以打断（lib/stream.js）
//     const s = c.voiceEngine.stream({ voice: 'ming:灵小雅' })
//     s.push('你好，'); s.push('今天天气不错。'); s.end()
//     for await (const seg of s) play(seg.audio)
//   })
//
// 和本机 HTTP 接口规则一样：用户在设置页没勾选的来源不能用。讯飞会扣用户的额度，还要用户另外打开「允许别的产品用讯飞」。

import { settingsCached } from '../config.js'
import { SpeakError } from '../speak.js'
import { defaultVoiceAny } from '../voices.js'
import { isPaid } from './registry.js'
import { closedEngine, engineStatusOpen, listAllVoices, openIds, parseVoice, synthesizeAny } from './index.js'
import { createSpeechStream, speakStream } from '../stream.js'
import { noteUsage } from './compat.js'

/**
 * 一路实时发音的把关：来源要对外开放；收费的一路最多按确认阈值那么多字（一次回复用不了这么多）。
 * 开头就查一次，不开放的直接报错，不等第一句。
 */
export function streamGuard(voice) {
  const parsed = parseVoice(voice || defaultVoiceAny())
  const closed = closedEngine(parsed.provider)
  if (closed) throw new SpeakError(closed)
  if (!isPaid(parsed.provider)) return undefined
  let used = 0
  return (text) => {
    used += [...text].length
    const limit = settingsCached().confirmChars
    if (used > limit) throw new SpeakError({ kind: 'too-long', summary: `收费来源一路实时发音最多 ${limit} 字`, hint: '新开一路，或者换免费的声音' })
  }
}

/** usage：记在「最近谁用了」里的名字（plugins 别的 DSH 插件，realtime 实时对话的插件，http 本机接口自己用） */
export function createVoiceService(deps = {}, { usage = 'plugins' } = {}) {
  const env = deps.env ?? process.env
  const note = (extra) => { if (usage !== 'http') noteUsage(usage, null, extra) }
  return {
    /** @returns {Promise<{ audio: Buffer, format: string, contentType: string, engine: string, voice: string, name: string, durationMs: number|null, charged: number, cached: boolean, warnings: string[] }>} */
    async speak(text, { voice, speed = 1, format = 'mp3' } = {}) {
      const parsed = parseVoice(voice || defaultVoiceAny())
      const closed = closedEngine(parsed.engine)
      if (closed) throw new SpeakError(closed)
      if (isPaid(parsed.provider)) {
        if ([...String(text ?? '')].length > settingsCached().confirmChars) {
          throw new SpeakError({ kind: 'too-long', summary: `收费来源一次最多 ${settingsCached().confirmChars} 字`, hint: '请分段' })
        }
      }
      const r = await synthesizeAny({ voice, text, speed, format }, deps)
      note({ voice: r.voice })
      return r
    },
    /** 实时发音：push 文字、end、cancel，for await 拿一句一段的音频 */
    stream(options = {}) {
      note({})
      return createSpeechStream({ ...options, check: streamGuard(options.voice) }, deps)
    },
    /** 一次给全部文字（或模型流式输出的异步可迭代对象），返回同样的流 */
    speakStream(input, options = {}) {
      return speakStream(input, { ...options, check: streamGuard(options.voice) }, deps)
    },
    voices: (filter = {}) => listAllVoices({ ...filter, only: openIds() }, env),
    engines: () => engineStatusOpen(env),
  }
}
