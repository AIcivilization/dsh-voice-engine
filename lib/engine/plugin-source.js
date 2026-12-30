// 第三方插件只拿到本次合成参数，不把 env、内部依赖、凭据或插件上下文交给它。
import { registerProvider } from './registry.js'
import { serviceError, waitForAudio } from './service-access.js'

const invalid = () => serviceError('param', '声音来源声明无效', '核对来源编号、类型、音色清单和合成方法')
const short = (value, max = 80) => typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : ''

export function registerPluginSource(source, scope) {
  scope.check()
  const { id, kind, status, synthesize, voices } = source ?? {}
  const name = short(source?.name)
  if (!/^plugin-[a-z0-9][a-z0-9-]{0,23}$/.test(id) || typeof id !== 'string' || !name ||
    !['local', 'cloud-free', 'cloud-paid'].includes(kind) ||
    !Array.isArray(voices) || !voices.length || voices.length > 1000 ||
    typeof synthesize !== 'function' || (status && typeof status !== 'function')) throw invalid()
  const entries = new Map()
  for (const v of voices) {
    const code = short(v?.id)
    if (!code || /[:\x00-\x1f]/.test(code) || entries.has(code) || !short(v.name) || !short(v.lang, 24) || v.clone) throw invalid()
    entries.set(code, Object.freeze({ id: code, name: short(v.name), lang: short(v.lang, 24), gender: short(v.gender, 20) || 'unknown', style: short(v.style) }))
  }
  const stop = new AbortController()
  const change = short(source.revision)
  const provider = {
    id, name, kind, defaultOn: false, note: short(source.note, 240), setup: { type: 'external' },
    capabilities: { speed: source.speed === true },
    modelBytes: Number.isSafeInteger(source.modelBytes) && source.modelBytes > 0 ? source.modelBytes : undefined,
    cacheTag: () => change,
    status() {
      try {
        const s = status ? status() : { ready: true }
        if (typeof s?.then === 'function') {
          Promise.resolve(s).catch(() => {})
          return { ready: false, reason: '来源状态检查需要同步返回', fix: '请更新来源插件' }
        }
        if (s?.ready === true && !stop.signal.aborted) return { ready: true }
        return { ready: false, reason: short(s?.reason, 240) || '来源未就绪', fix: short(s?.fix, 240) || '在来源插件中检查模型' }
      } catch {
        return { ready: false, reason: '来源不可用', fix: '请检查来源插件' }
      }
    },
    voices: () => [...entries.values()],
    // 外接来源必须由编号指定，避免抢占既有音色的名字。
    findVoice(input, { prefixed }) {
      return prefixed ? entries.get(input) : null
    },
    async synthesize({ text, voice, speed, signal }) {
      const active = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal
      active.throwIfAborted()
      if (!provider.status().ready) throw serviceError('not-ready', '来源未就绪', '检查来源插件')
      let output
      try {
        output = await waitForAudio(synthesize({ text, voice, speed, signal: active }), active)
      } catch {
        if (stop.signal.aborted) throw serviceError('engine-closed', '声音来源已撤销', '请重新选择声音')
        active.throwIfAborted()
        throw serviceError('engine', '外接来源合成失败', '检查来源插件')
      }
      active.throwIfAborted()
      const audio = output?.mp3 ?? output?.pcm
      const sampleRate = output?.sampleRate
      if (!(audio instanceof Uint8Array) || !audio.byteLength || (!output.mp3 &&
          (audio.byteLength % 2 || !Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 192000))) {
        throw serviceError('format', '来源没有返回有效音频', '请返回 mp3 或单声道 PCM16LE 和采样率')
      }
      const charged = kind === 'cloud-paid' ? [...text].length : 0
      return output.mp3 ? { mp3: Buffer.from(audio), charged } : { pcm: Buffer.from(audio), sampleRate, charged }
    },
  }
  let remove
  try {
    remove = registerProvider(provider)
  } catch {
    throw serviceError('source-conflict', '来源编号已经登记', '请使用唯一的 plugin- 来源编号')
  }
  const signal = scope.signal()
  function dispose() {
    signal.removeEventListener('abort', dispose)
    stop.abort()
    remove()
  }
  signal.addEventListener('abort', dispose, { once: true })
  return dispose
}
