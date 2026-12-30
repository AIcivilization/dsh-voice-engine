// lib/works.js — 最近作品：合成的音频、配音工程、有声书、转写，工作台按时间列出来
//
// 完整列表保存在 works.json（按时间倒序，最近列表按页读取）。工程和有声书一个只记一条，改了就挪到最前面。
// 工作台播放、打开文件只认这里记过的路径：浏览器不能随便要这台电脑上的任意文件。

import { randomBytes } from 'node:crypto'
import { isAbsolute, join, relative, sep } from 'node:path'
import { lstat, readFile } from 'node:fs/promises'
import { localFile, withWorkLock } from './work-files.js'
import { getState, paths, saveState, saveWorks } from './config.js'


const list = () => {
  const state = getState()
  state.works ??= []
  return state.works
}

// 先写完整索引，成功后才更新内存中的列表。旧版最近列表失败不影响主索引。
function updateWorks(env, change) {
  return withWorkLock(join(paths(env).root, 'works.json'), async () => {
    const { works, result } = change(list())
    await saveWorks(env, works)
    getState().works = works
    await saveState(env).catch(() => console.warn('[voice] 旧版最近作品列表未能更新'))
    return result
  })
}

/**
 * 记一件作品。kind：audio（一段合成）、project（配音工程）、book（有声书）、transcript（转写）。
 * 同一个工程、同一本书（key 相同）只留一条，更新后挪到最前面。
 */
export async function addWork(work, env = process.env) {
  return updateWorks(env, works => {
    const key = work.key ?? null
    const old = key ? works.find(w => w.key === key) : work.id ? getWork(work.id) : null
    const entry = { ...(old ?? {}), ...work, id: old?.id ?? randomBytes(5).toString('hex'), at: new Date().toISOString() }
    if (entry.kind === 'project' || entry.kind === 'book') entry.title = entry.title.replace(/-\d{13}$/, '')
    return { works: [entry, ...works.filter(w => w !== old)], result: entry }
  }).catch(error => {
    console.warn('[voice] 文件已保留，但未能更新作品索引', error.code ?? '')
    return null
  })
}

export const listWorks = ({ kind, limit = 100, offset = 0 } = {}) => list().filter((w) => !kind || w.kind === kind).slice(offset, offset + limit)
export const countWorks = (kind) => kind ? list().filter(w => w.kind === kind).length : list().length
export const getWork = (id) => list().find((w) => w.id === id) ?? null

export async function removeWork(id, env = process.env) {
  return updateWorks(env, works => ({ works: works.filter(w => w.id !== id) }))
}

/** 按作品索引查找登记过的文件，章节文件另查对应工程清单。 */
export function workFile(work, which) {
  if (!work) return null
  const files = { audio: work.file, source: work.source, ...(work.files ?? {}) }
  if (typeof which !== 'string') return null
  if (Object.hasOwn(files, which) && typeof files[which] === 'string') return files[which]
  const version = /^version-(\d+)-(audio|srt|vtt|ass)$/.exec(which)
  if (version) return work.versions?.find(v => v.number === Number(version[1]))?.files?.[version[2]] ?? null
  if (isAbsolute(which) && Object.values(files).includes(which)) return which
  return null
}

export async function authorizedWorkFile(work, which) {
  if (!work || typeof which !== 'string') return null
  const file = workFile(work, which)
  if (work.kind !== 'project' && work.kind !== 'book') {
    return file && await lstat(file).then(s => s.isFile(), () => false) ? file : null
  }
  if (file) return await localFile(work.dir, file) ? file : null
  if (!/\.(mp3|wav|m4a|ogg|opus|aac|flac|srt|vtt|ass)$/i.test(which) || !await localFile(work.dir, which)) return null
  // 只看播放目标所在的一章，避免播放长书时逐章读盘。
  let dir = work.dir
  if (work.kind === 'book') {
    const chapter = relative(dir, which).split(sep)[0]
    if (!/^c\d+$/.test(chapter)) return null
    const book = join(dir, 'book.json')
    if (!await localFile(dir, book)) return null
    const data = JSON.parse(await readFile(book, 'utf8'))
    if (!data.chapters.some(ch => ch.id === chapter)) return null
    dir = join(dir, chapter)
  }
  const manifest = join(dir, 'manifest.json')
  if (!await localFile(dir, manifest)) return null
  const project = JSON.parse(await readFile(manifest, 'utf8'))
  const listed = files => ['audio', 'srt', 'vtt', 'ass'].some(key => files?.[key] === which)
  return listed(project.lastBuild?.files) || project.versions?.some(v => listed(v.files)) ||
    project.materials?.some(m => m.file === which) ? which : null
}
