// 仅处理调用方主动传入的文件和帧。不开麦克风，不转云端，不写入用户作品。
import { isAbsolute } from 'node:path'
import { stat } from 'node:fs/promises'
import { LANGUAGES, localStatus } from '../asr/local.js'
import { findFfmpeg } from '../speak.js'
import { createDictation, transcribeFile } from '../recording.js'
import { toSrt, toVtt } from '../subtitle.js'
import { assertAccess, pluginAccess, publicError, serviceError } from './service-access.js'

const fix = '请在声音工作台检查本机识别模型和插件授权'
const segment = ({ id, revision = 1, final = true, startMs, endMs, text }) => ({ id, revision, final, startMs, endMs, text })
function transcript(result) {
  if (result.errors?.length) throw serviceError('asr', '部分声音未能识别', '保留原录音，检查本机识别模型后重试')
  const segments = result.segments.map(segment)
  return { engine: 'local', durationMs: result.durationMs, segments, text: segments.map((s) => s.text).join('\n') }
}

export function recognitionService(deps, scope) {
  let ready = false
  let checking
  function refresh() {
    if (!checking) {
      checking = Promise.resolve().then(() => (deps.localStatus ?? localStatus)(deps.env))
        .catch(() => ({ ready: false, reason: '未能检查本机识别模型' }))
        .then((state) => { ready = Boolean(state.ready); return state })
        .finally(() => { checking = null })
    }
    return checking
  }

  async function capabilities() {
    if (!pluginAccess().asr) {
      const closed = { ready: false, kind: 'permission', reason: '插件未获本机识别授权', fix }
      return { transcribe: closed, dictation: closed }
    }
    const [local, ffmpeg] = await Promise.all([refresh(), (deps.findFfmpeg ?? findFfmpeg)(deps.env)])
    const base = { engine: 'local', network: false, free: true, languages: [...LANGUAGES], speakers: false, ready: local.ready,
      ...(!local.ready ? { kind: 'not-ready', reason: local.reason, fix } : {}) }
    return {
      transcribe: local.ready && !ffmpeg ? { ...base, ready: false, kind: 'not-ready', reason: '读音频文件需要 ffmpeg', fix: '安装 ffmpeg 后重试' } : base,
      dictation: { ...base, mode: 'on-pause', partial: false },
    }
  }

  const check = (options, signal) => {
    signal.throwIfAborted()
    assertAccess('asr')
    if ((options.engine && !['auto', 'local'].includes(options.engine)) || options.speakers || options.hotwords?.length || options.domain || options.save || options.outputDir) {
      throw serviceError('unsupported', '插件仅支持本机识别，不分说话人、不保存原录音', '移除云端、说话人、热词、领域及保存选项')
    }
    if (!LANGUAGES.includes(options.language ?? 'auto')) throw serviceError('param', '本机识别不支持此语言', `可选语言为 ${LANGUAGES.join('、')}`)
  }

  async function transcribe(options = {}) {
    if (typeof options === 'string') options = { file: options }
    const { file, language = 'auto' } = options
    const signal = scope.signal(options.signal)
    try {
      await scope.start()
      check(options, signal)
      if (typeof file !== 'string' || !isAbsolute(file) || !(await stat(file).catch(() => null))?.isFile()) {
        throw serviceError('file-missing', '找不到用户授权的本机音频或视频', '重新选择文件并传入绝对路径')
      }
      const { transcribe } = await capabilities()
      if (!transcribe.ready) throw serviceError(transcribe.kind, transcribe.reason, transcribe.fix)
      check(options, signal)
      const result = await transcribeFile({ file, language, signal }, deps)
      check(options, signal)
      scope.note({ action: 'transcribe' })
      const out = transcript(result)
      return { ...out, srt: toSrt(out.segments), vtt: toVtt(out.segments) }
    } catch (error) {
      throw publicError(error, signal)
    }
  }

  async function dictation(options = {}) {
    const { language = 'auto', sampleRate = 16000, onSegment } = options
    const stop = new AbortController()
    const signal = AbortSignal.any([scope.signal(options.signal), stop.signal])
    let live
    const cancel = () => { if (!stop.signal.aborted) stop.abort() }
    try {
      await scope.start()
      check(options, signal)
      if (!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 96000) throw serviceError('param', '采样率不支持', '请传入 8000 到 96000 之间的整数')
      const local = await refresh()
      if (!local.ready) throw serviceError('not-ready', local.reason || '本机识别未就绪', fix)
      check(options, signal)
      live = await createDictation({
        language, sampleRate, save: false, signal,
        onSegment(value) {
          if (!signal.aborted && pluginAccess().asr) onSegment?.(segment(value))
        },
      }, { ...deps, localStatus: async () => local })
      check(options, signal)
      scope.note({ action: 'dictation' })
    } catch (error) {
      const reason = publicError(error, signal)
      cancel()
      throw reason
    }
    async function run(fn) {
      try {
        check(options, signal)
        const out = await fn()
        check(options, signal)
        return out
      } catch (error) {
        const reason = publicError(error, signal)
        cancel()
        throw reason
      }
    }
    let ended
    const end = () => (ended ??= run(async () => transcript(await live.finish())))
    return {
      push: (frame) => run(() => {
        if (!(frame instanceof Int16Array || frame instanceof Float32Array || (frame instanceof Uint8Array && frame.byteLength % 2 === 0))) {
          throw serviceError('param', '不是单声道 PCM 音频帧', '请传入 Int16Array、Float32Array 或 PCM16LE 字节')
        }
        return live.push(frame)
      }),
      pause: () => run(async () => transcript(await live.pause())),
      end, finish: end, cancel,
    }
  }

  async function recognize(pcm16, sampleRate = 16000) {
    const session = await dictation({ sampleRate })
    try {
      await session.push(pcm16)
      return (await session.end()).text
    } finally {
      session.cancel()
    }
  }

  return {
    capabilities, transcribe, dictation,
    // herVoices 的发现约定是同步 getter。首次检测和模型变更由异步刷新追上。
    get recognize() {
      if (!pluginAccess().asr || scope.stopped()) return undefined
      refresh()
      return ready ? recognize : undefined
    },
  }
}
