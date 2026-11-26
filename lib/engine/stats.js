// lib/engine/stats.js — 各家来源用得怎么样：成功几次、失败几次、平均多久、最近为什么失败
//
// 只记在内存里，从插件启动算起；缓存命中的不算（没有真的去合成）。设置页拿它告诉用户哪家不稳定。
// 不会因为失败就自动换来源：选定的音色一直用那一家。

const MAX_FAILURES = 5
const stats = new Map()

export function recordResult(providerId, { ok, ms, error }) {
  const s = stats.get(providerId) ?? { ok: 0, failed: 0, totalMs: 0, failures: [], lastOkAt: null }
  if (ok) {
    s.ok += 1
    s.totalMs += ms
    s.lastOkAt = new Date().toISOString()
  } else {
    s.failed += 1
    s.failures = [{ at: new Date().toISOString(), kind: error?.kind ?? 'unknown', message: String(error?.message ?? error).slice(0, 160), ...(error?.hint ? { hint: String(error.hint).slice(0, 160) } : {}) }, ...s.failures].slice(0, MAX_FAILURES)
  }
  stats.set(providerId, s)
}

/** 给界面看的：成功率、平均用时、最近的失败 */
export function statsOf(providerId) {
  const s = stats.get(providerId)
  if (!s) return null
  const total = s.ok + s.failed
  return { ok: s.ok, failed: s.failed, rate: total ? Math.round((s.ok / total) * 100) : null, avgMs: s.ok ? Math.round(s.totalMs / s.ok) : null, lastOkAt: s.lastOkAt, failures: s.failures }
}

export const _resetStats = () => stats.clear()
