// 公共服务全用临时目录、内存音频和模拟播放器。绝不上传语音或发起付费调用。
import assert from 'node:assert/strict'
import { stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { setImmediate as tick } from 'node:timers/promises'
import { getState, markVoice, paths, updateSettings } from '../lib/config.js'
import { createVoiceService } from '../lib/engine/service.js'
import { createRealtimeVoice } from '../lib/engine/realtime.js'
import { createJobManager } from '../lib/jobs.js'
import { listWorks } from '../lib/works.js'
import { fakeSynth, makeEnv } from './helpers.js'

const pcm = () => ({ pcm: Buffer.alloc(32000), sampleRate: 16000 })
const reason = kind => error => error.kind === kind && typeof error.retryable === 'boolean' && Boolean(error.hint)
const each = async (s) => { const list = []; for await (const v of s) list.push(v); return list }
async function setup(extra = {}) {
  const { env, home } = await makeEnv()
  env.EDGE_TTS_PATH = process.execPath
  const synth = fakeSynth()
  const stop = new AbortController()
  const deps = { env, synth, mingWorker: { speak: async () => pcm() }, findFfmpeg: async () => null,
    edgeRun: async () => assert.fail('不允许外发'), fetchImpl: async () => assert.fail('不允许外发'), ...extra }
  const svc = createVoiceService(deps, { signal: stop.signal })
  const set = patch => updateSettings(patch, env)
  return { env, home, deps, svc, stop, set, synth }
}

test('发现和默认选声仅使用已开放、已就绪且符合请求的声音，临时朗读不记入作品', async () => {
  const { svc, set, synth, env } = await setup()
  await set({ defaultVcn: 'x6_lingfeihan_pro', share: { xfyun: true } })
  const cap = await svc.capabilities()
  assert.equal(cap.apiVersion, '1.0')
  assert.equal(cap.defaultVoice, 'ming:灵小雅')
  assert.equal(cap.tasks.ready, false)
  assert.equal(cap.transcribe.kind, 'permission')
  assert.equal(cap.engines.edge.network, true)
  assert.ok(Object.values(cap.engines).every(e => !Object.hasOwn(e, 'where')))
  assert.equal(svc.voices({ engine: 'edge', q: '晓晓' }).voices[0].name, '晓晓')
  assert.ok(svc.voices({ localOnly: true }).voices.every(v => !v.network && v.ready))
  assert.equal(svc.voices({ freeOnly: true, engine: 'xfyun' }).total, 0)
  assert.equal((await svc.speak('该出发了！', { format: 'wav' })).engine, 'ming')
  assert.equal(synth.calls.length, 0)
  assert.equal(listWorks().length, 0)
  await assert.rejects(svc.speak('测试', { voice: '晓晓', localOnly: true }), reason('restricted'))
  await assert.rejects(svc.speak('测试', { voice: '聆飞瀚', freeOnly: true }), reason('restricted'))
  await markVoice('x6_lingfeihan_pro', 'denied', env)
  assert.throws(() => svc.selectVoice({ voice: '聆飞瀚' }), reason('voice-unavailable'))
  await set({ pluginAccess: { network: false }, sources: { ming: false } })
  assert.equal((await svc.capabilities()).speak.ready, false)
  assert.equal(svc.voices().total, 0)
  await assert.rejects(svc.speak('测试', { network: true, appId: 'studio' }), reason('no-voice'))
  await assert.rejects(svc.speak('测试', { voice: '晓晓' }), reason('permission'))
})

test('私有声音默认隐藏，不能通过名称、编号或自报权限绕过', async () => {
  const { svc, set } = await setup()
  getState().profiles.secret = { id: 'secret', name: '我的私有声音', text: '不能返回的参考原文' }
  for (const voice of ['我的私有声音', 'ming:clone-secret']) {
    assert.throws(() => svc.selectVoice({ voice, clones: true }), reason('permission'))
  }
  assert.ok(!JSON.stringify(svc.voices()).includes('secret'))
  await set({ pluginAccess: { clones: true } })
  const entry = svc.selectVoice({ voice: '我的私有声音' })
  assert.equal(entry.clone, true)
  assert.ok(!JSON.stringify(entry).includes('参考原文'))
  assert.ok(createRealtimeVoice(svc).voices.some(v => v.id === entry.id && v.cloned))
})

test('流式在每句前复核授权，整路收费额度累计，异步上游失败可捕获', async () => {
  const { svc, set, synth } = await setup()
  await set({ share: { xfyun: true }, confirmChars: 100 })
  const opts = { voice: '聆飞瀚', format: 'wav' }
  const list = await each(svc.speakStream('一'.repeat(60) + '。' + '二'.repeat(60) + '。', opts))
  assert.equal(list[0].index, 0)
  assert.equal(list[1].error.kind, 'too-long')
  assert.equal(synth.calls.length, 1)
  const stream = svc.stream(opts)
  await set({ share: { xfyun: false } })
  stream.end('撤销后的句子。')
  assert.equal((await each(stream))[0].error.kind, 'xfyun-closed')
  assert.equal(synth.calls.length, 1)
  async function* input() { yield '前半句。'; throw new Error('模型停止输出') }
  await assert.rejects(each(svc.speakStream(input(), { voice: 'ming:灵小雅', format: 'wav' })), /模型停止输出/)
})

test('用户打断与服务卸载会立即唤醒正在等待的流，停止播放器，旧服务引用不可继续', { timeout: 2000 }, async () => {
  const started = Promise.withResolvers()
  const playing = Promise.withResolvers()
  const { svc, stop } = await setup({
    mingWorker: { speak: async (_, text) => { if (text === '等待。') { started.resolve(); return new Promise(() => {}) } return pcm() } },
    playAudio: async (_, signal) => { playing.resolve(); await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true })) },
  })
  const user = new AbortController()
  const stream = svc.speakStream('等待。', { format: 'wav', signal: user.signal })
  const result = each(stream)
  await started.promise
  user.abort()
  assert.deepEqual(await result, [])
  const handle = svc.play('播放。', { format: 'wav' })
  await playing.promise
  stop.abort()
  assert.deepEqual(await handle.done, { cancelled: true })
  assert.throws(() => svc.voices(), reason('unavailable'))
  await assert.rejects(svc.speak('卸载后'), reason('aborted'))
})

