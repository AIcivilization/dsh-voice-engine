// 转写：上传或填路径 → 选本机（免费、不上传）或讯飞（收费、能分说话人）→ 转写；打开结果按段看，点一段从那里放原音频
import { API, L, S, T, api, h, lang, useEffect, useState } from '../core.js'
import { copyText } from '../settings/common.js'
import { clock, useClip } from './audio.js'
import { Message, small, useAddToChat } from './common.js'
import { WorksList } from './works.js'
import { RecordingNotes } from './recording.js'
import { download } from './outputs.js'
import { button, tile } from './ui.js'

const minutes = (ms) => (ms ? (ms >= 60000 ? L(`${Math.round(ms / 60000)} 分钟`, `${Math.round(ms / 60000)} min`) : L(`${Math.round(ms / 1000)} 秒`, `${Math.round(ms / 1000)} s`)) : L('时长未知', 'unknown length'))

/** 上传到本机：原样存进输出目录的 uploads/ */
async function uploadFile(file) {
  const res = await fetch(API, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/octet-stream', 'x-voice-upload-name': encodeURIComponent(file.name), 'x-dsh-voice-engine-lang': lang() },
    body: file,
  })
  const data = await res.json().catch(() => ({}))
  if (!data.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data.file
}

export function ListenPage(props) {
  const [workId, setWorkId] = useState(props.focus?.kind === 'transcript' ? props.focus.id : null)
  const [version, setVersion] = useState(0)
  if (workId) return h(TranscriptView, { ...props, id: workId, onBack: () => setWorkId(null) })
  return h('div', { 'data-studio-listen': '', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 } },
    h(NewTranscript, { onDone: (id) => { setVersion((n) => n + 1); setWorkId(id) } }),
    h('div', null,
      h('div', { style: { ...S.title, marginBottom: 6 } }, L('转写结果', 'Transcripts')),
      h(WorksList, { initialKind: 'transcript', version, onOpen: (w) => setWorkId(w.id) })))
}

const LANGS = () => [['auto', L('自动判断', 'Auto')], ['zh', L('普通话', 'Mandarin')], ['en', L('英语', 'English')], ['yue', L('粤语', 'Cantonese')], ['ja', L('日语', 'Japanese')], ['ko', L('韩语', 'Korean')]]
const gbOf = (n) => `${Math.round(n / 1e6)} MB`

/** 本机转写的准备情况：能用 / 缺模型（给下载按钮和进度）/ 缺识别引擎 */
function useLocalAsr() {
  const [local, setLocal] = useState(null)
  const load = (what = '') => api('asrLocal', { do: what }).then(setLocal).catch(() => {})
  useEffect(() => { load() }, [])
  useEffect(() => {
    if (!local?.installing) return undefined
    const t = setInterval(() => load(), 1000)
    return () => clearInterval(t)
  }, [Boolean(local?.installing)])
  return [local, load]
}

