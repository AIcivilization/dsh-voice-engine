// test/outlet.test.js — 声音引擎出口：OpenAI 格式、MiMo 格式（any-audio 这样接），规则和自家接口一样

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { updateSettings } from '../lib/config.js'
import { _resetUsage, outletUsage } from '../lib/engine/compat.js'
import { decodeWav } from '../lib/engine/providers/http.js'
import { startEngineServer } from '../lib/engine/server.js'
import { makeEnv } from './helpers.js'

const fakeMing = () => {
  const calls = []
  const pcm = Buffer.alloc(16000 * 2)
  for (let i = 0; i < 16000; i += 1) pcm.writeInt16LE(Math.round(Math.sin(i / 8) * 20000), i * 2)
  return { calls, speak: async (_found, text, voice) => { calls.push({ text, voice }); return { pcm, sampleRate: 16000 } } }
}

async function server() {
  const made = await makeEnv()
  _resetUsage()
  const ming = fakeMing()
  await updateSettings({ defaultVcn: 'ming:灵小雅' }, made.env)
  const s = await startEngineServer({ port: 18900 + Math.floor(Math.random() * 90), deps: { env: made.env, mingWorker: ming, findFfmpeg: async () => null } })
  const post = (path, body, headers = { authorization: `Bearer ${s.token}` }) => fetch(`${s.url}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
  return { ...made, s, ming, post }
}

test('OpenAI 格式：/v1/audio/speech 出 wav、pcm；对方自带的音色名用默认音色；我们的编号照用', async () => {
  const { s, ming, post } = await server()
  try {
    const wav = await post('/v1/audio/speech', { model: 'tts-1', input: '你好世界', voice: 'alloy', response_format: 'wav' })
    assert.equal(wav.status, 200)
    assert.equal(wav.headers.get('content-type'), 'audio/wav')
    assert.ok(decodeWav(Buffer.from(await wav.arrayBuffer())).pcm.length > 0)
    assert.equal(ming.calls.at(-1).voice, '灵小雅', 'alloy 换成默认音色')
    const pcm = await post('/v1/audio/speech', { input: '你好', voice: 'ming:灵楷', response_format: 'pcm', speed: 9 })
    assert.equal(pcm.headers.get('content-type'), 'audio/pcm')
    assert.equal((await pcm.arrayBuffer()).byteLength, 24000 * 2, '一秒、24 kHz、16 位')
    assert.equal(ming.calls.at(-1).voice, '灵楷')
    const models = await (await fetch(`${s.url}/v1/models`, { headers: { authorization: `Bearer ${s.token}` } })).json()
    assert.equal(models.object, 'list')
  } finally {
    await s.close()
  }
})

test('MiMo 格式：照 any-audio 的请求（api-key 头、assistant 消息里是要念的字），回 base64 的 wav', async () => {
  const { s, ming, post } = await server()
  try {
    const body = { model: 'mimo-v2.5-tts', messages: [{ role: 'user', content: '温柔一点' }, { role: 'assistant', content: '雨夜，他推门进来。' }], audio: { format: 'wav', voice: 'mimo_default' }, stream: false }
    const res = await post('/v1/chat/completions', body, { 'api-key': s.token })
    assert.equal(res.status, 200)
    const json = await res.json()
    const data = json?.choices?.[0]?.message?.audio?.data
    assert.ok(decodeWav(Buffer.from(data, 'base64')).pcm.length > 0, 'any-audio 用 choices[0].message.audio.data 取音频')
    assert.deepEqual(ming.calls.at(-1), { text: '雨夜，他推门进来。', voice: '灵小雅' })
    // 音色写我们的编号：any-audio 认不出的名字会原样传过来
    await post('/v1/chat/completions', { ...body, audio: { format: 'wav', voice: 'ming:灵江' } }, { 'api-key': s.token })
    assert.equal(ming.calls.at(-1).voice, '灵江')
    assert.equal(outletUsage().mimo.calls, 2)
  } finally {
    await s.close()
  }
})

test('出口的错误照 OpenAI 的格式：令牌不对 401、没开放的来源 403、没有这个音色 400，都说清楚', async () => {
  const { s, post } = await server()
  try {
    const bad = await post('/v1/chat/completions', { audio: { voice: 'x' }, messages: [] }, { 'api-key': 'wrong' })
    assert.equal(bad.status, 401)
    assert.match((await bad.json()).error.message, /令牌/)
    const closed = await post('/v1/audio/speech', { input: '你好', voice: '聆飞瀚' })
    assert.equal(closed.status, 403)
    assert.match((await closed.json()).error.message, /讯飞/)
    const unknown = await post('/v1/audio/speech', { input: '你好', voice: 'no-such-voice' })
    assert.equal(unknown.status, 400)
    assert.match((await unknown.json()).error.message, /\/v1\/voices/)
    const notTts = await post('/v1/chat/completions', { messages: [{ role: 'user', content: '你好' }] })
    assert.equal(notTts.status, 400)
  } finally {
    await s.close()
  }
})
