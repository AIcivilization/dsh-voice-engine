// 导出使用登记过的作品编号，原稿、当前成品和历史版本彼此独立。
import { AUDIO_API, L, S, T, h, post, useState } from '../core.js'
import { play } from '../player.js'
import { copyText } from '../settings/common.js'
import { button } from './ui.js'

export async function download(id, file, name) {
  const response = await post(AUDIO_API, { work: id, file }, 180000)
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? L('无法下载文件', 'Download failed'))
  const url = URL.createObjectURL(await response.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

export function Outputs({ work, script, clip, onError, onNotice, onShare, save = false }) {
  const [busy, setBusy] = useState(false)
  const title = work.kind === 'book' ? work.title + '-' + script.chapter : work.title
  const saveAs = async (file, name) => {
    setBusy(true)
    try { await download(work.id, file, name) }
    catch (e) { onError(e.message) }
    finally { setBusy(false) }
  }
  const pick = (key, path, label, name = title) => path ? button(
    () => saveAs(work.kind === 'book' ? path : key, name + '.' + path.split('.').pop()),
    label, save ? 've-primary' : 've-outline', { disabled: busy }) : null
  if (save) return pick('audio', script.audio, busy ? L('保存中…', 'Saving…') :
    work.kind === 'book' ? L('保存本章', 'Save chapter') : L('保存成品', 'Save audio'))
  return h('details', { style: { fontSize: 13, padding: '10px 0' } },
    h('summary', { style: { cursor: 'pointer', color: T.secondary } }, L('原稿、字幕和历史成品', 'Source, subtitles and previous versions')),
    h('div', { className: 've-row', style: { marginTop: 10, flexWrap: 'wrap' } },
      work.source ? button(() => saveAs('source', work.title + '-source.' + work.source.split('.').pop()), L('原稿', 'Source'), 've-outline') : null,
      ...['srt','vtt','ass'].map(k => pick(k, script.files?.[k], k.toUpperCase())),
      button(onShare, L('添加到对话', 'Add to chat'), 've-outline'),
      button(async () => { if (await copyText(work.dir)) onNotice(L('已复制目录', 'Folder copied')); else onNotice(work.dir) },
        L('复制作品目录', 'Copy folder'), 've-outline')),
    h('p', { style: { ...S.muted, overflowWrap: 'anywhere' } }, work.dir),
    [...(script.versions ?? [])].reverse().map(v => {
      const prefix = 'version-' + v.number + '-'
      const audio = work.kind === 'book' ? v.files.audio : prefix + 'audio'
      return h('div', { className: 've-row', key: v.number, style: { flexWrap: 'wrap', marginTop: 6 } },
        h('span', { style: S.muted }, 'v' + v.number, ' · ', new Date(v.at).toLocaleString()),
        button(() => { clip.stop(); play(work.id + ':' + audio, { work: work.id, file: audio }).catch(e => onError(e.message)) }, L('试听', 'Listen'), 've-lite'),
        ...Object.entries(v.files).map(([k, path]) => pick(prefix + k, path, k === 'audio' ? L('保存', 'Save') : k.toUpperCase(), title + '-v' + v.number)))
    }))
}

export function JobStatus({ job, onControl }) {
  if (!job || ['done', 'cancelled'].includes(job.state)) return null
  const active = ['running', 'queued'].includes(job.state)
  const eta = Math.ceil(job.etaMs / 60000)
  const time = eta > 0 ? L(`约剩 ${eta} 分钟`, `~${eta} min left`) : L('正在估算', 'Estimating')
  return h('div', { className: 've-row', role: 'status', style: { margin: '12px 0', flexWrap: 'wrap' } },
    h('span', { style: S.muted }, active ? [job.state === 'queued' ? L('排队中', 'Queued') : L('制作中', 'Rendering'),
      job.done + ' / ' + job.total, time].join(' · ') : job.error || L('已暂停', 'Paused')),
    h('progress', { value: job.percent, max: 100, style: { flex: 1, minWidth: 64, accentColor: T.accent } }),
    button(() => onControl(active ? 'pause' : 'resume'), active ? L('暂停', 'Pause') : L('继续', 'Resume'), 've-outline'),
    button(() => onControl('cancel'), L('取消', 'Cancel'), 've-lite'))
}
