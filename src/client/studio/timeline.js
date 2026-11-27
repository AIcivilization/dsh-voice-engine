// 精修时间轴：每个角色一条人声轨，下面是素材轨（音乐、音效、录音）。
// 拖片段挪位置，拖两头裁剪；按字幕时间排的作品句子也能拖。改完走同一套操作（一步历史，能撤销），免费的马上重新混音。
import { L, S, T, api, h, useEffect, useRef, useState } from '../core.js'
import { stopPlayer } from '../player.js'
import { clock } from './audio.js'
import { small, uploadFile } from './common.js'

const LABEL_W = 96
const ROW_H = 30
const SNAP_MS = 50
const KIND_LABEL = () => ({ music: L('音乐', 'Music'), sfx: L('音效', 'Sound effect'), recording: L('录音', 'Recording') })
const KIND_COLOR = { music: '#0e9f9f', sfx: '#bf8700', recording: '#a371f7' }

const snap = (ms) => Math.round(ms / SNAP_MS) * SNAP_MS

export function Timeline({ id, script, lines, roles, colorOf, clip, selected, onSelect, busy, onApply, onError, onNotice }) {
  const tracks = script.tracks ?? []
  const materials = new Map((script.materials ?? []).map((m) => [m.id, m]))
  const lenOf = (c) => (c.outMs ?? materials.get(c.material)?.durationMs ?? 0) - (c.inMs ?? 0)
  const ends = [script.totalMs ?? 0, ...lines.map((l) => l.endMs ?? 0), ...tracks.flatMap((t) => t.clips.map((c) => c.startMs + lenOf(c)))]
  const totalMs = Math.max(4000, ...ends)
  const boxRef = useRef(null)
  const [pps, setPps] = useState(null) // 每秒多少像素
  const [drag, setDrag] = useState(null)
  const [pickedClip, setPickedClip] = useState(null)
  const [kind, setKind] = useState('music')
  const [uploading, setUploading] = useState(false)

  // 第一次：整条正好铺满
  useEffect(() => {
    if (pps || !boxRef.current) return
    const width = boxRef.current.clientWidth - LABEL_W - 24
    setPps(Math.max(20, Math.min(240, Math.round((width / totalMs) * 1000))))
  })
  const scale = pps ?? 60
  const x = (ms) => (ms / 1000) * scale
  const contentW = x(totalMs) + 60

  // —— 拖动 ——
  useEffect(() => {
    if (!drag) return undefined
    const move = (e) => setDrag((d) => (d ? { ...d, dx: e.clientX - d.startX } : d))
    const up = (e) => {
      const d = drag
      setDrag(null)
      const delta = snap(((e.clientX - d.startX) / scale) * 1000)
      if (Math.abs(e.clientX - d.startX) < 4) return d.onClick?.()
      if (!delta) return undefined
      return d.commit(delta)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up, { once: true })
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
  }, [drag?.key])
  const startDrag = (e, key, commit, onClick) => {
    e.preventDefault()
    e.stopPropagation()
    setDrag({ key, startX: e.clientX, dx: 0, commit, onClick })
  }
  const dxOf = (key, part = 'move') => (drag?.key === `${key}:${part}` ? drag.dx : 0)

  // —— 导入素材：放在播放头的位置 ——
  const importFile = async (file) => {
    if (!file) return
    setUploading(true)
    try {
      const path = await uploadFile(file)
      const r = await api('studioMaterialAdd', { id, file: path, kind, startMs: snap(clip.positionMs || 0), ...(script.chapter ? { chapter: script.chapter } : {}) }, 600000)
      onNotice?.(r, L(`加入了「${file.name}」`, `Added "${file.name}"`))
    } catch (e) {
      onError(e.message)
    } finally {
      setUploading(false)
    }
  }
  const chapterArg = script.chapter ? { chapter: script.chapter } : {}
  const op = (o, label) => onApply([{ ...o, ...chapterArg }], label)

  // —— 刻度 ——
  const step = scale >= 80 ? 1000 : scale >= 30 ? 5000 : 10000
  const ticks = []
  for (let t = 0; t <= totalMs; t += step) ticks.push(t)
  const ruler = h('div', { onClick: (e) => { const box = e.currentTarget.getBoundingClientRect(); stopPlayer(); clip.playRange(Math.max(0, ((e.clientX - box.left) / scale) * 1000)) }, style: { position: 'relative', height: 20, cursor: 'pointer', borderBottom: `0.5px solid ${T.border}` } },
    ticks.map((t) => h('div', { key: t, style: { position: 'absolute', left: x(t), top: 0, bottom: 0, borderLeft: `0.5px solid ${T.border}`, paddingLeft: 3, fontSize: 10.5, color: T.tertiary } }, clock(t))))

  // —— 一行 ——
  const row = (key, label, content, header) => h('div', { key, style: { display: 'flex', height: ROW_H, borderBottom: `0.5px solid ${T.border}` } },
    h('div', { style: { width: LABEL_W, flexShrink: 0, position: 'sticky', left: 0, zIndex: 2, background: 'var(--dsw-alias-bg-layer-0, var(--background, #fff))', borderRight: `0.5px solid ${T.border}`, display: 'flex', alignItems: 'center', gap: 4, padding: '0 6px', fontSize: 12, overflow: 'hidden' } }, label, header ?? null),
    h('div', { style: { position: 'relative', width: contentW, flexShrink: 0 } }, content))

  const block = ({ key, left, width, color, label, title, on, draggable, onMove, onTrimL, onTrimR, onClick }) => {
    const dx = dxOf(key)
    const dl = dxOf(key, 'l')
    const dr = dxOf(key, 'r')
    return h('div', { key, title, 'data-tl-block': key,
      onPointerDown: draggable ? (e) => startDrag(e, `${key}:move`, onMove, onClick) : undefined,
      onClick: draggable ? undefined : onClick,
      style: { position: 'absolute', top: 3, height: ROW_H - 6, left: left + dx + dl, width: Math.max(4, width - dl + dr), borderRadius: 4, background: color, opacity: on ? 1 : 0.78, outline: on ? `2px solid ${T.text}` : 'none', outlineOffset: -1, color: '#fff', fontSize: 11, lineHeight: `${ROW_H - 6}px`, padding: '0 5px', boxSizing: 'border-box', overflow: 'hidden', whiteSpace: 'nowrap', cursor: draggable ? 'grab' : 'pointer', userSelect: 'none', touchAction: 'none' } },
    onTrimL ? h('div', { onPointerDown: (e) => startDrag(e, `${key}:l`, onTrimL), style: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 6, cursor: 'ew-resize', background: 'rgba(255,255,255,0.35)' } }) : null,
    label,
    onTrimR ? h('div', { onPointerDown: (e) => startDrag(e, `${key}:r`, onTrimR), style: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 6, cursor: 'ew-resize', background: 'rgba(255,255,255,0.35)' } }) : null)
  }

  // 人声：每个角色一行
  const sel = new Set(selected)
  const voiceRows = roles.map((role) => row(`v:${role}`, h('span', { style: { color: colorOf(role), fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' } }, role), lines.filter((l) => l.role === role && l.startMs !== undefined).map((l) => block({
    key: `line:${l.id}`,
    left: x(l.startMs),
    width: x(l.endMs - l.startMs),
    color: l.overflowMs > 120 ? '#e5534b' : colorOf(role) === T.secondary ? '#8b8f96' : colorOf(role),
    label: l.text,
    title: `${l.id} ${l.text}${script.timed ? L('（拖动改时间）', ' (drag to move)') : ''}`,
    on: sel.has(l.id),
    draggable: script.timed && Boolean(l.slot),
    onMove: (d) => op({ op: 'slot', id: l.id, startMs: Math.max(0, l.slot.startMs + d), endMs: Math.max(0, l.slot.startMs + d) + (l.slot.endMs - l.slot.startMs) }, L(`${l.id} 挪到 ${clock(l.slot.startMs + d)}`, `Move ${l.id}`)),
    onClick: () => { onSelect([l.id]); stopPlayer(); clip.playRange(l.startMs, l.endMs) },
  }))))

  // 素材轨
  const trackRows = tracks.map((t) => row(`t:${t.id}`,
    h('span', { title: t.name, style: { color: KIND_COLOR[t.kind] ?? T.text, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, opacity: t.muted ? 0.5 : 1 } }, t.name),
    t.clips.map((c) => {
      const m = materials.get(c.material)
      const len = lenOf(c)
      const key = `clip:${c.id}`
      return block({
        key,
        left: x(c.startMs),
        width: x(len),
        color: t.muted || c.muted ? '#8b8f96' : KIND_COLOR[t.kind] ?? '#0e9f9f',
        label: `${m?.name ?? '?'}${c.gainDb ? ` ${c.gainDb > 0 ? '+' : ''}${c.gainDb}dB` : ''}`,
        title: L(`${m?.name}：拖动挪位置，拖两头裁剪`, `${m?.name}: drag to move, drag edges to trim`),
        on: pickedClip === c.id,
        draggable: true,
        onClick: () => setPickedClip(pickedClip === c.id ? null : c.id),
        onMove: (d) => op({ op: 'clipSet', clip: c.id, startMs: Math.max(0, c.startMs + d) }, L(`挪「${m?.name}」`, `Move "${m?.name}"`)),
        onTrimL: (d) => {
          const inMs = Math.max(0, Math.min((c.outMs ?? m.durationMs) - 100, (c.inMs ?? 0) + d))
          const moved = inMs - (c.inMs ?? 0)
          return op({ op: 'clipSet', clip: c.id, inMs, startMs: Math.max(0, c.startMs + moved) }, L(`裁「${m?.name}」开头`, 'Trim start'))
        },
        onTrimR: (d) => op({ op: 'clipSet', clip: c.id, outMs: Math.min(m.durationMs, Math.max((c.inMs ?? 0) + 100, (c.outMs ?? m.durationMs) + d)) }, L(`裁「${m?.name}」结尾`, 'Trim end')),
      })
    })))

  const playhead = h('div', { style: { position: 'absolute', top: 0, bottom: 0, left: LABEL_W + x(clip.positionMs || 0), width: 1.5, background: '#e5534b', pointerEvents: 'none', zIndex: 3 } })

  // 选中的素材片段 / 轨
  const picked = pickedClip ? tracks.flatMap((t) => t.clips.map((c) => ({ t, c }))).find((p) => p.c.id === pickedClip) : null
  const inspector = picked ? h(ClipInspector, { key: picked.c.id, track: picked.t, clip: picked.c, material: materials.get(picked.c.material), busy, position: clip.positionMs, op, onClose: () => setPickedClip(null) }) : null

  return h('div', { 'data-work-timeline': '', ref: boxRef, style: { border: `0.5px solid ${T.border}`, borderRadius: 10, marginBottom: 10 } },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: `0.5px solid ${T.border}`, flexWrap: 'wrap' } },
      h('span', { style: { ...S.title, marginBottom: 0 } }, L('时间轴', 'Timeline')),
      h('label', { style: { display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: T.secondary } }, L('缩放', 'Zoom'),
        h('input', { type: 'range', min: 15, max: 300, step: 5, value: scale, onChange: (e) => setPps(Number(e.target.value)), style: { width: 110 } })),
      !script.timed ? h('button', { type: 'button', disabled: Boolean(busy) || !script.totalMs, title: L('把现在每句的位置钉住，之后可以拖句子、挪时间', 'Pin every line where it is so lines can be dragged'), onClick: () => op({ op: 'pinAll' }, L('钉住时间', 'Pin timing')), style: small() }, L('钉住时间，句子也能拖', 'Pin timing to drag lines')) : null,
      h('div', { style: { flex: 1 } }),
      h('label', { style: { fontSize: 11.5, color: T.secondary, display: 'flex', alignItems: 'center', gap: 4 } }, L('人声', 'Voice'),
        h('select', { value: String(script.voiceGainDb ?? 0), disabled: Boolean(busy), onChange: (e) => op({ op: 'voiceGain', gainDb: Number(e.target.value) }, L(`人声 ${e.target.value}dB`, `Voice ${e.target.value}dB`)), style: { ...S.input, width: 'auto', height: 24, fontSize: 12 } },
          [-12, -9, -6, -3, 0, 3, 6].map((v) => h('option', { key: v, value: String(v) }, `${v > 0 ? '+' : ''}${v} dB`)))),
      h('select', { 'aria-label': L('素材类型', 'Material kind'), value: kind, onChange: (e) => setKind(e.target.value), style: { ...S.input, width: 'auto', height: 24, fontSize: 12 } },
        Object.entries(KIND_LABEL()).map(([k, v]) => h('option', { key: k, value: k }, v))),
      h('label', { 'data-tl-import': '', style: { ...small(), display: 'inline-flex', alignItems: 'center', ...(uploading || busy ? { opacity: 0.5, pointerEvents: 'none' } : {}) } }, uploading ? L('导入中…', 'Importing…') : L('+ 导入音频（放在播放头）', '+ Import audio at playhead'),
        h('input', { type: 'file', accept: 'audio/*', style: { display: 'none' }, onChange: (e) => { importFile(e.target.files?.[0]); e.target.value = '' } }))),
    h('div', { style: { overflowX: 'auto', position: 'relative' } },
      h('div', { style: { position: 'relative', width: LABEL_W + contentW } },
        h('div', { style: { display: 'flex' } }, h('div', { style: { width: LABEL_W, flexShrink: 0, position: 'sticky', left: 0, zIndex: 2, background: 'var(--dsw-alias-bg-layer-0, var(--background, #fff))', borderBottom: `0.5px solid ${T.border}`, borderRight: `0.5px solid ${T.border}` } }), h('div', { style: { width: contentW } }, ruler)),
        voiceRows,
        trackRows,
        playhead)),
    tracks.length ? h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', padding: '6px 10px', borderTop: `0.5px solid ${T.border}` } },
      tracks.map((t) => h(TrackControls, { key: t.id, track: t, busy, op }))) : h('div', { style: { fontSize: 11.5, color: T.tertiary, padding: '6px 10px' } }, L('还没有素材轨：选类型，点「导入音频」，会放在播放头的位置。音乐默认在人声说话时自动压低。', 'No material tracks yet: pick a kind and import audio; it lands at the playhead. Music ducks under the voice by default.')),
    inspector)
}

