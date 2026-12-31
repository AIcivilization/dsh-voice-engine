// Windows x64 和 macOS 的本机 TTS。运行程序、权重都按需下载，和 MLX 使用同一套音色编号。
// 使用 audio.cpp 的离线 CLI，不开放 HTTP 端口，文稿不进入命令行或日志。
import { execFile } from 'node:child_process'
import { randomInt } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { paths } from '../config.js'
import { SpeakError } from '../speak.js'
import { installer } from './ming-install.js'
import { downloadAsset, offlineFile, remaining } from './native-download.js'
import { detectHardware, localHardware } from './local-guide.js'
import { decodeWav } from './providers/http.js'
import { mingSpeaker } from './ming-controls.js'
import pinned from './native-assets.json' with { type: 'json' }

const exec = promisify(execFile)
const families = { ming: 'ming3_tts', moss: 'moss_tts_nano', voxcpm2: 'voxcpm2', 'qwen3-tts': 'qwen3_tts' }
const weights = id => id === 'qwen3-tts' ? ['base', 'voicedesign'] : [id]
const packs = { cpu: ['cpu-portable'], vulkan: ['vulkan-portable'], cuda: ['cuda12.4', 'cudart'], metal: ['macos-arm64-metal'] }
const root = env => join(paths(env).root, 'audio-cpp')
const modelDir = (env, id) => join(root(env), 'models', id)
const runtime = (env, key) => join(root(env), 'bin', pinned.packs[key].sha256.slice(0, 16))
const binaryName = key => key.startsWith('macos-') ? 'audiocpp_cli' : 'audiocpp_cli.exe'
const binary = (env, key) => join(runtime(env, key), binaryName(key))
const hasRuntime = (env, key) => existsSync(binary(env, key)) && existsSync(join(runtime(env, key), '.verified'))
const archive = (env, key) => join(root(env), 'downloads', pinned.packs[key].sha256 + (key.startsWith('macos-') ? '.tar.gz' : '.zip'))
const filesize = file => statSync(file, { throwIfNoEntry: false })?.size
const marker = (dir, key) => join(dir, pinned.models[key].sha256 + '.ok')
const hasWeight = (dir, key) => existsSync(marker(dir, key)) && filesize(join(dir, key + '.gguf')) === pinned.models[key].size

export function nativePlan(id, device, cpuOnly = false) {
  // macOS 的同一个 arm64 程序可跑 Metal 和 CPU，无需下载两份。
  if (device.platform === 'darwin' && id === 'qwen3-tts') {
    const arm = device.arch === 'arm64'
    return { backend: arm && !cpuOnly ? 'metal' : 'cpu', packages: [arm ? 'macos-arm64-metal' : 'macos-x64-cpu'], files: weights(id) }
  }
  // Nano 固定用 CPU。Intel UHD 核显不再为安装额外下载 Vulkan。
  const backend = cpuOnly || id === 'moss' || device.ram < 8 || (device.backend === 'cuda' && device.vram < 4) ||
    (device.backend === 'vulkan' && /Intel.*UHD/i.test(device.gpu)) ? 'cpu' : device.backend
  return { backend, packages: [...new Set([...packs.cpu, ...packs[backend]])], files: weights(id) }
}
const cpuPack = id => nativePlan(id, localHardware(), true).packages[0]
function canInstallOffline(env, id, plan, cpuOnly) {
  const [cpu, ...gpu] = plan.packages
  const available = keys => !keys.length || hasRuntime(env, keys[0]) || keys.every(key => offlineFile(env, pinned.packs[key]))
  return available([cpu]) && (cpuOnly || available(gpu)) &&
    plan.files.every(key => hasWeight(modelDir(env, id), key) || offlineFile(env, pinned.models[key]))
}