export function NewTranscript({ onDone, initialFile = '', file: controlled, onFileChange }) {
  const [path, setPath] = useState(initialFile)
  const file = controlled ?? path
  const setFile = onFileChange ?? setPath
  const [drag, setDrag] = useState(false)
  const [options, setOptions] = useState(false)
  const [engine, setEngine] = useState('local')
  const [language, setLanguage] = useState('auto')
  const [speakers, setSpeakers] = useState(false)
  const [plan, setPlan] = useState(null)
  const [busy, setBusy] = useState('')
  const [confirm, setConfirm] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [local, loadLocal] = useLocalAsr()
  const chosen = engine

  useEffect(() => {
    let active = true
    setPlan(null)
    setConfirm(null)
    setError('')
    if (!file.trim()) return undefined
    const timer = setTimeout(() => {
      api('studioTranscribePlan', { file: file.trim(), engine: chosen, language, speakers: chosen === 'xfyun' && speakers }, 60000)
        .then((value) => { if (active) setPlan(value) })
        .catch((error) => { if (active) setError(error.message) })
    }, 300)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [file, chosen, language, speakers])
  const pick = async (f) => {
    if (!f || busy) return
    setConfirm(null)
    setBusy('upload')
    setError('')
    try {
      const path = await uploadFile(f)
      setFile(path)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  const run = async (confirmed = false) => {
    if (busy) return
    const key = confirmed ? confirm?.key : undefined
    setBusy('run')
    setError('')
    setNotice(chosen === 'local' ? L('本机转写中，长音频要几分钟…', 'Transcribing on this computer…') : '')
    setConfirm(null)
    try {
      for (let round = 0; round < 40; round += 1) { // 讯飞慢的时候要等几分钟：每轮等 45 秒，最多半小时
        const r = await api('studioTranscribe', { file: file.trim(), engine: chosen, language, speakers: chosen === 'xfyun' && speakers, confirmed, key }, chosen === 'local' ? 1800000 : 120000)
        if (r.needConfirm) return setConfirm({ durationMs: r.durationMs, key: r.key })
        if (r.empty) return setError(r.hint)
        if (r.running) {
          setNotice(L(`讯飞还在转写，已经等了 ${Math.round(((round + 1) * 45) / 60)} 分钟左右…`, `Still transcribing… about ${Math.round(((round + 1) * 45) / 60)} min so far`))
          confirmed = false // 仅查询已有任务，重新上传需要再次确认
          continue
        }
        return onDone(r.work.id)
      }
      setNotice(L('还没好。任务已保存，过会儿再点「转写」接着等，不会重复扣费。', 'Not done yet. The task is saved; press Transcribe again later at no extra cost.'))
    } catch (e) {
      setError(e.message)
      setNotice('')
    } finally {
      setBusy('')
    }
    return undefined
  }

  const localBlocked = chosen === 'local' && local && !local.ready
  const ready = file.trim() && !busy && chosen && !localBlocked
  const pct = local?.installing?.total ? Math.floor((local.installing.done / local.installing.total) * 100) : 0
  return h('div', {
    className: 've-card ve-pane' + (drag ? ' ve-drag' : ''),
    onDragOver: (e) => { e.preventDefault(); setDrag(true) },
    onDragLeave: () => setDrag(false),
    onDrop: (e) => { e.preventDefault(); setDrag(false); if (!busy) pick(e.dataTransfer.files?.[0]) },
  },
    h('div', { className: 've-row' },
      tile('mic'),
      h('strong', { className: 've-grow ve-clip', title: file }, file ? file.split(/[\\/]/).at(-1) : L('音频或视频', 'Audio or video')),
      h('label', { className: 've-btn ve-outline', style: busy ? { opacity: 0.5, pointerEvents: 'none' } : {} },
        busy === 'upload' ? L('保存中…', 'Saving…') : file ? L('更换文件', 'Change file') : L('选文件', 'Choose file'),
        h('input', { type: 'file', accept: 'audio/*,video/*', hidden: true, disabled: Boolean(busy), onChange: (e) => { pick(e.target.files?.[0]); e.target.value = '' } }))),
    h('input', { value: file, onChange: (e) => { setFile(e.target.value); setPlan(null); setConfirm(null) }, disabled: Boolean(busy),
      'aria-label': L('文件路径', 'File path'), placeholder: L('拖入文件或填写本机路径', 'Drop a file or enter a local path'), style: { ...S.input, marginTop: 12 } }),
    h('div', { className: 've-row ve-gap' },
      button(() => setOptions(!options), chosen === 'local' ? L('本机识别 · 免费', 'Local · Free') : L('讯飞 · 按时长收费', 'iFLYTEK · Paid'), 've-lite',
        { 'aria-expanded': options, disabled: Boolean(busy) }),
      button(() => run(false), busy === 'run' ? L('转写中…', 'Transcribing…') : L('开始转写', 'Transcribe'), 've-primary ve-edge',
        { 'data-listen-run': '', disabled: !ready || Boolean(confirm) })),
    options ? h('div', { className: 've-note' },
      h('div', { className: 've-row' },
        ...[['local', L('本机 · 免费', 'Local · Free')], ['xfyun', L('讯飞 · 收费', 'iFLYTEK · Paid')]].map(([id, label]) =>
          button(() => { setEngine(id); setConfirm(null) }, label, 've-filter', { key: id, 'data-listen-engine': id, 'aria-pressed': chosen === id, disabled: Boolean(busy) }))),
      h('div', { className: 've-dim', style: { marginTop: 6 } }, chosen === 'local'
        ? L('本机识别，支持普通话、英语、粤语、日语和韩语。', 'On-device recognition for Mandarin, English, Cantonese, Japanese and Korean.')
        : L('音频发到讯飞，按时长收费。', 'Audio goes to iFLYTEK. Charges depend on duration.')),
      chosen === 'local' ? h('label', { className: 've-row ve-gap' }, L('语种', 'Language'),
        h('select', { value: language, disabled: Boolean(busy), onChange: (e) => setLanguage(e.target.value), style: { ...S.input, width: 'auto' } },
          LANGS().map(([v, t]) => h('option', { key: v, value: v }, t)))) : h('label', { className: 've-row ve-gap' },
        h('input', { type: 'checkbox', disabled: Boolean(busy), checked: speakers, onChange: (e) => { setSpeakers(e.target.checked); setConfirm(null) } }), L('区分说话人', 'Separate speakers'))) : null,
    chosen === 'local' && local && !local.ready ? h('div', { 'data-listen-local-setup': '', style: { ...S.muted, padding: '8px 10px', borderRadius: 8, background: T.layer, color: T.text, marginBottom: 8 } },
      !local.sherpa ? local.reason
        : local.installing ? h('div', null,
          h('div', { style: { fontSize: 12.5, marginBottom: 6 } }, L(`下载识别模型：${pct}%（${gbOf(local.installing.done)} / ${gbOf(local.installing.total)}）`, `Downloading the model: ${pct}%`)),
          h('div', { style: { height: 6, borderRadius: 3, background: T.field, overflow: 'hidden', marginBottom: 6 } }, h('div', { style: { height: '100%', width: `${pct}%`, background: T.accent } })),
          h('button', { type: 'button', onClick: () => loadLocal('cancel'), style: small() }, L('取消', 'Cancel')))
          : h('div', null,
            h('div', { style: { fontSize: 12.5, marginBottom: 6 } }, L(`本机转写要先下载识别模型（约 ${gbOf(local.modelBytes)}），只下一次。`, `Local transcription needs a one-time model download (about ${gbOf(local.modelBytes)}).`)),
            h('button', { type: 'button', 'data-listen-download': '', onClick: () => loadLocal('download'), style: S.primary }, L('下载识别模型', 'Download the model')),
            local.error ? h('div', { style: { color: T.danger, marginTop: 6 } }, local.error) : null)) : null,
    plan ? h('div', { style: { fontSize: 12, color: plan.paid || plan.free ? T.ok : T.secondary, marginTop: 8 } },
      plan.free ? L(`${plan.durationMs ? `${minutes(plan.durationMs)}，` : ''}${plan.paid ? '转写过，直接出结果。' : '在这台电脑上转写，免费。'}`, plan.paid ? 'Already transcribed.' : 'Transcribed on this computer, free.')
        : plan.paid ? L('这个文件转写过，直接出结果，不再扣费。', 'Already transcribed; no extra cost.')
          : L(`${plan.durationMs ? `${minutes(plan.durationMs)}，` : ''}用讯飞极速录音转写，按时长扣你的讯飞额度。`, `${plan.durationMs ? `${minutes(plan.durationMs)}; ` : ''}uses your iFLYTEK transcription quota by length.`)) : null,
    confirm ? h('div', { style: { ...S.muted, margin: '8px 0', padding: '8px 10px', borderRadius: 8, background: T.layer } },
      h('strong', { style: { display: 'block', overflowWrap: 'anywhere' } }, file),
      L(`将音频发送到讯飞极速录音转写，按时长扣你的讯飞额度${confirm.durationMs ? `（${minutes(confirm.durationMs)}）` : ''}。`, `Send audio to iFLYTEK and use your transcription quota${confirm.durationMs ? ` for ${minutes(confirm.durationMs)}` : ''}.`),
      h('div', { className: 've-row ve-gap' },
        button(() => run(true), L('确认发送并转写', 'Send and transcribe'), 've-primary'),
        button(() => setConfirm(null), L('取消', 'Cancel')))) : null,
    h(Message, { error, notice }))
}

const SPEAKER_COLORS = ['#3b82f6', '#d9822b', '#2ea043', '#a371f7', '#db61a2', '#0e9f9f']

export function TranscriptView(props) {
  const { id, onBack } = props
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [retrying, setRetrying] = useState(false)
  const chat = useAddToChat(props)
  useEffect(() => {
    api('studioTranscript', { id })
      .then((r) => r.work.recording ? api('recordingStatus', { work: id }) : r)
      .then(setData).catch((e) => setError(e.message))
  }, [id])
  const clip = useClip(data ? { work: id, file: 'source' } : null, data?.work.at, { decode: false })
  if (error && !data) return h('div', null, h('button', { type: 'button', onClick: onBack, style: small() }, L('← 返回', '← Back')), h(Message, { error }))
  if (!data) return h('div', { style: S.muted }, L('读取转写…', 'Loading…'))

  const { work, segments } = data
  const retry = async () => {
    setRetrying(true)
    setError('')
    try {
      setData(await api('recordingRetry', { work: id }, 1800000))
    } catch (e) {
      setError(e.message)
    } finally {
      setRetrying(false)
    }
  }
  const saveAs = async (file) => {
    try {
      const path = file === 'source' ? work.source : work.files[file]
      await download(id, file, path.split(/[\\/]/).at(-1))
    } catch (e) {
      setError(e.message)
    }
  }
  const speakers = [...new Set(segments.map((s) => s.speaker).filter(Boolean))]
  const colorOf = (sp) => SPEAKER_COLORS[Math.max(0, speakers.indexOf(sp)) % SPEAKER_COLORS.length]
  const shown = query.trim() ? segments.filter((s) => s.text.includes(query.trim())) : segments
  const fullText = segments.map((s) => (s.speaker ? `${s.speaker}：${s.text}` : s.text)).join('\n')
  const addToChat = () => chat.add(L(
    `转写「${work.title}」（${clock(data.durationMs)}，${segments.length} 段）：\n文字 ${work.files.txt}\n字幕 ${work.files.srt}\n原文件 ${work.source}`,
    `Transcript of "${work.title}" (${clock(data.durationMs)}, ${segments.length} segments):\nText ${work.files.txt}\nSubtitles ${work.files.srt}\nSource ${work.source}`,
  ))

  return h('div', { 'data-studio-transcript': '' },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
      h('button', { type: 'button', onClick: onBack, style: small() }, L('← 转写列表', '← Transcripts')),
      h('div', { style: { fontSize: 15, fontWeight: 650, marginRight: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 360 } }, work.title),
      h('span', { style: { fontSize: 12, color: T.secondary } }, [clock(data.durationMs), L(`${segments.length} 段`, `${segments.length} segments`), speakers.length ? L(`${speakers.length} 个说话人`, `${speakers.length} speakers`) : ''].filter(Boolean).join(' · ')),
      h('div', { style: { flex: 1 } }),
      props.onOpen && segments.length ? h('button', { type: 'button', 'data-transcript-redub': '', onClick: async () => {
        try {
          const r = await api('studioTimedCreate', { transcript: id }, 120000)
          props.onOpen(r.work)
        } catch (e) {
          setError(e.message)
        }
      }, title: L('每段按原来的时间重新配音，说话人变成角色，可以各配一个声音', 'Re-voice every segment on its original timing'), style: S.primary }, L('按这个重新配音', 'Re-voice this')) : null,
      h('button', { type: 'button', onClick: () => copyText(fullText).then((ok) => ok && setNotice(L('全文已复制', 'Text copied'))), style: S.button }, L('复制全文', 'Copy text')),
      h('button', { type: 'button', onClick: addToChat, style: S.button }, L('添加到对话', 'Add to chat')),
      h('button', { type: 'button', onClick: () => copyText(work.files.srt).then((ok) => ok && setNotice(L('字幕路径已复制', 'Subtitle path copied'))), style: S.button }, L('复制字幕路径', 'Copy SRT path'))),
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, margin: '10px 0' } },
      h('button', { type: 'button', onClick: clip.toggle, disabled: !clip.ready, 'aria-label': clip.playing ? L('暂停', 'Pause') : L('播放', 'Play'), style: { ...S.button, width: 34, padding: 0 } }, !clip.ready ? (clip.error ? '×' : '…') : clip.playing ? '❚❚' : '▶'),
      h('span', { style: { fontSize: 12, color: T.secondary, fontVariantNumeric: 'tabular-nums' } }, `${clock(clip.positionMs)} / ${clock(data.durationMs)}`),
      clip.error ? h('span', { style: { fontSize: 12, color: T.danger } }, L(`原文件放不了：${clip.error}`, `Cannot play the source: ${clip.error}`)) : null,
      h('div', { style: { flex: 1 } }),
      h('input', { value: query, onChange: (e) => setQuery(e.target.value), placeholder: L('在转写里找…', 'Search…'), style: { ...S.input, width: 200 } })),
    h(Message, { error, notice: chat.note || notice }),
    h('div', { className: 've-row', style: { marginBottom: 12 } },
      h('span', { className: 've-dim' }, L('导出', 'Export')),
      work.recording ? button(() => saveAs('source'), 'WAV', 've-lite') : null,
      ...['txt', 'srt', 'vtt', 'json'].filter((f) => work.files[f]).map((f) => button(() => saveAs(f), f.toUpperCase(), 've-lite', { key: f })),
      work.files.summary ? button(() => saveAs('summary'), L('整理稿', 'Notes'), 've-lite') : null),
    work.recording && (!segments.length || data.errors?.length) ? h('div', { className: 've-note ve-warn' },
      data.errors?.map((s, i) => h('div', { key: i }, clock(s.startMs), ' – ', clock(s.endMs), ' ', L('此段转写失败', 'Transcription failed'))),
      button(retry, retrying ? L('补转写中…', 'Transcribing…') : L('本机补转写', 'Retry locally'), 've-outline', { disabled: retrying })) : null,
    h('div', { 'data-transcript-segments': '', style: { border: `0.5px solid ${T.border}`, borderRadius: 10, maxHeight: 560, overflowY: 'auto' } },
      shown.map((s, i) => {
        const here = clip.playing && clip.positionMs >= s.startMs && clip.positionMs < s.endMs
        return h('div', { key: `${s.startMs}:${i}`, 'data-transcript-segment': '', onClick: () => clip.playRange(s.startMs, s.endMs), title: L('点一下听这一段', 'Click to hear this segment'),
          style: { display: 'flex', gap: 10, alignItems: 'baseline', padding: '7px 12px', cursor: 'pointer', borderBottom: `0.5px solid ${T.border}`, background: here ? T.layer : 'transparent' } },
        h('span', { style: { width: 54, flexShrink: 0, fontSize: 11.5, color: T.tertiary, fontVariantNumeric: 'tabular-nums' } }, clock(s.startMs)),
        s.speaker ? h('span', { style: { width: 56, flexShrink: 0, fontSize: 12, color: colorOf(s.speaker) } }, s.speaker) : null,
        h('span', { style: { fontSize: 13.5, lineHeight: 1.7 } }, s.text))
      }),
      !shown.length ? h('div', { style: { ...S.muted, padding: 12 } }, query ? L('没找到。', 'No match.') : L('没有识别出文字', 'No text recognized')) : null),
    h(RecordingNotes, { work, count: segments.length, initial: data.notes,
      onSaved: (files) => setData((old) => ({ ...old, work: { ...old.work, files } })) }))
}
