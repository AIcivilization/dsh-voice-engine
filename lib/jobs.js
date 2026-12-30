// 工作台、DSH 工具和公共服务共享一条制作队列。音频缓存与每章清单才是恢复依据。
import { randomUUID } from 'node:crypto'
import { readFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWrite, paths, settingsCached } from './config.js'
import { createBook, PART_CHARS } from './book.js'
import { createProject } from './project.js'
import { exportPlan, exportWork, workOf } from './studio.js'
import { getWork, listWorks } from './works.js'
import { SpeakError } from './speak.js'

const managers = new Map()
const active = job => ['running', 'queued'].includes(job.state)
const fail = (summary, kind = 'param') => new SpeakError({ kind, summary, hint: '' })
const now = () => new Date().toISOString()

export function createJobManager(deps = {}) {
  const env = deps.env ?? process.env
  const file = join(paths(env).root, 'jobs.json')
  if (managers.has(file)) return managers.get(file)
  const jobs = new Map()
  const listeners = new Map()
  let writing = Promise.resolve()
  let submitting = Promise.resolve()
  let running
  let closed = false
  let lastSave = 0
  try {
    const rows = JSON.parse(readFileSync(file, 'utf8'))
    if (!Array.isArray(rows) || !rows.every(j => typeof j?.id === 'string' && typeof j.workId === 'string' &&
      ['plugins', 'studio'].includes(j.scope) && ['running', 'queued', 'paused', 'failed', 'cancelled', 'done'].includes(j.state) &&
      Number.isSafeInteger(j.paidChars) && j.paidChars >= 0)) throw new SyntaxError('无效的任务索引')
    for (const j of rows) {
      // 退出时在途的付费调用结果可能未知。由用户决定什么时候继续。
      if (active(j)) Object.assign(j, { state: 'paused', error: '上次制作中断，继续时将核对已完成的片段' })
      jobs.set(j.id, j)
    }
  } catch (e) {
    if (e instanceof SyntaxError) {
      renameSync(file, file + '.broken-' + randomUUID())
      console.warn('[voice] 任务记录损坏，已保留原文件，请从作品重新提交制作')
    } else if (e.code !== 'ENOENT') throw fail('任务记录无法读取，请保留 jobs.json 并检查文件')
  }
  function save() {
    lastSave = Date.now()
    const snapshot = JSON.stringify([...jobs.values()])
    writing = writing.catch(() => {}).then(() => atomicWrite(file, snapshot))
    return writing
  }
  function view(job) {
    if (!job) return null
    const result = structuredClone(job)
    if (running?.job === job) result.elapsedMs += Date.now() - running.start
    return result
  }
  function emit(job) {
    for (const cb of listeners.get(job.id) ?? []) {
      try { cb(view(job)) } catch { /* 调用方界面已关闭 */ }
    }
  }
  function estimate({ voice, chars }) {
    const n = Math.min(2_000_000, Math.max(0, Number(chars) || 0))
    const rates = [...jobs.values()].filter(j => j.state === 'done' && j.voice === voice && j.freshChars > 0 && j.elapsedMs > 0)
      .slice(-5).map(j => j.elapsedMs / j.freshChars).sort((a,b) => a-b)
    return { chars: n, parts: Math.ceil(n / PART_CHARS), durationMs: Math.round(n * 60000 / 250),
      etaMs: rates.length ? Math.round(n * rates[Math.floor(rates.length / 2)]) : null }
  }
  async function pluginCheck(job) {
    if (job.scope !== 'plugins') return
    const { assertTaskVoice } = await import('./engine/service-access.js')
    return code => {
      if (!settingsCached().pluginAccess?.tasks) throw fail('公共服务的制作权限已关闭', 'permission')
      assertTaskVoice(code, env, deps, job.localOnly === true)
      if (code !== job.voice) throw fail('作品使用的音色已变化，请重新提交', 'permission')
    }
  }
  async function submit(input) {
    if (closed) throw fail('制作队列已停止')
    const scope = input.scope === 'plugins' ? 'plugins' : 'studio'
    const requestId = String(input.requestId || '')
    if (requestId.length > 256) throw fail('请求编号过长')
    const prior = requestId && [...jobs.values()].find(j => j.scope === scope && j.requestId === requestId)
    if (prior) return view(prior)
    if (scope === 'plugins') {
      if (input.workId) throw fail('需要提交独立文稿')
      const check = await pluginCheck(input)
      check(input.voice)
    }
    let work
    if (input.workId) work = workOf(input.workId)
    else {
      const text = String(input.text ?? '').trim()
      if (!text || text.length > 2_000_000) throw fail('请提供不超过 200 万字的文稿')
      const name = String(input.name || '配音').replace(/[\\/]/g, '-').slice(0, 24) + '-' + Date.now()
      const created = input.kind === 'book' || text.length > PART_CHARS
        ? await createBook({ name, text, narrator: input.voice }, { env })
        : await createProject({ name, text, vcn: input.voice }, { env })
      work = listWorks({ limit: Infinity }).find(w => w.dir === created.dir)
      if (!work) throw fail('作品无法保存')
    }
    const existing = [...jobs.values()].find(j => j.workId === work.id && active(j))
    if (existing) return view(existing)
    const plan = await exportPlan(work.id, { env })
    if (closed || !getWork(work.id)) throw fail('作品或队列已关闭')
    const changed = (input.revision && input.revision !== plan.revision) || (input.limit != null && (!Number.isSafeInteger(input.limit) || plan.paidChars > input.limit))
    if (plan.paidChars > 0 && (scope === 'plugins' || input.confirmed !== true || changed)) {
      if (scope === 'plugins') throw fail('公共任务只允许免费声音', 'permission')
      return { needConfirm: true, paidChars: plan.paidChars, chars: plan.paidChars, workId: work.id, revision: plan.revision }
    }
    if (changed) throw fail('文稿或音色已更新，请重新提交制作')
    const superseded = [...jobs.values()].filter(j => j.workId === work.id && ['paused', 'failed'].includes(j.state))
    const job = { id: randomUUID(), revision: plan.revision, localOnly: input.localOnly === true, workId: work.id, title: work.title, scope, requestId,
      voice: work.voice, kind: work.kind, state: 'queued', total: work.kind === 'book' ? work.chapters : plan.sentences,
      done: 0, percent: 0, elapsedMs: 0, freshChars: 0, ...estimate({ voice: work.voice, chars: plan.chars }), paidChars: plan.paidChars,
      createdAt: now(), error: '', files: {} }
    const oldStates = superseded.map(j => j.state)
    for (const j of superseded) j.state = 'cancelled'
    jobs.set(job.id, job)
    try { await save() } catch (err) {
      jobs.delete(job.id)
      superseded.forEach((j, i) => { j.state = oldStates[i] })
      throw err
    }
    superseded.forEach(emit)
    setImmediate(pump)
    return view(job)
  }
  async function pump() {
    if (closed || running) return
    const job = [...jobs.values()].find(j => j.state === 'queued')
    if (!job) return
    const abort = new AbortController()
    const start = Date.now()
    running = { job, start, abort }
    Object.assign(job, { state: 'running', done: 0, percent: 0, error: '' })
    let processed = 0
    let fresh = 0
    let notified = 0
    function progress(force) {
      const elapsed = Date.now() - start
      const fraction = job.chars ? processed / job.chars : job.done / job.total
      job.percent = Math.min(99, Math.floor(100 * fraction))
      if (fresh > 0) job.etaMs = Math.max(0, Math.round(elapsed / fresh * (job.chars - processed)))
      if (force || Date.now() - notified > 250) {
        notified = Date.now()
        emit(job)
        if (Date.now() - lastSave > 2000) save().catch(() => {})
      }
    }
    try {
      await save()
      emit(job)
      const check = await pluginCheck(job)
      check?.(job.voice)
      const result = await exportWork(job.workId, {
        signal: abort.signal, limit: job.paidChars, revision: job.revision, background: true,
      }, { ...deps, env, stopOnFailure: true, beforeSentence: check,
        onSentence({ chars, cached }) {
          if (job.kind === 'project') job.done++
          processed += chars
          if (!cached) { fresh += chars; job.freshChars += chars }
          progress(false)
        },
        onChapter({ ch, skipped }) {
          job.done++
          if (skipped) processed += ch.chars || 0
          job.files[ch.id] = ch.built.audio
          progress(true)
        },
      })
      abort.signal.throwIfAborted()
      if (result.needConfirm) throw fail('用量已变化，请重新确认再制作', 'confirm')
      if (result.failed?.length) throw fail(result.failed[0].error)
      const current = getWork(job.workId)
      if (!current) throw fail('作品不存在')
      Object.assign(job.files, current.files ?? (current.file ? { playlist: current.file } : {}))
      job.durationMs = current.durationMs ?? job.durationMs
      Object.assign(job, { state: 'done', percent: 100, done: job.total, etaMs: 0, finishedAt: now() })
    } catch (e) {
      job.state = 'failed'
      job.error = [e.message, e.hint].filter(Boolean).join(' · ')
      job.errorKind = e.kind || 'engine'
    } finally {
      if (abort.signal.aborted) Object.assign(job, { state: running.stop, error: '' })
      job.elapsedMs += Date.now() - start
      running = null
      try { await save() } catch (e) { job.error = e.message }
      emit(job)
      setImmediate(pump)
    }
  }
  async function control(id, op, options) {
    const job = jobs.get(id)
    if (!job || closed) throw fail('任务不存在')
    if (op === 'resume') {
      if (!['paused','failed'].includes(job.state) || running?.job === job) throw fail('当前任务无法继续')
      if ([...jobs.values()].some(j => j.workId === job.workId && active(j))) throw fail('作品正在制作')
      const plan = await exportPlan(job.workId, { env })
      const check = await pluginCheck(job)
      check?.(job.voice)
      if (closed || !getWork(job.workId) || !['paused', 'failed'].includes(job.state) ||
          [...jobs.values()].some(j => j.workId === job.workId && active(j))) throw fail('任务状态已变化，请刷新')
      if (!job.revision || job.revision !== plan.revision) throw fail('文稿或音色已更新，请取消旧任务并重新提交制作')
      if (plan.paidChars > job.paidChars || (check && plan.paidChars)) throw fail('用量已变化，请重新确认制作')
      if (plan.paidChars && options && (options.confirmed !== true || plan.paidChars > (options.limit ?? job.paidChars))) {
        return { needConfirm: true, paidChars: plan.paidChars, revision: plan.revision }
      }
      job.paidChars = plan.paidChars
      job.state = 'queued'
      job.error = ''
      delete job.errorKind
    } else {
      if (!active(job) && !(op === 'cancel' && ['paused', 'failed'].includes(job.state))) throw fail('任务已停止')
      const state = op === 'pause' ? 'paused' : 'cancelled'
      if (running?.job === job) {
        running.stop = state
        running.abort.abort()
        return new Promise(resolve => {
          const off = manager.subscribe(id, result => {
            if (!active(result)) { off(); resolve(result) }
          })
        })
      }
      job.state = state
    }
    await save()
    emit(job)
    setImmediate(pump)
    return view(job)
  }
  const manager = {
    submit(input) {
      const result = submitting.then(() => submit(input))
      submitting = result.catch(() => {})
      return result
    },
    get: id => view(jobs.get(id)),
    latest: workId => view([...jobs.values()].findLast(job => job.workId === workId)),
    list: () => [...jobs.values()].reverse().map(view),
    pause: id => control(id, 'pause'), resume: (id, options) => control(id, 'resume', options), cancel: id => control(id, 'cancel'),
    estimate,
    subscribe(id, cb) {
      if (!jobs.has(id) || typeof cb !== 'function') throw fail('任务或订阅无效')
      const set = listeners.get(id) ?? new Set()
      listeners.set(id, set)
      set.add(cb)
      return () => { set.delete(cb); if (!set.size) listeners.delete(id) }
    },
    async dispose() {
      const wait = running ? control(running.job.id, 'pause') : null
      closed = true
      await wait
      await submitting
      await writing
      listeners.clear()
      managers.delete(file)
    },
  }
  managers.set(file, manager)
  return manager
}
