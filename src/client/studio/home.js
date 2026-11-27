// 首页：一个输入框——想做什么声音？贴文字、拖文件、说要求，交给 AI；也可以不经过 AI 直接做
import { API, L, S, T, api, h, lang, useState } from '../core.js'
import { play } from '../player.js'
import { ASK_NOTE, Message, small, useAskAI } from './common.js'
import { NewTranscript } from './listen.js'
import { VoicePicker } from './voice-picker.js'
import { WorksList } from './works.js'

const TEXT_EXT = /\.(txt|md|srt|vtt)$/i
const MEDIA_EXT = /\.(mp3|wav|m4a|aac|flac|ogg|opus|amr|mp4|mov|mkv|webm|avi)$/i
const INLINE_MAX = 3000 // 再长就传文件，只把路径给 AI

const IDEAS = () => [
  L('把这份文案配成沉稳的旁白，要字幕', 'Dub this script as a calm narration with subtitles'),
  L('这本小说按角色做成有声书', 'Make this novel an audiobook with a voice per character'),
  L('按这份字幕的时间重新配音', 'Re-voice this subtitle file on its timing'),
  L('把这段录音转成文字，再整理成纪要', 'Transcribe this recording and write up the notes'),
]

async function upload(file) {
  const res = await fetch(API, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/octet-stream', 'x-voice-upload-name': encodeURIComponent(file.name), 'x-dsh-voice-engine-lang': lang() }, body: file })
  const data = await res.json().catch(() => ({}))
  if (!data.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data.file
}

const countChars = (t) => [...String(t)].filter((c) => !/\s/.test(c)).length

export function HomePage(props) {
  const { onOpen, version } = props
  const ask = useAskAI(props)
  const [wish, setWish] = useState('')
  const [content, setContent] = useState('') // 贴进来或读进来的文字
  const [file, setFile] = useState(null) // { name, path, kind: 'text'|'media' }
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [voice, setVoice] = useState('')
  const [drag, setDrag] = useState(false)

  const take = async (f) => {
    if (!f) return
    setError('')
    if (!TEXT_EXT.test(f.name) && !MEDIA_EXT.test(f.name)) return setError(L('只收文字（txt、md、srt、vtt）和音频、视频', 'Text, subtitles, audio or video only'))
    setBusy('upload')
    try {
      const path = await upload(f)
      setFile({ name: f.name, path, kind: TEXT_EXT.test(f.name) ? 'text' : 'media' })
      if (TEXT_EXT.test(f.name) && f.size < 200_000 && !/\.(srt|vtt)$/i.test(f.name)) setContent(await f.text())
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
    return undefined
  }

  const toAI = async () => {
    const text = content.trim()
    const parts = [
      L('【声音工作台】用声音引擎帮我做：', '[Voice Studio] Use the voice engine to make this:'),
      wish.trim() || L('（没写要求，你看内容判断该做成什么）', '(no instructions — decide from the content)'),
      ...(file ? [L(`文件：${file.path}`, `File: ${file.path}`)] : []),
      ...(text && (!file || file.kind !== 'text') ? (countChars(text) <= INLINE_MAX ? [L('内容：', 'Content:'), text] : []) : []),
      L('先给我一张制作单：做成什么（配音工程还是有声书）、怎么分角色、各用什么声音（说清免费还是收费）、大概多长、要花多少。我同意后再做；做好后我在声音工作台里看和改。', 'First give me a production plan: what to make, how to split roles, which voice for each (free or paid), rough length and cost. Start after I agree; I will review and edit it in the Voice Studio.'),
    ]
    if (text && (!file || file.kind !== 'text') && countChars(text) > INLINE_MAX) {
      // 太长：存成文件再给路径，免得塞满对话
      setBusy('ai')
      try {
        const path = await upload(new File([text], 'content.txt', { type: 'text/plain' }))
        parts.splice(2, 0, L(`内容在文件里：${path}`, `Content is in: ${path}`))
      } catch (e) {
        setBusy('')
        return setError(e.message)
      }
    }
    const r = await ask(parts.join('\n'), { openChat: true })
    setBusy('')
    setNotice(r === 'sent' ? L('已发到对话：AI 会先给你一张制作单，你同意后它再做', 'Sent: the AI will reply with a production plan first') : ASK_NOTE[r]())
    return undefined
  }

  // —— 不经过 AI ——
  const direct = async (what) => {
    setBusy(what)
    setError('')
    setNotice('')
    try {
      const text = content.trim()
      if (what === 'read') {
        const r = await api('studioSpeak', { text, voice, confirmed: true }, 180000)
        if (r.needConfirm) return setError(L('太长了，建成配音工程再做', 'Too long; make a project instead'))
        play(`work:${r.work.id}`, { work: r.work.id }).catch(() => {})
        setNotice(L('读好了，在下面的最近作品里', 'Done; it is in recent work below'))
      } else if (what === 'project') {
        const r = await api('studioProjectCreate', { name: file?.name?.replace(/\.[^.]*$/, '') ?? '', text, voice }, 120000)
        onOpen(r.work)
      } else if (what === 'timed') {
        const r = await api('studioTimedCreate', { file: file.path, voice }, 120000)
        onOpen(r.work)
      } else if (what === 'book') {
        const name = file?.name?.replace(/\.[^.]*$/, '') || text.split('\n')[0].slice(0, 20) || L('有声书', 'Audiobook')
        const r = await api('studioBookCreate', { name, text, narrator: voice }, 180000)
        onOpen(r.work)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
    return undefined
  }

  const hasText = content.trim().length > 0
  const chars = countChars(content)
  return h('div', { 'data-studio-home': '' },
    h('div', { onDragOver: (e) => { e.preventDefault(); setDrag(true) }, onDragLeave: () => setDrag(false), onDrop: (e) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files?.[0]) },
      style: { border: `${drag ? 1.5 : 0.5}px ${drag ? 'dashed' : 'solid'} ${drag ? T.accent : T.field}`, borderRadius: 14, padding: '14px 16px', maxWidth: 820, margin: '8px auto 18px' } },
    h('div', { style: { fontSize: 17, fontWeight: 650, marginBottom: 10 } }, L('想做什么声音？', 'What do you want to make?')),
    h('textarea', { 'data-home-wish': '', value: wish, rows: 2, onChange: (e) => setWish(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) toAI() }, placeholder: L('说说要求：给这份文案配个沉稳的旁白；这本小说按角色做成有声书；按字幕时间重新配音……', 'Describe it: a calm narration for this script; an audiobook with a voice per character; re-voice on subtitle timing…'), style: { ...S.input, height: 'auto', padding: '9px 11px', fontSize: 14, lineHeight: 1.6, resize: 'vertical', border: 'none', background: T.layer } }),
    h('textarea', { 'data-home-content': '', value: content, rows: hasText ? 6 : 2, onChange: (e) => setContent(e.target.value), placeholder: L('把文案、小说、剧本贴到这里，或者把文件拖进这个框（txt、字幕、录音、视频都行）', 'Paste the script or novel here, or drop a file into this box (text, subtitles, audio or video)'), style: { ...S.input, height: 'auto', marginTop: 8, padding: '9px 11px', fontSize: 13.5, lineHeight: 1.7, resize: 'vertical' } }),
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' } },
      h('button', { type: 'button', 'data-home-ask': '', disabled: Boolean(busy) || (!wish.trim() && !hasText && !file), onClick: toAI, style: { ...S.primary, height: 32, padding: '0 16px', fontSize: 13.5, ...((busy || (!wish.trim() && !hasText && !file)) ? { opacity: 0.45 } : {}) } }, busy === 'ai' ? L('交给 AI…', 'Sending…') : L('交给 AI', 'Ask the AI')),
      h('label', { style: { ...S.button, height: 32, display: 'inline-flex', alignItems: 'center' } }, busy === 'upload' ? L('上传中…', 'Uploading…') : L('选文件', 'Choose file'),
        h('input', { type: 'file', accept: '.txt,.md,.srt,.vtt,audio/*,video/*', style: { display: 'none' }, onChange: (e) => take(e.target.files?.[0]) })),
      file ? h('span', { style: { fontSize: 12, color: T.secondary } }, `${file.name}${file.kind === 'text' && hasText ? L(`（${chars} 字）`, ` (${chars} chars)`) : ''}`, h('button', { type: 'button', onClick: () => { setFile(null); setContent('') }, style: { ...small(), height: 20, marginLeft: 6 } }, '×')) : hasText ? h('span', { style: { fontSize: 12, color: T.secondary } }, L(`${chars} 字`, `${chars} chars`)) : null,
      h('div', { style: { flex: 1 } }),
      h('span', { style: { fontSize: 11.5, color: T.tertiary } }, L('⌘↩ 发送', '⌘↩ to send'))),
    !wish && !hasText && !file ? h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 } },
      IDEAS().map((idea) => h('button', { key: idea, type: 'button', onClick: () => setWish(idea), style: { ...small(), borderRadius: 13, color: T.secondary } }, idea))) : null,
    hasText ? h('div', { 'data-home-direct': '', style: { marginTop: 12, paddingTop: 10, borderTop: `0.5px solid ${T.border}` } },
      h('div', { style: { fontSize: 12, color: T.secondary, marginBottom: 6 } }, L('不用 AI，直接做：', 'Or do it yourself:')),
      h(VoicePicker, { value: voice, onChange: setVoice, compact: true }),
      h('div', { style: { display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' } },
        h('button', { type: 'button', disabled: Boolean(busy) || chars > 3000, onClick: () => direct('read'), style: small() }, busy === 'read' ? L('合成中…', 'Working…') : L('直接读出来', 'Read it now')),
        h('button', { type: 'button', disabled: Boolean(busy), onClick: () => direct('project'), style: small() }, busy === 'project' ? L('创建中…', 'Creating…') : L('建成配音工程', 'Make a dubbing project')),
        h('button', { type: 'button', disabled: Boolean(busy), onClick: () => direct('book'), style: small() }, busy === 'book' ? L('分章中…', 'Splitting…') : L('做成有声书', 'Make an audiobook')))) : null,
    file && /\.(srt|vtt)$/i.test(file.name) ? h('div', { 'data-home-timed': '', style: { marginTop: 12, paddingTop: 10, borderTop: `0.5px solid ${T.border}` } },
      h('div', { style: { fontSize: 12, color: T.secondary, marginBottom: 6 } }, L('不用 AI，直接按字幕时间配音（每条字幕一句，读不完的自动加快一点）：', 'Or voice it on the subtitle timing yourself:')),
      h(VoicePicker, { value: voice, onChange: setVoice, compact: true }),
      h('button', { type: 'button', disabled: Boolean(busy), onClick: () => direct('timed'), style: { ...small(), marginTop: 8 } }, busy === 'timed' ? L('创建中…', 'Creating…') : L('按字幕时间配音', 'Voice on subtitle timing'))) : null,
    file?.kind === 'media' ? h('div', { style: { marginTop: 12, paddingTop: 10, borderTop: `0.5px solid ${T.border}` } },
      h('div', { style: { fontSize: 12, color: T.secondary, marginBottom: 6 } }, L('不用 AI，直接转写：', 'Or transcribe it yourself:')),
      h(NewTranscript, { key: file.path, initialFile: file.path, onDone: (id) => onOpen({ id, kind: 'transcript' }) })) : null,
    h(Message, { error, notice })),
    h('div', { style: { maxWidth: 820, margin: '0 auto' } },
      h('div', { style: { ...S.title, marginBottom: 6 } }, L('作品', 'Your work')),
      h(WorksList, { version, onOpen })))
}
