import { L, T, api, h, useEffect, useRef, useState } from '../core.js'
import { openMicrophone } from '../../../sdk/recording.js'
import { clock } from './audio.js'
import { Message } from './common.js'
import { button, icon, tile } from './ui.js'

// 按采集顺序发送。每次提交约半秒的单声道 PCM，暂停和结束时也提交未满的一帧。
function frameSender(id, sampleRate, update, failed) {
  let samples = []
  let sequence = 0
  let after = 0
  let queue = Promise.resolve()
  function send() {
    if (!samples.length) return
    const pcm = new Uint8Array(Int16Array.from(samples).buffer)
    samples = []
    let binary = ''
    for (let i = 0; i < pcm.length; i += 8192) binary += String.fromCharCode(...pcm.subarray(i, i + 8192))
    const frame = { id, pcm: btoa(binary), sequence: sequence++ }
    queue = queue.then(async () => {
      const result = await api('recordingFrame', { ...frame, after })
      after += result.segments.length
      update(result)
    })
    queue.catch(failed)
  }
  return {
    add(input) {
      for (const sample of input) samples.push(Math.round(Math.max(-1, Math.min(1, sample)) * 32767))
      if (samples.length >= sampleRate / 2) send()
    },
    drain() {
      send()
      return queue
    },
    async pause() {
      send()
      queue = queue.then(async () => {
        const result = await api('recordingPause', { id, after }, 120000)
        after += result.segments.length
        update(result)
      })
      return queue
    },
  }
}

