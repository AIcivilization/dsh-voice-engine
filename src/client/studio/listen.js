// 转写：上传或填路径 → 选本机（免费、不上传）或讯飞（收费、能分说话人）→ 转写；打开结果按段看，点一段从那里放原音频
import { API, L, S, T, api, h, lang, useEffect, useState } from '../core.js'
import { copyText } from '../settings/common.js'
import { clock, useClip } from './audio.js'
import { ConfirmBar, Message, small, useAddToChat } from './common.js'
import { WorksList } from './works.js'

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

export function NewTranscript({ onDone, initialFile = '' }) {
  const [file, setFile] = useState(initialFile)
  const [engine, setEngine] = useState('') // '' 还没选：本机能用就本机
  const [language, setLanguage] = useState('auto')
  const [speakers, setSpeakers] = useState(false)
  const [plan, setPlan] = useState(null)
  const [busy, setBusy] = useState('')
  const [confirm, setConfirm] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [local, loadLocal] = useLocalAsr()
  const chosen = engine || (local?.ready ? 'local' : local ? 'xfyun' : '')

  const check = async (path = file, eng = chosen) => {
    setPlan(null)
    setConfirm(null)
    setError('')
    if (!path.trim() || !eng) return
    try {
      setPlan(await api('studioTranscribePlan', { file: path.trim(), engine: eng, language, speakers: eng === 'xfyun' && speakers }, 60000))
    } catch (e) {
      setError(e.message)
    }
  }
  useEffect(() => { if (file.trim()) check(file, chosen) }, [chosen])
  const pick = async (f) => {
    if (!f) return
    setBusy('upload')
    setError('')
    try {
      const path = await uploadFile(f)
      setFile(path)
      await check(path)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  const run = async (confirmed = false) => {
    setBusy('run')
    setError('')
    setNotice(chosen === 'local' ? L('本机转写中，长音频要几分钟…', 'Transcribing on this computer…') : '')
    setConfirm(null)
    try {
      for (let round = 0; round < 40; round += 1) { // 讯飞慢的时候要等几分钟：每轮等 45 秒，最多半小时
        const r = await api('studioTranscribe', { file: file.trim(), engine: chosen, language, speakers: chosen === 'xfyun' && speakers, confirmed }, chosen === 'local' ? 1800000 : 120000)
        if (r.needConfirm) return setConfirm({ durationMs: r.durationMs })
        if (r.empty) return setError(r.hint)
        if (r.running) {
          setNotice(L(`讯飞还在转写，已经等了 ${Math.round(((round + 1) * 45) / 60)} 分钟左右…`, `Still transcribing… about ${Math.round(((round + 1) * 45) / 60)} min so far`))
          confirmed = true // 已经提交过了，接着等不再花钱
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
  const choice = (id, title, note) => h('label', { key: id, 'data-listen-engine': id, style: { flex: '1 1 200px', display: 'flex', gap: 8, alignItems: 'flex-start', padding: '8px 10px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${chosen === id ? T.accent : T.border}`, background: chosen === id ? 'rgba(59,130,246,0.08)' : 'transparent' } },
    h('input', { type: 'radio', name: 'listen-engine', checked: chosen === id, onChange: () => setEngine(id), style: { marginTop: 3 } }),
    h('div', null, h('div', { style: { fontSize: 13, fontWeight: 600 } }, title), h('div', { style: { fontSize: 11.5, color: T.secondary, lineHeight: 1.5, marginTop: 2 } }, note)))
  return h('div', null,
    h('div', { style: { ...S.title, marginBottom: 6 } }, L('声音转文字', 'Speech to text')),
    h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 } },
      h('label', { style: { ...S.button, display: 'inline-flex', alignItems: 'center', ...(busy ? { opacity: 0.5, pointerEvents: 'none' } : {}) } }, busy === 'upload' ? L('上传中…', 'Uploading…') : L('选文件', 'Choose a file'),
        h('input', { type: 'file', accept: 'audio/*,video/*', style: { display: 'none' }, onChange: (e) => pick(e.target.files?.[0]) })),
      h('span', { style: { fontSize: 12, color: T.secondary } }, L('或者填这台电脑上的文件路径：', 'or a file path on this computer:'))),
    h('input', { value: file, onChange: (e) => { setFile(e.target.value); setPlan(null) }, onBlur: () => check(), placeholder: '/Users/…/录音.m4a', style: { ...S.input, marginBottom: 10 } }),
    h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 } },
      choice('local', L('本机 · 免费', 'This computer · free'), L('音频不出这台电脑；普通话、英语、粤语、日语、韩语；不分说话人', 'Audio stays here; Mandarin, English, Cantonese, Japanese, Korean; no speaker labels')),
      choice('xfyun', L('讯飞 · 按时长收费', 'iFLYTEK · paid by length'), L('能分说话人、加热词；扣你的讯飞转写额度', 'Speaker labels and hotwords; uses your iFLYTEK quota'))),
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
    chosen === 'local' ? h('label', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: T.secondary } }, L('语种', 'Language'),
      h('select', { value: language, onChange: (e) => { setLanguage(e.target.value); setPlan(null) }, style: { ...S.input, width: 'auto', height: 26, fontSize: 12.5 } }, LANGS().map(([v, t]) => h('option', { key: v, value: v }, t)))) : null,
    chosen === 'xfyun' ? h('label', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: T.secondary } },
      h('input', { type: 'checkbox', checked: speakers, onChange: (e) => { setSpeakers(e.target.checked); setPlan(null) } }), L('区分说话人', 'Separate speakers')) : null,
    plan ? h('div', { style: { fontSize: 12, color: plan.paid || plan.free ? T.ok : T.secondary, marginTop: 8 } },
      plan.free ? L(`${plan.durationMs ? `${minutes(plan.durationMs)}，` : ''}${plan.paid ? '转写过，直接出结果。' : '在这台电脑上转写，免费。'}`, plan.paid ? 'Already transcribed.' : 'Transcribed on this computer, free.')
        : plan.paid ? L('这个文件转写过，直接出结果，不再扣费。', 'Already transcribed; no extra cost.')
          : L(`${plan.durationMs ? `${minutes(plan.durationMs)}，` : ''}用讯飞极速录音转写，按时长扣你的讯飞额度。`, `${plan.durationMs ? `${minutes(plan.durationMs)}; ` : ''}uses your iFLYTEK transcription quota by length.`)) : null,
    h('div', { style: { marginTop: 10 } },
      h('button', { type: 'button', 'data-listen-run': '', disabled: !ready, onClick: () => run(false), style: { ...S.primary, height: 32, padding: '0 18px', fontSize: 13.5, ...(!ready ? { opacity: 0.45, cursor: 'default' } : {}) } }, busy === 'run' ? L('转写中…', 'Transcribing…') : L('转写', 'Transcribe'))),
    confirm ? h('div', { style: { ...S.muted, margin: '8px 0', padding: '8px 10px', borderRadius: 8, background: T.layer } },
      L(`要转写${confirm.durationMs ? ` ${minutes(confirm.durationMs)}` : '这个文件'}，按时长扣你的讯飞转写额度。同一个文件以后再转不重复扣。`, `This uses your iFLYTEK transcription quota${confirm.durationMs ? ` for ${minutes(confirm.durationMs)}` : ''}. The same file is never charged twice.`),
      h('button', { type: 'button', onClick: () => run(true), style: { ...S.primary, height: 26, marginLeft: 6, background: T.danger } }, L('确认转写', 'Transcribe'))) : null,
    h(Message, { error, notice }),
    h('div', { style: { fontSize: 11.5, color: T.tertiary, marginTop: 10, lineHeight: 1.6 } }, L('视频只用音轨；结果是 txt、srt、vtt 和带时间的 json，打开后可以点一段从那里听，也能按字幕时间重新配音。', 'Videos use only the audio track; you get txt, srt, vtt and a timed json. Open a result to listen from any line or re-voice it on its timing.')))
}

