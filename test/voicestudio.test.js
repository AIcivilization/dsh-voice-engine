// test/voicestudio.test.js — VoiceStudio 来源：找到它、在后台拉起来、还没设置好时说清楚、列它的声音、合成。
// 用一个本机的假 VoiceStudio 后台（同样的接口），不需要真装 VoiceStudio

import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { test } from 'node:test'
import { wavFromPcm } from '../lib/speak.js'
import { _resetVoiceStudio, findApp, readDiscovery, voiceStudioSpeak } from '../lib/engine/voicestudio.js'
import provider from '../lib/engine/providers/voicestudio.js'
import { createActions } from '../lib/routes.js'
import { makeEnv } from './helpers.js'

/** 假的 VoiceStudio 后台：/health、/v1/audio/voices、/v1/audio/speech */
async function fakeBackend({ profiles = [{ voice_id: 'p1', name: '我的声音', language: 'zh' }] } = {}) {
  const requests = []
  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      requests.push({ method: req.method, url: req.url, body: chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null })
      if (req.url === '/health') {
        res.writeHead(200, { 'content-type': 'application/json', 'x-omnivoice-backend': '1' })
        return res.end(JSON.stringify({ status: 'ok', version: '9.9.9' }))
      }
      if (req.url === '/v1/audio/voices') {
        res.writeHead(200, { 'content-type': 'application/json' })
        return res.end(JSON.stringify({ voices: [{ voice_id: 'alloy', name: 'Alloy', type: 'openai_alias' }, ...profiles.map((p) => ({ ...p, type: 'profile' }))] }))
      }
      if (req.url === '/v1/audio/speech') {
        const pcm = Buffer.alloc(24000 * 2) // 1 秒
        for (let i = 0; i < 24000; i += 1) pcm.writeInt16LE(Math.round(Math.sin(i / 10) * 8000), i * 2)
        res.writeHead(200, { 'content-type': 'audio/wav' })
        return res.end(wavFromPcm(pcm, 24000))
      }
      res.writeHead(404)
      return res.end('{}')
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${server.address().port}`
  return { url, requests, close: () => new Promise((r) => server.close(r)) }
}

async function setup() {
  _resetVoiceStudio()
  const made = await makeEnv()
  const userData = join(made.home, 'vs-data')
  const app = join(made.home, 'VoiceStudio.app')
  await mkdir(userData, { recursive: true })
  await mkdir(app, { recursive: true })
  const env = { ...made.env, VOICESTUDIO_USER_DATA: userData, VOICESTUDIO_DESKTOP_APP: app }
  const publish = (record) => writeFile(join(userData, 'backend.json'), JSON.stringify({ schema: 1, ...record }))
  return { ...made, env, userData, app, publish }
}

test('VoiceStudio 开着：从 backend.json 找到地址，列出它里面的声音（不列 OpenAI 的别名），合成拿到 PCM，语速照传', async () => {
  const ctx = await setup()
  const backend = await fakeBackend()
  try {
    await ctx.publish({ url: backend.url })
    const deps = { env: ctx.env, platform: 'darwin' }
    assert.deepEqual(provider.status(ctx.env), { ready: true, where: '用到时在后台启动' })
    const voices = await provider.refresh(ctx.env, deps)
    assert.deepEqual(voices.map((v) => v.id), ['default', 'p1'])
    assert.equal(provider.findVoice('我的声音').id, 'p1')
    const out = await provider.synthesize({ text: '你好', voice: 'p1', speed: 1.2 }, deps)
    assert.equal(out.sampleRate, 24000)
    assert.equal(out.pcm.length, 48000)
    const speech = backend.requests.find((r) => r.url === '/v1/audio/speech')
    assert.deepEqual(speech.body, { input: '你好', voice: 'p1', response_format: 'wav', speed: 1.2 })
    assert.match(provider.status(ctx.env).where, /127\.0\.0\.1/)
  } finally {
    await backend.close()
  }
})

test('VoiceStudio 没开：不弹窗口地在后台拉起来（open -g -a … --voicestudio-background），等它就绪再合成；同时要几次只拉一次', async () => {
  const ctx = await setup()
  const backend = await fakeBackend()
  const spawned = []
  try {
    // backend.json 指向一个没人听的端口：后台没开
    await ctx.publish({ url: 'http://127.0.0.1:9' })
    const deps = {
      env: { ...ctx.env },
      platform: 'darwin',
      sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 20))),
      spawnImpl: (cmd, args) => {
        spawned.push([cmd, ...args])
        // 「程序」启动后过一会儿才写出地址
        setTimeout(() => ctx.publish({ url: backend.url, stage: 'ready' }), 60)
        return { unref() {} }
      },
    }
    const [a, b] = await Promise.all([
      voiceStudioSpeak({ text: '一', voice: 'default' }, deps),
      voiceStudioSpeak({ text: '二', voice: 'default' }, deps),
    ])
    assert.ok(a.pcm.length && b.pcm.length)
    assert.equal(spawned.length, 1, '只拉一次')
    assert.deepEqual(spawned[0], ['/usr/bin/open', '-g', '-a', ctx.app, '--args', '--voicestudio-background'])
  } finally {
    await backend.close()
  }
})

test('VoiceStudio 还没完成设置：说清楚要用户打开一次；没装：给下载地址', async () => {
  const ctx = await setup()
  await ctx.publish({ url: 'http://127.0.0.1:9' })
  const deps = {
    env: ctx.env,
    platform: 'darwin',
    sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 20))),
    spawnImpl: () => {
      setTimeout(() => ctx.publish({ url: 'http://127.0.0.1:9', stage: 'setup_required' }), 30)
      return { unref() {} }
    },
  }
  await assert.rejects(voiceStudioSpeak({ text: '你好' }, deps), (e) => /还没完成设置/.test(e.message) && /打开 VoiceStudio/.test(e.hint))
  assert.equal(provider.status(ctx.env).ready, false)
  assert.match(provider.status(ctx.env).fix, /打开 VoiceStudio/)

  _resetVoiceStudio()
  const none = { ...ctx.env, VOICESTUDIO_DESKTOP_APP: join(ctx.home, 'nope.app') }
  assert.equal(findApp(none, 'darwin'), null)
  assert.match(provider.status(none).fix, /github\.com\/debpalash\/VoiceStudio\/releases/)
  await assert.rejects(voiceStudioSpeak({ text: '你好' }, { env: none, platform: 'darwin', startBudgetMs: 100 }), /没装 VoiceStudio/)
})

test('backend.json 只认本机地址：指到别的机器的记录不用', async () => {
  const ctx = await setup()
  await ctx.publish({ url: 'http://10.0.0.5:3900' })
  assert.equal((await readDiscovery(ctx.env)).usable, false)
  await ctx.publish({ url: 'http://127.0.0.1:3900', remote: true })
  assert.equal((await readDiscovery(ctx.env)).usable, false)
  await ctx.publish({ url: 'http://127.0.0.1:3911' })
  assert.equal((await readDiscovery(ctx.env)).usable, true)
})

test('声音来源页：VoiceStudio 卡片的情况、在后台启动；默认不勾选', async () => {
  const ctx = await setup()
  const backend = await fakeBackend({ profiles: [{ voice_id: 'p9', name: '设计的声音', language: 'en' }] })
  try {
    const actions = createActions({ env: ctx.env, voiceStudio: { platform: 'darwin', spawnImpl: () => { setTimeout(() => ctx.publish({ url: backend.url }), 30); return { unref() {} } }, sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 20))) } })
    let r = await actions.voiceStudio({})
    assert.equal(r.info.installed, true)
    assert.equal(r.info.running, false)
    assert.match(r.info.license, /非商用/)
    r = await actions.voiceStudio({ do: 'start' })
    assert.equal(r.info.running, true)
    assert.equal(r.info.voices, 1)
    const status = await actions.status()
    const vs = status.providers.find((p) => p.id === 'voicestudio')
    assert.equal(vs.on, false, '要用户自己勾选')
    assert.equal(vs.setup.type, 'voicestudio')
  } finally {
    await backend.close()
  }
})