test('文件转写和听写只交付本机定稿、时间及字幕，结束处理尾句，撤销权限释放会话', async () => {
  let closed = 0
  const first = { startMs: 0, endMs: 50, text: '你好' }
  const tail = { startMs: 50, endMs: 100, text: '朋友' }
  const { svc, set, home, env } = await setup({
    localStatus: async () => ({ ready: true }), findFfmpeg: async () => 'mock-ffmpeg',
    transcribeLocal: async (_, opts) => {
      assert.equal(opts.language, 'zh')
      return { durationMs: 100, segments: [first, tail] }
    },
    liveRecognizer: async ({ onSegment }) => ({
      push(frame) { assert.equal(frame.length, 3200); onSegment(first) },
      flush() { onSegment(tail) },
      close() { closed++ },
    }),
  })
  const her = createRealtimeVoice(svc)
  assert.equal(her.recognize, undefined)
  await assert.rejects(svc.dictation(), reason('permission'))
  await set({ pluginAccess: { asr: true } })
  assert.equal((await svc.capabilities()).dictation.mode, 'on-pause')
  assert.equal(await her.recognize(new Uint8Array(3200), 16000), '你好\n朋友')
  const file = join(home, '采访.wav')
  await assert.rejects(svc.transcribe({ file }), reason('file-missing'))
  await writeFile(file, 'fixture')
  await assert.rejects(svc.transcribe({ file, engine: 'xfyun' }), reason('unsupported'))
  const result = await svc.transcribe({ file, language: 'zh' })
  assert.equal(result.text, '你好\n朋友')
  assert.deepEqual(result.segments[1], { ...tail, id: 2, revision: 1, final: true })
  assert.match(result.srt, /00:00:00,050/)
  assert.match(result.vtt, /WEBVTT/)
  const events = []
  const d = await svc.dictation({ onSegment: s => events.push(s) })
  await d.push(new Int16Array(1600))
  assert.equal(events.length, 1)
  assert.equal((await d.end()).text, result.text)
  assert.deepEqual(events, result.segments)
  const cancelled = await svc.dictation()
  await set({ pluginAccess: { asr: false } })
  await assert.rejects(cancelled.push(new Int16Array(1600)), reason('permission'))
  assert.equal(her.recognize, undefined)
  assert.equal(closed, 3)
  assert.equal(listWorks().length, 0)
  await assert.rejects(stat(paths(env).output), { code: 'ENOENT' })
})

