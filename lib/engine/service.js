// 同进程插件经 ctx.inject(['voiceEngine'], ...) 获取。无需工作台、端口或模型对话。
// 公开契约见 docs/声音引擎接口.md。HTTP 兼容入口只借用旧的 speak。
import { createHash, randomUUID } from 'node:crypto'
import { settingsCached } from '../config.js'
import { createJobManager } from '../jobs.js'
import { defaultVoiceAny } from '../voices.js'
import { createSpeechStream, speakStream } from '../stream.js'
import { noteUsage } from './compat.js'
import { closedEngine, MAX_FREE_CHARS, parseVoice, synthesizeAny } from './index.js'
import { getProvider, isPaid } from './registry.js'
import { canPlay, playSpeech } from './player.js'
import { recognitionService } from './service-asr.js'
import { registerPluginSource } from './plugin-source.js'
import { assertAccess, assertTaskVoice, availableVoices, httpVoice, pluginAccess, publicEngines, publicError, selectVoice, serviceError, waitForAudio } from './service-access.js'

export const API_VERSION = '1.0'

/** 整路流共用一次额度，按实际即将发送的文字累计。授权与上限在每句开始前重新检查。 */
export function streamGuard(voice, authorize, env) {
  const parsed = parseVoice(voice || defaultVoiceAny(env))
  const source = getProvider(parsed.provider)
  let used = 0
  let exhausted = false
  const check = () => {
    const closed = closedEngine(parsed.provider, env)
    if (closed) throw serviceError(closed.kind, closed.summary, closed.hint)
    const now = getProvider(parsed.provider)
    if (now !== source && (!source.custom || JSON.stringify(source.definition) !== JSON.stringify(now.definition))) {
      throw serviceError('engine-closed', '本次合成的来源已经变更', '请重新选择声音并开启新会话')
    }
    authorize?.()
  }
  check()
  const guard = (text) => {
    check()
    if (!isPaid(parsed.provider)) return
    const total = used + [...String(text ?? '')].length
    const limit = settingsCached().confirmChars
    if (exhausted || total > limit) {
      exhausted = true
      throw serviceError('too-long', `收费来源一次最多 ${limit} 字`, '请缩短内容或选免费声音')
    }
    used = total
  }
  // 查完缓存才真正发送。此时只重验授权，不能把同一句再累计一次。
  guard.verify = () => {
    check()
    if (used > settingsCached().confirmChars) throw serviceError('too-long', '用户已调低收费上限', '请重新确认字数')
  }
  return guard
}

export function guardedDeps(deps, guard) {
  return {
    ...deps,
    beforeSynthesis() { guard.verify(); deps.beforeSynthesis?.() },
    beforeRetry() { guard.verify(); deps.beforeRetry?.() },
  }
}

function tasks(deps, scope) {
  const jobs = () => {
    scope.check()
    assertAccess('tasks')
    return createJobManager(deps)
  }
  function owned(id) {
    const manager = jobs()
    if (manager.get(id)?.scope !== 'plugins') throw serviceError('no-task', '找不到插件任务', '请核对提交时返回的任务编号')
    return manager
  }
  function view(job) {
    if (job?.needConfirm) throw serviceError('permission', '插件任务不能使用收费声音', '请重新选择免费声音并提交')
    // 只交付任务状态、作品编号和成品，内部的请求键、工作目录不属于服务契约。
    const { id, workId, title, kind, voice, state, done, total, percent, chars, durationMs, elapsedMs, etaMs, error, errorKind, files } = job
    return { id, workId, title, kind, voice, state, done, total, percent, chars, durationMs, elapsedMs, etaMs, error, errorKind, files }
  }
  const control = (op) => async (id) => {
    try {
      const manager = owned(id)
      if (op === 'resume') {
        const job = manager.get(id)
        assertTaskVoice(job.voice, deps.env, deps, job.localOnly)
        return view(await manager.resume(id, { confirmed: false, limit: 0 }))
      }
      return view(await manager[op](id))
    } catch (error) { throw publicError(error) }
  }
  return {
    async submitTask({ kind = 'book', name, requestId = randomUUID(), text, voice, localOnly, lang } = {}) {
      try {
        await scope.start()
        const manager = jobs()
        if (!['book', 'project'].includes(kind) || typeof text !== 'string' || !text.trim() || text.length > 2_000_000 || typeof requestId !== 'string' || !requestId.trim()) {
          throw serviceError('param', '制作参数有误', '请提供非空请求编号、book 或 project 类型，以及不超过 200 万字的文稿')
        }
        const selected = selectVoice({ voice, lang, localOnly, freeOnly: true }, deps)
        // 没有可信应用 ID，不允许通过猜测其他插件的短请求编号取回其作品。
        const key = createHash('sha256').update(JSON.stringify([requestId, text])).digest('hex')
        const job = await manager.submit({ scope: 'plugins', requestId: key, name: typeof name === 'string' ? name : undefined, kind, text, voice: selected.id, localOnly: !selected.network })
        scope.note({ action: 'task', voice: selected.id })
        return view(job)
      } catch (error) { throw publicError(error) }
    },
    getTask: control('get'),
    pauseTask: control('pause'),
    resumeTask: control('resume'),
    cancelTask: control('cancel'),
    subscribeTask(id, onChange) {
      if (typeof onChange !== 'function') throw serviceError('param', '缺少进度回调', '请传入接收任务状态的函数')
      const signal = scope.signal()
      const off = owned(id).subscribe(id, (job) => {
        if (!pluginAccess().tasks || signal.aborted) return unsubscribe()
        onChange(view(job))
      })
      function unsubscribe() {
        signal.removeEventListener('abort', unsubscribe)
        off()
      }
      signal.addEventListener('abort', unsubscribe, { once: true })
      return unsubscribe
    },
  }
}

