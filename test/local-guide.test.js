import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHandlers } from '../lib/routes.js'
import { localGuide, windowsGPU } from '../lib/engine/local-guide.js'
import { currentVoice, draftPurpose } from '../src/client/studio/composition.js'
import { makeEnv } from './helpers.js'

const all = ['ming', 'moss', 'voxcpm2', 'kokoro-onnx', 'qwen3-tts'].map(id => ({
  id, name: id, kind: 'local', cost: 'free', ready: true, on: true, setup: { installable: true },
  capabilities: { design: !['moss', 'kokoro-onnx'].includes(id), clone: id !== 'kokoro-onnx' },
  voices: [{ code: id + ':first', status: 'ok' }],
}))
const laptop = { platform: 'win32', arch: 'x64', backend: 'cpu', ram: 8 }
const desktop = { ...laptop, backend: 'cuda', ram: 32, vram: 12 }
test('Windows 显卡探测只读本机，兼容多显卡、旧驱动、无权限和核显', async () => {
  const cards = await windowsGPU(async () => 'NVIDIA GTX, 4096, 551.61\r\nNVIDIA RTX, 12288, 580.41', true)
  assert.deepEqual(cards, { gpu: 'NVIDIA RTX', backend: 'cuda', vram: 12 })
  const other = await windowsGPU(async file => file.endsWith('nvidia-smi.exe') ? 'NVIDIA RTX, 8192, 510.2' : 'Intel UHD Graphics\r\nAMD Radeon RX 7800 XT', true)
  assert.deepEqual(other, { gpu: 'AMD Radeon RX 7800 XT', backend: 'vulkan' })
  assert.deepEqual(await windowsGPU(async () => { throw Error('denied') }, true), { backend: 'cpu' })
  const integrated = localGuide(all, { ...laptop, ram: 32, gpu: 'Intel UHD', backend: 'vulkan' })
  assert.equal(integrated.ranks.read[0], 'moss')
  assert.equal(integrated.ranks.design.includes('qwen3-tts'), false)
})
test('六种用途按设备、显存和可用能力排序，保留手选和关闭过的来源', () => {
  const low = localGuide(all, laptop)
  const high = localGuide(all, desktop)
  const mac = localGuide(all.slice(0, 4), { platform: 'darwin', arch: 'arm64', ram: 16 })
  assert.equal(low.ranks.read[0], 'moss')
  assert.equal(high.ranks.read[0], 'qwen3-tts')
  assert.equal(high.ranks.book[0], 'moss')
  assert.equal(high.ranks.design[0], 'qwen3-tts')
  assert.equal(high.ranks.clone[0], 'qwen3-tts')
  assert.equal(localGuide(all, desktop, { 'qwen3-tts': false }).ranks.clone[0], 'voxcpm2')
  assert.equal(localGuide(all, { ...desktop, vram: 6 }).ranks.read[0], 'ming')
  assert.equal(mac.ranks.video[0], 'ming')
  assert.equal(mac.ranks.dialogue[0], 'ming')
  const apple = localGuide(all, { platform: 'darwin', arch: 'arm64', ram: 16 })
  for (const use of ['read', 'design', 'clone']) assert.equal(apple.ranks[use][0], 'qwen3-tts')
  const smallMac = localGuide(all, { platform: 'darwin', arch: 'arm64', ram: 8 })
  assert.notEqual(smallMac.ranks.read[0], 'qwen3-tts')
  assert.ok(smallMac.models.some(m => m.id === 'qwen3-tts'))
  for (const guide of [low, high, mac]) {
    assert.equal(Object.keys(guide.ranks).length, 6)
    assert.ok(guide.models.some(m => m.id === 'kokoro-onnx'))
    assert.ok(!Object.values(guide.ranks).flat().includes('kokoro-onnx'))
    assert.ok(!guide.ranks.design.includes('moss'))
  }
  const limited = localGuide(all.map(p => ({ ...p, supported: p.id !== 'voxcpm2' })), desktop, { ming: false })
  assert.ok(!limited.models.some(m => m.id === 'voxcpm2'))
  assert.ok(limited.models.some(m => m.id === 'ming'))
  assert.ok(!Object.values(limited.ranks).flat().includes('ming'))
  assert.equal(limited.ranks.video[0], 'moss')
})
test('创作页从文稿推断用途，模型推荐不会顶掉已选、缺失或指定的默认音色', () => {
  assert.equal(draftPurpose('project', '甲：你好\n乙：再见'), 'dialogue')
  assert.equal(draftPurpose('project', '标题：你好\n好久不见'), 'read')
  assert.equal(draftPurpose('book'), 'book')
  assert.equal(draftPurpose('timed'), 'video')
  const data = { guide: localGuide(all, desktop), providers: all, default: { code: 'kokoro-onnx:first' } }
  assert.equal(currentVoice(data, '', 'read').provider.id, 'qwen3-tts')
  assert.equal(currentVoice(data, 'ming:first', 'read').provider.id, 'ming')
  assert.equal(currentVoice(data, '', 'video').provider.id, 'ming')
  assert.equal(currentVoice(data, '', 'book').provider.id, 'moss')
  assert.equal(currentVoice(data, 'kokoro-onnx:first', 'video').provider.id, 'kokoro-onnx')
  assert.equal(currentVoice(data, 'missing:voice', 'video').ready, false)
  data.providers = all.filter(p => p.id !== 'ming')
  assert.equal(currentVoice(data, '', 'video').provider.id, 'moss')
  data.default.chosen = true
  assert.equal(currentVoice(data, '', 'book').provider.id, 'kokoro-onnx')
})
test('模型未装时仍可听固定样音，不调用在线服务，不接受路径；各页过滤不兼容来源', async () => {
  const { env } = await makeEnv()
  const { actions, audio } = createHandlers({ env, fetchImpl: () => assert.fail('unexpected network') })
  const play = modelSample => audio(new Request('http://localhost/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ modelSample }) }))
  for (const p of all) {
    const response = await play(p.id)
    assert.equal(response.headers.get('content-type'), 'audio/mpeg')
    assert.equal(response.headers.get('x-xfyun-charged'), '0')
    assert.ok((await response.arrayBuffer()).byteLength > 20000)
  }
  assert.equal((await play('../../config')).status, 404)
  const status = await actions.status()
  const voices = await actions.studioVoices()
  assert.deepEqual(voices.guide, status.guide)
  assert.ok(status.providers.every(p => p.supported !== false))
  const models = status.guide.models.map(m => m.id)
  assert.ok((await actions.designInfo()).providers.every(p => models.includes(p.id) && p.capabilities.design))
})
