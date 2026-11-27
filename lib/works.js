// lib/works.js — 最近作品：合成的音频、配音工程、有声书、转写，工作台按时间列出来
//
// 记在 state.json 的 works 里（最多 300 条，新的在前）。工程和有声书一个只记一条，改了就挪到最前面。
// 工作台播放、打开文件只认这里记过的路径：浏览器不能随便要这台电脑上的任意文件。

import { randomBytes } from 'node:crypto'
import { isAbsolute, relative, resolve } from 'node:path'
import { getState, saveState } from './config.js'

const MAX = 300

const list = () => {
  const state = getState()
  state.works ??= []
  return state.works
}

/**
 * 记一件作品。kind：audio（一段合成）、project（配音工程）、book（有声书）、transcript（转写）。
 * 同一个工程、同一本书（key 相同）只留一条，更新后挪到最前面。
 */
export async function addWork(work, env = process.env) {
  try {
    const works = list()
    const key = work.key ?? null
    const old = key ? works.find((w) => w.key === key) : null
    const entry = { ...(old ?? {}), ...work, id: old?.id ?? randomBytes(5).toString('hex'), at: new Date().toISOString() }
    getState().works = [entry, ...works.filter((w) => w !== old)].slice(0, MAX)
    await saveState(env)
    return entry
  } catch {
    return null // 记不下来不影响合成本身
  }
}

export const listWorks = ({ kind, limit = 100 } = {}) => list().filter((w) => !kind || w.kind === kind).slice(0, limit)
export const getWork = (id) => list().find((w) => w.id === id) ?? null

export async function removeWork(id, env = process.env) {
  getState().works = list().filter((w) => w.id !== id)
  await saveState(env)
}

/** 这件作品允许放出来的文件：它自己记的那几个，或者它目录里的（有声书的各章） */
export function workFile(work, which) {
  if (!work) return null
  const files = { audio: work.file, source: work.source, ...(work.files ?? {}) }
  if (files[which]) return files[which]
  // 有声书：章节音频在书的目录下
  if (work.dir && which && isAbsolute(which)) {
    const rel = relative(work.dir, resolve(which))
    if (rel && !rel.startsWith('..') && !isAbsolute(rel) && /\.(mp3|wav|m4a|ogg)$/i.test(which)) return resolve(which)
  }
  return null
}