export function createVoiceService(deps = {}, { usage = 'plugins', signal: lifetime = new AbortController().signal, ready } = {}) {
  // 插件挂载时可立即发现服务，但读取授权设置之前不能使用旧状态或默认值。
  let initialized = !ready
  ready?.then(() => { initialized = true }, () => {})
  const scope = {
    signal: (signal) => signal ? AbortSignal.any([lifetime, signal]) : lifetime,
    stopped: () => lifetime.aborted || !initialized,
    check() {
      if (lifetime.aborted) throw serviceError('unavailable', '声音引擎已停用', '重新启用声音引擎并获取新服务')
      if (!initialized) throw serviceError('starting', '正在读取声音设置', '等待 capabilities() 完成后重试', true)
    },
    async start() {
      try { await ready } catch { throw serviceError('unavailable', '无法读取声音设置', '检查设置文件后重新启用声音引擎') }
      scope.check()
    },
    note(extra) { if (usage !== 'http') noteUsage(usage, null, extra) },
  }
  const asr = recognitionService(deps, scope)

  async function speak(text, options = {}) {
    const { speed = 1, format = 'mp3' } = options
    const signal = scope.signal(options.signal)
    try {
      await scope.start()
      signal.throwIfAborted()
      const voice = usage === 'http' ? httpVoice(options.voice, deps) : selectVoice(options, deps).id
      const body = String(text ?? '')
      const guard = streamGuard(voice, usage === 'http' ? undefined : () => selectVoice({ voice }, deps), deps.env)
      guard(body)
      const result = await waitForAudio(synthesizeAny({ voice, text: body, emotion: options.emotion, speed, format, signal }, guardedDeps(deps, guard)), signal)
      signal.throwIfAborted()
      scope.note({ voice: result.voice })
      return result
    } catch (error) { throw publicError(error, signal) }
  }
  if (usage === 'http') return { speak }

  function streaming(options) {
    scope.check()
    const { id: voice } = selectVoice(options, deps)
    const signal = scope.signal(options.signal)
    const { speed, format, ahead, splitter, localOnly, freeOnly } = options
    const check = streamGuard(voice, () => {
      scope.check()
      selectVoice({ voice, localOnly, freeOnly }, deps)
    }, deps.env)
    scope.note({ voice })
    return { speed, emotion: options.emotion, format, ahead, splitter, signal, voice, mapError: publicError, check }
  }

  return {
    apiVersion: API_VERSION,
    async capabilities(options = {}) {
      await scope.start()
      const speech = await asr.capabilities()
      scope.check()
      const engines = publicEngines(options, deps)
      const { total } = availableVoices(options, deps, engines)
      const access = pluginAccess()
      let defaultVoice = null
      let issue
      try { defaultVoice = selectVoice(options, deps, engines).id } catch (e) { issue = { kind: e.kind, reason: e.message, fix: e.hint } }
      const tasksReady = access.tasks && availableVoices({ ...options, freeOnly: true }, deps).total > 0
      return {
        apiVersion: API_VERSION, scope: 'plugins', access, engines, defaultVoice, registerSource: true,
        limits: { paidChars: settingsCached().confirmChars, chars: MAX_FREE_CHARS, taskChars: 2_000_000 },
        speak: { ready: total > 0, voices: total, ...issue },
        stream: { ready: total > 0, ordered: true, ...issue },
        play: canPlay(deps) ? { ready: total > 0, ...issue } : { ready: false, kind: 'playback', reason: '找不到播放器', fix: '请用插件播放器接收 speak 返回的音频' },
        tasks: { ready: tasksReady, freeOnly: true, kinds: ['book', 'project'],
          ...(!tasksReady ? { kind: access.tasks ? 'no-voice' : 'permission', fix: '请开放插件制作权限并启用免费声音' } : {}) },
        ...speech,
      }
    },
    voices(options = {}) { scope.check(); return availableVoices(options, deps) },
    engines(options = {}) { scope.check(); return publicEngines(options, deps) },
    selectVoice(options = {}) { scope.check(); return selectVoice(options, deps) },
    registerSource(source) { return registerPluginSource(source, scope) },
    speak,
    play(text, options = {}) { return playSpeech(speak, text, { ...options, signal: scope.signal(options.signal) }, deps) },
    stream(options = {}) {
      const opts = streaming(options)
      return createSpeechStream(opts, guardedDeps(deps, opts.check))
    },
    speakStream(input, options = {}) {
      const opts = streaming(options)
      return speakStream(input, opts, guardedDeps(deps, opts.check))
    },
    transcribe: asr.transcribe,
    dictation: asr.dictation,
    get recognize() { return asr.recognize },
    ...tasks(deps, scope),
  }
}
