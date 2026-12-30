import { lstat, mkdir, rename, rm } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'

// 工作台、旧版工具和队列按作品共用写锁。已持锁的导出把令牌传到书和章节。
const queues = new Map()
const owners = new Map()
export function withWorkLock(dir, fn, owner) {
  const key = resolve(dir)
  if (owner && owners.get(key) === owner) return fn(owner)
  const prev = queues.get(key) ?? Promise.resolve()
  const run = prev.then(async () => {
    const token = Symbol()
    owners.set(key, token)
    try { return await fn(token) } finally { owners.delete(key) }
  })
  const tail = run.catch(() => {})
  queues.set(key, tail)
  tail.then(() => { if (queues.get(key) === tail) queues.delete(key) })
  return run
}

// 作品内文件不穿过链接。逐层检查也适用于临时目录自身包含系统别名的 macOS。
export async function localFile(dir, file) {
  if (!dir || typeof file !== 'string' || !isAbsolute(file)) return false
  const rel = relative(dir, file)
  if (!rel || isAbsolute(rel) || rel.split(sep)[0] === '..') return false
  try {
    if (!(await lstat(file)).isFile()) return false
    let path = resolve(dir)
    if (!(await lstat(path)).isDirectory()) return false
    for (const part of rel.split(sep).slice(0, -1)) {
      path = join(path, part)
      if (!(await lstat(path)).isDirectory()) return false
    }
    return true
  } catch { return false }
}

export async function workDirectory(dir) {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  if (!(await lstat(dir)).isDirectory()) throw new Error('作品目录不能是链接')
}

// 内容都在同一文件系统内准备好，最后替换清单。任一替换失败则先还原旧版。
export async function publishFiles(stage, files, signal) {
  const installed = []
  let keep = false
  try {
    for (const [source, target] of files) {
      signal?.throwIfAborted()
      const old = await lstat(target).catch(error => {
        if (error.code !== 'ENOENT') throw error
        return null
      })
      if (old && !old.isFile()) throw new Error('成品路径已被目录或链接占用')
      const backup = old ? join(stage, '.previous-' + installed.length) : null
      if (backup) await rename(target, backup)
      installed.push({ target, backup })
      await rename(source, target)
    }
  } catch (error) {
    for (const { target, backup } of installed.reverse()) {
      try {
        if (backup) await rename(backup, target)
        else await rm(target, { force: true })
      } catch { keep = true }
    }
    if (keep) throw new Error('未能完整还原旧版，已保留备份：' + stage, { cause: error })
    throw error
  } finally {
    if (!keep) await rm(stage, { recursive: true, force: true }).catch(() => {})
  }
}
