import { L, ago, api, h, useEffect, useState } from '../core.js'
import { confirmUsage } from '../confirm.js'
import { controlTask } from './composition.js'
import { play, player, stopPlayer, usePlayer } from '../player.js'
import { copyText } from '../settings/common.js'
import { download } from './outputs.js'
import { button, icon, tile } from './ui.js'

const kinds = () => [
  ['', L('全部', 'All')], ['project', L('配音', 'Dubbing')], ['transcript', L('转写', 'Transcripts')],
  ['book', L('有声书', 'Books')], ['audio', L('朗读', 'Audio')],
]
const glyph = { audio: 'audio', book: 'book', project: 'voice', transcript: 'mic' }
const running = (job) => ['running', 'queued'].includes(job?.state)
const clock = (ms) => {
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function progress(job) {
  if (job.state === 'failed') return job.error || L('制作失败，打开重试', 'Failed. Open to retry.')
  if (job.state === 'done') return L('已完成', 'Complete')
  if (job.state === 'cancelled') return L('已取消', 'Cancelled')
  if (job.state === 'queued') return L('等待制作', 'Queued')
  const eta = Math.ceil(job.etaMs / 60000)
  const time = eta > 90 ? L(`约剩 ${Math.round(eta / 6) / 10} 小时`, `about ${Math.round(eta / 6) / 10} h left`)
    : eta ? L(`约剩 ${eta} 分钟`, `about ${eta} min left`) : ''
  return [job.state === 'paused' ? L('已暂停', 'Paused') : L('制作中', 'In progress'),
    job.total ? L(`${job.done} / ${job.total} 份`, `${job.done} / ${job.total} parts`) : '',
    job.state === 'paused' ? '' : time].filter(Boolean).join(' · ')
}

export function WorksList({ version, onOpen, initialKind = '', recent = false, session, go }) {
  usePlayer()
  const [kind, setKind] = useState(recent ? '' : session?.read().kind ?? initialKind)
  const [offset, setOffset] = useState(recent ? 0 : session?.read().offset ?? 0)
  const [page, setPage] = useState(null)
  const [jobs, setJobs] = useState([])
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState('')
  const [copied, setCopied] = useState('')
  const [revision, refresh] = useState(0)
  const [pending, setPending] = useState('')
  const limit = recent ? 2 : 25
  const navigate = (filter, start) => {
    setExpanded('')
    setPage(null)
    setKind(filter)
    setOffset(start)
    if (!recent) session?.update({ kind: filter, offset: start })
  }
  useEffect(() => {
    let active = true
    let timer
    const load = async () => {
      let delay = 15000
      try {
        const [data, status] = await Promise.all([
          api('studioWorks', { kind, limit, offset }),
          api('studioJobs').catch((e) => ({ error: e.message })),
        ])
        if (!active) return
        if (!data.works.length && offset) return navigate(kind, Math.max(0, offset - limit))
        setLoadError(status.error || '')
        setPage(data)
        if (status.error) setJobs([])
        if (status?.jobs) {
          setJobs(status.jobs)
          if (status.jobs.some(running)) delay = 2500
        }
      } catch (e) {
        if (active) setLoadError(e.message)
      }
      if (active) timer = setTimeout(load, delay)
    }
    load()
    return () => { active = false; clearTimeout(timer) }
  }, [version, revision, kind, offset, limit])

  const remove = async (w) => {
    if (!window.confirm(L(`从作品列表移除「${w.title}」？文件仍会保留。`, `Remove “${w.title}” from the list? Files will remain on disk.`))) return
    try {
      setPending(w.id)
      await api('studioRemoveWork', { id: w.id })
      if (session?.read().unfinished?.id === w.id) session.update({ unfinished: null, error: '', notice: '' })
      if (player.key === `work:${w.id}`) stopPlayer()
      setError('')
      setExpanded('')
      refresh((n) => n + 1)
    } catch (e) {
      setError(e.message)
    } finally { setPending('') }
  }
  const control = async (job, op) => {
    if (op === 'cancel' && !window.confirm(L('取消制作？已完成的文件将保留。', 'Cancel this task and keep finished files?'))) return
    try {
      setPending(job.workId)
      const next = await controlTask(job, op,
        (request) => api('studioJobControl', request, 180000),
        (chars) => confirmUsage(job.title || L('继续制作', 'Resume production'), chars))
      if (next === null) return
      if (next?.id !== job.id) throw new Error(L('任务状态已变化，请刷新后再试。', 'Task status changed. Refresh and try again.'))
      setJobs(prev => prev.map(j => j.id === job.id ? next : j))
      setError('')
      refresh(n => n + 1)
    } catch (e) { setError(e.message) } finally { setPending('') }
  }
  const row = (work) => {
    // 任务按最新在前返回。一个作品可以做多次，只显示最后一次。
    const job = jobs.find((item) => item.workId === work.id)
    const disabled = Boolean(pending || loadError)
    const key = `work:${work.id}`
    const playing = player.key === key
    const audio = work.kind === 'audio'
    const meta = [
      kinds().find(([id]) => id === work.kind)?.[1],
      job ? progress(job) : loadError && ['project', 'book'].includes(work.kind) ? L('状态未知', 'Status unknown') : audio ? L('仅有音频，可先转写', 'Audio only. Transcription available.')
        : work.kind === 'book' ? L(`${work.built ?? 0} / ${work.chapters} 章`, `${work.built ?? 0} / ${work.chapters} chapters`)
          : work.kind === 'project' && !work.file ? L('草稿', 'Draft') : L('已完成', 'Complete'),
      !running(job) && work.durationMs ? clock(work.durationMs) : '',
      ago(work.at),
    ].filter(Boolean).join(' · ')
    const listen = () => play(key, { work: work.id }).catch((e) => setError(e.message))
    const open = () => audio ? listen() : onOpen?.(work)
    return h('div', { className: 've-entry', key: work.id, 'data-studio-work': work.kind },
      h('div', { className: 've-grow' },
        h('div', { className: 've-row ve-tight' },
          button(open, [
            tile(audio ? playing ? 'stop' : 'play' : glyph[work.kind]),
            h('span', { className: 've-grow' },
              h('strong', { className: 've-clip', title: work.title }, work.title),
              h('span', { className: 've-dim' }, meta)),
            running(job) ? h('span', { className: 've-dim' }, `${job.percent}%`) : null,
            audio ? null : icon('arrow'),
          ], 've-item ve-grow'),
          recent ? null : button(() => setExpanded(expanded === work.id ? '' : work.id), '•••', 've-lite',
            { 'aria-expanded': expanded === work.id, 'aria-label': L(`更多操作 · ${work.title}`, `More actions for ${work.title}`) })),
        !recent && expanded === work.id ? h('div', { className: 've-row ve-tight', style: { paddingBottom: 10, flexWrap: 'wrap' } },
          running(job) ? button(() => control(job, 'pause'), L('暂停', 'Pause'), 've-outline', { disabled }) : null,
          ['paused','failed'].includes(job?.state) ? button(() => control(job, 'resume'), L('继续制作', 'Resume'), 've-outline', { disabled }) : null,
          running(job) || ['paused','failed'].includes(job?.state) ? button(() => control(job, 'cancel'), L('取消任务', 'Cancel task'), 've-lite', { disabled }) : null,
          audio && work.file ? button(() => download(work.id, 'audio', work.file.split(/[\\/]/).at(-1)).catch(e => setError(e.message)), L('保存成品', 'Save audio'), 've-outline') : null,
          work.file && (audio || work.kind === 'project') ? button(listen, [icon(playing ? 'stop' : 'play'), playing ? L('停止', 'Stop') : L('播放', 'Play')], 've-outline') : null,
          audio && work.file && go ? button(() => { session.update({ file: work.file }); go('listen') }, L('转写音频', 'Transcribe audio'), 've-outline') : null,
          work.file ? button(async () => {
            if (await copyText(work.file)) { setCopied(work.id); setTimeout(() => setCopied(''), 1500) }
            else setError(L('未能复制文件路径。', 'Could not copy the path.'))
          }, copied === work.id ? L('已复制', 'Copied') : L('复制路径', 'Copy path'), 've-lite', { title: work.file }) : null,
          button(() => remove(work), L('移除记录', 'Remove entry'), 've-lite ve-edge', { disabled: disabled || running(job) || job?.state === 'paused' })) : null))
  }
  // 最近作品中已经出现的任务不重复展示。其他正在制作的任务只占一行。
  const active = recent && jobs.find((job) => running(job) && !page?.works.some((w) => w.id === job.workId))
  const total = page?.total || 0
  return h('div', { className: recent ? 've-gap' : '', 'data-studio-works': '' },
    h('div', { className: 've-row' },
      h('strong', { className: recent ? '' : 've-title' }, recent ? L('最近作品', 'Recent works') : L('我的作品', 'My works')),
      recent ? button(() => { session.update({ kind: '', offset: 0 }); go('works') }, [L('查看全部', 'View all'), icon('arrow')], 've-lite ve-edge') : null),
    recent ? null : h('div', { className: 've-row ve-tight ve-gap' },
      kinds().map(([id, name]) => button(() => { if (kind !== id) navigate(id, 0) }, name, 've-filter', { key: id, 'aria-pressed': kind === id }))),
    error || loadError ? h('div', { role: 'alert', className: 've-note ve-warn' }, error || loadError,
      button(() => { setError(''); refresh((n) => n + 1) }, L('刷新', 'Refresh'), 've-lite')) : null,
    active ? button(() => onOpen({ id: active.workId, kind: active.kind }), [icon('voice'), active.title, progress(active)], 've-note') : null,
    !page ? loadError ? null : h('div', { className: 've-dim ve-gap' }, L('读取中…', 'Loading…')) : page.works.length ? h('div', { className: recent ? '' : 've-card ve-gap', style: recent ? {} : { padding: '2px 12px' } }, page.works.map(row))
      : h('div', { className: 've-dim', style: { padding: '10px 0' } },
        recent ? L('生成的配音和转写会保存在这里。', 'Your audio and transcripts will appear here.') : L('还没有作品。', 'No works yet.'),
        !recent && go ? button(() => go('create'), L('去创作', 'Create'), 've-lite') : null),
    !recent && total > limit ? h('div', { className: 've-row ve-gap' },
      button(() => navigate(kind, offset - limit), L('上一页', 'Previous'), 've-outline', { disabled: !offset }),
      h('span', { className: 've-dim' }, `${offset + 1}–${Math.min(offset + limit, total)} / ${total}`),
      button(() => navigate(kind, offset + limit), L('下一页', 'Next'), 've-outline', { disabled: offset + limit >= total })) : null)
}