async function installRuntime(env, files, signal, progress) {
  const [key] = files
  if (hasRuntime(env, key)) return
  const base = join(root(env), 'bin')
  await mkdir(base, { recursive: true })
  const tmp = await mkdtemp(join(base, 'install-'))
  try {
    const dir = join(tmp, 'bin')
    await mkdir(dir)
    const mac = key.startsWith('macos-')
    const tar = mac ? '/usr/bin/tar' : join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
    for (const file of files) {
      const bundle = archive(env, file)
      await downloadAsset(pinned.packs[file], bundle, { env, step: '下载 · ' + file, signal, progress })
      progress({ step: '解压本机语音程序 · ' + file })
      try {
        await exec(tar, ['-xf', bundle, '-C', dir], { windowsHide: true, timeout: 240000, signal })
      } catch (e) {
        signal.throwIfAborted()
        throw Error('解压 ' + file + ' 失败，' + (e.code === 'ENOENT' ? '未找到系统解压工具 tar' : '请检查磁盘空间和目录权限（' + e.code + '）'))
      }
      await remove(bundle)
    }
    signal.throwIfAborted()
    if (!existsSync(join(dir, binaryName(key)))) throw Error('语音程序解压不完整，请检查安全软件的隔离记录')
    await writeFile(join(dir, '.verified'), key)
    await remove(runtime(env, key))
    await rename(dir, runtime(env, key))
  } finally { await remove(tmp) }
}

async function installWeights(env, dir, files, signal, progress) {
  await mkdir(dir, { recursive: true })
  for (const key of files) {
    if (hasWeight(dir, key)) continue
    const asset = pinned.models[key]
    await rm(marker(dir, key), { force: true })
    await downloadAsset(asset, join(dir, key + '.gguf'), { env, signal, progress, step: '下载 · ' + key })
    await writeFile(marker(dir, key), asset.sha256)
  }
}

// 用与 Mac 相同的中文训练模板，保留中文 IP、情绪与语速的组合。
function mingInstruction({ voice, emotion, speed }) {
  const ip = voice ? mingSpeaker(voice, emotion) : null
  const caption = { 序号: 1, 说话人: 'speaker_1', 方言: null, 风格: null, 语速: speed || null, 基频: null, 音量: null,
    情感: emotion || null, BGM: { Genre: null, Mood: null, Instrument: null, Theme: null, ENV: null, SNR: null }, IP: ip }
  return JSON.stringify({ audio_sequence: [caption] }).replace(/:/g, ': ').replace(/,/g, ', ')
}

export function nativeRequest(id, input) {
  const { design, ref, emotion, speed, text, seed } = input
  const request = { id: 'take', text, seed: seed ?? randomInt(1, 2147483647), options: {} }
  let task = design ? 'vdes' : ref ? 'clon' : 'tts'
  if (ref) request.voice_ref = 'reference.wav'
  if (id === 'ming') {
    if (!ref) request.options.zero_speaker_embedding = true
    if (ref?.text) request.options.reference_text = ref.text
    if (design) request.options.instruct = [design, emotion, speed].filter(Boolean).join('，')
    else if (!ref || emotion || speed) request.options.instruct = mingInstruction(input)
  } else if (id === 'voxcpm2' && (design || (ref && input.instruct))) {
    // VoxCPM2 使用文本开头的括号描述目标说话方式。
    if (design) task = 'tts'
    request.text = '(' + (design || input.instruct) + ')' + text
  } else if (id === 'qwen3-tts') {
    if (design) request.options.instruct = design
    else if (ref?.text) request.options.reference_text = ref.text
    else request.options.x_vector_only_mode = true
  }
  const model = id === 'qwen3-tts' ? (design ? 'voicedesign' : 'base') : id
  return { family: families[id], task, model, request }
}