/** 一条素材轨：音量、静音、人声时压低、删掉 */
function TrackControls({ track, busy, op }) {
  return h('div', { 'data-tl-track': track.id, style: { display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, padding: '3px 8px', borderRadius: 8, background: T.layer } },
    h('span', { style: { color: KIND_COLOR[track.kind], fontWeight: 600 } }, track.name),
    h('select', { value: String(track.gainDb ?? 0), disabled: Boolean(busy), onChange: (e) => op({ op: 'trackSet', track: track.id, gainDb: Number(e.target.value) }, L(`${track.name} ${e.target.value}dB`, `${track.name} ${e.target.value}dB`)), style: { ...S.input, width: 'auto', height: 22, fontSize: 11.5 } },
      [-24, -18, -12, -9, -6, -3, 0, 3, 6].map((v) => h('option', { key: v, value: String(v) }, `${v > 0 ? '+' : ''}${v} dB`))),
    h('label', { style: { display: 'flex', alignItems: 'center', gap: 2 } }, h('input', { type: 'checkbox', checked: Boolean(track.duck), disabled: Boolean(busy), onChange: (e) => op({ op: 'trackSet', track: track.id, duck: e.target.checked }, e.target.checked ? L(`${track.name}人声时压低`, 'Duck under voice') : L(`${track.name}不再压低`, 'No ducking')) }), L('人声时压低', 'Duck')),
    h('label', { style: { display: 'flex', alignItems: 'center', gap: 2 } }, h('input', { type: 'checkbox', checked: Boolean(track.muted), disabled: Boolean(busy), onChange: (e) => op({ op: 'trackSet', track: track.id, muted: e.target.checked }, e.target.checked ? L(`${track.name}静音`, 'Mute') : L(`${track.name}取消静音`, 'Unmute')) }), L('静音', 'Mute')),
    h('button', { type: 'button', disabled: Boolean(busy), 'aria-label': L('删掉这条轨', 'Delete track'), onClick: () => op({ op: 'trackDelete', track: track.id }, L(`删掉${track.name}`, `Delete ${track.name}`)), style: { ...small(), height: 20, padding: '0 6px' } }, '×'))
}

