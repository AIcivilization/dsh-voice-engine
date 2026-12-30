// 只统计本插件管理的目录。清理操作不接受路径，外部原件和成品不参与删除。
import { readdir, stat, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { paths } from './config.js'
import { countWorks, getWork } from './works.js'

async function filesIn(dir, visit) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(e => {
    if (e.code === 'ENOENT') return []
    throw e
  })
  for (const item of entries) {
    const file = join(dir, item.name)
    if (item.isDirectory()) await filesIn(file, visit)
    if (item.isFile()) await visit(file)
  }
}

export function fileActions(env, jobs) {
  const { output, cache } = paths(env)
  async function studioStorage() {
    const totals = { output, works: countWorks(), sources: 0, results: 0, history: 0, cache: 0 }
    await filesIn(output, async path => {
      const key = /[\\/]\.(versions|studio-history)[\\/]/.test(path) ? 'history'
        : /[\\/]uploads[\\/]|[\\/]\.?source\.(txt|vtt|srt)$/.test(path) ? 'sources' : 'results'
      totals[key] += (await stat(path)).size
    })
    await filesIn(cache, async path => { totals.cache += (await stat(path)).size })
    return totals
  }
  return {
    studioStorage,
    async studioClearCache({ confirmed }) {
      if (confirmed !== true) throw new Error('请确认清理合成缓存')
      if (jobs().list().some(j => ['running', 'queued'].includes(j.state) || (j.state === 'paused' && getWork(j.workId)))) throw new Error('请先完成或取消未结束的制作任务')
      await rm(cache, { recursive: true, force: true })
      return studioStorage()
    },
  }
}
