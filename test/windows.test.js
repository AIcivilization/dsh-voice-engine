import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { wavFromPcm } from '../lib/speak.js'
import { createWindowsProvider, playWindowsWav, supportsSapi } from '../lib/engine/windows.js'
import { getProvider } from '../lib/engine/registry.js'

const env = { SystemRoot: 'C:\\中文 路径\\Windows' }
const voice = { id: 'HKEY_LOCAL_MACHINE\\微软\\音色', name: '晓雅', gender: 'Female', culture: 'zh-CN' }
function mock({ list = [voice, voice], hang, pcm = Buffer.alloc(32000) } = {}) {
  const calls = []
  let killed = 0
  function spawnImpl(bin, args, options) {
    const child = new EventEmitter()
    child.stdin = new PassThrough()
    child.stdout = new PassThrough()
    child.kill = () => { killed++ }
    child.stdin.once('data', buf => {
      const data = JSON.parse(buf.toString('utf8'))
      calls.push({ bin, args, options, data })
      if (hang === data.op) return
      child.stdout.end(data.op === 'list' ? Buffer.from(JSON.stringify(list)) : pcm)
      setImmediate(() => child.emit('close', 0))
    })
    return child
  }
  return { calls, spawnImpl, killed: () => killed }
}

test('仅 Windows x64 登记 SAPI，默认关闭，中文音色编号稳定，脚本没有拼接用户内容', async () => {
  assert.equal(Boolean(getProvider('windows')), supportsSapi())
  assert.equal(supportsSapi('win32', 'x64'), true)
  assert.equal(supportsSapi('win32', 'arm64'), false)
  assert.equal(supportsSapi('linux', 'x64'), false)
  const fake = mock()
  const p = createWindowsProvider(fake)
  assert.equal(p.defaultOn, false)
  await Promise.all([p.setup.load(env), p.setup.load(env)])
  assert.equal(fake.calls.length, 1)
  assert.equal(p.status().ready, true)
  const [v] = p.voices()
  assert.equal(p.voices().length, 1)
  assert.equal(v.gender, 'female')
  assert.equal(v.lang, 'zh')
  assert.equal(v.dialect, 'zh-CN')
  assert.equal(p.findVoice('晓雅').id, v.id)
  assert.ok(!v.id.includes('HKEY'))
  const text = '早上好！中文引号“”\n"$变量" <标签>'
  const { pcm, sampleRate } = await p.synthesize({ text, voice: v.id, speed: 2 }, { env })
  const wav = wavFromPcm(pcm, sampleRate)
  assert.equal(wav.readUInt16LE(22), 1)
  assert.equal(wav.readUInt16LE(34), 16)
  assert.equal(wav.readUInt32LE(24), 16000)
  assert.equal(wav.length, 32044)
  await playWindowsWav(wav, { ...fake, env })
  const [list, speech, play] = fake.calls
  assert.equal(list.bin, 'C:\\中文 路径\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe')
  assert.equal(speech.options.shell, false)
  assert.deepEqual(speech.args, list.args)
  assert.deepEqual(speech.data, { op: 'speak', text, voice: voice.id, rate: 5 })
  assert.equal(play.data.wav, wav.toString('base64'))
  await p.setup.load(env)
  assert.equal(p.voices()[0].id, v.id)
})

test('空目录、无效音频、取消和超时均能结束，不自动换声', async () => {
  const empty = createWindowsProvider(mock({ list: [] }))
  await empty.setup.load(env)
  assert.equal(empty.status().ready, false)
  assert.ok(empty.status().fix)
  await assert.rejects(empty.synthesize({ voice: '不存在' }), /不可用/)
  const broken = createWindowsProvider(mock({ pcm: Buffer.alloc(1) }))
  await broken.setup.load(env)
  await assert.rejects(broken.synthesize({ text: '短句', voice: broken.voices()[0].id }), /完整/)
  const fake = mock({ hang: 'speak' })
  const p = createWindowsProvider({ ...fake, timeoutMs: 100 })
  await p.setup.load(env)
  const controller = new AbortController()
  const opts = { text: '短句', voice: p.voices()[0].id, signal: controller.signal }
  const pending = p.synthesize(opts)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  await assert.rejects(p.synthesize(opts), { name: 'AbortError' })
  await assert.rejects(p.synthesize({ ...opts, signal: undefined }), /超时/)
  assert.equal(fake.killed(), 2)
})