/** 选中的一段素材：音量、淡入淡出、静音、复制到播放头、删掉 */
function ClipInspector({ track, clip, material, busy, position, op, onClose }) {
  const [gain, setGain] = useState(clip.gainDb ?? 0)
  const [fadeIn, setFadeIn] = useState((clip.fadeInMs ?? 0) / 1000)
  const [fadeOut, setFadeOut] = useState((clip.fadeOutMs ?? 0) / 1000)
  const name = material?.name ?? '?'
  const len = ((clip.outMs ?? material?.durationMs ?? 0) - (clip.inMs ?? 0)) / 1000
  const num = { ...S.input, width: 60, height: 24, fontSize: 12 }
  return h('div', { 'data-tl-inspector': clip.id, style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 10px', borderTop: `0.5px solid ${T.border}`, fontSize: 12 } },
    h('span', { style: { fontWeight: 600 } }, name),
    h('span', { style: { color: T.tertiary } }, `${track.name} · ${clock(clip.startMs)} · ${len.toFixed(1)}s`),
    h('label', { style: { display: 'flex', alignItems: 'center', gap: 4 } }, L('音量', 'Gain'),
      h('input', { type: 'range', min: -40, max: 12, step: 1, value: gain, onChange: (e) => setGain(Number(e.target.value)), onPointerUp: () => gain !== (clip.gainDb ?? 0) && op({ op: 'clipSet', clip: clip.id, gainDb: gain }, L(`「${name}」${gain}dB`, `Gain ${gain}dB`)), style: { width: 100 } }),
      h('span', { style: { width: 44 } }, `${gain > 0 ? '+' : ''}${gain} dB`)),
    h('label', { style: { display: 'flex', alignItems: 'center', gap: 4 } }, L('淡入', 'Fade in'),
      h('input', { type: 'number', min: 0, max: 20, step: 0.5, value: fadeIn, onChange: (e) => setFadeIn(Number(e.target.value)), onBlur: () => Math.round(fadeIn * 1000) !== (clip.fadeInMs ?? 0) && op({ op: 'clipSet', clip: clip.id, fadeInMs: Math.round(fadeIn * 1000) }, L(`「${name}」淡入 ${fadeIn} 秒`, `Fade in ${fadeIn}s`)), style: num }), L('秒', 's')),
    h('label', { style: { display: 'flex', alignItems: 'center', gap: 4 } }, L('淡出', 'Fade out'),
      h('input', { type: 'number', min: 0, max: 20, step: 0.5, value: fadeOut, onChange: (e) => setFadeOut(Number(e.target.value)), onBlur: () => Math.round(fadeOut * 1000) !== (clip.fadeOutMs ?? 0) && op({ op: 'clipSet', clip: clip.id, fadeOutMs: Math.round(fadeOut * 1000) }, L(`「${name}」淡出 ${fadeOut} 秒`, `Fade out ${fadeOut}s`)), style: num }), L('秒', 's')),
    h('button', { type: 'button', disabled: Boolean(busy), onClick: () => op({ op: 'clipSet', clip: clip.id, muted: !clip.muted }, clip.muted ? L(`「${name}」取消静音`, 'Unmute') : L(`「${name}」静音`, 'Mute')), style: small() }, clip.muted ? L('取消静音', 'Unmute') : L('静音', 'Mute')),
    h('button', { type: 'button', disabled: Boolean(busy), title: L('同一段素材在播放头再放一份', 'Another copy at the playhead'), onClick: () => op({ op: 'clipAdd', material: clip.material, track: track.id, startMs: snap(position || 0), inMs: clip.inMs, outMs: clip.outMs, gainDb: clip.gainDb, fadeInMs: clip.fadeInMs, fadeOutMs: clip.fadeOutMs }, L(`在 ${clock(position || 0)} 再放一段「${name}」`, 'Duplicate at playhead')), style: small() }, L('复制到播放头', 'Copy to playhead')),
    h('button', { type: 'button', disabled: Boolean(busy), onClick: () => { op({ op: 'clipDelete', clip: clip.id }, L(`删掉「${name}」`, `Delete "${name}"`)); onClose() }, style: { ...small(), color: T.danger } }, L('删掉', 'Delete')),
    h('div', { style: { flex: 1 } }),
    h('button', { type: 'button', onClick: onClose, style: small() }, '×'))
}