// 同一台电脑串行加载大模型。取消、卸载或退出插件时终止子进程，并清除临时文稿、参考录音和音频。
let queue = Promise.resolve()
const pending = new Map()
export function stopNative(id) {
  for (const [controller, model] of pending) if (!id || model === id) controller.abort()
}
const remove = path => rm(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 })
export async function runNative({ exe, dir, backend, device, id, input, signal, execute = exec }) {
  const tmp = await mkdtemp(join(dir, 'take-'))
  try {
    const { family, task, model, request } = nativeRequest(id, input)
    if (input.ref) await copyFile(input.ref.wav, join(tmp, 'reference.wav'))
    await writeFile(join(tmp, 'request.json'), JSON.stringify([request]), { mode: 0o600 })
    const args = ['--family', family, '--task', task, '--model', join('..', model + '.gguf'), '--backend', backend,
      ...(device ? ['--device-name', device] : []), '--request-sequence', 'request.json', '--out-dir', '.']
    await execute(exe, args, { cwd: tmp, windowsHide: true, timeout: 600000, maxBuffer: 2 ** 22, signal })
    signal?.throwIfAborted()
    const audio = decodeWav(await readFile(join(tmp, 'take.wav')))
    if (!audio?.pcm.length || !audio.sampleRate) throw new Error('没有生成有效音频')
    return audio
  } finally { await remove(tmp) }
}

const failedGPU = new Set()
const devices = new Map()
export function bestDevice(rows, backend) {
  return rows.filter(d => d.backend === backend && ['gpu', 'igpu'].includes(d.type?.toLowerCase()))
    .sort((a, b) => Number(a.type.toLowerCase() === 'igpu') - Number(b.type.toLowerCase() === 'igpu') ||
      (b.memory?.free_bytes ?? 0) - (a.memory?.free_bytes ?? 0))[0]?.name
}
async function gpuDevice(exe, backend, signal, execute) {
  if (devices.has(exe)) return devices.get(exe)
  const { stdout } = await execute(exe, ['--list-devices', '--json'], { windowsHide: true, timeout: 60000, signal })
  const device = bestDevice(JSON.parse(stdout).devices, backend)
  if (device) devices.set(exe, device)
  return device
}

export async function inferNative(env, id, input, signal, execute = exec) {
  signal.throwIfAborted()
  const dir = modelDir(env, id)
  const backend = installedBackend(dir)
  const cpu = binary(env, cpuPack(id))
  const exe = backend === 'cpu' ? cpu : binary(env, packs[backend][0])
  const key = exe + ':' + id
  if (backend !== 'cpu' && !failedGPU.has(key)) {
    try {
      const device = await gpuDevice(exe, backend, signal, execute)
      if (device) return await runNative({ exe, dir, backend, device, id, input, signal, execute })
    } catch { signal.throwIfAborted() }
    failedGPU.add(key)
  }
  try {
    return await runNative({ exe: cpu, dir, backend: 'cpu', id, input, signal, execute })
  } catch (error) {
    signal.throwIfAborted()
    throw new SpeakError({ kind: 'engine', summary: '本机模型合成失败', hint: error.killed ? '请缩短文稿再试' : '请检查内存和本机模型文件，或重新安装模型' })
  }
}
function installedBackend(dir) {
  try {
    const value = readFileSync(join(dir, '.backend'), 'utf8')
    if (Object.hasOwn(packs, value)) return value
  } catch { /* 未装好 */ }
  return 'cpu'
}

