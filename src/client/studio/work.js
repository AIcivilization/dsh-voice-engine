// 作品页：剧本在中间，人做三件事——说（指令框）、指（选句子）、听（播放、A/B）。
// AI 不直接改，交上来的是改动单；收下才改，每一步都能撤销。人在这里直接改也走同一套操作（lib/studio.js）。
import { L, S, T, api, h, useEffect, useRef, useState } from '../core.js'
import { play, player, stopPlayer, untilStopped, usePlayer } from '../player.js'
import { confirmUsage } from '../confirm.js'
import { controlTask } from './composition.js'
import { Outputs, JobStatus } from './outputs.js'
import { Waveform, clock, useClip } from './audio.js'
import { ASK_NOTE, Message, small, useAddToChat, useAskAI } from './common.js'
import { Timeline } from './timeline.js'
import { supportsNotes } from '../../../lib/solo-controls.js'
import { DirectorInput, Strength } from './delivery.js'
import { EmotionPicker } from '../settings/design.js'
import { VoicePicker } from './voice-picker.js'

const ROLE_COLORS = ['#3b82f6', '#d9822b', '#2ea043', '#a371f7', '#db61a2', '#0e9f9f', '#bf8700', '#e5534b']
const WAVE = '#8b8f96'
const NARRATOR = '旁白'
const POLL_MS = 2000
const ratioOf = (speed) => `${String(speed ?? '').split('×')[1] ?? 1}×`
const slotText = (slot) => { const [a] = String(slot).split('-').map(Number); return Number.isFinite(a) ? clock(a) : '' }

const SUGGEST = (n) => (n
  ? [
      L('给选中的句子换个声音，给我 3 个方案', 'Try 3 different voices for the selected lines'),
      L('选中的这几句读得更有感情一点', 'Make the selected lines more expressive'),
      L('检查选中句子里有没有读错的字', 'Check the selected lines for misreadings'),
    ]
  : [
      L('每个角色的声音再区分开一点，给我几个方案', 'Make the characters sound more distinct; give me options'),
      L('把全部旁白换成更沉稳的男声', 'Change all narration to a calmer male voice'),
      L('整体语速慢一点', 'Slow everything down a little'),
    ])

