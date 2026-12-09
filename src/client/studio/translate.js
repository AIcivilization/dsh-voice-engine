// 翻译配音：任何语言的声音或文字 → 另一种语言的声音。
// 声音：转写 → 逐句翻译 → 按原来的时间配音；文字：分句 → 翻译 → 配音。做完是一件作品，打开就能逐句听、改译文、换声音。
import { L, S, T, api, h, useEffect, useState } from '../core.js'
import { Message, small, uploadFile } from './common.js'
import { VoicePicker } from './voice-picker.js'

const MEDIA = /\.(mp3|wav|m4a|aac|flac|ogg|opus|amr|aiff?|mp4|mov|mkv|webm|avi)$/i
const FROM = () => [['auto', L('自动判断', 'Auto')], ['zh', L('普通话', 'Mandarin')], ['en', L('英语', 'English')], ['yue', L('粤语', 'Cantonese')], ['ja', L('日语', 'Japanese')], ['ko', L('韩语', 'Korean')]]

export function TranslatePage({ onOpen }) {
  const [mode, setMode] = useState('voice') // voice：音频、视频；text：文字
  const [file, setFile] = useState('')
  const [text, setText] = useState('')
  const [from, setFrom] = useState('auto')
  const [to, setTo] = useState('en')
  const [other, setOther] = useState('') // 列表里没有的语种
  const [voice, setVoice] = useState('')
  const [info, setInfo] = useState(null)
  const [job, setJob] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => { api('translateInfo').then(setInfo).catch((e) => setError(e.message)) }, [])
  // 换了目标语种：换成那种语言的默认声音
  useEffect(() => {
    const d = info?.languages.find((l) => l.code === to)
    setVoice(d?.voice ?? '')
  }, [to, Boolean(info)])
  // 跑着的时候每秒看一次进度
  useEffect(() => {
    if (!job || job.state !== 'running') return undefined
    const t = setInterval(() => api('translateJob', { id: job.id }).then(setJob).catch(() => {}), 1000)
    return () => clearInterval(t)
  }, [job?.id, job?.state])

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
  const start = async (confirmed = false) => {
    setError('')
    setBusy('start')
    try {
      setJob(await api('translateStart', { file: mode === 'voice' ? file.trim() : undefined, text: mode === 'text' ? text : undefined, from, to: target, voice: voice || undefined, confirmed }, 60000))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  const ready = !busy && target && (mode === 'voice' ? file.trim() : text.trim()) && !(job?.state === 'running')
  const pct = job?.total ? Math.floor((job.done / job.total) * 100) : null
  const tab = (id, label) => h('button', { type: 'button', 'data-translate-mode': id, onClick: () => setMode(id), style: { ...small(), height: 28, ...(mode === id ? { borderColor: T.accent, color: T.accent } : {}) } }, label)

  return h('div', { 'data-studio-translate': '', style: { maxWidth: 820 } },
    h('div', { style: { fontSize: 17, fontWeight: 650 } }, L('翻译配音', 'Translate and voice')),
    h('div', { style: { fontSize: 12.5, color: T.secondary, margin: '4px 0 12px', lineHeight: 1.6 } },
      L('任何语言的声音或文字，翻成另一种语言，再用你选的声音读出来。声音会按原来每句的时间排好，读不完的自动加快一点。翻译用 DSH 里选的大模型。', 'Any language in, another language out, read by the voice you pick. Audio keeps each line on its original timing. Translation uses the model selected in DSH.')),
    h('div', { style: { display: 'flex', gap: 6, marginBottom: 10 } }, tab('voice', L('声音（音频、视频）', 'Audio or video')), tab('text', L('文字', 'Text'))),
    mode === 'voice' ? h('div', null,
      h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 } },
        h('label', { style: { ...S.button, display: 'inline-flex', alignItems: 'center', ...(busy ? { opacity: 0.5, pointerEvents: 'none' } : {}) } }, busy === 'upload' ? L('上传中…', 'Uploading…') : L('选文件', 'Choose a file'),
          h('input', { type: 'file', accept: 'audio/*,video/*', style: { display: 'none' }, onChange: (e) => pick(e.target.files?.[0]) })),
        h('span', { style: { fontSize: 12, color: T.secondary } }, L('或者填这台电脑上的文件路径：', 'or a file path on this computer:'))),
      h('input', { 'data-translate-file': '', value: file, onChange: (e) => setFile(e.target.value), placeholder: '/Users/…/采访.mp4', style: { ...S.input, marginBottom: 10 } }))
      : h('textarea', { 'data-translate-text': '', value: text, rows: 6, onChange: (e) => setText(e.target.value), placeholder: L('贴要翻译的文字，任何语言都行', 'Paste text in any language'), style: { ...S.input, height: 'auto', padding: '9px 11px', fontSize: 13.5, lineHeight: 1.7, resize: 'vertical', marginBottom: 10 } }),
    h('div', { style: { display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10, fontSize: 12.5, color: T.secondary } },
      mode === 'voice' ? h('label', { style: { display: 'flex', alignItems: 'center', gap: 6 } }, L('原声是', 'From'),
        h('select', { value: from, onChange: (e) => setFrom(e.target.value), style: { ...S.input, width: 'auto', height: 28 } }, FROM().map(([v, t]) => h('option', { key: v, value: v }, t)))) : null,
      h('label', { style: { display: 'flex', alignItems: 'center', gap: 6 } }, L('翻成', 'To'),
        h('select', { 'data-translate-to': '', value: to, onChange: (e) => setTo(e.target.value), style: { ...S.input, width: 'auto', height: 28 } },
          (info?.languages ?? []).map((l) => h('option', { key: l.code, value: l.code }, L(l.name, l.en))),
          h('option', { value: 'other' }, L('其他语种…', 'Other…')))),
      to === 'other' ? h('input', { value: other, onChange: (e) => setOther(e.target.value), placeholder: L('写语种名，比如 瑞典语', 'Language name, e.g. Swedish'), style: { ...S.input, width: 180, height: 28 } }) : null),
    h('div', { style: { fontSize: 12.5, color: T.secondary, marginBottom: 6 } }, L('用这个声音读：', 'Read with:')),
    h(VoicePicker, { key: to, value: voice, onChange: setVoice, lang: to === 'other' ? undefined : to, emptyLabel: to === 'other' ? L('选一个会说这种语言的声音', 'Pick a voice for this language') : undefined }),
    info && !info.model ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 8 } }, L('拿不到 DSH 的默认大模型：翻译要用它。请在 DSH 里选一个默认模型。', 'No default model in DSH: translation needs one.')) : null,
    h('div', { style: { marginTop: 12, display: 'flex', gap: 8, alignItems: 'center' } },
      h('button', { type: 'button', 'data-translate-start': '', disabled: !ready, onClick: () => start(false), style: { ...S.primary, height: 32, padding: '0 18px', fontSize: 13.5, ...(!ready ? { opacity: 0.45 } : {}) } }, L('翻译并配音', 'Translate and voice')),
      info?.model ? h('span', { style: { fontSize: 11.5, color: T.tertiary } }, L(`翻译用 ${info.model.model}`, `Using ${info.model.model}`)) : null),
    job ? h('div', { 'data-translate-job': job.state, style: { marginTop: 12, padding: '10px 12px', borderRadius: 10, background: T.layer } },
      job.state === 'running' ? h('div', null,
        h('div', { style: { fontSize: 12.5, marginBottom: 6 } }, `${job.step}${pct !== null && job.step.startsWith('翻译') ? ` ${job.done}/${job.total}` : ''}…`),
        h('div', { style: { height: 6, borderRadius: 3, background: T.field, overflow: 'hidden', marginBottom: 8 } }, h('div', { style: { height: '100%', width: `${pct ?? 15}%`, background: T.accent, transition: 'width .5s' } })),
        h('button', { type: 'button', onClick: () => api('translateJob', { id: job.id, cancel: true }).then(setJob), style: small() }, L('取消', 'Cancel')))
        : job.state === 'error' ? h(Message, { error: [job.error, job.hint].filter(Boolean).join('\n') })
          : h('div', null,
            h('div', { style: { fontSize: 13, color: T.ok, marginBottom: 6 } }, job.needConfirm ? L('翻译好了，还没合成。', 'Translated; not voiced yet.') : L('做好了。', 'Done.')),
            job.kept ? h('div', { style: { fontSize: 12, color: '#d9822b', marginBottom: 6 } }, L(`有 ${job.kept} 句没翻译出来，保留了原文，打开后可以改。`, `${job.kept} lines kept their original text; edit them in the work.`)) : null,
            job.needConfirm ? h('div', { style: { fontSize: 12, color: T.secondary, marginBottom: 8 } }, L(`合成要花约 ${job.needConfirm.paidChars} 字收费额度，超过了确认阈值：打开作品，在那里点「导出改动」确认。`, `Voicing needs about ${job.needConfirm.paidChars} paid characters, over your threshold: open the work and export there.`)) : null,
            h('button', { type: 'button', 'data-translate-open': '', onClick: () => onOpen(job.work), style: S.primary }, L('打开作品：逐句听、改译文', 'Open: listen and edit')))) : null,
    h(Message, { error }))
}
