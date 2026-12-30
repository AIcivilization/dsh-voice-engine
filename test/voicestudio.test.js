// test/voicestudio.test.js — VoiceStudio 来源：找到它、在后台拉起来、还没设置好时说清楚、列它的声音、合成。
// 用一个本机的假 VoiceStudio 后台（同样的接口），不需要真装 VoiceStudio

import assert from 'node:assert/strict'
import { mkdir, rmdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { test } from 'node:test'
import { wavFromPcm } from '../lib/speak.js'
import { _resetVoiceStudio, findApp, readDiscovery, voiceStudioSpeak } from '../lib/engine/voicestudio.js'
import provider from '../lib/engine/providers/voicestudio.js'
import { loadState, updateSettings } from '../lib/config.js'
import { createVoiceService } from '../lib/engine/service.js'
import { engineStatusOpen, synthesizeAny } from '../lib/engine/index.js'
import { buildToolDefinitions } from '../lib/tools.js'
import { presentVoices } from '../lib/picker.js'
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

test('VoiceStudio 还没完成设置：说清楚要用户打开一次；没装时不推荐下载', async () => {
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
  assert.doesNotMatch(provider.status(none).fix, /下载|https?:/)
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
    assert.deepEqual((await actions.voiceStudio({})).info, { installed: true })
    const status = await actions.status()
    const vs = status.providers.find((p) => p.id === 'voicestudio')
    assert.equal(vs.on, false, '要用户自己勾选')
    assert.equal(vs.setup.type, 'voicestudio')
    assert.equal(vs.voiceCount, 0)
    await assert.rejects(actions.voiceStudio({ do: 'start' }), { kind: 'source-off' })
    await actions.engineSettings({ engineApi: false, sources: { voicestudio: true } })
    const r = await actions.voiceStudio({ do: 'start' })
    assert.equal(r.info.running, true)
    assert.equal(r.info.voices, 1)
    assert.match(r.info.license, /非商用/)
  } finally {
    await backend.close()
  }
})

test('未安装时隐藏，安装后在设置中发现。接入前不读音色、不探测后台、不启动程序', async () => {
  const ctx = await setup()
  const backend = await fakeBackend()
  const { env } = ctx
  let starts = 0
  const actions = createActions({ env, voiceStudio: { spawnImpl: () => { starts++ } } })
  const service = createVoiceService({ env })
  const source = (data) => data.providers.find((p) => p.id === 'voicestudio')
  try {
    await ctx.publish({ url: backend.url })
    await rmdir(ctx.app)
    assert.equal(source(await actions.status()), undefined)
    assert.equal(source(await actions.engineInfo()), undefined)
    assert.equal((await actions.voiceStudio({})).info.installed, false)
    assert.doesNotMatch(JSON.stringify(await buildToolDefinitions({}, { env })), /voicestudio/i)
    await actions.engineSettings({ engineApi: false, sources: { voicestudio: true } })
    await mkdir(ctx.app)
    const found = source(await actions.status())
    assert.equal(found.on, false)
    assert.equal(found.open, false)
    assert.equal(found.voiceCount, 0)
    assert.equal(source(await actions.engineInfo()).on, false)
    assert.equal(source(await actions.voiceMeta()), undefined)
    assert.equal(source(await actions.studioVoices()), undefined)
    assert.equal((await actions.voices({ provider: 'voicestudio' })).total, 0)
    assert.equal(engineStatusOpen(env).voicestudio, undefined)
    assert.equal(service.engines().voicestudio, undefined)
    assert.equal(service.voices({ engine: 'voicestudio' }).total, 0)
    await assert.rejects(actions.setDefault({ code: 'voicestudio:default' }), /接入/)
    await assert.rejects(synthesizeAny({ text: '你好', voice: 'voicestudio:default' }, { env }), { kind: 'source-off' })
    for (const op of ['open', 'refresh', 'start']) {
      await assert.rejects(actions.voiceStudio({ do: op }), { kind: 'source-off' })
    }
    assert.equal(starts, 0)
    assert.deepEqual(backend.requests, [])
  } finally {
    await backend.close()
  }
})