export function WorkPage(props) {
  usePlayer()
  const { id, onBack } = props
  const [data, setData] = useState(null)
  // 切回工作台时接着上次：同一章、同样选中的句子
  const [chapter, setChapter] = useState(props.initialChapter ?? '')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selected, setSelected] = useState(Array.isArray(props.initialSelected) ? props.initialSelected : [])
  const [anchor, setAnchor] = useState(null)
  const [filter, setFilter] = useState({ role: '', text: '', stale: false })
  const [job, setJob] = useState(null)
  const making = ['queued', 'running'].includes(job?.state)
  const [operation, setBusy] = useState('')
  const busy = operation || (making ? 'render' : '')
  const [confirm, setConfirm] = useState(null)
  const [check, setCheck] = useState(null) // 体检结果
  const [checking, setChecking] = useState(false)
  const [showTimeline, setShowTimeline] = useState(false)
  const rev = useRef(-1)
  const ask = useAskAI(props)
  const chat = useAddToChat(props)

  const loading = useRef(0)
  const load = async (ch = chapter) => {
    const token = ++loading.current
    try {
      const r = await api('studioWork', { id, chapter: ch }, 60000)
      if (token !== loading.current) return null
      rev.current = r.rev
      setData(r)
      setJob(r.job)
      setError('')
      return r
    } catch (e) {
      if (token === loading.current) setError(e.message)
      return null
    }
  }
  useEffect(() => {
    load(chapter)
    return () => { loading.current++; stopPlayer() }
  }, [id, chapter])
  const runCheck = async () => {
    setChecking(true)
    try {
      setCheck(await api('studioCheck', { id }, 120000))
    } catch (e) {
      setError(e.message)
    } finally {
      setChecking(false)
    }
  }
  // 体检可扫描整本书，仅在用户展开时执行。
  // AI 改了东西（交了改动单、收下、撤销），rev 会变：重新读
  useEffect(() => {
    let alive = true
    const tick = async () => {
      if (!alive) return
      if (document.visibilityState === 'visible' && !operation) {
        const r = await api('studioRev', { id }).catch(() => null)
        if (alive && r) setJob(r.job)
        if (alive && r && (r.rev !== rev.current || r.at !== data?.work?.at || job?.state !== r.job?.state) && rev.current !== -1) {
          const before = data?.proposals?.length ?? 0
          const next = await load()
          if (next && next.proposals.length > before) {
            setNotice(L('AI 提交了改动，试听后再决定是否采用', 'The AI handed in a change sheet; listen before accepting'))
          }
        }
      }
      if (alive) setTimeout(tick, POLL_MS)
    }
    const t = setTimeout(tick, POLL_MS)
    return () => { alive = false; clearTimeout(t) }
  }, [id, chapter, operation, job?.state, data?.work?.at, data?.proposals?.length])

  const script = data?.script
  const clip = useClip(script?.audio ? { work: id, file: script.audio } : null, script?.builtAt)
  const markRef = useRef(null)
  // 空格 播放/暂停，M 标「这里不好」（在输入框里打字时不算）
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName
      if (tag === 'BUTTON' || tag === 'SUMMARY' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === ' ' && clip.ready) { e.preventDefault(); stopPlayer(); clip.toggle() }
      if ((e.key === 'm' || e.key === 'M') && markRef.current) { e.preventDefault(); markRef.current() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  // 告诉服务端用户在看什么：用户在 DSH 输入框里说「这几句」，AI 用 voice_studio focus 就知道是哪些
  const sessionId = props.sessionId ? String(props.sessionId) : ''
  const focusKey = data ? `${data.work.id}|${script?.chapter ?? ''}|${selected.join(',')}|${clip.playing ? Math.floor(clip.positionMs / 3000) : Math.round(clip.positionMs)}|${data.rev}` : ''
  useEffect(() => {
    if (!sessionId || !data) return undefined
    const t = setTimeout(() => {
      api('studioFocus', { sessionId, positionMs: Math.round(clip.positionMs), work: data.work.id, title: data.work.title, kind: data.work.kind, chapter: data.work.kind === 'book' ? script?.chapter : null, selected, lines: (script?.lines ?? []).filter((l) => selected.includes(l.id)).slice(0, 12).map((l) => ({ id: l.id, role: l.role, text: l.text })) }).catch(() => {})
    }, 250)
    return () => clearTimeout(t)
  }, [sessionId, focusKey])
  // 切到别的页签时这个页面会卸掉，但用户还在看这件作品：不清。点「← 全部作品」才清（StudioView.back）
  if (error && !data) return h('div', null, h('button', { type: 'button', onClick: onBack, style: small() }, L('← 返回', '← Back')), h(Message, { error }))
  if (!data) return h('div', { style: S.muted }, L('打开作品…', 'Opening…'))

  const { work, plan } = data
  const lines = script.lines
  const roles = [...new Set(lines.map((l) => l.role))]
  const colorOf = (role) => (role === NARRATOR ? T.secondary : ROLE_COLORS[Math.max(0, roles.filter((r) => r !== NARRATOR).indexOf(role)) % ROLE_COLORS.length])
  const shown = lines.filter((l) => (!filter.role || l.role === filter.role) && (!filter.text || l.text.includes(filter.text)) && (!filter.stale || l.stale))
  const nowLine = clip.playing ? lines.find((l) => l.startMs !== undefined && clip.positionMs >= l.startMs && clip.positionMs < l.endMs) : null
  const sel = new Set(selected)
  const marks = data.marks ?? []
  const marked = new Map(marks.map((m) => [m.line, m]))

  // —— 听：「这里不好」——
  /** 标正在放的那句；没在放就标播放头所在的句子，再没有就标选中的那一句 */
  const markHere = async () => {
    const at = clip.positionMs
    const line = nowLine ?? lines.find((l) => l.startMs !== undefined && at >= l.startMs && at < l.endMs) ?? (selected.length === 1 ? lines.find((l) => l.id === selected[0]) : null)
    if (!line) return setNotice(L('先放一下，或者选一句，再标', 'Play or select a line first'))
    try {
      const r = await api('studioMark', { id, line: line.id, atMs: at })
      rev.current = r.rev
      setData((d) => ({ ...d, marks: r.marks }))
      setNotice(L(`标了 ${line.id}：可以在右边写几个字说哪里不好，也可以不写`, `Marked ${line.id}`))
    } catch (e) {
      setError(e.message)
    }
    return undefined
  }
  markRef.current = markHere

  // —— 指：点选、Shift 连选、⌘ 多选 ——
  const pick = (line, e) => {
    if (e.shiftKey && anchor && shown.some(l => l.id === anchor)) {
      const ids = shown.map((l) => l.id)
      const [a, b] = [ids.indexOf(anchor), ids.indexOf(line.id)].sort((x, y) => x - y)
      setSelected([...new Set([...selected, ...ids.slice(a, b + 1)])])
    } else if (e.metaKey || e.ctrlKey) {
      setSelected(sel.has(line.id) ? selected.filter((x) => x !== line.id) : [...selected, line.id])
      setAnchor(line.id)
    } else {
      setSelected(sel.has(line.id) && selected.length === 1 ? [] : [line.id])
      setAnchor(line.id)
    }
  }

  // —— 直接改（一步历史） ——
  const apply = async (ops, label) => {
    setBusy('apply')
    setError('')
    try {
      const r = await api('studioApply', { id, ops, label }, 600000)
      afterChange(r, label)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  const afterChange = async (r, label) => {
    const ex = r.export ?? {}
    setNotice([label, ex.built ? L('已重新合成', 're-rendered') : ex.needConfirm ? L(`导出要花约 ${ex.paidChars} 字，点「生成改动」确认`, `export needs ~${ex.paidChars} paid characters`) : ex.error ?? ''].filter(Boolean).join(' · '))
    await load()
    if (ex.needConfirm) setConfirm(ex)
    if (ex.built) setSelected([])
    if (check) runCheck()
  }

  const controlJob = async op => {
    try {
      if (op === 'cancel' && !window.confirm(L('取消制作？已完成的文件会保留。', 'Cancel rendering? Completed files will be kept.'))) return
      const next = await controlTask(job, op, request => api('studioJobControl', request, 180000),
        chars => confirmUsage(job.title || L('继续制作', 'Resume production'), chars))
      if (!next) return
      setJob(next)
      await load()
    } catch (e) { setError(e.message) }
  }
  const doExport = async (confirmed = false) => {
    setBusy('export')
    setError('')
    setConfirm(null)
    try {
      const r = await api('studioJobStart', { workId: id, confirmed, ...(confirmed && { revision: confirm?.revision, paidChars: confirm?.paidChars }) }, 180000)
      if (r.needConfirm) return setConfirm(r)
      setJob(r.job)
      setNotice('')
      await load()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
    return undefined
  }

  // —— 说：放进 DSH 输入框，用户按发送 ——
  const send = async (text, only = null) => {
    if (!text.trim()) return
    const picked = only ? only : selected.length ? lines.filter((l) => sel.has(l.id)) : []
    const msg = [
      L(`【声音工作台】《${work.title}》（编号 ${work.id}${work.kind === 'book' ? `，${script.chapter} ${script.title}` : ''}）`, `[Voice Studio] "${work.title}" (id ${work.id}${work.kind === 'book' ? `, ${script.chapter}` : ''})`),
      picked.length ? L(`句子：${picked.slice(0, 120).map((l) => l.id).join('、')}${picked.length <= 6 ? `\n${picked.map((l) => `${l.id} 〈${l.role}〉${l.text}`).join('\n')}` : ''}`, `Lines: ${picked.slice(0, 120).map((l) => l.id).join(', ')}`) : null,
      `${L('要求：', 'Request: ')}${text.trim()}`,
    ].filter(Boolean).join('\n')
    const r = await ask(msg)
    setNotice(ASK_NOTE[r]())
  }

  const pending = plan.pending
  const header = h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 } },
    h('button', { type: 'button', onClick: () => { stopPlayer(); clip.stop(); onBack() }, style: small() }, L('← 返回', '← Back')),
    h('div', { style: { fontSize: 15.5, fontWeight: 650 } }, work.kind === 'book' ? L(`《${work.title}》`, work.title) : work.title),
    work.kind === 'book' ? h('select', { 'aria-label': L('章节', 'Chapter'), value: script.chapter, onChange: (e) => { setSelected([]); setChapter(e.target.value) }, style: { ...S.input, width: 'auto', height: 26, fontSize: 12.5 } },
      script.chapters.map((c) => h('option', { key: c.id, value: c.id }, `${c.title}${c.built ? '' : L('（未导出）', ' (not exported)')}`))) : null,
    h('span', { style: { fontSize: 12, color: T.secondary } }, [L(`${lines.length} 句`, `${lines.length} lines`), script.totalMs ? clock(script.totalMs) : ''].filter(Boolean).join(' · ')),
    script.timed ? h('span', { title: L('每句钉在字幕时间上；读不完的导出时自动加快一点（最多 1.3 倍），还超的标红', 'Each line is pinned to its cue time'), style: { fontSize: 11.5, padding: '1px 7px', borderRadius: 8, background: T.layer, color: T.secondary } }, L('按字幕时间', 'Subtitle timing')) : null,
    h('div', { style: { flex: 1 } }),
    pending && !making && job?.state !== 'paused' ? h('button', { type: 'button', 'data-work-export': '', disabled: Boolean(busy), onClick: () => doExport(false), className: 've-btn ve-primary' },
      busy === 'export' ? L('准备中…', 'Preparing…') : script.audio ? L('生成改动', 'Render changes') : L('开始制作', 'Start')) : null,
    script.audio ? h(Outputs, { work, script, clip, save: true, onError: setError }) : null)

  const timelineOpen = showTimeline
  const playbar = h('div', { 'data-work-playbar': '', style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: '6px 8px', borderRadius: 10, background: T.layer, marginBottom: 10 } },
    h('button', { type: 'button', onClick: () => { stopPlayer(); clip.toggle() }, disabled: !clip.ready, 'aria-label': clip.playing ? L('暂停', 'Pause') : L('播放', 'Play'), style: { ...S.button, width: 32, padding: 0, background: 'transparent' } }, !script.audio ? '—' : !clip.ready ? '…' : clip.playing ? '❚❚' : '▶'),
    h('div', { style: { flex: 1, minWidth: 95 } },
      script.audio && clip.peaks ? h('div', { style: { position: 'relative' } },
        h(Waveform, { peaks: clip.peaks, height: 36, color: WAVE, positionMs: clip.positionMs, durationMs: clip.durationMs || script.totalMs, onSeek: (ms) => { stopPlayer(); clip.playRange(ms) } }),
        lines.filter((l) => marked.has(l.id) && l.startMs !== undefined).map((l) => h('div', { key: l.id, title: marked.get(l.id).note || L('这里不好', 'Marked'), style: { position: 'absolute', top: -2, left: `${(l.startMs / (clip.durationMs || script.totalMs || 1)) * 100}%`, fontSize: 11, color: '#d9822b', pointerEvents: 'none' } }, '⚑')))
        : h('div', { style: { fontSize: 12, color: T.tertiary, lineHeight: '36px' } }, script.audio ? (clip.error || L('读取音频…', 'Loading audio…')) : L('完成制作后可播放', 'Playback available after rendering'))),
    h('span', { style: { fontSize: 12, color: T.secondary, fontVariantNumeric: 'tabular-nums', minWidth: 76, textAlign: 'right' } }, script.totalMs ? `${clock(clip.positionMs)} / ${clock(script.totalMs)}` : ''),
    h('button', { type: 'button', 'data-work-timeline-toggle': '', onClick: () => setShowTimeline(!timelineOpen), style: { ...small(), ...(timelineOpen ? { borderColor: T.accent, color: T.accent } : {}) } }, L('时间轴', 'Timeline')),
    h('button', { type: 'button', 'data-work-mark': '', onClick: markHere, title: L('听到不对的地方按一下（快捷键 M）', 'Press when something sounds wrong (M)'), style: { ...small(), color: '#d9822b', borderColor: 'rgba(217,130,43,0.5)' } }, L('⚑ 这里不好', '⚑ Not right')))

  // —— 剧本 ——
  const filterBar = h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', padding: '6px 8px', borderBottom: `0.5px solid ${T.border}`, flexWrap: 'wrap' } },
    roles.length > 1 ? h('select', { 'aria-label': L('角色', 'Role'), value: filter.role, onChange: (e) => setFilter({ ...filter, role: e.target.value }), style: { ...S.input, width: 'auto', height: 26, fontSize: 12 } },
      h('option', { value: '' }, L('全部角色', 'All roles')), roles.map((r) => h('option', { key: r, value: r }, r))) : null,
    h('input', { value: filter.text, onChange: (e) => setFilter({ ...filter, text: e.target.value }), placeholder: L('搜台词', 'Search lines'), style: { ...S.input, width: 120, height: 26, fontSize: 12 } }),
    h('label', { style: { fontSize: 12, color: T.secondary, display: 'flex', alignItems: 'center', gap: 3 } }, h('input', { type: 'checkbox', checked: filter.stale, onChange: (e) => setFilter({ ...filter, stale: e.target.checked }) }), L('只看没导出的', 'Unexported only')),
    h('div', { style: { flex: 1 } }),
    h('button', { type: 'button', onClick: () => setSelected(shown.map((l) => l.id)), style: { ...small(), height: 24 } }, L('全选这些', 'Select these')),
    selected.length ? h('button', { type: 'button', onClick: () => setSelected([]), style: { ...small(), height: 24 } }, L('取消选择', 'Clear')) : null)

  const row = (l) => {
    const on = sel.has(l.id)
    const here = nowLine?.id === l.id
    return h('div', { key: l.id, 'data-work-line': l.id, onClick: (e) => pick(l, e),
      style: { display: 'flex', gap: 8, alignItems: 'baseline', padding: '6px 10px', cursor: 'pointer', userSelect: 'none', borderBottom: `0.5px solid ${T.border}`, borderLeft: `3px solid ${on || here ? 'var(--ve-accent)' : 'transparent'}`, background: on ? 'var(--ve-soft)' : here ? T.layer : 'transparent' } },
    h('span', { style: { minWidth: 46, fontSize: 12, color: T.tertiary, fontVariantNumeric: 'tabular-nums' } }, l.startMs == null ? '—' : clock(l.startMs)),
    roles.length > 1 ? h('span', { style: { width: 54, flexShrink: 0, fontSize: 12, color: colorOf(l.role), overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, l.role) : null,
    h('div', { style: { flex: 1, minWidth: 0 } },
      h('div', { style: { fontSize: 14, lineHeight: 1.85, overflowWrap: 'anywhere' } }, l.text),
      h('div', { style: { fontSize: 11, color: T.tertiary, display: 'flex', gap: 8, flexWrap: 'wrap' } },
        l.slot ? h('span', { style: { fontVariantNumeric: 'tabular-nums' } }, `${clock(l.slot.startMs)}–${clock(l.slot.endMs)}`) : null,
        on || roles.length > 1 ? h('span', null, l.voiceName) : null,
        l.emotion ? h('span', null, l.emotion) : null,
        l.speedBoost && l.speedBoost !== 1 ? h('span', null, `${l.speedBoost}×`) : null,
        l.overflowMs > 120 ? h('span', { style: { color: '#e5534b' } }, L(`超 ${(l.overflowMs / 1000).toFixed(1)} 秒`, `${(l.overflowMs / 1000).toFixed(1)}s over`)) : null,
        l.lateMs > 300 ? h('span', { style: { color: '#d9822b' } }, L(`晚 ${(l.lateMs / 1000).toFixed(1)} 秒`, `${(l.lateMs / 1000).toFixed(1)}s late`)) : null,
        on && l.durationMs ? h('span', null, clock(l.durationMs)) : null,
        l.stale && script.builtAt ? h('span', { style: { color: '#d9822b' } }, L('改过，没导出', 'changed, not exported')) : null,
        marked.has(l.id) ? h('span', { style: { color: '#d9822b' } }, `⚑ ${marked.get(l.id).note || L('这里不好', 'marked')}`) : null,
        on && l.readings ? h('span', { title: l.readings }, L('有读音记录', 'readings')) : null)),
    l.startMs !== undefined ? h('button', { type: 'button', 'aria-label': L('听这句', 'Play line'), onClick: (e) => { e.stopPropagation(); stopPlayer(); clip.playRange(l.startMs, l.endMs) }, style: { ...small(), width: 26, padding: 0, height: 22, flexShrink: 0 } }, '▶') : null)
  }
  const scriptPane = h('div', { 'data-work-script': '', style: { border: `0.5px solid ${T.border}`, borderRadius: 10, overflow: 'hidden' } },
    lines.length > 8 || roles.length > 1 || selected.length ? filterBar : null,
    h('div', { style: { maxHeight: 'calc(100vh - 230px - var(--dsh-composer-height, 152px))', minHeight: 80, overflowY: 'auto' } }, shown.length ? shown.map(row) : h('div', { style: { ...S.muted, padding: 12 } }, L('没有符合的句子', 'No matching lines'))))

  // —— 右边：说、改动单、历史 ——
  const share = () => chat.add(L(`作品《${work.title}》（作品编号 ${work.id}）目录 ${work.dir}${script.audio ? `\n音频 ${script.audio}` : ''}`, `Work "${work.title}" (id ${work.id}) ${work.dir}`))
  return h('div', { 'data-studio-work': work.kind, style: { margin: '0 auto', maxWidth: 860 } },
    header,
    h(JobStatus, { job, onControl: controlJob }),
    h(Message, { error, notice: chat.note || notice }),
    confirm ? h('div', { style: S.card },
      L(`将使用约 ${confirm.paidChars} 字付费额度。`, `Uses about ${confirm.paidChars} paid characters.`),
      h('button', { type: 'button', onClick: () => doExport(true), style: S.primary }, L('确认制作', 'Confirm')),
      h('button', { type: 'button', onClick: () => setConfirm(null), style: S.button }, L('取消', 'Cancel'))) : null,
    script.audio ? playbar : null,
    timelineOpen ? h(Timeline, { id, script, lines, roles, colorOf, clip, selected, onSelect: setSelected, busy, onApply: apply, onError: setError, onNotice: afterChange }) : null,
    data.proposals.map((p) => h(Proposal, { key: p.id, id, proposal: p, lines, clip, onDone: afterChange, onError: setError, onDismissed: load })),
    scriptPane,
    selected.length ? h(QuickEdit, { key: JSON.stringify([id, selected, script.builtAt, selected.length === 1 && lines.find(l => sel.has(l.id))?.text]), workId: id, clip, lines: lines.filter(l => sel.has(l.id)), roles, busy, timed: script.timed, onApply: apply }) : null,
    h('div', { className: 've-dim', style: { marginTop: 10 } }, selected.length ? L(`已选 ${selected.length} 句，可直接在下方告诉 AI 怎么改。`, `${selected.length} selected. Describe changes in chat.`) : L('点一句修改，或在下方告诉 AI 要改哪个时间段。', 'Select a line or describe a time range in chat.')),
    h(Outputs, { work, script, clip, onError: setError, onNotice: setNotice, onShare: share }),
    marks.length ? h(MarksPanel, { id, marks, lines, clip, onChange: (next) => setData((d) => ({ ...d, marks: next })), onSend: (text, only) => send(text, only), onError: setError }) : null,
    data.history.length ? h(History, { id, history: data.history, onDone: afterChange, onError: setError }) : null,
    h('details', { style: { fontSize: 13, marginTop: 8 }, onToggle: e => { if (e.currentTarget.open && !check && !checking) runCheck() } },
      h('summary', { style: { cursor: 'pointer', color: T.secondary, padding: '8px 0' } }, L('更多工具', 'More tools')),
      h('div', { className: 've-row', style: { flexWrap: 'wrap', marginBottom: 8 } },
        SUGGEST(selected.length).map(t => h('button', { key: t, type: 'button', 'data-work-suggest': '', onClick: () => send(t), style: { ...small(), height: 'auto', padding: 6, whiteSpace: 'normal' } }, t))),
      h(IssuesPanel, { check, checking, onRecheck: runCheck, onSelect: (ids) => setSelected(ids.filter((x) => lines.some((l) => l.id === x))), onSend: (issue) => send(issue.ask, issue.lines.map((x) => lines.find((l) => l.id === x) ?? { id: x, role: '', text: '' })), onExport: () => doExport(false) }),
      roles.length > 1 ? h(CastPanel, { lines, roles, colorOf, busy, onApply: apply }) : null))
}

/** 选中句子后不经过 AI 的直接改：换声音、改角色、删掉 */
function QuickEdit({ workId, clip, lines, roles, busy, timed, onApply }) {
  const [open, setOpen] = useState('')
  const [voice, setVoice] = useState('')
  const [role, setRole] = useState('')
  const ids = lines.map((l) => l.id)
  const emotions = new Set(lines.map(l => l.emotion || ''))
  return h('div', { style: { marginTop: 8, paddingTop: 8, borderTop: `0.5px solid ${T.border}` } },
    h('div', { style: { display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' } },
      h('span', { style: { fontSize: 11.5, color: T.tertiary } }, L('自己改：', 'Edit yourself:')),
      h('button', { type: 'button', onClick: () => setOpen(open === 'voice' ? '' : 'voice'), style: small() }, L('换声音', 'Voice')),
      h('button', { type: 'button', onClick: () => setOpen(open === 'role' ? '' : 'role'), style: small() }, L('改角色', 'Role')),
      lines.length === 1 ? h('button', { type: 'button', onClick: () => setOpen(open === 'text' ? '' : 'text'), style: small() }, L('改字', 'Text')) : null,
      lines.length === 1 && supportsNotes(lines[0].voice) ? h('button', { type: 'button', onClick: () => setOpen(open === 'delivery' ? '' : 'delivery'), style: small() }, L('AI 配音导演', 'AI Voice Director')) : null,
      lines.length && lines.every(l => l.voice?.startsWith('ming:')) ? h(EmotionPicker, {
        value: emotions.size === 1 ? [...emotions][0] : '?', disabled: Boolean(busy),
        onChange: value => onApply([{ op: 'emotion', select: { ids }, value }], L('调节情绪', 'Set emotion')),
      }) : null,
      h('button', { type: 'button', onClick: () => setOpen(open === 'time' ? '' : 'time'), style: small() }, timed ? L('时间和快慢', 'Timing') : L('语速', 'Speed')),
      h('button', { type: 'button', disabled: Boolean(busy), onClick: () => onApply([{ op: 'delete', select: { ids } }], L(`删掉 ${ids.length} 句`, `Delete ${ids.length} lines`)), style: { ...small(), color: T.danger } }, L('删掉', 'Delete'))),
    open === 'voice' ? h('div', { style: { marginTop: 8 } },
      h(VoicePicker, { value: voice, onChange: setVoice, compact: true }),
      h('div', { style: { display: 'flex', gap: 6, marginTop: 6 } },
        h('button', { type: 'button', disabled: !voice || Boolean(busy), onClick: () => onApply([{ op: 'voice', select: { ids }, voice }], L(`${ids.length} 句换声音`, `New voice for ${ids.length} lines`)), style: S.primary }, L('用这个', 'Use it')),
        h('button', { type: 'button', disabled: Boolean(busy), onClick: () => onApply([{ op: 'voice', select: { ids }, voice: null }], L(`${ids.length} 句恢复跟角色`, `${ids.length} lines follow their role`)), style: small() }, L('恢复跟角色', 'Follow role')))) : null,
    open === 'role' ? h('div', { style: { display: 'flex', gap: 6, marginTop: 8 } },
      h('input', { value: role, list: 'work-roles', onChange: (e) => setRole(e.target.value), placeholder: NARRATOR, style: { ...S.input, flex: 1, height: 28 } }),
      h('datalist', { id: 'work-roles' }, roles.map((r) => h('option', { key: r, value: r }))),
      h('button', { type: 'button', disabled: Boolean(busy), onClick: () => onApply([{ op: 'role', select: { ids }, role: role || NARRATOR }], L(`${ids.length} 句改成「${role || NARRATOR}」说`, `${ids.length} lines to ${role || NARRATOR}`)), style: S.primary }, L('改', 'Apply'))) : null,
    open === 'delivery' && lines.length === 1 && supportsNotes(lines[0].voice) ? h(DeliveryEdit, {
      key: JSON.stringify([lines[0].id, lines[0].delivery]), line: lines[0], busy, onApply,
    }) : null,
    open === 'text' && lines.length === 1 ? h(TextEdit, { key: lines[0].id + lines[0].text, line: lines[0], workId, clip, busy, onApply }) : null,
    open === 'time' ? h('div', { style: { display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 } },
      timed ? h('span', { style: { fontSize: 11.5, color: T.secondary } }, L('挪动', 'Move')) : null,
      timed ? [-500, -200, 200, 500].map((ms) => h('button', { key: ms, type: 'button', disabled: Boolean(busy), onClick: () => onApply([{ op: 'shift', select: { ids }, ms }], L(`${ids.length} 句${ms > 0 ? '往后' : '往前'}挪 ${Math.abs(ms) / 1000} 秒`, `Move ${ids.length} lines ${ms}ms`)), style: { ...small(), height: 24 } }, `${ms > 0 ? '+' : ''}${ms / 1000}s`)) : null,
      h('span', { style: { fontSize: 11.5, color: T.secondary, marginLeft: 6 } }, L('快慢：', 'Speed:')),
      h('select', { value: '', disabled: Boolean(busy), onChange: (e) => { const v = e.target.value; if (!v) return; onApply([{ op: 'speedLine', select: { ids }, ratio: v === 'auto' ? null : Number(v) }], v === 'auto' ? L(`${ids.length} 句快慢交回自动`, 'Auto speed') : L(`${ids.length} 句调到 ${v} 倍`, `Speed ${v}×`)) }, style: { ...S.input, width: 'auto', height: 24, fontSize: 12 } },
        h('option', { value: '' }, L('选…', 'Pick…')), h('option', { value: 'auto' }, L('自动', 'Auto')), ['0.9', '1', '1.1', '1.2', '1.3', '1.4', '1.5'].map((v) => h('option', { key: v, value: v }, `${v}×`)))) : null)
}

function TextEdit({ line, workId, clip, busy, onApply }) {
  const [text, setText] = useState(line.text)
  const [lock, setLock] = useState(line.startMs != null)
  const [error, setError] = useState('')
  const [heard, setHeard] = useState('')
  const [listening, setListening] = useState(false)
  const previewKey = 'new:' + workId + ':' + line.id
  useEffect(() => () => { if (player.key === previewKey) stopPlayer() }, [previewKey])
  const disabled = Boolean(busy) || !text.trim() || text.trim() === line.text
  const preview = async () => {
    if (line.paid && !confirmUsage(line.voiceName, text.length, true)) return
    clip.stop()
    setError('')
    try {
      setListening(true)
      const r = await play(previewKey, { previewWork: workId, line: line.id, before: line.text, text, confirmed: line.paid })
      if (r) setHeard(text)
    } catch (e) { setError(e.message) } finally { setListening(false) }
  }
  return h('div', { style: { marginTop: 8 } },
    h('textarea', { 'aria-label': L('修改文字', 'Edit text'), value: text, rows: 2, onChange: e => { if (player.key === previewKey) stopPlayer(); setText(e.target.value); setError('') }, style: { ...S.input, height: 'auto', padding: '6px 8px', lineHeight: 1.6 } }),
    h('div', { className: 've-row', style: { flexWrap: 'wrap', marginTop: 6 } },
      line.startMs != null ? h('label', { style: S.muted },
        h('input', { type: 'checkbox', checked: lock, onChange: e => setLock(e.target.checked) }),
        L(`锁定 ${clock(line.startMs)} – ${clock(line.endMs)}`, `Lock ${clock(line.startMs)} – ${clock(line.endMs)}`)) : null,
      line.startMs != null ? h('button', { type: 'button', style: S.button, onClick: () => { stopPlayer(); clip.playRange(Math.max(0, line.startMs - 2000), line.endMs + 2000) } }, L('听原版', 'Before')) : null,
      lock ? h('button', { type: 'button', style: S.button, disabled: disabled || listening, onClick: preview }, L('试听改后', 'After')) : null,
      h('button', { type: 'button', disabled: disabled || (lock && heard !== text), onClick: () => {
        stopPlayer()
        onApply([{ op: 'text', id: line.id, text, before: line.text, lockTiming: lock }], L('修改文字', 'Edit text'))
      }, className: 've-btn ve-primary' }, L('采用修改', 'Apply'))),
    error ? h('div', { role: 'alert', style: { ...S.muted, color: T.danger } }, error) : null)
}

/** 改动单：几个方案；每句前后对比，A 放原来的，B 试听改后的；可以只收几句 */
function Proposal({ id, proposal, lines, clip, onDone, onError, onDismissed }) {
  usePlayer()
  const [variant, setVariant] = useState(0)
  const [skip, setSkip] = useState([]) // 不收的句子
  const [busy, setBusy] = useState(false)
  const [cycling, setCycling] = useState(null) // 正在轮流听：{ line, variant }
  const cycleStop = useRef(false)
  const v = proposal.variants[variant]
  /** 同一句，每个方案轮流放一遍，正在放的方案亮起来 */
  const cycle = async (lineIdToPlay) => {
    if (cycling) { cycleStop.current = true; stopPlayer(); return }
    cycleStop.current = false
    clip.stop()
    for (const x of proposal.variants) {
      const c = x.changes.find((y) => y.id === lineIdToPlay)
      if (!c?.after || cycleStop.current) continue
      setCycling({ line: lineIdToPlay, variant: x.index })
      try {
        if (c.after.paid && !confirmUsage(c.after.voiceName, c.after.text.length, true)) break
        await play(`cycle:${proposal.id}:${x.index}:${lineIdToPlay}`, { code: c.after.voice, text: c.after.text })
        await untilStopped()
      } catch (e) {
        onError(e.message)
        break
      }
    }
    setCycling(null)
  }
  const byId = new Map(lines.map((l) => [l.id, l]))
  const accept = async () => {
    setBusy(true)
    try {
      const only = skip.length && !v.global ? v.changes.map((c) => c.id).filter((x) => !skip.includes(x)) : undefined
      const r = await api('studioAccept', { id, proposal: proposal.id, variant, only }, 900000)
      stopPlayer()
      onDone(r, L(`已收下「${proposal.title}${proposal.variants.length > 1 ? `：${v.label}` : ''}」`, `Accepted "${proposal.title}"`))
    } catch (e) {
      onError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const dismiss = async () => {
    await api('studioDismiss', { id, proposal: proposal.id }).catch(() => {})
    onDismissed()
  }
  const changeRow = (c) => {
    const now = byId.get(c.id)
    const keyB = `ab:${proposal.id}:${variant}:${c.id}`
    const off = skip.includes(c.id)
    const textChanged = c.before && c.after && c.before.text !== c.after.text
    return h('div', { key: c.id, 'data-proposal-change': c.id, style: { padding: '6px 0', borderBottom: `0.5px solid ${T.border}`, opacity: off ? 0.45 : 1 } },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
        !v.global ? h('input', { type: 'checkbox', checked: !off, 'aria-label': L('收这一句', 'Include'), onChange: () => setSkip(off ? skip.filter((x) => x !== c.id) : [...skip, c.id]) }) : null,
        h('span', { style: { fontSize: 11, color: T.tertiary, width: 46 } }, c.id),
        h('span', { style: { fontSize: 12, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
          c.after ? `${c.after.role} · ` : '', c.before?.voiceName !== c.after?.voiceName ? `${c.before?.voiceName ?? '—'} → ${c.after?.voiceName ?? L('删掉', 'deleted')}` : c.after?.voiceName ?? '',
          c.what.includes('emotion') ? ' · ' + (c.before?.emotion || L('自然', 'Natural')) + ' → ' + (c.after?.emotion || L('自然', 'Natural')) : '',
          c.what.includes('speed') && c.before && c.after ? ` · ${L('快慢', 'speed')} ${ratioOf(c.before.speed)} → ${ratioOf(c.after.speed)}` : '',
          c.what.includes('slot') && c.before?.slot && c.after?.slot ? ` · ${L('时间', 'time')} ${slotText(c.before.slot)} → ${slotText(c.after.slot)}` : ''),
        h('button', { type: 'button', title: L('原来的', 'Before'), disabled: now?.startMs === undefined, onClick: () => { stopPlayer(); clip.playRange(Math.max(0, now.startMs - 2000), now.endMs + 2000) }, style: { ...small(), height: 22, padding: '0 7px' } }, 'A'),
        proposal.variants.length > 1 && c.after ? h('button', { type: 'button', 'data-cycle': c.id, title: L('同一句，每个方案轮流听', 'Hear every option for this line'), onClick: () => cycle(c.id), style: { ...small(), height: 22, padding: '0 7px', ...(cycling?.line === c.id ? { borderColor: T.accent, color: T.accent } : {}) } }, cycling?.line === c.id ? L('停', 'Stop') : L('轮流听', 'Compare')) : null,
        c.after ? h('button', { type: 'button', title: L('改后的（试听）', 'After (preview)'), onClick: () => {
          if (player.key !== keyB && c.after.paid && !confirmUsage(c.after.voiceName, c.after.text.length, true)) return
          clip.stop()
          const body = c.after.lockTiming && textChanged && c.before.voice === c.after.voice
            ? { previewWork: id, line: c.id, before: c.before.text, text: c.after.text, confirmed: c.after.paid }
            : { code: c.after.voice, text: c.after.text }
          play(keyB, body).catch(e => onError(e.message))
        }, style: { ...small(), height: 22, padding: '0 7px', ...(player.key === keyB ? { borderColor: T.accent, color: T.accent } : {}) } }, player.key === keyB ? (player.loading ? '…' : '■') : 'B') : null),
      h('div', { style: { fontSize: 12.5, lineHeight: 1.6, marginLeft: v.global ? 0 : 22, color: T.secondary } },
        textChanged ? h('span', null, h('s', null, c.before.text), ' → ', h('span', { style: { color: T.text } }, c.after.text)) : (c.after ?? c.before).text))
  }
  return h('div', { 'data-proposal': proposal.id, style: { border: `1px solid ${T.accent}`, borderRadius: 12, padding: 10 } },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
      h('span', { style: { fontSize: 11, padding: '1px 6px', borderRadius: 8, background: 'rgba(59,130,246,0.14)', color: T.accent } }, proposal.by === 'ai' ? L('AI 的改动单', 'From the AI') : L('改动单', 'Change sheet')),
      h('div', { style: { fontSize: 13.5, fontWeight: 600, flex: 1, minWidth: 0 } }, proposal.title)),
    proposal.note ? h('div', { style: { fontSize: 12, color: T.secondary, marginTop: 4 } }, proposal.note) : null,
    proposal.variants.length > 1 ? h('div', { style: { display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 8 } },
      proposal.variants.map((x) => h('button', { key: x.index, type: 'button', onClick: () => { setVariant(x.index); setSkip([]); if (!cycling) stopPlayer() }, style: { ...small(), ...(variant === x.index ? { background: T.accent, color: '#fff', borderColor: T.accent } : {}), ...(cycling?.variant === x.index ? { boxShadow: '0 0 0 2px rgba(217,130,43,0.8)' } : {}) } }, `${x.index + 1}. ${x.label}${cycling?.variant === x.index ? ' ♪' : ''}`))) : null,
    h('div', { style: { fontSize: 12, color: T.secondary, margin: '8px 0 4px' } },
      L(`改 ${v.changed} 句，重新合成 ${v.resynth} 句，${v.paidChars ? `约 ${v.paidChars} 字收费` : '免费'}`, `${v.changed} lines, ${v.resynth} re-rendered, ${v.paidChars ? `~${v.paidChars} paid characters` : 'free'}`),
      h('span', { style: { color: T.tertiary } }, L(' · A 原来的，B 改后的', ' · A before, B after'))),
    h('div', { style: { maxHeight: 260, overflowY: 'auto' } }, v.changes.slice(0, 60).map(changeRow),
      v.changes.length > 60 || v.more ? h('div', { style: { fontSize: 11.5, color: T.tertiary, padding: '6px 0' } }, L(`还有 ${v.changes.length - 60 + (v.more ?? 0)} 句同样的改动`, `${v.changes.length - 60 + (v.more ?? 0)} more`)) : null),
    h('div', { style: { display: 'flex', gap: 6, marginTop: 8 } },
      h('button', { type: 'button', 'data-proposal-accept': '', disabled: busy, onClick: accept, style: S.primary }, busy ? L('收下中…', 'Applying…') : skip.length ? L(`收下 ${v.changed - skip.length} 句`, `Accept ${v.changed - skip.length}`) : L('收下', 'Accept')),
      h('button', { type: 'button', disabled: busy, onClick: dismiss, style: S.button }, L('不要', 'Dismiss'))))
}

/** 角色和声音：一眼看清谁用什么声音，点「换」直接改（一步历史） */
function CastPanel({ lines, roles, colorOf, busy, onApply }) {
  const [open, setOpen] = useState(null)
  const [voice, setVoice] = useState('')
  const stats = roles.map((r) => {
    const own = lines.filter((l) => l.role === r)
    const voices = [...new Set(own.map((l) => l.voiceName))]
    return { role: r, count: own.length, voices }
  })
  return h('div', { 'data-work-cast': '', style: { border: `0.5px solid ${T.border}`, borderRadius: 12, padding: '8px 10px' } },
    h('div', { style: { ...S.title, marginBottom: 4 } }, L('角色和声音', 'Characters and voices')),
    stats.map((s) => h('div', { key: s.role, style: { padding: '4px 0', borderBottom: `0.5px solid ${T.border}` } },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
        h('span', { style: { fontSize: 12.5, color: colorOf(s.role), fontWeight: 600 } }, s.role),
        h('span', { style: { fontSize: 11, color: T.tertiary } }, L(`${s.count} 句`, `${s.count}`)),
        h('span', { style: { flex: 1, fontSize: 12, color: T.secondary, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, s.voices.join('、')),
        h('button', { type: 'button', onClick: () => { setOpen(open === s.role ? null : s.role); setVoice('') }, style: { ...small(), height: 22 } }, open === s.role ? L('收起', 'Close') : L('换', 'Change'))),
      open === s.role ? h('div', { style: { marginTop: 6 } },
        h(VoicePicker, { value: voice, onChange: setVoice, compact: true }),
        h('button', { type: 'button', disabled: !voice || Boolean(busy), onClick: () => { onApply([{ op: 'cast', role: s.role, voice }], L(`${s.role}换声音`, `New voice for ${s.role}`)); setOpen(null) }, style: { ...S.primary, marginTop: 6 } }, L(`${s.role}都用这个`, `Use for ${s.role}`))) : null)),
    h('div', { style: { fontSize: 11, color: T.tertiary, marginTop: 6 } }, L('单句另换过声音的，换角色声音时不受影响。', 'Lines with their own voice keep it.')))
}

function History({ id, history, onDone, onError }) {
  const [busy, setBusy] = useState('')
  if (!history.length) return null
  const undo = async (h0) => {
    setBusy(h0.id)
    try {
      const r = await api('studioUndo', { id, history: h0.id }, 900000)
      onDone(r, L(`已撤销「${h0.label}」${r.undone.length > 1 ? `和它之后的 ${r.undone.length - 1} 步` : ''}`, `Undid "${h0.label}"`))
    } catch (e) {
      onError(e.message)
    } finally {
      setBusy('')
    }
  }
  return h('div', { 'data-work-history': '', style: { border: `0.5px solid ${T.border}`, borderRadius: 12, padding: '8px 10px' } },
    h('div', { style: { ...S.title, marginBottom: 4 } }, L('历史', 'History')),
    history.slice(0, 12).map((x) => h('div', { key: x.id, style: { display: 'flex', alignItems: 'center', gap: 6, padding: '3px 0', fontSize: 12, opacity: x.undone ? 0.45 : 1 } },
      h('span', { style: { fontSize: 10.5, padding: '0 5px', borderRadius: 6, background: T.layer, color: T.secondary } }, x.by === 'ai' ? 'AI' : L('我', 'Me')),
      h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: x.undone ? 'line-through' : 'none' } }, x.label),
      h('span', { style: { fontSize: 11, color: T.tertiary } }, L(`${x.changed} 处`, `${x.changed}`)),
      !x.undone ? h('button', { type: 'button', disabled: Boolean(busy), onClick: () => undo(x), style: { ...small(), height: 22 } }, busy === x.id ? '…' : L('撤销', 'Undo')) : null)))
}

/** 体检：不花钱、不用 AI 查出来的问题；每条可以选中那些句子，或者交给 AI 修 */
function IssuesPanel({ check, checking, onRecheck, onSelect, onSend, onExport }) {
  const issues = check?.issues ?? []
  const warn = issues.filter((i) => i.level === 'warn').length
  return h('div', { 'data-work-issues': '', style: { border: `0.5px solid ${warn ? 'rgba(217,130,43,0.6)' : T.border}`, borderRadius: 12, padding: '8px 10px' } },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, marginBottom: issues.length ? 4 : 0 } },
      h('div', { style: { ...S.title, marginBottom: 0 } }, L('体检', 'Check')),
      h('span', { style: { fontSize: 12, color: warn ? '#d9822b' : T.ok } }, checking ? L('查着…', 'Checking…') : !check ? '' : issues.length ? L(`${issues.length} 个问题`, `${issues.length} issues`) : L('没发现问题', 'All good')),
      h('div', { style: { flex: 1 } }),
      h('button', { type: 'button', disabled: checking, onClick: onRecheck, style: { ...small(), height: 22 } }, L('重新查', 'Recheck'))),
    issues.map((i) => h('div', { key: i.key, 'data-issue': i.key, style: { padding: '6px 0', borderTop: `0.5px solid ${T.border}` } },
      h('div', { style: { fontSize: 12.5, fontWeight: 600, color: i.level === 'warn' ? '#d9822b' : T.text } }, i.title),
      i.detail ? h('div', { style: { fontSize: 11.5, color: T.secondary, lineHeight: 1.5, marginTop: 2, wordBreak: 'break-all' } }, i.detail) : null,
      h('div', { style: { display: 'flex', gap: 5, marginTop: 5 } },
        i.lines?.length ? h('button', { type: 'button', onClick: () => onSelect(i.lines), style: { ...small(), height: 22 } }, L('选中这些句子', 'Select lines')) : null,
        i.action === 'export' ? h('button', { type: 'button', onClick: onExport, style: { ...small(), height: 22 } }, L('导出', 'Export')) : null,
        i.ask ? h('button', { type: 'button', onClick: () => onSend(i), style: { ...small(), height: 22, color: T.accent, borderColor: T.accent } }, L('让 AI 修', 'Ask the AI to fix')) : null))),
    h('div', { style: { fontSize: 11, color: T.tertiary, marginTop: 4 } }, L('查读音、快慢（漏读多读）、音量、太长的句子、角色撞声音。不花钱。', 'Checks readings, pace, loudness, long lines and shared voices. Free.')))
}

