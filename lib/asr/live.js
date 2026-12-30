import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { findModels, findSherpa } from './local.js'

const worker = fileURLToPath(new URL('./live-worker.js', import.meta.url))
const workers = new Map()

// 同一模型只加载一次。会话结束后给下一次听写留一点预热时间。
function getWorker(options, deps) {
  const key = JSON.stringify(options)
  if (workers.has(key)) return workers.get(key)
  const child = (deps.forkImpl ?? fork)(worker, [key], {
    serialization: 'advanced', execArgv: [], stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  })
  const pending = new Map()
  const sessions = new Set()
  let stderr = ''
  let idle
  let failure
  function fail(error) {
    if (failure) return
    failure = error
    workers.delete(key)
    clearTimeout(idle)
    for (const { timeout, reject } of pending.values()) {
      clearTimeout(timeout)
      reject(error)
    }
    pending.clear()
    child.kill()
  }
  child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-1000) })
  child.on('error', fail)
  child.on('close', () => fail(new Error(stderr.trim() || 'SenseVoice exited')))
  child.on('message', ({ request, events, error }) => {
    const task = pending.get(request)
    if (!task) return
    pending.delete(request)
    clearTimeout(task.timeout)
    if (error) task.reject(new Error(error))
    else task.resolve(events)
  })
  const pool = {
    closeIdle() {
      if (!sessions.size) fail(new Error('Idle'))
    },
    open(id) {
      clearTimeout(idle)
      child.ref()
      child.channel?.ref()
      child.stderr.ref?.()
      sessions.add(id)
    },
    send(id, sampleRate, pcm) {
      if (failure || !sessions.has(id)) throw failure ?? new Error('Session closed')
      const request = randomUUID()
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => fail(new Error('SenseVoice timeout')), 60000)
        pending.set(request, { id, timeout, resolve, reject })
        child.send({ id, request, sampleRate, pcm }, (err) => { if (err) fail(err) })
      })
    },
    close(id) {
      if (!sessions.delete(id)) return
      for (const [request, task] of pending) {
        if (task.id !== id) continue
        clearTimeout(task.timeout)
        task.reject(new Error('Session closed'))
        pending.delete(request)
      }
      if (failure) return
      child.send({ id, close: true }, (err) => { if (err) fail(err) })
      if (!sessions.size) {
        child.stderr.unref?.()
        child.unref()
        child.channel?.unref()
        idle = setTimeout(() => fail(new Error('Idle')), 30000)
        idle.unref()
      }
    },
  }
  workers.set(key, pool)
  return pool
}

export function closeIdleRecognizers() {
  for (const pool of workers.values()) pool.closeIdle()
}

export async function liveRecognizer({ language, sampleRate, onSegment, onError }, deps = {}) {
  const env = deps.env ?? process.env
  const sherpa = findSherpa(env)
  const models = await findModels(env)
  if (!sherpa || !models) throw new Error('SenseVoice unavailable')
  const pool = getWorker({ sherpa, models, language, live: true }, deps)
  const id = randomUUID()
  pool.open(id)
  const run = async (pcm) => {
    for (const event of await pool.send(id, sampleRate, pcm)) {
      if (event.error) onError(event)
      else onSegment(event)
    }
  }
  return { push: run, flush: () => run(), close: () => pool.close(id) }
}