test('外部来源默认不启用，插件收到最小参数，重复注册被拒，注销不破坏后续登记', async () => {
  const { svc, set, stop } = await setup()
  const source = { id: 'plugin-demo', name: '演示', kind: 'local', voices: [{ id: 'alice', name: '晓晓', lang: 'zh' }],
    async synthesize(input, ...other) {
      assert.deepEqual(Object.keys(input).sort(), ['signal', 'speed', 'text', 'voice'])
      assert.deepEqual(other, [])
      return pcm()
    },
  }
  const remove = svc.registerSource(source)
  assert.throws(() => svc.registerSource(source), reason('source-conflict'))
  assert.throws(() => svc.registerSource({ ...source, kind: 'constructor' }), reason('param'))
  assert.equal(svc.voices({ engine: source.id }).total, 0)
  await set({ sources: { [source.id]: true } })
  const voice = 'plugin-demo:alice'
  assert.equal(svc.selectVoice({ voice: '晓晓' }).provider, 'edge')
  assert.equal((await svc.speak('演示', { voice, format: 'wav' })).voice, voice)
  remove()
  assert.throws(() => svc.selectVoice({ voice }), /来源插件未登记/)
  svc.registerSource(source)
  remove()
  assert.equal(svc.selectVoice({ voice }).provider, source.id)
  stop.abort()
  await tick()
})

test('后台任务共用作品与进度，按编号去重，权限关闭后停止访问，禁止控制工作台任务', { timeout: 5000 }, async t => {
  const { svc, set, deps } = await setup()
  const manager = createJobManager(deps)
  t.after(() => manager.dispose())
  const opts = { kind: 'book', text: '第一章 出发\n这是一段正文。', requestId: 'retry', voice: 'ming:灵小雅' }
  await assert.rejects(svc.submitTask(opts), reason('permission'))
  await set({ pluginAccess: { tasks: true }, share: { xfyun: true } })
  await assert.rejects(svc.submitTask({ ...opts, voice: '聆飞瀚' }), reason('restricted'))
  const job = await svc.submitTask(opts)
  const states = []
  const off = svc.subscribeTask(job.id, j => states.push(j.state))
  assert.equal((await svc.pauseTask(job.id)).state, 'paused')
  assert.equal((await svc.submitTask(opts)).id, job.id)
  assert.equal((await svc.getTask(job.id)).state, 'paused')
  const completed = new Promise(resolve => {
    const unsub = svc.subscribeTask(job.id, j => { if (!['queued','running'].includes(j.state)) { unsub(); resolve(j) } })
  })
  assert.ok(['queued', 'running', 'done'].includes((await svc.resumeTask(job.id)).state))
  const final = await completed
  off()
  assert.equal(final.state, 'done', final.error)
  assert.ok(states.includes('running') && states.includes('done'))
  assert.equal(final.percent, 100)
  assert.ok((await stat(final.files.playlist)).size)
  const studio = await manager.submit({ kind: 'project', text: '工作台私有任务。', voice: opts.voice })
  await assert.rejects(svc.cancelTask(studio.id), reason('no-task'))
  await set({ pluginAccess: { tasks: false } })
  await assert.rejects(svc.getTask(job.id), reason('permission'))
})