/** 「这里不好」：听的时候标的句子。写几个字说哪里不好（可以不写），攒几个一起交给 AI */
function MarksPanel({ id, marks, lines, clip, onChange, onSend, onError }) {
  if (!marks.length) return null
  const byId = new Map(lines.map((l) => [l.id, l]))
  const save = async (m, note) => {
    if (note === m.note) return
    try {
      onChange((await api('studioMarkUpdate', { id, mark: m.id, note })).marks)
    } catch (e) {
      onError(e.message)
    }
  }
  const remove = async (m) => {
    try {
      onChange((await api('studioMarkUpdate', { id, mark: m.id, remove: true })).marks)
    } catch (e) {
      onError(e.message)
    }
  }
  const sendAll = () => onSend([
    L(`我在 ${marks.length} 句上标了「这里不好」：`, `I marked ${marks.length} lines as not right:`),
    ...marks.map((m) => `${m.line} 「${m.text}」${m.note ? L(` 理由：${m.note}`, ` — ${m.note}`) : L(' （没写理由）', ' (no reason given)')}`),
    L('先用 check 看这些句子的读音、时长。逐句判断问题在哪（读错字、语气、停顿、声音不合适……），交改动单；拿不准的给 2 个方案让我听。', 'Run check first, work out what is wrong with each, and propose a change sheet; give 2 options where unsure.'),
  ].join('\n'), marks.map((m) => byId.get(m.line) ?? { id: m.line, role: '', text: m.text }))
  return h('div', { 'data-work-marks': '', style: { border: '0.5px solid rgba(217,130,43,0.6)', borderRadius: 12, padding: '8px 10px' } },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 } },
      h('div', { style: { ...S.title, marginBottom: 0, color: '#d9822b' } }, L(`⚑ 这里不好（${marks.length}）`, `⚑ Marked (${marks.length})`)),
      h('div', { style: { flex: 1 } }),
      h('button', { type: 'button', 'data-marks-send': '', onClick: sendAll, style: { ...S.primary, height: 24 } }, L('让 AI 处理', 'Ask the AI'))),
    marks.map((m) => {
      const line = byId.get(m.line)
      return h('div', { key: m.id, 'data-mark': m.line, style: { padding: '5px 0', borderTop: `0.5px solid ${T.border}` } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
          h('span', { style: { fontSize: 11, color: T.tertiary, width: 50 } }, m.line),
          h('span', { style: { fontSize: 12.5, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, m.text),
          line?.startMs !== undefined ? h('button', { type: 'button', 'aria-label': L('听这句', 'Play'), onClick: () => { stopPlayer(); clip.playRange(line.startMs, line.endMs) }, style: { ...small(), height: 22, width: 24, padding: 0 } }, '▶') : null,
          h('button', { type: 'button', 'aria-label': L('去掉标记', 'Remove'), onClick: () => remove(m), style: { ...small(), height: 22, width: 24, padding: 0 } }, '×')),
        h('input', { defaultValue: m.note, placeholder: L('哪里不好？（可以不写）比如：语气太平、读错了、停顿太长', 'What is wrong? (optional)'), onBlur: (e) => save(m, e.target.value.trim()), onKeyDown: (e) => { if (e.key === 'Enter') e.target.blur() }, style: { ...S.input, height: 26, fontSize: 12, marginTop: 4 } }))
    }))
}


function DeliveryEdit({ line, busy, onApply }) {
  const [delivery, setDelivery] = useState({ note: line.delivery?.note ?? '', cues: line.delivery?.cues ?? [] })
  const [strength, setStrength] = useState(line.delivery?.strength ?? 'moderate')
  const disabled = busy || (delivery.note.trim() === (line.delivery?.note ?? '') && JSON.stringify(delivery.cues) === JSON.stringify(line.delivery?.cues ?? []) && strength === (line.delivery?.strength ?? 'moderate'))
  return h('div', { className: 've-note' },
    h(Strength, { value: strength, disabled: !!busy, change: setStrength }),
    h(DirectorInput, { id: line.id, text: line.text, delivery, disabled: !!busy, change: patch => setDelivery({ ...delivery, ...patch }) }),
    h('button', { type: 'button', style: S.primary, disabled: !!disabled,
      onClick: () => onApply([{ op: 'delivery', select: { ids: [line.id] }, value: { ...delivery, strength } }], L('修改情绪注释', 'Edit delivery note')),
    }, L('应用到这句', 'Apply to line')))
}