test('接入后可选音色，断开或卸载后隐藏。保留明确选择，残留的后台记录和缓存无法绕过开关', async () => {
  const ctx = await setup()
  const { env } = ctx
  const backend = await fakeBackend()
  const actions = createActions({ env })
  const service = createVoiceService({ env })
  const voice = 'voicestudio:default'
  const settings = (on) => actions.engineSettings({ engineApi: false, sources: { voicestudio: on } })
  const source = (data) => data.providers.find((p) => p.id === 'voicestudio')
  try {
    await ctx.publish({ url: backend.url })
    await settings(true)
    await loadState(env)
    assert.equal(source(await actions.status()).on, true)
    assert.equal((await actions.voiceStudio({ do: 'refresh' })).info.voices, 1)
    const found = source(await actions.studioVoices())
    assert.deepEqual(found.voices.map((v) => v.code), [voice, 'voicestudio:p1'])
    assert.equal(engineStatusOpen(env).voicestudio.open, true)
    assert.equal(service.engines().voicestudio.open, true)
    assert.deepEqual(service.voices({ engine: 'voicestudio' }).voices.map((v) => v.id), [voice])
    assert.equal((await service.speak('你好', { voice, format: 'wav' })).engine, 'voicestudio')
    assert.equal((await actions.setDefault({ code: voice })).default.code, voice)

    presentVoices('vs', { codes: [voice], env })
    assert.equal((await actions.picker({ sessionId: 'vs' })).pending.voices[0].code, voice)
    await settings(false)
    await loadState(env)
    assert.equal((await actions.picker({ sessionId: 'vs' })).pending, null)
    assert.throws(() => presentVoices('off', { codes: [voice], env }), /找不到/)
    const count = backend.requests.length
    assert.equal(source(await actions.status()).on, false)
    assert.equal(source(await actions.studioVoices()), undefined)
    assert.equal(service.engines().voicestudio, undefined)
    await assert.rejects(service.speak('你好', { voice, format: 'wav' }), { kind: 'engine-closed' })
    assert.equal(backend.requests.length, count)

    await settings(true)
    await actions.voiceStudio({ do: 'refresh' })
    await rmdir(ctx.app)
    _resetVoiceStudio()
    await updateSettings({ defaultVcn: 'voicestudio:p1' }, env)
    const status = await actions.status()
    assert.equal(source(status), undefined)
    assert.doesNotMatch(status.default.code, /^voicestudio:/)
    assert.equal(source(await actions.voiceMeta()), undefined)
    assert.equal(source(await actions.studioVoices()), undefined)
    assert.equal(engineStatusOpen(env).voicestudio, undefined)
    assert.equal(service.engines().voicestudio, undefined)
    await assert.rejects(actions.voiceStudio({ do: 'refresh' }), { kind: 'source-off' })
    await assert.rejects(synthesizeAny({ voice, text: '你好' }, { env }), { kind: 'source-off' })
  } finally {
    await backend.close()
  }
})

test('设置页单独提供接入和断开。免费组的全勾、全不勾不改变 VoiceStudio', async () => {
  const { buildSync } = await import('esbuild')
  const { runInNewContext } = await import('node:vm')
  const bundle = buildSync({
    entryPoints: ['src/client/settings/sources.js'], bundle: true, write: false,
    format: 'iife', globalName: 'cards', external: ['react'],
  }).outputFiles[0].text
  const requests = []
  const fetch = async (_, { body }) => {
    const request = JSON.parse(body)
    requests.push(request)
    return Response.json({ ok: true, providers, info: { installed: true } })
  }
  const providers = [
    { id: 'edge', name: 'Edge', cost: 'free', on: false },
    { id: 'voicestudio', name: 'VoiceStudio', cost: 'free', on: false, setup: { type: 'voicestudio' } },
  ]
  const buttons = []
  const labels = []
  let group = false
  const React = {
    useState: (value) => [group && value === null ? { providers } : value, () => {}],
    useEffect: (fn) => { if (!group) fn() },
    createElement(type, props, ...children) {
      if (type === 'button') buttons.push({ label: children[0], click: props.onClick })
      if (props?.['data-voice-source']) labels.push(props['data-voice-source'])
      return { type, props, children }
    },
  }
  const { EngineCard, VoiceStudioCard } = runInNewContext(bundle + '\ncards', {
    require: () => React, fetch, AbortSignal,
  })
  const render = () => {
    buttons.length = 0
    VoiceStudioCard({ provider: providers[1], open: true, onStatus() {} })
    return buttons.map((b) => b.label)
  }
  assert.deepEqual(render(), ['接入 VoiceStudio'])
  assert.equal(requests.length, 0)
  await buttons[0].click()
  assert.deepEqual(requests.at(-1), { action: 'engineSettings', sources: { voicestudio: true } })
  providers[1].on = true
  assert.ok(render().includes('断开接入'))
  await buttons.find((b) => b.label === '断开接入').click()
  assert.deepEqual(requests.at(-1), { action: 'engineSettings', sources: { voicestudio: false } })

  // 模拟加载了 engineInfo 的来源列表。
  group = true
  for (const on of [false, true]) {
    providers[0].on = providers[1].on = on
    buttons.length = labels.length = 0
    EngineCard({ open: false })
    assert.deepEqual(labels, ['edge'])
    await buttons.find((b) => b.label === (on ? '全不勾' : '全勾')).click()
    assert.deepEqual(requests.at(-1), { action: 'engineSettings', sources: { edge: !on } })
  }
})
