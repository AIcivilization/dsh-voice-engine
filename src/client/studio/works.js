// 最近作品：合成的音频、配音工程、有声书、转写
import { L, S, T, ago, api, h, useEffect, useState } from '../core.js'
import { play, player, usePlayer } from '../player.js'
import { copyText } from '../settings/common.js'

const KINDS = () => [
  { id: '', label: L('全部', 'All') },
  { id: 'audio', label: L('朗读', 'Audio') },
  { id: 'project', label: L('配音', 'Dubbing') },
  { id: 'book', label: L('有声书', 'Books') },
  { id: 'transcript', label: L('转写', 'Transcripts') },
]
const ICON = { audio: '♪', project: '▤', book: '❏', transcript: '✎' }
const seconds = (ms) => (ms ? (ms >= 60000 ? `${Math.floor(ms / 60000)}:${String(Math.round((ms % 60000) / 1000)).padStart(2, '0')}` : `${(ms / 1000).toFixed(1)}s`) : '')

/** version 变了就重新读（刚生成了新作品）；onOpen(work) 打开工程、有声书、转写 */
export function WorksList({ version, onOpen, initialKind = '' }) {
  usePlayer()
  const [kind, setKind] = useState(initialKind)
  const [works, setWorks] = useState(null)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState('')
  const [copied, setCopied] = useState('')
  useEffect(() => {
    api('studioWorks', { kind }).then((r) => setWorks(r.works)).catch((e) => setError(e.message))
  }, [kind, version])
  const remove = async (w) => {
    if (removing !== w.id) return setRemoving(w.id)
    setRemoving('')
    await api('studioRemoveWork', { id: w.id }).catch(() => {})
    setWorks((old) => old.filter((x) => x.id !== w.id))
    return undefined
  }
  const small = { ...S.button, height: 24, padding: '0 8px', fontSize: 12 }
  const row = (w) => {
    const key = `work:${w.id}`
    const meta = [
      w.voiceName,
      seconds(w.durationMs),
      w.kind === 'project' && w.sentences ? L(`${w.sentences} 句`, `${w.sentences} lines`) : '',
      w.kind === 'book' ? L(`${w.built ?? 0}/${w.chapters} 章`, `${w.built ?? 0}/${w.chapters} ch`) : '',
      w.kind === 'transcript' && w.segments ? L(`${w.segments} 段`, `${w.segments} segments`) : '',
      ago(w.at),
    ].filter(Boolean).join(' · ')
    const playable = w.kind === 'audio' || (w.kind === 'project' && w.file)
    return h('div', { key: w.id, 'data-studio-work': w.kind, style: { display: 'flex', alignItems: 'center', gap: 8, padding: '7px 0', borderBottom: `0.5px solid ${T.border}` } },
      playable
        ? h('button', { type: 'button', onClick: () => play(key, { work: w.id }).catch((e) => setError(e.message)), 'aria-label': L('播放', 'Play'), style: { ...S.button, width: 30, padding: 0 } }, player.key === key ? (player.loading ? '…' : '■') : '▶')
        : h('span', { style: { width: 30, textAlign: 'center', color: T.secondary } }, ICON[w.kind] ?? '·'),
      h('div', { style: { flex: 1, minWidth: 0 } },
        h('div', { style: { fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, w.title),
        h('div', { style: { fontSize: 11.5, color: T.secondary } }, meta)),
      w.kind !== 'audio' && onOpen ? h('button', { type: 'button', onClick: () => onOpen(w), style: small }, L('打开', 'Open')) : null,
      w.file ? h('button', { type: 'button', onClick: async () => { if (await copyText(w.file)) { setCopied(w.id); setTimeout(() => setCopied(''), 1500) } }, title: w.file, style: { ...small, ...(copied === w.id ? { color: T.ok, borderColor: T.ok } : {}) } }, copied === w.id ? L('已复制', 'Copied') : L('复制路径', 'Copy path')) : null,
      h('button', { type: 'button', onClick: () => remove(w), title: L('只删这条记录，文件还在', 'Removes the record only; the file stays'), style: { ...small, ...(removing === w.id ? { color: T.danger, borderColor: T.danger } : {}) } }, removing === w.id ? L('确认', 'Confirm') : '×'))
  }
  return h('div', { 'data-studio-works': '' },
    h('div', { style: { display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 } },
      KINDS().map((k) => h('button', { key: k.id, type: 'button', onClick: () => setKind(k.id), style: { ...small, ...(kind === k.id ? { borderColor: T.accent, color: T.accent } : {}) } }, k.label))),
    error ? h('div', { style: { ...S.muted, color: T.danger } }, error) : null,
    !works ? h('div', { style: S.muted }, L('读取中…', 'Loading…'))
      : !works.length ? h('div', { style: { ...S.muted, padding: '12px 0' } }, kind === 'transcript'
        ? L('还没有转写。选一个音频或视频文件转写，或者在下面的输入框里让 AI 转写。', 'No transcripts yet. Pick an audio or video file, or ask the AI below.')
        : L('还没有作品。把文案放进上面的框，或者在下面的输入框里让 AI 配音、做有声书。', 'Nothing yet. Put a script in the box above, or ask the AI below to dub or make an audiobook.'))
        : works.map(row))
}
