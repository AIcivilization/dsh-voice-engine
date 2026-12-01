// test/stream.test.js — 实时发音：切句、按顺序交、打断、把关；本机 HTTP 会话和 SDK；接到 dsh-her。全部不联网

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { updateSettings } from '../lib/config.js'
import { _resetInstanceGuard, apply } from '../lib/index.js'
import { createRealtimeVoice } from '../lib/engine/realtime.js'
import { startEngineServer } from '../lib/engine/server.js'
import { createVoiceService } from '../lib/engine/service.js'
import { createSpeechStream, createSplitter, speakable, speakStream } from '../lib/stream.js'
import { openStream, streamSpeak } from '../sdk/index.js'
import { makeEnv } from './helpers.js'

/** 假的 Ming：每句的耗时可以指定，记下合成顺序 */
const fakeMing = ({ delay = () => 0 } = {}) => {
  const calls = []
  return {
    calls,
    speak: async (_found, text, voice) => {
      calls.push(text)
      await new Promise((r) => setTimeout(r, delay(text)))
      return { pcm: Buffer.alloc(3200), sampleRate: 16000 }
    },
  }
}

async function setup(options) {
  const made = await makeEnv()
  const ming = fakeMing(options)
  return { ...made, ming, deps: { env: made.env, mingWorker: ming, findFfmpeg: async () => null } }
}

const collect = async (stream) => {
  const out = []
  for await (const seg of stream) out.push(seg)
  return out
}

test('切句：第一段在逗号处早切；之后按句号；小数不切；太长在逗号处切；引号跟着句子走', () => {
  const s = createSplitter()
  assert.deepEqual(s.push('好的'), [])
  assert.deepEqual(s.push('，我来查一下。'), ['好的，我来查一下。'], '逗号前不够 6 个字，等到句号')
  const t = createSplitter()
  assert.deepEqual(t.push('今天北京天气不错，气温 3.5 度。明天'), ['今天北京天气不错，', '气温 3.5 度。'])
  assert.deepEqual(t.push('会下雨'), [])
  assert.deepEqual(t.flush(), ['明天会下雨'])
  const q = createSplitter()
  assert.deepEqual(q.push('他说：“走吧。”然后'), ['他说：“走吧。”'])
  const long = createSplitter({ maxLen: 20 })
  long.push('第一句话。')
  assert.equal(long.push('这是很长很长的一句，没有句号一直写下去写下去写下去写下去').length, 1)
  const en = createSplitter()
  assert.deepEqual(en.push('Version 1.2 is out. Next'), ['Version 1.2 is out. '])
})

test('念之前去掉 Markdown：记号、链接地址、代码、列表符号', () => {
  assert.equal(speakable('**重点**：看 [文档](https://x.y/z) 和 `npm i`'), '重点：看 文档 和 npm i')
  assert.equal(speakable('## 标题'), '标题')
  assert.equal(speakable('- 第一项'), '第一项')
  assert.equal(speakable('```js\nconst a = 1\n```'), '')
  assert.equal(speakable('***'), '')
})

test('实时发音：一边 push 一边出；后面的句子先合成好也按顺序交', async () => {
  // 第一句慢、第二句快：交出来还是第一句在前
  const { deps, ming } = await setup({ delay: (t) => (t.startsWith('第一') ? 60 : 5) })
  const s = createSpeechStream({ voice: 'ming:灵小雅', format: 'wav' }, deps)
  const got = collect(s)
  s.push('第一句话很长，')
  s.push('第二句。第三')
  s.end('句。')
  const segs = await got
  assert.deepEqual(segs.map((x) => x.text), ['第一句话很长，', '第二句。', '第三句。'])
  assert.deepEqual(segs.map((x) => x.index), [0, 1, 2])
  assert.ok(segs.every((x) => x.audio.length > 44 && x.engine === 'ming'))
  assert.ok(ming.calls.indexOf('第二句。') < 2, '同时合成两句')
})

test('打断：没合成的不再合成，迭代马上结束', { timeout: 10000 }, async () => {
  const { deps, ming } = await setup({ delay: () => 30 })
  const s = createSpeechStream({ voice: 'ming:灵小雅', format: 'wav', ahead: 1 }, deps)
  s.push('一一一一一一。二二二二。三三三三。四四四四。')
  const out = []
  for await (const seg of s) {
    out.push(seg)
    s.cancel()
  }
  await new Promise((r) => setTimeout(r, 120))
  assert.equal(out.length, 1)
  assert.ok(ming.calls.length <= 2, `打断后最多还在合成一句，实际 ${ming.calls.length}`)
  assert.doesNotThrow(() => s.push('打断后再给文字不报错'))
})

