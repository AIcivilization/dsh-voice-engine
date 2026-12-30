// lib/engine/ming-install.js — 下载安装本机 Ming（只在 Apple 芯片、macOS 14 以上）
//
// Ming 模型在 ming/model，ming/env 是与 MOSS Nano、VoxCPM2 共用的运行环境。
//   1. 下载固定版本的 uv（校验 SHA-256），用它建 Python 3.12 环境
//   2. 按 python/ming-requirements.txt 装 mlx-audio（每个包固定版本、带校验值；默认源不通就换国内镜像，校验值不变）
//   3. 逐个下载模型文件（约 1.6 GB），每个核对大小和 SHA-256；几个下载地址轮流试，中断了下次接着下
// 在后台装，进度看 installState()。

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { paths } from '../config.js'

const REQUIREMENTS = fileURLToPath(new URL('../../python/ming-requirements.txt', import.meta.url))

/** 模型：Ming-3.0-tts-0.5B 的 MLX 8 位版（inclusionAI，MIT），固定到一次提交 */
const MODEL = {
  repo: 'mlx-community/Ming-3.0-tts-0.5B-8bit',
  revision: 'd0d1da6f627e4b3f20cc2db6ba4aee86d45343ad',
  sources: [
    'https://github.com/AIcivilization/dsh-her/releases/download/ming-model-1/',
    'https://huggingface.co/mlx-community/Ming-3.0-tts-0.5B-8bit/resolve/d0d1da6f627e4b3f20cc2db6ba4aee86d45343ad/',
    'https://hf-mirror.com/mlx-community/Ming-3.0-tts-0.5B-8bit/resolve/d0d1da6f627e4b3f20cc2db6ba4aee86d45343ad/',
  ],
  files: [
    { name: 'LICENSE', size: 1067, sha256: '2872f1918dfc04fdeb7f5d66d8d1b773594c9375e7c8f7bda39780bb97ad4fba' },
    { name: 'README.md', size: 4360, sha256: '0af63591f3ab08d8e057330477928692ce8a4234618aacd4f2a0095c5d50bda9' },
    { name: 'added_tokens.json', size: 1785, sha256: '34394b1e16d7da2db16618bd43a0f970902ade0075480bcd812fe62d559ec319' },
    { name: 'campplus.safetensors', size: 27699096, sha256: 'a479586bd8f8f96cdb414eaa2fa07c6cd54d6d1636562e2d75a0211cb3b0a6fd' },
    { name: 'config.json', size: 6087, sha256: '8ea3e685a870fd1a535d3b4a4c975fc20c4fca56e67acdef06fe40004064c73b' },
    { name: 'merges.txt', size: 1671853, sha256: '8831e4f1a044471340f7c0a83d7bd71306a5b867e95fd870f74d0c5308a904d5' },
    { name: 'model.safetensors', size: 1573366591, sha256: 'e88a4b53cb5b705703e961389f3d7f0e8b72c240b4dad796bf9961cc018971fc' },
    { name: 'model.safetensors.index.json', size: 201850, sha256: 'f59991abebed1a4f798a9488568af496d925e6eea507450aa8051a06f475a2ce' },
    { name: 'special_tokens_map.json', size: 2726, sha256: '2c2ec51b9da5db654ac20de8310350d0c9c1a65918ae0181b80dacd2919b4fc3' },
    { name: 'tokenizer.json', size: 11431389, sha256: '87d54ca3b44ea2f822ba39a0a45cb1b61644bd6606d9d3536dea75367bffb06d' },
    { name: 'tokenizer_config.json', size: 16260, sha256: '12d6162c815edef24f8606e65b60d43fe0d92b0a4e150a0db8fa01c523aaf36a' },
    { name: 'vocab.json', size: 2776833, sha256: 'ca10d7e9fb3ed18575dd1e277a2579c16d108e32f27439684afa0e10b1440910' },
  ],
}
export const MODEL_BYTES = MODEL.files.reduce((n, f) => n + f.size, 0)