test('提醒插件可在没有引擎时显示文字，热接入后选声播放，服务移除时停止播放', async () => {
  const { apply } = await import('../examples/reminder/index.js')
  const callbacks = {}
  let run
  let played
  let stopped = 0
  const effect = fn => fn()
  apply({ inject: ([name], cb) => { callbacks[name] = cb } })
  callbacks.commands({ effect, commands: { register(command) { run = rawInput => command.handler({ rawInput }) } } })
  assert.equal((await run('文字提醒')).text, '文字提醒')
  const { svc } = await setup()
  const dispose = []
  callbacks.voiceEngine({ effect: fn => dispose.push(fn()), voiceEngine: {
    ...svc, capabilities: async () => ({ play: { ready: true } }),
    play(text, opts) { played = { text, opts }; return { stop() { stopped++ }, done: Promise.resolve() } },
  } })
  assert.match((await run('--voices')).text, /ming:灵小雅/)
  await run('--voice ming:灵小雅')
  await run('该出发了')
  assert.deepEqual(played, { text: '该出发了', opts: { freeOnly: true, voice: 'ming:灵小雅' } })
  dispose[0]()
  assert.equal(stopped, 1)
  assert.equal((await run('再次提醒')).text, '再次提醒')
})

test('桌宠、旧 HTTP、SDK、兼容格式无明确选择时不使用收费默认音色，开流后锁定授权声音', async t => {
  const { startEngineServer } = await import('../lib/engine/server.js')
  const { speak, openStream } = await import('../sdk/index.js')
  const { deps, set, synth } = await setup()
  const her = createRealtimeVoice(createVoiceService(deps, { usage: 'realtime' }))
  const server = await startEngineServer({ port: 20100 + Math.floor(Math.random() * 5000), deps })
  t.after(() => server.close())
  const connection = { url: server.url, token: server.token }
  await set({ defaultVcn: 'x6_lingfeihan_pro', share: { xfyun: true } })
  await her.synthesize('桌宠提醒')
  assert.equal(her.status().ready, true)
  assert.ok(her.voices.some(v => v.paid && v.id.startsWith('xfyun:')))
  await set({ pluginAccess: { network: false } })
  assert.ok(her.voices.every(v => !v.paid && !v.id.startsWith('edge:')))
  await assert.rejects(her.synthesize('桌宠提醒', { voice: '聆飞瀚' }), reason('permission'))
  assert.equal((await speak('SDK 提醒', { connection, format: 'wav' })).engine, 'ming')
  for (const [endpoint, body] of [
    ['audio/speech', { voice: 'alloy', input: '兼容格式', response_format: 'wav' }],
    ['chat/completions', { audio: { voice: 'mimo_default', format: 'wav' }, messages: [{ role: 'assistant', content: '对话格式' }] }],
  ]) {
    const res = await fetch(connection.url + '/v1/' + endpoint, {
      method: 'POST', headers: { authorization: 'Bearer ' + connection.token, 'content-type': 'application/json' }, body: JSON.stringify(body),
    })
    assert.equal(res.status, 200)
    assert.ok((await res.arrayBuffer()).byteLength > 0)
  }
  await set({ defaultVcn: 'ming:灵小雅' })
  const stream = await openStream({ format: 'wav', connection })
  await set({ defaultVcn: 'x6_lingfeihan_pro' })
  await stream.end('仍用开流时的音色。')
  assert.ok((await each(stream)).every(s => s.engine === 'ming'))
  await set({ sources: { ming: false, edge: false } })
  await assert.rejects(speak('只有收费音色', { connection }), { kind: 'no-voice' })
  assert.equal(synth.calls.length, 0)
  assert.equal((await speak('指定收费声音', { voice: '聆飞瀚', format: 'wav', connection })).engine, 'xfyun')
  assert.equal(synth.calls.length, 1)
})

