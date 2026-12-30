// 浏览器端公共录音条。宿主提供到 voiceEngine.dictation 的桥接，音频不经工作台。
export async function openMicrophone(sampleRate, interrupted, signal) {
  signal?.throwIfAborted()
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false })
  let context
  let source
  let node
  let closed = false
  function close() {
    if (closed) return
    closed = true
    signal?.removeEventListener('abort', close)
    for (const track of stream.getTracks()) {
      track.onended = null
      track.stop()
    }
    if (node) node.onaudioprocess = null
    source?.disconnect()
    node?.disconnect()
    context?.close()?.catch(() => {})
  }
  try {
    signal?.throwIfAborted()
    signal?.addEventListener('abort', close, { once: true })
    const Context = window.AudioContext || window.webkitAudioContext
    context = new Context({ sampleRate })
    await context.resume()
    signal?.throwIfAborted()
    source = context.createMediaStreamSource(stream)
    node = context.createScriptProcessor(2048, 1, 1)
    for (const track of stream.getAudioTracks()) {
      if (track.readyState === 'ended') throw new Error('Microphone disconnected')
      track.onended = interrupted
    }
    return {
      sampleRate: context.sampleRate,
      close,
      start(add) {
        node.onaudioprocess = (event) => add(event.inputBuffer.getChannelData(0))
        source.connect(node)
        node.connect(context.destination)
      },
    }
  } catch (err) {
    close()
    throw err
  }
}

// 只在用户主动开始时申请麦克风。调用方负责将本地听写的结果写入自己的业务界面。
export function mountRecordingBar(container, { dictation, onSegment, onDone, onError, language = 'auto', locale = 'zh' }) {
  const t = (zh, en) => locale.startsWith('zh') ? zh : en
  const doc = container.ownerDocument
  const bar = doc.createElement('div')
  const status = doc.createElement('span')
  const toggle = doc.createElement('button')
  const end = doc.createElement('button')
  const error = doc.createElement('span')
  bar.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;font:inherit;color:inherit'
  status.setAttribute('role', 'status')
  status.style.fontVariantNumeric = 'tabular-nums'
  error.setAttribute('role', 'alert')
  error.style.color = 'var(--dsw-alias-state-error-primary,#c44643)'
  for (const button of [toggle, end]) {
    button.type = 'button'
    button.style.cssText = 'font:inherit;color:inherit;background:transparent;border:1px solid var(--dsw-alias-border-l3,#8886);border-radius:8px;padding:6px 12px;cursor:pointer'
  }
  end.textContent = t('结束', 'Stop')
  bar.append(status, toggle, end, error)
  container.append(bar)
  let state = 'idle'
  let current
  let duration = 0

  function draw() {
    const live = state === 'live'
    const paused = state === 'paused'
    const idle = state === 'idle'
    const seconds = Math.floor(duration)
    const elapsed = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
    const label = live ? t('● 录音中', '● Recording') : paused ? t('已暂停', 'Paused') : t('处理中…', 'Working…')
    status.textContent = idle ? t('本机听写 · 停顿后出字', 'Local dictation · Text after pauses') : label + ' ' + elapsed
    status.style.color = live ? 'var(--dsw-alias-state-error-primary,#c44643)' : 'inherit'
    toggle.disabled = !idle && !live && !paused
    toggle.textContent = live ? t('暂停', 'Pause') : paused ? t('继续', 'Resume') : t('开始录音', 'Start recording')
    end.hidden = idle
    end.disabled = state === 'ending'
  }

  function clear() {
    const run = current
    current = null
    run?.controller?.abort()
    run?.mic?.close()
    run?.session?.cancel()
    state = 'idle'
    draw()
  }
  function fail(run, err) {
    if (current !== run) return
    clear()
    error.textContent = err.message
    onError?.(err)
  }
  function submit(run) {
    if (!run.samples.length) return
    const frame = Int16Array.from(run.samples)
    run.samples = []
    run.queue = run.queue.then(() => current === run && run.session.push(frame))
    run.queue.catch((err) => fail(run, err))
  }
  async function begin(resume) {
    if (state !== (resume ? 'paused' : 'idle')) return
    const run = resume ? current : { queue: Promise.resolve(), samples: [] }
    current = run
    run.controller = new AbortController()
    if (!resume) duration = 0
    state = 'starting'
    error.textContent = ''
    draw()
    try {
      const mic = await openMicrophone(run.sampleRate ?? 16000, () => { if (current === run) stop() }, run.controller.signal)
      if (current !== run || state !== 'starting') return mic.close()
      run.mic = mic
      if (!resume) {
        run.sampleRate = mic.sampleRate
        const session = await dictation({
          language, sampleRate: mic.sampleRate,
          onSegment: (s) => { if (current === run) onSegment?.(s) },
        })
        if (current !== run || state !== 'starting') return session.cancel()
        run.session = session
      }
      if (mic.sampleRate !== run.sampleRate) throw new Error(t('麦克风采样率有变化', 'Microphone sample rate changed'))
      mic.start((samples) => {
        for (const value of samples) run.samples.push(Math.round(Math.max(-1, Math.min(1, value)) * 32767))
        duration += samples.length / run.sampleRate
        if (run.samples.length >= run.sampleRate / 4) submit(run)
        draw()
      })
      state = 'live'
      draw()
    } catch (err) {
      if (state === 'starting') fail(run, err)
    }
  }

  async function pause() {
    if (state !== 'live') return
    const run = current
    state = 'pausing'
    run.mic.close()
    run.mic = null
    draw()
    submit(run)
    try {
      run.queue = run.queue.then(() => current === run && run.session.pause())
      await run.queue
      if (current === run && state === 'pausing') {
        state = 'paused'
        draw()
      }
    } catch (err) {
      fail(run, err)
    }
  }

  async function stop() {
    const run = current
    if (!run || state === 'ending') return
    if (!run.session) return clear()
    state = 'ending'
    run.controller.abort()
    run.mic?.close()
    run.mic = null
    draw()
    submit(run)
    try {
      await run.queue
      if (current !== run) return
      const result = await run.session.finish()
      if (current !== run) return
      current = null
      state = 'idle'
      draw()
      onDone?.(result)
      return result
    } catch (err) {
      fail(run, err)
    }
  }

  const start = () => begin(false)
  const resume = () => begin(true)
  toggle.onclick = () => state === 'live' ? pause() : state === 'paused' ? resume() : start()
  end.onclick = stop
  draw()
  return {
    start, pause, resume, stop,
    dispose() {
      clear()
      state = 'disposed'
      bar.remove()
    },
  }
}