const UV = { version: '0.11.26', file: 'uv-aarch64-apple-darwin.tar.gz', sha256: '8f7fbf1708399b921857bce71e1d60f0d3ccf52a30caebc1c1a2f175dce13ab6' }
const PYPI_MIRROR = 'https://pypi.tuna.tsinghua.edu.cn/simple'
const PYTHON_MIRROR = 'https://registry.npmmirror.com/-/binary/python-build-standalone'

export const ownRoot = (env = process.env) => join(paths(env).root, 'ming')
const uvHome = (env) => join(paths(env).root, 'uv')
const pythonOf = (root) => join(root, 'env', 'bin', 'python3')

export function run(cmd, args, { timeout, env, signal }) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout, maxBuffer: 8 << 20, env: { ...process.env, ...env }, signal }, (err, stdout, stderr) => {
      if (err) return reject(new Error(String(stderr || err.message).trim().split('\n').slice(-2).join(' ')))
      return resolve(String(stdout))
    })
  })
}

/** 下载一个文件，大小和 SHA-256 都对才换上 */
export async function download(url, target, want, onProgress, signal) {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.any([AbortSignal.timeout(3600000), signal]) })
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
  const hash = createHash('sha256')
  let got = 0
  const meter = new Transform({
    transform(c, _e, cb) {
      got += c.length
      if (got > want.size) return cb(new Error('下载的文件超过预期大小'))
      hash.update(c)
      onProgress(got)
      cb(null, c)
    },
  })
  const part = `${target}.part`
  try {
    await pipeline(Readable.fromWeb(res.body), meter, createWriteStream(part), { signal })
    if (got !== want.size || hash.digest('hex') !== want.sha256) throw new Error('下载的文件校验不对')
    await rename(part, target)
  } finally {
    await rm(part, { force: true })
  }
}