test('开放讯飞也不能把已下线的来源转给讯飞。非法请求体有明确响应', async t => {
  const { startEngineServer } = await import('../lib/engine/server.js')
  const { deps, synth, set } = await setup()
  await set({ share: { xfyun: true } })
  const server = await startEngineServer({ port: 26000 + Math.floor(Math.random() * 2000), deps })
  t.after(() => server.close())
  const post = (path, body) => fetch(server.url + path, {
    method: 'POST', headers: { authorization: 'Bearer ' + server.token, 'content-type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(1000),
  })
  const stale = await post('/v1/speak', { text: '保留原来的声音', voice: 'removed:alice', format: 'wav' })
  assert.equal(stale.status, 400)
  assert.equal(synth.calls.length, 0)
  for (const endpoint of ['/v1/stream', '/v1/audio/speech', '/v1/chat/completions']) {
    const res = await post(endpoint, null)
    assert.equal(res.status, 400)
    const error = await res.json()
    assert.equal(endpoint === '/v1/stream' ? error.kind : error.error.type, 'param')
  }
})

test('缓存命中不触发消费检查，每次真实合成前只复核一次，可在发送前拒绝', async () => {
  const { synthesizeAny } = await import('../lib/engine/index.js')
  const { deps, set, synth } = await setup()
  await set({ share: { xfyun: true } })
  for (const voice of ['ming:灵小雅', '聆飞瀚']) {
    let checked = 0
    const input = { voice, text: '只调用一次', format: 'wav' }
    const options = { ...deps, beforeSynthesis: () => { checked++ } }
    assert.equal((await synthesizeAny(input, options)).cached, false)
    assert.equal((await synthesizeAny(input, options)).cached, true)
    assert.equal(checked, 1)
    await assert.rejects(synthesizeAny({ ...input, text: '没有授权' }, {
      ...deps, beforeSynthesis: () => { throw new Error('拒绝发送') },
    }), /拒绝发送/)
  }
  assert.equal(synth.calls.length, 1)
})

test('取消 Edge 会向子进程传入信号，不重试。正在计算的本机合成也可立即停止等待', { timeout: 1500 }, async () => {
  const first = Promise.withResolvers()
  const second = Promise.withResolvers()
  let retries = 0
  let seen
  const { svc } = await setup({
    edgeRun: async (_, args, options) => {
      seen = options.signal
      retries++
      first.resolve()
      throw new Error('模拟离线')
    },
    mingWorker: { speak: async () => { second.resolve(); return new Promise(() => {}) } },
  })
  const abort = new AbortController()
  const result = svc.speak('取消联网', { voice: '晓晓', signal: abort.signal })
  await first.promise
  abort.abort()
  await assert.rejects(result, reason('aborted'))
  assert.equal(seen.aborted, true)
  assert.equal(retries, 1)
  const local = new AbortController()
  const pending = svc.speak('取消本机', { voice: 'ming:灵小雅', signal: local.signal })
  await second.promise
  local.abort()
  await assert.rejects(pending, reason('aborted'))
})

test('插件来源撤销后，同编号重新登记不能接管旧流', async t => {
  const { svc, set } = await setup()
  const source = { id: 'plugin-change', name: '演示', kind: 'local', voices: [{ id: 'one', name: '一', lang: 'zh' }], synthesize: async () => pcm() }
  const remove = svc.registerSource(source)
  await set({ defaultVcn: 'plugin-change:one', sources: { [source.id]: true, ming: false } })
  const stream = svc.stream({ voice: 'plugin-change:one', format: 'wav' })
  remove()
  assert.throws(() => svc.selectVoice(), reason('no-voice'))
  let calls = 0
  t.after(svc.registerSource({ ...source, kind: 'cloud-free', synthesize: async () => { calls++; return pcm() } }))
  stream.end('请勿外发')
  const [seg] = await each(stream)
  assert.equal(calls, 0)
  assert.equal(seg.error.kind, 'engine-closed')
})

test('排入收费队列后撤销分享，本句不再提交，音色上限拒绝后不会跳读尾句', async () => {
  const { svc, set, synth } = await setup()
  const options = { voice: '聆飞瀚', format: 'wav' }
  await set({ share: { xfyun: true }, confirmChars: 100 })
  const stream = svc.speakStream('已排队但尚未发送。', options)
  const revoked = set({ share: { xfyun: false } })
  assert.equal((await each(stream))[0].error.kind, 'xfyun-closed')
  await revoked
  await set({ share: { xfyun: true } })
  const over = await each(svc.speakStream('字'.repeat(101) + '。尾句。', options))
  assert.deepEqual(over.map(s => s.error.kind), ['too-long', 'too-long'])
  assert.equal(synth.calls.length, 0)
})

test('外接服务返回异常时，公共合成和流不回显供应商原文', async () => {
  const { svc, set, env } = await setup({
    fetchImpl: async () => new Response('private-service-failure', { status: 500 }),
  })
  const { addSource } = await import('../lib/sources.js')
  const source = await addSource({ name: 'mock-source', model: 'demo', baseUrl: 'http://localhost:7733/v1', voices: 'alice' }, { env })
  await set({ sources: { [source.id]: true } })
  const options = { voice: source.id + ':alice', format: 'wav' }
  const safe = e => e.kind === 'engine' && !e.message.includes('private-service-failure')
  await assert.rejects(svc.speak('失败测试', options), safe)
  const [part] = await each(svc.speakStream('流式失败。', options))
  assert.ok(safe(part.error))
})

test('客户端断开 HTTP 发音时停止请求，超长报文收到 413，配置并发应用只开一个端口', { timeout: 4000 }, async t => {
  const { applyEngineSettings, engineServerToken, stopEngineServer } = await import('../lib/engine/server.js')
  const started = Promise.withResolvers()
  const cancelled = Promise.withResolvers()
  const { set, deps } = await setup({
    edgeRun: (_, args, { signal }) => new Promise((_, reject) => {
      started.resolve()
      signal.addEventListener('abort', () => { cancelled.resolve(); reject(signal.reason) }, { once: true })
    }),
  })
  await set({ engineApi: true, enginePort: 29000 + Math.floor(Math.random() * 1000) })
  t.after(stopEngineServer)
  const [a, b] = await Promise.all([applyEngineSettings(deps), applyEngineSettings(deps)])
  assert.equal(a.url, b.url)
  const controller = new AbortController()
  const post = text => fetch(a.url + '/v1/speak', {
    method: 'POST', signal: controller.signal,
    headers: { authorization: 'Bearer ' + engineServerToken(), 'content-type': 'application/json' },
    body: JSON.stringify({ text, voice: '晓晓' }),
  })
  const tooBig = await post('字'.repeat(24000))
  assert.equal(tooBig.status, 413)
  await tooBig.json()
  const pending = post('取消这一句')
  await started.promise
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  await cancelled.promise
})

test('重启后仍遵守任务的本机限制，不把私有文稿交给同编号的新联网来源', { timeout: 4000 }, async t => {
  const { svc, deps, set } = await setup()
  const source = { id: 'plugin-private', name: '本机来源', kind: 'local', voices: [{ id: 'a', name: '甲', lang: 'zh' }], synthesize: async () => pcm() }
  const remove = svc.registerSource(source)
  t.after(remove)
  await set({ pluginAccess: { tasks: true }, sources: { [source.id]: true } })
  const job = await svc.submitTask({ requestId: 'private', kind: 'project', text: '这份稿件必须留在本机。', voice: source.id + ':a', localOnly: true })
  await svc.pauseTask(job.id)
  await createJobManager(deps).dispose()
  remove()
  let sent = 0
  t.after(svc.registerSource({ ...source, kind: 'cloud-free', synthesize: async () => { sent++; return pcm() } }))
  const restored = createJobManager(deps)
  t.after(() => restored.dispose())
  assert.equal(restored.get(job.id).localOnly, true)
  await assert.rejects(svc.resumeTask(job.id), reason('restricted'))
  assert.equal(restored.get(job.id).state, 'paused')
  assert.equal(sent, 0)
})

test('撤销未响应的第三方来源，等待它的调用立即结束', { timeout: 1500 }, async () => {
  const { svc, set } = await setup()
  const started = Promise.withResolvers()
  const source = {
    id: 'plugin-slow', kind: 'local', name: '本机来源', voices: [{ id: 'one', name: '甲', lang: 'zh' }],
    synthesize() { started.resolve(); return new Promise(() => {}) },
  }
  const remove = svc.registerSource(source)
  await set({ sources: { [source.id]: true } })
  const pending = svc.speak('这一句尚未合成', { voice: 'plugin-slow:one', format: 'wav' })
  await started.promise
  remove()
  await assert.rejects(pending, reason('engine-closed'))
})