const SPEAKER_COLORS = ['#3b82f6', '#d9822b', '#2ea043', '#a371f7', '#db61a2', '#0e9f9f']

export function TranscriptView(props) {
  const { id, onBack } = props
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const chat = useAddToChat(props)
  useEffect(() => {
    api('studioTranscript', { id }).then(setData).catch((e) => setError(e.message))
  }, [id])
  const clip = useClip(data ? { work: id, file: 'source' } : null, data?.work.at, { decode: false })
  if (error && !data) return h('div', null, h('button', { type: 'button', onClick: onBack, style: small() }, L('← 返回', '← Back')), h(Message, { error }))
  if (!data) return h('div', { style: S.muted }, L('读取转写…', 'Loading…'))

  const { work, segments } = data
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
      props.onOpen ? h('button', { type: 'button', 'data-transcript-redub': '', onClick: async () => {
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
    h('div', { 'data-transcript-segments': '', style: { border: `0.5px solid ${T.border}`, borderRadius: 10, maxHeight: 560, overflowY: 'auto' } },
      shown.map((s, i) => {
        const here = clip.playing && clip.positionMs >= s.startMs && clip.positionMs < s.endMs
        return h('div', { key: `${s.startMs}:${i}`, 'data-transcript-segment': '', onClick: () => clip.playRange(s.startMs, s.endMs), title: L('点一下听这一段', 'Click to hear this segment'),
          style: { display: 'flex', gap: 10, alignItems: 'baseline', padding: '7px 12px', cursor: 'pointer', borderBottom: `0.5px solid ${T.border}`, background: here ? T.layer : 'transparent' } },
        h('span', { style: { width: 54, flexShrink: 0, fontSize: 11.5, color: T.tertiary, fontVariantNumeric: 'tabular-nums' } }, clock(s.startMs)),
        s.speaker ? h('span', { style: { width: 56, flexShrink: 0, fontSize: 12, color: colorOf(s.speaker) } }, s.speaker) : null,
        h('span', { style: { fontSize: 13.5, lineHeight: 1.7 } }, s.text))
      }),
      !shown.length ? h('div', { style: { ...S.muted, padding: 12 } }, L('没找到。', 'No match.')) : null))
}
