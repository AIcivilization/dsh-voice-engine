// 翻译配音：任何语言的声音或文字 → 另一种语言的声音。
// 声音：转写 → 逐句翻译 → 按原来的时间配音；文字：分句 → 翻译 → 配音。做完是一件作品，打开就能逐句听、改译文、换声音。
import { L, S, T, api, h, useEffect, useRef, useState } from '../core.js'
import { play, player, stopPlayer, usePlayer } from '../player.js'
import { toWav16k, useRecorder } from '../settings/clone.js'
import { Message, small, uploadFile } from './common.js'
import { creationRequest, sessionState, submitTranslation, translationVoice, voiceInfo } from './composition.js'
import { VoicePicker, useVoices } from './voice-picker.js'

const MAX_RECORD_MS = 5 * 60 * 1000
const MEDIA = /\.(mp3|wav|m4a|aac|flac|ogg|opus|amr|aiff?|mp4|mov|mkv|webm|avi)$/i
const FROM = () => [['auto', L('自动判断', 'Auto')], ['zh', L('普通话', 'Mandarin')], ['en', L('英语', 'English')], ['yue', L('粤语', 'Cantonese')], ['ja', L('日语', 'Japanese')], ['ko', L('韩语', 'Korean')]]

export function TranslatePage({ onOpen, session: shared, initialText = '', initialFile = '' }) {
  const [session] = useState(() => shared ?? sessionState())
  const previous = session.read().translation
  const saved = previous?.initialText === initialText && previous?.initialFile === initialFile ? previous : null
  const { data } = useVoices()
  usePlayer()
  const [mode, setMode] = useState(saved?.mode ?? (initialFile ? 'voice' : initialText ? 'text' : 'record')) // record：现在录一段；voice：音频、视频文件；text：文字
  const [file, setFile] = useState(saved?.file ?? initialFile)
  const [text, setText] = useState(saved?.text ?? initialText)
  const [from, setFrom] = useState(saved?.from ?? 'auto')
  const [to, setTo] = useState(saved?.to ?? 'en')
  const [other, setOther] = useState(saved?.other ?? '') // 列表里没有的语种
  const [voice, setVoice] = useState(saved?.voice ?? '')
  const [asrEngine, setAsrEngine] = useState(saved?.asrEngine ?? 'local')
  const [info, setInfo] = useState(null)
  const [job, showJob] = useState(session.read().translationJob)
  const setJob = (next) => session.update({ translationJob: next })
  const [pollError, setPollError] = useState('')
  const active = useRef(false)
  useEffect(() => {
    active.current = true
    const detach = session.observe((s) => showJob(s.translationJob))
    return () => { active.current = false; detach() }
  }, [session])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    session.update({ translation: { initialText, initialFile, mode, file, text, from, to, other, voice, asrEngine } })
  }, [mode, file, text, from, to, other, voice, asrEngine])
  useEffect(() => { api('translateInfo').then(setInfo).catch((e) => setError(e.message)) }, [])
  useEffect(() => {
    if (!info || !data || voice) return
    const suggestion = info.languages.find((l) => l.code === to)?.voice
    setVoice(translationVoice(data, to, suggestion))
  }, [to, info, data])
  // 串行查询，防止重叠响应恢复过期进度。查询失败时保留任务，用户可重新连接。
  useEffect(() => {
    if (job?.state !== 'running' || pollError) return undefined
    let timer
    let attached = true
    const poll = async () => {
      try {
        const next = await api('translateJob', { id: job.id })
        if (!attached || session.read().translationJob?.state !== 'running') return
        setJob(next)
        if (next.state === 'running') timer = setTimeout(poll, 1000)
        if (next.state === 'done' && next.work && !next.needConfirm && autoPlay) listen(next.work)
      } catch (e) {
        if (attached) setPollError(e.message)
      }
    }
    timer = setTimeout(poll, 1000)
    return () => { attached = false; clearTimeout(timer) }
  }, [job?.id, job?.state, pollError])
  const cancel = async () => {
    try {
      const next = await api('translateJob', { id: job.id, cancel: true })
      const current = session.read().translationJob
      if (current?.id === job.id && current.state === 'running') setJob(next)
    } catch (e) { setPollError(e.message) }
  }

  // 用户停止后先保存到本机，确认前不调用外部翻译服务。
  const [autoPlay, setAutoPlay] = useState(false)
  const [recorded, setRecorded] = useState(null) // { url, seconds }：刚录的，可以回放
  useEffect(() => () => { if (recorded?.url) URL.revokeObjectURL(recorded.url) }, [recorded])
  const recorder = useRecorder(MAX_RECORD_MS, async (blob) => {
    setBusy('upload')
    setError('')
    try {
      const wav = await toWav16k(blob)
      if (!active.current || wav.seconds < 0.5) {
        URL.revokeObjectURL(wav.url)
        if (!active.current) return
        throw new Error(L('录得太短了，再录一次', 'Too short, try again'))
      }
      setRecorded({ url: wav.url, seconds: wav.seconds })
      const stamp = new Date().toTimeString().slice(0, 5).replace(':', '')
      const path = await uploadFile(new File([await (await fetch(wav.url)).blob()], `录音-${stamp}.wav`, { type: 'audio/wav' }))
      if (!active.current) return
      setFile(path)
      setBusy('')
      const langLabel = info?.languages.find((l) => l.code === target)?.name ?? target
      await start(path, true, `录音${stamp}-${langLabel}`)
    } catch (e) {
      setError(e.message)
      setBusy('')
    }
  })
  const startRecording = () => {
    setError('')
    setJob(null)
    stopPlayer()
    recorder.start().catch(() => setError(L('打不开麦克风：检查系统设置里有没有允许 DSH 用麦克风', 'Cannot open the microphone. Allow DSH to use it in system settings')))
  }
  const listen = (work) => play(`work:${work.id}`, { work: work.id }).catch((e) => setError(e.message))

  const pick = async (f) => {
    if (!f) return
    if (!MEDIA.test(f.name)) return setError(L('要音频或视频文件', 'Audio or video only'))
    setBusy('upload')
    setError('')
    try {
      setFile(await uploadFile(f))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
    return undefined
  }
  const target = to === 'other' ? other.trim() : to
  const selected = voiceInfo(data, voice)
  const validVoice = voice && selected.ready && (to === 'other' || selected.voice.lang === to || selected.voice.languages?.includes(to))
  const canStart = Boolean(info?.model && validVoice && !busy && target && !['starting', 'running'].includes(job?.state))
  const start = async (path = null, fromRecording = false, name = undefined) => {
    setError('')
    setBusy('start')
    setAutoPlay(fromRecording)
    try {
      const src = path ?? (mode === 'text' ? null : file.trim())
      if (!validVoice || !info?.model) throw new Error(L('请选择可用的声音和翻译模型。', 'Select an available voice and translation model.'))
      const plan = src && asrEngine === 'xfyun'
        ? await api('studioTranscribePlan', { file: src, engine: asrEngine, language: from }, 120000) : null
      if (!active.current) return
      const model = [info.model.provider, info.model.model].filter(Boolean).join(' / ')
      const use = [plan && !plan.paid ? L('原录音将上传至讯飞，按时长扣费。', 'The recording will be sent to iFLYTEK for paid transcription.') : '',
        L(`将向 ${model} 发送${src ? '全部转写文字' : '全文'}进行翻译。`, `Send the full ${src ? 'transcript' : 'text'} to ${model} for translation.`),
        selected.network ? L(`译文将发往 ${selected.provider.name} 合成。`, `Synthesize online with ${selected.provider.nameEn ?? selected.provider.name}.`) : '',
        selected.limited ? L('该声音限时免费，实际费用以服务商为准。', 'Limited free use. Provider terms apply.') : '',
        selected.paid ? L('译文配音会按实际字数扣费。', 'Voicing is charged by translated character count.') : '']
      if (!window.confirm(use.filter(Boolean).join('\n') + L('\n继续吗？', '\nContinue?'))) return
      const title = name || (src ? src.split(/[\/]/).at(-1).replace(/\.[^.]*$/, '') : text.trim().slice(0, 16))
      const [, request] = creationRequest({ content: text, name: `${title}-${target}.txt`, format: 'project' }, voice)
      await submitTranslation(session, () => api('translateStart', {
        file: src || undefined, text: src ? undefined : text, from: src ? from : 'auto',
        to: target, voice, name: request.name, asrEngine, confirmed: false,
        ...(plan && !plan.paid ? { confirmUpload: true, key: plan.key } : {}),
      }, 60000))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  const ready = canStart && (mode === 'voice' ? file.trim() : mode === 'text' ? text.trim() : false)
  const sec = Math.floor(recorder.ms / 1000)
  const pct = job?.total ? Math.floor((job.done / job.total) * 100) : null
  const tab = (id, label) => h('button', { type: 'button', 'data-translate-mode': id, disabled: recorder.recording || Boolean(busy), onClick: () => setMode(id), style: { ...small(), height: 28, ...(mode === id ? { borderColor: T.accent, color: T.accent } : {}) } }, label)

  return h('div', { 'data-studio-translate': '', style: { maxWidth: 820 } },
    h('div', { style: { fontSize: 17, fontWeight: 650 } }, L('翻译配音', 'Translate and voice')),
    h('div', { style: { fontSize: 12.5, color: T.secondary, margin: '4px 0 12px', lineHeight: 1.6 } },
      L('任何语言的声音或文字，翻成另一种语言，再用你选的声音读出来。声音会按原来每句的时间排好，读不完的自动加快一点。翻译用 DSH 里选的大模型。', 'Any language in, another language out, read by the voice you pick. Audio keeps each line on its original timing. Translation uses the model selected in DSH.')),
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 } }, tab('record', L('🎙 录音', '🎙 Record')), tab('voice', L('声音文件（音频、视频）', 'Audio or video file')), tab('text', L('文字', 'Text'))),
    mode === 'record' ? h('div', { 'data-translate-record': '', style: { display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 } },
      recorder.recording
        ? h('button', { type: 'button', 'data-translate-stop': '', onClick: recorder.stop, style: { ...S.primary, height: 40, padding: '0 22px', fontSize: 14, background: T.danger } }, L(`■ 停止并翻译（${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}）`, `■ Stop and translate (${sec}s)`))
        : h('button', { type: 'button', 'data-translate-rec': '', disabled: !canStart, onClick: startRecording, style: { ...S.primary, height: 40, padding: '0 22px', fontSize: 14, ...((busy || job?.state === 'running') ? { opacity: 0.5 } : {}) } }, busy === 'upload' ? L('处理录音…', 'Processing…') : L('🎙 开始录音', '🎙 Start recording')),
      h('span', { style: { fontSize: 12, color: T.secondary, lineHeight: 1.6 } }, recorder.recording
        ? L('说完点停止，确认后翻译并配音。最长 5 分钟。', 'Stop and confirm to translate and play. Up to 5 minutes.')
        : L('先选好下面的「翻成」和声音，再点开始录音。', 'Pick the target language and voice below, then record.')),
      recorded && !recorder.recording ? h('audio', { src: recorded.url, controls: true, style: { height: 30 } }) : null)
      : mode === 'voice' ? h('div', null,
      h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 } },
        h('label', { style: { ...S.button, display: 'inline-flex', alignItems: 'center', ...(busy ? { opacity: 0.5, pointerEvents: 'none' } : {}) } }, busy === 'upload' ? L('上传中…', 'Uploading…') : L('选文件', 'Choose a file'),
          h('input', { type: 'file', accept: 'audio/*,video/*', style: { display: 'none' }, onChange: (e) => { pick(e.target.files?.[0]); e.target.value = '' } })),
        h('span', { style: { fontSize: 12, color: T.secondary } }, L('或者填这台电脑上的文件路径：', 'or a file path on this computer:'))),
      h('input', { 'data-translate-file': '', value: file, onChange: (e) => setFile(e.target.value), placeholder: '/Users/…/采访.mp4', style: { ...S.input, marginBottom: 10 } }))
      : h('textarea', { 'data-translate-text': '', value: text, rows: 6, onChange: (e) => setText(e.target.value), placeholder: L('贴要翻译的文字，任何语言都行', 'Paste text in any language'), style: { ...S.input, height: 'auto', padding: '9px 11px', fontSize: 13.5, lineHeight: 1.7, resize: 'vertical', marginBottom: 10 } }),
    h('div', { style: { display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10, fontSize: 12.5, color: T.secondary } },
      mode !== 'text' ? h('select', { 'aria-label': L('识别来源', 'Transcription source'), value: asrEngine, onChange: (e) => setAsrEngine(e.target.value), style: { ...S.input, width: 'auto' } },
        h('option', { value: 'local' }, L('本机识别 · 免费', 'On device · free')),
        h('option', { value: 'xfyun' }, L('讯飞识别 · 联网收费', 'iFLYTEK · online, paid'))) : null,
      mode !== 'text' ? h('label', { style: { display: 'flex', alignItems: 'center', gap: 6 } }, L('原声是', 'From'),
        h('select', { value: from, onChange: (e) => setFrom(e.target.value), style: { ...S.input, width: 'auto', height: 28 } }, FROM().map(([v, t]) => h('option', { key: v, value: v }, t)))) : null,
      h('label', { style: { display: 'flex', alignItems: 'center', gap: 6 } }, L('翻成', 'To'),
        h('select', { 'data-translate-to': '', value: to, onChange: (e) => { setVoice(''); setTo(e.target.value) }, style: { ...S.input, width: 'auto', height: 28 } },
          (info?.languages ?? []).map((l) => h('option', { key: l.code, value: l.code }, L(l.name, l.en))),
          h('option', { value: 'other' }, L('其他语种…', 'Other…')))),
      to === 'other' ? h('input', { value: other, onChange: (e) => setOther(e.target.value), placeholder: L('写语种名，比如 瑞典语', 'Language name, e.g. Swedish'), style: { ...S.input, width: 180, height: 28 } }) : null),
    h('div', { style: { fontSize: 12.5, color: T.secondary, marginBottom: 6 } }, L('用这个声音读：', 'Read with:')),
    h(VoicePicker, { key: to, value: voice, onChange: setVoice, lang: to === 'other' ? undefined : to, emptyLabel: L('选择目标语言的声音', 'Choose a voice for this language') }),
    info && !info.model ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 8 } }, L('拿不到 DSH 的默认大模型：翻译要用它。请在 DSH 里选一个默认模型。', 'No default model in DSH: translation needs one.')) : null,
    h('div', { style: { marginTop: 12, display: mode === 'record' ? 'none' : 'flex', gap: 8, alignItems: 'center' } },
      h('button', { type: 'button', 'data-translate-start': '', disabled: !ready, onClick: () => start(), style: { ...S.primary, height: 32, padding: '0 18px', fontSize: 13.5, ...(!ready ? { opacity: 0.45 } : {}) } }, L('翻译并配音', 'Translate and voice')),
      info?.model ? h('span', { style: { fontSize: 11.5, color: T.tertiary } }, L(`翻译用 ${info.model.model}`, `Using ${info.model.model}`)) : null),
    job ? h('div', { 'data-translate-job': job.state, style: { marginTop: 12, padding: '10px 12px', borderRadius: 10, background: T.layer } },
      job.state === 'starting' ? h('div', { role: 'status' }, L('正在提交翻译…', 'Submitting translation…'))
      : job.state === 'running' ? h('div', null,
        h('div', { style: { fontSize: 12.5, marginBottom: 6 } }, `${job.step}${pct !== null && job.step?.startsWith('翻译') ? ` ${job.done}/${job.total}` : ''}…`),
        h('div', { style: { height: 6, borderRadius: 3, background: T.field, overflow: 'hidden', marginBottom: 8 } }, h('div', { style: { height: '100%', width: `${pct ?? 15}%`, background: T.accent, transition: 'width .5s' } })),
        pollError ? h('div', { role: 'alert', className: 've-note ve-warn' }, pollError,
          h('button', { type: 'button', onClick: () => setPollError(''), style: small() }, L('重查进度', 'Check again')),
          h('button', { type: 'button', onClick: () => {
            if (!window.confirm(L('仅停止跟踪。后台可能仍在运行，请先查看作品，避免再次收费。', 'Stop tracking only? The job may still be running. Check Works before starting again.'))) return
            setJob(null)
            setPollError('')
          }, style: small() }, L('停止跟踪', 'Stop tracking'))) : null,
        h('button', { type: 'button', onClick: cancel, style: small() }, L('取消', 'Cancel')))
        : job.state === 'error' ? h(Message, { error: [job.error, job.hint].filter(Boolean).join('\n') })
          : h('div', null,
            h('div', { style: { fontSize: 13, color: T.ok, marginBottom: 6 } }, job.needConfirm ? L('翻译好了，还没合成。', 'Translated; not voiced yet.') : L('做好了。', 'Done.')),
            job.kept ? h('div', { style: { fontSize: 12, color: '#d9822b', marginBottom: 6 } }, L(`有 ${job.kept} 句没翻译出来，保留了原文，打开后可以改。`, `${job.kept} lines kept their original text; edit them in the work.`)) : null,
            job.needConfirm ? h('div', { style: { fontSize: 12, color: T.secondary, marginBottom: 8 } }, L(`合成要花约 ${job.needConfirm.paidChars} 字收费额度，超过了确认阈值：打开作品，在那里点「开始制作」确认。`, `Voicing needs about ${job.needConfirm.paidChars} paid characters, over your threshold: open the work and export there.`)) : null,
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
              !job.needConfirm ? h('button', { type: 'button', 'data-translate-play': '', onClick: () => (player.key === `work:${job.work.id}` ? stopPlayer() : listen(job.work)), style: S.button }, player.key === `work:${job.work.id}` ? L('■ 停', '■ Stop') : L('▶ 听译文', '▶ Listen')) : null,
              h('button', { type: 'button', 'data-translate-open': '', onClick: () => onOpen(job.work), style: S.primary }, L('打开作品：逐句听、改译文', 'Open: listen and edit'))))) : null,
    h(Message, { error }))
}
