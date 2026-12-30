// Windows x64 系统自带的 System.Speech（SAPI）。不下载模型，音色由 Windows 管理。
// 固定 PowerShell 脚本。UTF-8 JSON 只经 stdin 传递，文字、路径及音色名均不进入命令行。
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { win32 } from 'node:path'
import { SpeakError } from '../speak.js'
import { byIdOrName } from './providers/util.js'

const script = `
$ErrorActionPreference = 'Stop'
$utf8 = [Text.UTF8Encoding]::new($false)
$inputReader = [IO.StreamReader]::new([Console]::OpenStandardInput(), $utf8)
$request = ConvertFrom-Json -InputObject ($inputReader.ReadToEnd())
$outputBytes = [Console]::OpenStandardOutput()
if ($request.op -eq 'play') {
  $wav = [IO.MemoryStream]::new([Convert]::FromBase64String($request.wav))
  $player = [System.Media.SoundPlayer]::new($wav)
  try { $player.PlaySync() } finally { $player.Dispose(); $wav.Dispose() }
  exit 0
}
Add-Type -AssemblyName System.Speech
$synth = [System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
  $installed = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo })
  if ($request.op -eq 'list') {
    $voices = @($installed | ForEach-Object {
      @{ id=$_.Id; name=$_.Name; gender=$_.Gender.ToString(); culture=$_.Culture.Name }
    })
    $bytes = $utf8.GetBytes((ConvertTo-Json -InputObject $voices -Compress))
    $outputBytes.Write($bytes, 0, $bytes.Length)
  } elseif ($request.op -eq 'speak') {
    $voice = $installed | Where-Object { $_.Id -ceq $request.voice } | Select-Object -First 1
    if ($null -eq $voice) { throw 'Voice unavailable' }
    $synth.SelectVoice($voice.Name)
    if ($synth.Voice.Id -cne $request.voice) { throw 'Voice unavailable' }
    $synth.Rate = [int]$request.rate
    $format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,
      [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
    $audio = [IO.MemoryStream]::new()
    try {
      $synth.SetOutputToAudioStream($audio, $format)
      $synth.Speak([string]$request.text)
      $synth.SetOutputToNull()
      $audio.WriteTo($outputBytes)
    } finally { $audio.Dispose() }
  } else { throw 'Unknown operation' }
} finally { $synth.Dispose() }
`
const args = ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script]
const fix = '请检查 Windows 语音设置中已安装的桌面音色和系统 PowerShell，重启 DSH 后重试'
const failure = (summary) => new SpeakError({ kind: 'engine', summary, hint: fix })
export const supportsSapi = (platform = process.platform, arch = process.arch) => platform === 'win32' && arch === 'x64'

function invoke(request, { env = process.env, spawnImpl = spawn, signal, timeoutMs = request.op === 'list' ? 8000 : 120000 } = {}) {
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const bin = win32.join(env.SystemRoot || process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const child = spawnImpl(bin, args, { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
    const chunks = []
    let size = 0
    let done = false
    const timeout = setTimeout(() => finish(failure('Windows 语音超时')), timeoutMs)
    const abort = () => finish(signal.reason)
    function finish(error) {
      if (done) return
      done = true
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
      if (error) {
        child.kill()
        reject(error)
      } else resolve(Buffer.concat(chunks))
    }
    const fail = () => finish(failure('Windows 系统语音不可用'))
    child.on('error', fail)
    child.stdin.on('error', fail)
    child.stdout.on('error', fail)
    child.stdout.on('data', chunk => {
      size += chunk.length
      if (size > 64 * 1024 * 1024) return finish(failure('Windows 语音输出过长，请分段'))
      chunks.push(chunk)
    })
    child.on('close', code => code === 0 ? finish() : fail())
    signal?.addEventListener('abort', abort, { once: true })
    child.stdin.end(JSON.stringify(request), 'utf8')
  })
}

export function playWindowsWav(audio, options) {
  return invoke({ op: 'play', wav: audio.toString('base64') }, options)
}

/** 枚举只在启动时异步执行。音色引用使用系统编号的稳定摘要，不暴露系统路径。 */
export function createWindowsProvider({ spawnImpl = spawn, timeoutMs } = {}) {
  let voices = []
  let ids = new Map()
  let reason = '正在检测 Windows 系统音色'
  let checking
  async function scan(env) {
    try {
      const raw = await invoke({ op: 'list' }, { env, spawnImpl, timeoutMs })
      const list = JSON.parse(raw.toString('utf8'))
      const found = new Map()
      const entries = []
      for (const item of list) {
        if (!item?.id || !item.name) continue
        const id = createHash('sha256').update(item.id).digest('hex').slice(0, 24)
        if (found.has(id)) continue
        found.set(id, item.id)
        const lang = String(item.culture || 'unknown').split('-')[0].toLowerCase()
        const gender = String(item.gender || 'unknown').toLowerCase()
        entries.push({ id, name: item.name, lang, gender, dialect: item.culture })
      }
      voices = entries
      ids = found
      reason = '没有检测到可用的 Windows 桌面音色'
    } catch {
      voices = []
      ids.clear()
      reason = '未能读取 Windows 系统音色'
    }
  }
  return {
    id: 'windows', name: 'Windows 系统语音', nameEn: 'Windows speech', kind: 'local', defaultOn: false,
    note: '实验性本机语音。仅用已安装的 Windows 桌面音色，无需独立显卡。',
    capabilities: { speed: true },
    setup: {
      type: 'external',
      load(env) { return checking ??= scan(env).finally(() => { checking = null }) },
    },
    status: () => voices.length ? { ready: true } : { ready: false, reason, fix },
    voices: () => voices,
    findVoice: text => byIdOrName(voices, text),
    async synthesize({ text, voice, speed = 1, signal }, deps = {}) {
      if (!ids.has(voice)) throw failure('Windows 系统音色不可用')
      const rate = Math.max(-10, Math.min(10, Math.round(Math.log2(speed) * 5)))
      const pcm = await invoke({ op: 'speak', voice: ids.get(voice), text, rate }, { env: deps.env, spawnImpl, timeoutMs, signal })
      if (!pcm.length || pcm.length % 2 !== 0) throw failure('未收到完整的 Windows 语音')
      return { pcm, sampleRate: 16000 }
    },
  }
}
