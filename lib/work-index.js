// 首次升级从旧最近列表和工作台自有目录恢复。不会跟随符号链接，不采纳清单中的外部路径。
import { readFile, readdir, lstat, rename } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { dirname, join, relative, resolve } from 'node:path'

async function localFiles(dir, files) {
  const found = {}
  for (const [key, path] of Object.entries(files ?? {})) {
    if (!['audio', 'srt', 'vtt', 'ass'].includes(key) || typeof path !== 'string' || dirname(resolve(path)) !== resolve(dir)) continue
    if (!/\.(mp3|wav|srt|vtt|ass)$/i.test(path)) continue
    if (await lstat(path).then(s => s.isFile(), () => false)) found[key] = path
  }
  return found
}

export async function loadWorkIndex({ output, root }, legacy = []) {
  const valid = w => typeof w?.id === 'string' && typeof w.kind === 'string' &&
    (!['project', 'book'].includes(w.kind) || (typeof w.dir === 'string' && typeof w.name === 'string'))
  const index = join(root, 'works.json')
  try {
    const stored = JSON.parse(await readFile(index, 'utf8'))
    if (stored?.schema !== 1 || !Array.isArray(stored.works) || !stored.works.every(valid)) throw new SyntaxError('作品索引格式无效')
    return { works: stored.works }
  } catch (e) {
    if (e instanceof SyntaxError) {
      await rename(index, index + '.broken-' + randomBytes(8).toString('hex'))
      console.warn('[voice] 作品索引损坏，已保留原文件，正在从最近作品与本地工程恢复')
    } else if (e.code !== 'ENOENT') throw e
  }
  const works = Array.isArray(legacy) ? legacy.filter(valid) : []
  const known = new Set(works.map(w => w.dir))
  const folders = await readdir(output, { withFileTypes: true }).catch(e => {
    if (e.code !== 'ENOENT') throw e
    return []
  })
  for (const folder of folders) {
    const dir = join(output, folder.name)
    if (!folder.isDirectory() || known.has(dir)) continue
    for (const kind of ['book', 'project']) {
      const file = join(dir, kind === 'book' ? 'book.json' : 'manifest.json')
      const info = await lstat(file).catch(() => null)
      if (!info?.isFile()) continue
      const data = await readFile(file, 'utf8').then(JSON.parse).catch(() => null)
      if (!data || data.name !== folder.name || !Array.isArray(kind === 'book' ? data.chapters : data.sentences)) continue
      const work = { kind, dir, key: kind + ':' + dir, title: data.name.replace(/-\d{13}$/, ''), name: data.name, cwd: null,
        id: randomBytes(5).toString('hex'), at: info.mtime.toISOString() }
      let source = join(dir, kind === 'book' ? 'source.txt' : data.timing ? '.source.srt' : '.source.txt')
      if (kind === 'project' && data.timing && await lstat(join(dir, '.source.vtt')).then(s => s.isFile(), () => false)) source = join(dir, '.source.vtt')
      if (await lstat(source).then(s => s.isFile(), () => false)) work.source = source
      if (kind === 'book') {
        if (!data.chapters.every(c => /^c\d+$/.test(c?.id))) continue
        const built = data.chapters.filter(c => c.built)
        Object.assign(work, { chapters: data.chapters.length, built: built.length, voice: data.narrator,
          durationMs: built.reduce((sum,c) => sum + (c.built.totalMs ?? 0), 0) })
        if (typeof data.playlist === 'string' && relative(dir, data.playlist) === data.name + '.m3u') work.file = data.playlist
      } else {
        const files = await localFiles(dir, data.lastBuild?.files)
        const versions = []
        for (const v of Array.isArray(data.versions) ? data.versions : []) {
          if (!Number.isSafeInteger(v?.number) || v.number <= 0) continue
          const archived = await localFiles(join(dir, '.versions', String(v.number)), v.files)
          if (archived.audio) versions.push({ number: v.number, at: v.at, totalMs: v.totalMs, files: archived })
        }
        Object.assign(work, { files, versions, file: files.audio, sentences: data.sentences.length, voice: data.defaults?.vcn, durationMs: data.lastBuild?.totalMs })
      }
      works.push(work)
      break
    }
  }
  return { works, migrate: works.length > 0 }
}
