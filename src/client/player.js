// 播放器：同时只响一个
import { AUDIO_API, post, useEffect, useState } from './core.js'

// —— 播放器：同时只响一个 ——
export const player = { audio: null, key: '', url: '', loading: false, listeners: new Set(), ended: [] }
export const notify = () => player.listeners.forEach((fn) => fn())

export function stopPlayer() {
  try {
    player.audio?.pause()
  } catch {
    // 没开始播放
  }
  if (player.url) URL.revokeObjectURL(player.url)
  player.audio = null
  player.url = ''
  player.key = ''
  player.loading = false
  for (const done of player.ended.splice(0)) done()
  notify()
}

/** 开始播放。返回这次实际扣了多少字、音频多长 */
export async function play(key, body) {
  if (player.key === key) {
    stopPlayer()
    return null
  }
  stopPlayer()
  player.key = key
  player.loading = true
  notify()
  try {
    const res = await post(AUDIO_API, body, 180000) // 本机 Ming 第一次要加载模型
    const type = res.headers.get('content-type') ?? ''
    if (!type.startsWith('audio/')) {
      const data = await res.json().catch(() => ({}))
      throw new Error([data.error, data.hint].filter(Boolean).join('。') || `HTTP ${res.status}`)
    }
    if (player.key !== key) return null // 等待期间用户点了别的
    player.url = URL.createObjectURL(await res.blob())
    player.audio = new Audio(player.url)
    player.audio.onended = stopPlayer
    await player.audio.play()
    player.loading = false
    notify()
    return { charged: Number(res.headers.get('x-xfyun-charged') ?? 0), durationMs: Number(res.headers.get('x-xfyun-duration-ms') ?? 0) || null }
  } catch (error) {
    if (player.key === key) stopPlayer()
    throw error
  }
}

/** 等当前这一段放完，连续试听用 */
export const untilStopped = () => new Promise((done) => {
  if (!player.key) done()
  else player.ended.push(done)
})

export function usePlayer() {
  const [, force] = useState(0)
  useEffect(() => {
    const fn = () => force((n) => n + 1)
    player.listeners.add(fn)
    return () => player.listeners.delete(fn)
  }, [])
  return player
}