export function RecordingNotes({ work, count, initial = [], onSaved }) {
  const [notes, setNotes] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api('recordingStatus', { work: work.id }).then((r) => {
      if (active) setNotes((prev) => prev.length > r.notes.length ? prev : r.notes)
    }).catch((e) => { if (active) setError(e.message) })
    return () => { active = false }
  }, [work.id])
  async function organize(confirmed) {
    setBusy(true)
    setError('')
    setPreview(null)
    try {
      const result = await api('recordingOrganize', { work: work.id, ...preview, confirmed }, 300000)
      if (result.preview) setPreview(result.preview)
      else {
        setNotes(result.notes)
        onSaved?.(result.files)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return h('div', { 'data-recording-notes': '' },
    notes.map((n) => h('div', { key: n.through, className: 've-note', style: { whiteSpace: 'pre-wrap' } },
      h('strong', null, L('已整理到 ', 'Organized through '), clock(n.endMs)), h('div', null, n.text))),
    h('div', { className: 've-row ve-gap' },
      button(() => organize(false), [icon('spark'), busy ? L('整理中…', 'Organizing…') : L('整理到这里', 'Organize up to here')], 've-outline',
        { disabled: busy || Boolean(preview) || count <= (notes.at(-1)?.through ?? 0), 'data-recording-organize': '' }),
      notes.length ? h('span', { className: 've-dim' }, L('只整理新增定稿', 'New finalized text only')) : null),
    preview ? h('div', { className: 've-note' },
      h('div', null, L('将向 DSH 模型发送以下范围的定稿文字，可能消耗模型额度。', 'Send the finalized text in this range to the DSH model. Model charges may apply.')),
      h('div', { style: { overflowWrap: 'anywhere' } }, preview.target, ' · ', clock(preview.startMs), ' – ', clock(preview.endMs),
        ' · ', L(`${preview.chars} 字符`, `${preview.chars} characters`)),
      h('div', { className: 've-row ve-gap' },
        button(() => organize(true), L('确认发送并整理', 'Send and organize'), 've-primary'),
        button(() => setPreview(null), L('取消', 'Cancel')))) : null,
    h(Message, { error }))
}

export function RecordingBar({ onSegment, onDone, onOpen, onReturn, visible = true, compact = false }) {
  const [state, setState] = useState('idle')
  const [error, setError] = useState('')
  const [model, setModel] = useState(null)
  const [result, setResult] = useState(null)
  const current = useRef(null)
  const callbacks = useRef({})
  const list = useRef(null)
  callbacks.current = { onSegment, onDone, onOpen: visible ? onOpen : undefined }
  const load = (action = '') => api('asrLocal', { do: action }).then(setModel).catch((e) => setError(e.message))

  useEffect(() => {
    if (visible) load()
  }, [visible])
  useEffect(() => {
    return () => {
      const run = current.current
      current.current = null
      if (run) {
        run.controller?.abort()
        run.stop?.()
      }
    }
  }, [])
  useEffect(() => {
    if (!visible || !model?.installing) return undefined
    const timer = setInterval(() => load(), 1000)
    return () => clearInterval(timer)
  }, [visible, Boolean(model?.installing)])
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [result?.segments.length])
  useEffect(() => {
    if (state !== 'paused') return undefined
    const run = current.current
    const timer = setInterval(() => {
      api('recordingStatus', { id: run.id, after: run.segments.length }).catch((e) => {
        if (current.current === run) setError(e.message)
      })
    }, 45000)
    return () => clearInterval(timer)
  }, [state])

  function stop(run) {
    if (run.stopping) return
    run.stopping = true
    run.controller?.abort()
    run.mic?.close()
    run.mic = null
    if (current.current === run) setState('ending')
    const done = async () => {
      await run.sender.drain().catch(() => {})
      const saved = await api('recordingStop', { id: run.id }, 300000)
      if (current.current !== run) return
      run.update(saved, true)
      setState('done')
      if (saved.work) callbacks.current.onDone?.(saved.work)
      if (saved.work && !saved.errors.length) callbacks.current.onOpen?.(saved.work)
    }
    done().catch((e) => {
      if (current.current !== run) return
      setState('done')
      setError(e.message)
    })
  }

  async function start(resume = false) {
    const run = resume ? current.current : {}
    current.current = run
    run.controller = new AbortController()
    setError('')
    setState('starting')
    if (!resume) setResult(null)
    const fail = (err) => {
      if (current.current === run) setError(err.message)
      if (run.stop) run.stop()
      else {
        run.controller.abort()
        run.mic?.close()
        if (current.current === run) {
          current.current = null
          setState('idle')
        }
      }
    }
    try {
      const mic = await openMicrophone(run.sampleRate || 16000, () => fail(new Error(L('麦克风已断开', 'Microphone disconnected'))), run.controller.signal)
      if (current.current !== run || run.stopping) return mic.close()
      run.mic = mic
      if (!resume) {
        const info = await api('recordingStart', { confirmed: true, sampleRate: mic.sampleRate })
        run.id = info.id
        run.sampleRate = mic.sampleRate
        run.stop = () => stop(run)
        run.segments = []
        run.update = (data, final = false) => {
          if (current.current !== run) return
          const added = final ? data.segments.slice(run.segments.length) : data.segments
          run.segments = run.segments.concat(added)
          setResult({ ...data, segments: run.segments })
          for (const s of added) callbacks.current.onSegment?.(s)
        }
        run.sender = frameSender(run.id, run.sampleRate, run.update, fail)
        if (current.current !== run) return run.stop()
        run.update(info)
      }
      if (mic.sampleRate !== run.sampleRate) throw new Error(L('麦克风采样率已改变，请重新录音', 'Microphone sample rate changed. Start a new recording.'))
      mic.start(run.sender.add)
      setState('live')
    } catch (e) {
      run.mic?.close()
      if (current.current !== run || run.stopping) return
      setState(resume ? 'paused' : 'idle')
      setError(e.name === 'NotAllowedError' ? L('请在系统设置中允许 DSH 使用麦克风', 'Allow microphone access for DSH in system settings') : e.message)
      if (!resume) run.stop?.()
    }
  }

  function cancelStart() {
    const run = current.current
    run.controller.abort()
    run.mic?.close()
    current.current = null
    setState('idle')
  }

  async function pause() {
    const run = current.current
    run.mic?.close()
    run.mic = null
    setState('pausing')
    try {
      await run.sender.pause()
      if (current.current === run && !run.stopping) setState('paused')
    } catch (e) {
      setError(e.message)
      run.stop()
    }
  }

  const idle = state === 'idle'
  const done = state === 'done'
  const active = state === 'live'
  const paused = state === 'paused'
  if (!visible && (idle || done)) return null
  const control = h('div', { className: 've-row', role: 'status' },
    h('strong', { style: { color: active ? T.danger : T.secondary, fontVariantNumeric: 'tabular-nums' } },
      active ? L('● 录音中', '● Recording') : paused ? L('已暂停', 'Paused') : done ? L('已结束', 'Finished') : state === 'starting' ? L('正在启动…', 'Starting…') : L('保存中…', 'Saving…'),
      '　', clock(result?.durationMs ?? 0)),
    !visible ? button(onReturn, L('返回录音', 'Return to recording')) : null,
    h('span', { style: { flex: '1 0 0' } }),
    active ? button(pause, L('暂停', 'Pause'), 've-outline') : paused ? button(() => start(true), L('继续', 'Resume'), 've-outline') : null,
    state === 'starting' && !current.current?.stop ? button(cancelStart, L('取消', 'Cancel'), 've-outline') : null,
    active || paused || state === 'pausing' || (state === 'starting' && current.current?.stop) ? button(() => current.current.stop(), [icon('stop', 14), L('结束', 'Stop')], 've-outline', { 'data-recording-stop': '' }) : null,
    done && result?.work && onOpen ? button(() => onOpen(result.work), L('打开作品', 'Open work'), 've-outline') : null,
    done ? button(() => setState('idle'), L('再录一段', 'Record again')) : null)
  if (!visible) return h('div', { className: 've-note ve-warn' }, control, h(Message, { error }))
  return h('div', { className: 've-card ve-pane', 'data-studio-record': state },
    idle ? h('div', { style: { display: 'grid', justifyItems: 'center', gap: 12, padding: compact ? '4px 0' : '26px 0', textAlign: 'center' } },
      compact ? null : tile('mic'),
      h('strong', { className: 've-title' }, L('录音并转成文字', 'Record and transcribe')),
      h('div', { className: 've-dim' }, L('本机识别 · 停顿后出字', 'On-device recognition · Text appears after pauses')),
      h('div', { className: 've-dim' }, L('开始后使用麦克风，音频和逐字稿会持续保存到本机 DSH 作品。', 'Starting uses the microphone and saves audio and text to DSH Works on this computer.')),
      model && !model.ready ? h('div', { className: 've-note' },
        L('本机模型暂不可用。可以先录音，之后补转写。', 'Local model unavailable. Record now and transcribe later.'),
        model.sherpa ? model.installing
          ? button(() => load('cancel'), L('取消下载', 'Cancel download') + ' ' + Math.round(model.installing.done / model.installing.total * 100) + '%')
          : button(() => load('download'), L('下载识别模型', 'Download model') + ' · ' + Math.round(model.modelBytes / 1e6) + ' MB')
          : null, h(Message, { error: model.error })) : null,
      button(() => start(), [icon('mic'), L('开始录音', 'Start recording')], 've-primary', { 'data-recording-start': '' }))
      : h('div', null, control,
        h('div', { className: 've-dim' }, L('本机保存 · 停顿后出字', 'Saved locally · Text appears after pauses')),
        h('div', { ref: list, style: { maxHeight: 330, overflowY: 'auto', marginTop: 14 } },
          result?.segments.map((s) => h('div', { key: s.id, className: 've-row', style: { alignItems: 'baseline', marginBottom: 8 } },
            h('span', { className: 've-dim' }, clock(s.startMs)), h('span', { className: 've-grow' }, s.text)))),
        result?.errors.map((e, i) => h('div', { className: 've-note ve-warn', key: i },
          clock(e.startMs), ' ', L('这一段未能转写。音频已保存，可在作品中补转写。', 'This section could not be transcribed. Audio saved. Retry in Works.'))),
        result?.work && !compact ? h(RecordingNotes, { key: result.work.id, work: result.work, count: result.segments.length }) : null),
    h(Message, { error }))
}

export const Recording = RecordingBar