async function installUv(home, signal) {
  const dir = join(home, UV.version)
  const find = () => [join(dir, 'uv'), join(dir, 'uv-aarch64-apple-darwin', 'uv')].find((p) => existsSync(p))
  if (find()) return find()
  const res = await fetch(`https://github.com/astral-sh/uv/releases/download/${UV.version}/${UV.file}`, { redirect: 'follow', signal: AbortSignal.any([AbortSignal.timeout(300000), signal]) })
  if (!res.ok) throw new Error(`下载 uv 失败（HTTP ${res.status}）`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (createHash('sha256').update(bytes).digest('hex') !== UV.sha256) throw new Error('下载的 uv 校验不对，没有使用')
  await mkdir(dir, { recursive: true })
  const archive = join(dir, UV.file)
  await writeFile(archive, bytes)
  await run('tar', ['-xzf', archive, '-C', dir], { timeout: 120000, signal })
  await rm(archive, { force: true })
  if (!find()) throw new Error('uv 解压后找不到')
  return find()
}

export async function downloadModel(dir, onProgress, signal, model = MODEL) {
  await mkdir(dir, { recursive: true })
  const verified = join(dir, '.verified')
  const version = model.repo + '@' + model.revision
  if ((await readFile(verified, 'utf8').catch(() => '')).trim() === version) return
  const checkedFile = join(dir, '.checked.json')
  let checked = new Set()
  try {
    checked = new Set(JSON.parse(await readFile(checkedFile, 'utf8')))
  } catch {
    // 第一次
  }
  let done = 0
  for (const f of model.files) {
    const target = join(dir, f.name)
    if (checked.has(f.sha256) && existsSync(target) && (await stat(target)).size === f.size) {
      done += f.size
      onProgress(done)
      continue
    }
    const before = done
    let last = null
    for (const src of model.sources) {
      if (signal.aborted) throw new Error('已取消')
      try {
        await download(src + f.name, target, f, (got) => onProgress(before + got), signal)
        last = null
        break
      } catch (error) {
        last = error
      }
    }
    if (last) throw new Error(`下载 ${f.name} 失败：${last.message}`)
    done = before + f.size
    checked.add(f.sha256)
    await writeFile(checkedFile, JSON.stringify([...checked]))
  }
  signal.throwIfAborted()
  await writeFile(verified, version + '\n')
  await rm(checkedFile, { force: true })
}

// 为兼容旧安装，三个 MLX 模型共用原 ming/env。只安装 MOSS 或 Vox 时不下载 Ming 权重。
export const mlxPython = env => pythonOf(ownRoot(env))
export const runtimeReady = env => existsSync(mlxPython(env)) && (
  existsSync(join(ownRoot(env), 'env', '.mlx-ready')) || existsSync(join(ownRoot(env), 'model', '.verified'))
)

export async function installRuntime(env, signal, progress) {
  if (runtimeReady(env)) {
    await writeFile(join(ownRoot(env), 'env', '.mlx-ready'), 'mlx-audio 0.6.3')
    return
  }
  const root = ownRoot(env)
  const home = uvHome(env)
  const uvEnv = { UV_PYTHON_INSTALL_DIR: join(home, 'python'), UV_CACHE_DIR: join(home, 'cache'), UV_NO_CONFIG: '1' }
  progress({ step: '准备 Python（第一次约 1 分钟）' })
  const uv = await installUv(home, signal)
  if (!existsSync(pythonOf(root))) {
    try {
      await run(uv, ['venv', '--quiet', '--python', '3.12', join(root, 'env')], { timeout: 600000, env: uvEnv, signal })
    } catch {
      if (signal.aborted) throw new Error('已取消')
      await run(uv, ['venv', '--quiet', '--python', '3.12', join(root, 'env')], { timeout: 600000, env: { ...uvEnv, UV_PYTHON_INSTALL_MIRROR: PYTHON_MIRROR }, signal })
    }
  }
  progress({ step: '安装语音程序（约 450 MB）' })
  const pip = (extra = {}) => run(uv, ['pip', 'install', '--quiet', '--require-hashes', '--python', pythonOf(root), '-r', REQUIREMENTS], { timeout: 1800000, env: { ...uvEnv, ...extra }, signal })
  try {
    await pip()
  } catch {
    if (signal.aborted) throw new Error('已取消')
    progress({ step: '安装语音程序（约 450 MB，换国内镜像）' })
    await pip({ UV_INDEX_URL: PYPI_MIRROR })
  }
  await rm(uvEnv.UV_CACHE_DIR, { recursive: true, force: true }) // 装好了，下载缓存不要了
  await writeFile(join(root, 'env', '.mlx-ready'), 'mlx-audio 0.6.3')
}

// MLX 共用解释器，串行安装，避免取消或卸载时删到另一份正在使用的环境。
let mlxBusy = false
export function installer(name, install, mlx = false) {
  let installing = null
  let lastError = ''
  let aborter
  const state = () => ({ installing: installing ? { ...installing } : null, error: installing ? '' : lastError })
  function start(env = process.env) {
    if (installing) return state()
    if (mlx && mlxBusy) throw new Error('正在安装另一个本机模型，请等它完成后再试')
    if (mlx) mlxBusy = true
    lastError = ''
    aborter = new AbortController()
    installing = { step: '准备' }
    install(env, aborter.signal, progress => { installing = progress })
      .catch(error => { lastError = aborter.signal.aborted ? '已取消安装，再点一次可继续' : '安装 ' + name + ' 失败，' + error.message })
      .finally(() => { installing = null; aborter = null; if (mlx) mlxBusy = false })
    return state()
  }
  return { state, start, cancel: () => { aborter?.abort(); return state() } }
}

const ming = installer('Ming', async (env, signal, progress) => {
  await installRuntime(env, signal, progress)
  await downloadModel(join(ownRoot(env), 'model'), done => progress({ step: '下载声音模型（约 1.6 GB）', done, total: MODEL_BYTES }), signal)
}, true)
export const installState = ming.state
export const startInstall = ming.start
export const cancelInstall = ming.cancel

export async function removeMlxModel(id, env, stop) {
  if (mlxBusy) throw new Error('正在安装，先取消或等装完')
  mlxBusy = true
  try {
    stop?.()
    await rm(join(paths(env).root, id, 'model'), { recursive: true, force: true })
    if (!['ming', 'moss', 'voxcpm2'].some(key => existsSync(join(paths(env).root, key, 'model', '.verified')))) {
      await rm(join(ownRoot(env), 'env'), { recursive: true, force: true })
      await rm(uvHome(env), { recursive: true, force: true })
    }
  } finally { mlxBusy = false }
}
export const uninstall = (env = process.env, stop) => removeMlxModel('ming', env, stop)
