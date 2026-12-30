// DSH 运行在 Node 端。用系统播放器完成短播报，无播放器时调用方仍可接走 speak 的音频。
import { spawn } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, isAbsolute, join } from 'node:path'
import { publicError, serviceError } from './service-access.js'
import { playWindowsWav, supportsSapi } from './windows.js'

const hint = '请安装 ffplay 或由插件播放 speak 返回的音频'
function player(env) {
  const bins = ['/usr/bin/afplay', ...String(env.PATH ?? '').split(delimiter).filter(isAbsolute).map((dir) => join(dir, process.platform === 'win32' ? 'ffplay.exe' : 'ffplay'))]
  return bins.find((file) => {
    try { accessSync(file, constants.X_OK); return true } catch { return false }
  })
}
export const canPlay = (deps) => Boolean(deps.playAudio || supportsSapi() || player(deps.env ?? process.env))

async function playFile(bin, { audio, format }, signal) {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-play-'))
  try {
    const file = join(dir, format === 'mp3' ? 'speech.mp3' : 'speech.wav')
    await writeFile(file, audio, { signal, mode: 0o600 })
    signal.throwIfAborted()
    await new Promise((resolve, reject) => {
      const args = bin.endsWith('afplay') ? [file] : ['-autoexit', '-nodisp', '-loglevel', 'error', file]
      const child = spawn(bin, args, { stdio: 'ignore', windowsHide: true })
      const abort = () => child.kill()
      signal.addEventListener('abort', abort, { once: true })
      child.on('error', reject)
      child.on('close', (code) => {
        signal.removeEventListener('abort', abort)
        if (!code) resolve()
        else reject(serviceError('playback', '播放器无法播放本段音频', hint))
      })
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** 先给停止手柄。播放器不可用时不触发合成。 */
export function playSpeech(speak, text, options, deps) {
  const controller = new AbortController()
  const signal = AbortSignal.any([controller.signal, options.signal])
  const done = (async () => {
    try {
      const bin = player(deps.env ?? process.env)
      const windows = !bin && !deps.playAudio && supportsSapi()
      if (!bin && !deps.playAudio && !windows) throw serviceError('playback', '未找到播放器', hint)
      const result = await speak(text, { ...options, signal, ...(windows ? { format: 'wav' } : {}) })
      signal.throwIfAborted()
      if (deps.playAudio) await deps.playAudio(result, signal)
      else if (windows) {
        if (result.format !== 'wav') throw serviceError('playback', '播放此音色需要 ffplay', hint)
        await playWindowsWav(result.audio, { signal, env: deps.env })
      } else await playFile(bin, result, signal)
      signal.throwIfAborted()
      return { cancelled: false, durationMs: result.durationMs, voice: result.voice }
    } catch (error) {
      if (signal.aborted) return { cancelled: true }
      throw publicError(error)
    }
  })()
  return { stop: () => controller.abort(), done }
}