let changing = false
export function nativeModel(id, name, about) {
  const size = weights(id).reduce((sum, key) => sum + pinned.models[key].size, 0)
  const installed = env => {
    const dir = modelDir(env, id)
    return hasRuntime(env, cpuPack(id)) && existsSync(join(dir, '.backend')) && weights(id).every(key => hasWeight(dir, key))
  }
  let cpuOnly = false
  let removing = false
  let warning = ''
  const setup = installer(name, async (env, signal, progress) => {
    changing = true
    warning = ''
    try {
      const plan = nativePlan(id, await detectHardware(), cpuOnly)
      const dir = modelDir(env, id)
      const [cpu, ...gpu] = plan.packages
      const stage = (index, title) => data => progress({
        ...data, step: (index + 1) + '/' + (gpu.length ? 3 : 2) + ' ' + title + ' · ' + data.step,
      })
      await installRuntime(env, [cpu], signal, stage(0, '运行程序'))
      let backend = plan.backend
      if (gpu.length) {
        try {
          await installRuntime(env, gpu, signal, stage(1, '可选加速'))
        } catch (e) {
          signal.throwIfAborted()
          warning = backend.toUpperCase() + ' 加速组件安装失败，已改用 CPU。' + e.message
          backend = 'cpu'
        }
      }
      const report = stage(gpu.length ? 2 : 1, warning ? '模型（改用 CPU）' : '模型')
      await installWeights(env, dir, plan.files, signal, report)
      signal.throwIfAborted()
      await writeFile(join(dir, '.backend'), backend)
      const exe = binary(env, backend === 'cpu' ? cpu : packs[backend][0])
      failedGPU.delete(exe + ':' + id)
      devices.delete(exe)
    } finally { changing = false }
  })
  function status(env = process.env) {
    const dir = modelDir(env, id)
    if (removing) return { ready: false, reason: '正在删除 ' + name }
    const { installing } = setup.state()
    if (installing) return { ready: false, reason: '正在安装 ' + name + '，' + installing.step }
    if (!installed(env)) return { ready: false, reason: '尚未安装 ' + name, fix: '请到「本机与在线服务」下载模型' }
    return { ready: true, where: dir, own: true }
  }
  return {
    note: about, status, modelBytes: size, setup: { type: 'install' }, stop: () => stopNative(id),
    installInfo(env = process.env) {
      const dir = modelDir(env, id)
      const ready = installed(env)
      const plan = nativePlan(id, localHardware())
      const backend = ready ? installedBackend(dir) : plan.backend
      const [cpu, ...gpu] = plan.packages
      const bytesLeft = plan.files.filter(key => !hasWeight(dir, key)).reduce((n, key) =>
        n + remaining(join(dir, key + '.gguf'), pinned.models[key]), 0)
      const bytes = keys => !keys.length || hasRuntime(env, keys[0]) ? 0 :
        keys.reduce((n, key) => n + remaining(archive(env, key), pinned.packs[key]), 0)
      const exe = binary(env, backend === 'cpu' ? cpu : packs[backend][0])
      return { supported: true, about, sizeBytes: size, installed: ready, own: ready, where: ready ? dir : '',
        offline: !ready && canInstallOffline(env, id, plan, false), offlineCPU: !ready && canInstallOffline(env, id, plan, true),
        remainingBytes: bytesLeft, partial: !ready && (existsSync(dir) || plan.packages.some(key => existsSync(archive(env, key) + '.part'))),
        backend: failedGPU.has(exe + ':' + id) ? 'cpu' : backend, warning: ready ? warning : '',
        runtimeBytes: bytes([cpu]) + bytes(gpu), cpuBytes: bytes([cpu]), ...setup.state() }
    },
    async install(env = process.env, options = {}) {
      if (installed(env) || setup.state().installing) return status(env)
      if (changing) throw new Error('正在处理另一个本机模型，请等它完成后再试')
      cpuOnly = options.cpuOnly === true
      setup.start(env)
      return status(env)
    },
    cancelInstall: setup.cancel,
    async uninstall(env = process.env) {
      if (changing) throw new Error('正在安装，请先取消或等装完')
      changing = removing = true
      try {
        stopNative(id)
        await queue
        await remove(modelDir(env, id))
        const used = new Set()
        for (const model of Object.keys(families)) {
          const dir = modelDir(env, model)
          if (!existsSync(join(dir, '.backend'))) continue
          used.add(cpuPack(model))
          const backend = installedBackend(dir)
          if (backend !== 'cpu') used.add(packs[backend][0])
        }
        for (const key of Object.keys(pinned.packs)) {
          if (!used.has(key)) await remove(runtime(env, key))
        }
        for (const key of nativePlan(id, localHardware()).packages) await remove(archive(env, key) + '.part')
        warning = ''
      } finally { changing = removing = false }
      return status(env)
    },
    async generate(input, deps = {}, signal) {
      const env = deps.env ?? process.env
      const st = status(env)
      if (!st.ready) throw new SpeakError({ kind: 'engine', summary: st.reason, hint: st.fix })
      const controller = new AbortController()
      const abort = signal ? AbortSignal.any([controller.signal, signal]) : controller.signal
      pending.set(controller, id)
      const task = queue.then(() => inferNative(env, id, input, abort)).finally(() => pending.delete(controller))
      queue = task.catch(() => {})
      return task
    },
  }
}
