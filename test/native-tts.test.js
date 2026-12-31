import assert from 'node:assert/strict'
import { test } from 'node:test'
import { access, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { makeEnv } from './helpers.js'
import { bestDevice, inferNative, nativeRequest, runNative, nativeModel, nativePlan } from '../lib/engine/native-tts.js'
import pinned from '../lib/engine/native-assets.json' with { type: 'json' }
import { valley } from '../lib/engine/providers/references.js'
import { wavFromPcm } from '../lib/speak.js'

const gpu = { backend: 'cuda', ram: 16, vram: 8 }
test('Windows 免 Python 安装计划包含 CPU 后备、配套 GPU 库和固定校验值', () => {
  for (const asset of Object.values({ ...pinned.packs, ...pinned.models })) {
    assert.match(asset.sha256, /^[a-f0-9]{64}$/)
    assert.ok(asset.size > 0)
    assert.match(asset.url, /^https:\/\/(github\.com\/0xShug0\/audio\.cpp\/releases\/download\/v[\d.-]+preview\/|huggingface\.co\/audio-cpp\/[^/]+\/resolve\/[a-f0-9]{40}\/)/)
  }
  assert.deepEqual(nativePlan('ming', gpu).packages, ['cpu-portable', 'cuda12.4', 'cudart'])
  assert.deepEqual(nativePlan('moss', gpu).packages, ['cpu-portable'])
  assert.equal(nativePlan('ming', { ...gpu, vram: 2 }).backend, 'cpu')
  assert.equal(nativePlan('voxcpm2', gpu, true).backend, 'cpu')
  assert.deepEqual(nativePlan('voxcpm2', { ...gpu, backend: 'vulkan' }).packages, ['cpu-portable', 'vulkan-portable'])
  assert.deepEqual(nativePlan('qwen3-tts', gpu).files, ['base', 'voicedesign'])
  const uhd = { platform: 'win32', backend: 'vulkan', gpu: 'Intel(R) UHD Graphics 730', ram: 16 }
  for (const id of ['ming', 'moss', 'qwen3-tts', 'voxcpm2']) assert.deepEqual(nativePlan(id, uhd).packages, ['cpu-portable'])
})
test('Mac 的 Qwen3-TTS 按架构选择同一程序的 Metal 与 CPU，复用 Base 和 VoiceDesign', () => {
  const mac = { platform: 'darwin', arch: 'arm64', ram: 16 }
  const plan = nativePlan('qwen3-tts', mac)
  assert.deepEqual(plan, { backend: 'metal', packages: ['macos-arm64-metal'], files: ['base', 'voicedesign'] })
  assert.deepEqual(nativePlan('qwen3-tts', mac, true), { ...plan, backend: 'cpu' })
  assert.deepEqual(nativePlan('qwen3-tts', { ...mac, arch: 'x64' }), { ...plan, backend: 'cpu', packages: ['macos-x64-cpu'] })
  assert.equal(bestDevice([{ name: 'MTL0', backend: 'metal', type: 'gpu' }], 'metal'), 'MTL0')
})
test('原生 Ming 同时保留 IP、情绪、档位，录音、设计和 Qwen 权重按用途分开', () => {
  const input = { text: '测试', voice: '灵阅川_中性', emotion: '愤怒', speed: '慢速' }
  const result = nativeRequest('ming', input)
  const [caption] = JSON.parse(result.request.options.instruct).audio_sequence
  assert.deepEqual([caption.IP, caption.情感, caption.语速], ['灵阅川_生气', '愤怒', '慢速'])
  assert.equal(result.request.options.zero_speaker_embedding, true)
  const ref = { wav: valley, text: '原稿' }
  const clone = nativeRequest('ming', { ref, text: input.text })
  assert.equal(clone.task, 'clon')
  assert.equal(clone.request.options.reference_text, ref.text)
  assert.equal(clone.request.options.zero_speaker_embedding, undefined)
  const design = { text: input.text, design: '清晰的青年女声' }
  assert.equal(nativeRequest('ming', design).task, 'vdes')
  assert.equal(nativeRequest('voxcpm2', design).request.text, '(清晰的青年女声)测试')
  assert.equal(nativeRequest('qwen3-tts', design).model, 'voicedesign')
  const base = nativeRequest('qwen3-tts', { text: input.text, ref: { wav: valley } })
  assert.equal(base.model, 'base')
  assert.equal(base.request.options.x_vector_only_mode, true)
})
test('模拟原生进程的 UTF-8 文稿、参考、PCM 回读、取消和清理，文稿不出现在命令行', async t => {
  const { home } = await makeEnv()
  t.after(() => rm(home, { recursive: true, force: true }))
  const dir = join(home, '中文 路径')
  await mkdir(dir)
  const input = { text: '今天 "你好" & --out xxx', seed: 43, ref: { wav: valley } }
  const opts = { exe: 'audiocpp_cli.exe', dir, backend: 'vulkan', device: 'Vulkan0', id: 'moss', input }
  const check = async (exe, args, { cwd, windowsHide }) => {
    assert.equal(exe, opts.exe)
    assert.equal(windowsHide, true)
    assert.ok(!args.join(' ').includes('今天'))
    assert.ok(args.includes('Vulkan0'))
    const [request] = JSON.parse(await readFile(join(cwd, 'request.json')))
    assert.equal(request.text, input.text)
    assert.equal(request.seed, 43)
    await access(join(cwd, request.voice_ref))
    await writeFile(join(cwd, 'take.wav'), wavFromPcm(Buffer.alloc(800), 16000))
  }
  const audio = await runNative({ ...opts, execute: check })
  assert.equal(audio.pcm.length, 800)
  assert.equal(audio.sampleRate, 16000)
  const ac = new AbortController()
  await assert.rejects(runNative({ ...opts, signal: ac.signal, execute: () => ac.abort() }), { name: 'AbortError' })
  await assert.rejects(runNative({ ...opts, execute: () => { throw Error('failed') } }), /failed/)
  assert.deepEqual(await readdir(dir), [])
})
test('缺文件或未完成的模型不报告就绪，不会偷偷请求云端', async t => {
  const { env, home } = await makeEnv()
  t.after(() => rm(home, { recursive: true, force: true }))
  const model = nativeModel('qwen3-tts', 'Qwen3-TTS', '测试')
  const info = model.installInfo(env)
  assert.equal(info.sizeBytes, pinned.models.base.size + pinned.models.voicedesign.size)
  assert.equal(info.installed, false)
  await assert.rejects(model.generate({ text: '你好' }, { env }), /尚未安装/)
})

test('Vulkan 可使用核显，优先独显；驱动失败只重试同一模型的 CPU，取消后不再重试', async t => {
  const { env, home } = await makeEnv()
  t.after(() => rm(home, { recursive: true, force: true }))
  const devices = [
    { name: 'Vulkan0', backend: 'vulkan', type: 'igpu', memory: { free_bytes: 200 } },
    { name: 'Vulkan1', backend: 'vulkan', type: 'gpu', memory: { free_bytes: 100 } },
  ]
  assert.equal(bestDevice(devices.slice(0, 1), 'vulkan'), 'Vulkan0')
  assert.equal(bestDevice(devices, 'vulkan'), 'Vulkan1')
  assert.equal(bestDevice(devices, 'cuda'), undefined)
  const dir = join(home, 'dsh-voice-engine', 'audio-cpp', 'models')
  const calls = []
  for (const id of ['ming', 'voxcpm2']) {
    await mkdir(join(dir, id), { recursive: true })
    await writeFile(join(dir, id, '.backend'), 'vulkan')
    const ac = new AbortController()
    const execute = async (exe, args, { cwd }) => {
      if (args.includes('--list-devices')) return { stdout: JSON.stringify({ devices }) }
      const backend = args[args.indexOf('--backend') + 1]
      calls.push([id, backend])
      assert.equal(args[args.indexOf('--model') + 1], join('..', id + '.gguf'))
      if (backend === 'vulkan') {
        if (id === 'voxcpm2') ac.abort()
        throw Error('driver unavailable')
      }
      await writeFile(join(cwd, 'take.wav'), wavFromPcm(Buffer.alloc(3200), 16000))
    }
    const run = () => inferNative(env, id, { text: '本机试读' }, ac.signal, execute)
    if (id === 'ming') {
      assert.equal((await run()).sampleRate, 16000)
      await run()
    } else await assert.rejects(run(), { name: 'AbortError' })
  }
  assert.deepEqual(calls, [['ming', 'vulkan'], ['ming', 'cpu'], ['ming', 'cpu'], ['voxcpm2', 'vulkan']])
})