test('一句失败不影响后面的；整段字符串、异步可迭代对象都能直接念', async () => {
  const { deps } = await setup()
  let n = 0
  const check = () => {
    n += 1
    if (n === 2) throw Object.assign(new Error('第二句不行'), { kind: 'test' })
  }
  const segs = await collect(speakStream('一一一一一一。二二。三三。', { voice: 'ming:灵小雅', format: 'wav', check }, deps))
  assert.deepEqual(segs.map((x) => (x.error ? `错:${x.text}` : x.text)), ['一一一一一一。', '错:二二。', '三三。'])
  async function* model() {
    for (const piece of ['你好', '，今天', '天气不错。']) yield piece
  }
  assert.deepEqual((await collect(speakStream(model(), { voice: 'ming:灵小雅', format: 'wav' }, deps))).map((x) => x.text), ['你好，今天天气不错。'])
})

test('给别的插件的实时发音：讯飞没开放就一开始拒绝；收费的一路有字数上限', async () => {
  const { deps, env } = await setup()
  const svc = createVoiceService(deps)
  assert.throws(() => svc.stream({ voice: '聆飞瀚' }), (e) => e.kind === 'xfyun-closed')
  await updateSettings({ share: { xfyun: true }, confirmChars: 100 }, env)
  try {
    const s = svc.stream({ voice: '聆飞瀚', format: 'wav' })
    s.end('字'.repeat(120) + '。')
    const [seg] = await collect(s)
    assert.equal(seg.error.kind, 'too-long')
  } finally {
    await updateSettings({ share: { xfyun: false }, confirmChars: 2000 }, env)
  }
  const ok = await collect(svc.speakStream('这是免费的声音，随便念。', { voice: 'ming:灵小雅', format: 'wav' }))
  assert.equal(ok.length, 2)
})

test('本机接口：开会话、分几次送文字、SSE 收音频；打断；没开放的 403；SDK 也能用', { timeout: 15000 }, async () => {
  const { deps } = await setup({ delay: () => 5 })
  const s = await startEngineServer({ port: 18600 + Math.floor(Math.random() * 300), deps })
  const connection = { url: s.url, token: s.token }
  const call = (path, body) => fetch(`${s.url}${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${s.token}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
  try {
    const opened = await (await call('/v1/stream', { voice: 'ming:灵小雅', format: 'wav', text: '你好啊朋友们，' })).json()
    assert.equal(opened.ok, true)
    await call(opened.text, { text: '今天天气不错。' })
    await call(opened.text, { text: '再见。', final: true })
    const sse = await (await call(opened.audio)).text()
    const events = [...sse.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)].map((m) => [m[1], JSON.parse(m[2])])
    assert.deepEqual(events.filter(([e]) => e === 'segment').map(([, d]) => d.text), ['你好啊朋友们，', '今天天气不错。', '再见。'])
    assert.ok(Buffer.from(events[0][1].audio, 'base64').toString('ascii', 0, 4) === 'RIFF')
    assert.equal(events.at(-1)[0], 'done')
    assert.equal((await call(opened.text, { text: '会话结束了' })).status, 404)

    const cancelled = await (await call('/v1/stream', { voice: 'ming:灵小雅' })).json()
    assert.equal((await (await call(cancelled.cancel, {})).json()).cancelled, true)
    assert.equal((await call(cancelled.audio)).status, 404)

    const closed = await call('/v1/stream', { voice: '聆飞瀚' })
    assert.equal(closed.status, 403)
    assert.equal((await closed.json()).kind, 'xfyun-closed')

    const segs = await streamSpeak('用 SDK 念一段话，分两句。第二句。', { voice: 'ming:灵小雅', format: 'wav', connection })
    assert.deepEqual(segs.map((x) => x.text), ['用 SDK 念一段话，', '分两句。', '第二句。'])
    assert.ok(Buffer.isBuffer(segs[0].audio))
    const live = await openStream({ voice: 'ming:灵小雅', format: 'wav', connection })
    await live.push('模型一边写我们一边念，')
    const first = await live[Symbol.asyncIterator]().next()
    assert.equal(first.value.text, '模型一边写我们一边念，')
    await live.cancel()
  } finally {
    await s.close()
  }
})

test('接到 dsh-her：登记成她的外接声音，列出开放的音色，按她的约定返回音频和时长', async () => {
  const { deps, env } = await setup()
  const her = createRealtimeVoice(createVoiceService(deps))
  assert.equal(her.id, 'voice-engine')
  assert.ok(her.voices.some((v) => v.id === 'ming:灵小雅' && /Ming/.test(v.name)))
  assert.ok(!her.voices.some((v) => v.id.startsWith('xfyun:')), '讯飞没开放，不列')
  const out = await her.synthesize('你好。', { voice: 'ming:灵小雅', speed: 5 })
  assert.ok(out.audio instanceof Uint8Array)
  assert.ok(['mp3', 'wav'].includes(out.format))

  // 插件启动时，DSH 里有 dsh-her 就登记
  _resetInstanceGuard()
  const registered = []
  const ctx = {
    tools: { register: () => () => {} },
    effect: () => {},
    provide: () => () => {},
    inject(names, fn) {
      if (names.length === 1 && names[0] === 'herVoices') fn({ herVoices: { register: (v) => { registered.push(v); return () => {} } }, effect: () => {} })
    },
    logger: { warn() {}, info() {} },
  }
  apply(ctx, { env, mingWorker: deps.mingWorker })
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(registered[0]?.id, 'voice-engine')
})
