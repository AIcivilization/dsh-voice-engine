import { loadState } from '../lib/config.js'
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { test } from 'node:test'
import { join } from 'node:path'
import { addWork, getWork, listWorks } from '../lib/works.js'
import { recordingActions, shutdownRecordings, isRecordingWork } from '../lib/recording.js'
import { mountRecordingBar } from '../sdk/recording.js'
import { makeEnv } from './helpers.js'

const frame = (id, sequence) => ({ id, sequence, pcm: Buffer.alloc(32000).toString('base64') })
function local() {
  return {
    localStatus: async () => ({ ready: true }),
    liveRecognizer: async ({ onSegment }) => {
      let frames = 0
      let last = 0
      return {
        push: () => { frames++ },
        flush() {
          if (last === frames) return
          onSegment({ text: '定稿' + frames, startMs: last * 1000, endMs: frames * 1000 })
          last = frames
        },
        close() {},
      }
    },
  }
}

test('只整理预览时已定稿的范围，后续整理只发新增定稿，结束时另存原音频和逐字稿', async () => {
  const { env } = await makeEnv()
  const calls = []
  const llm = { label: () => 'mock/notes', complete: async ({ user }) => { calls.push(user); return '整理稿' + calls.length } }
  const api = recordingActions({ env, ...local(), llm })
  await assert.rejects(api.recordingStart({}))
  const { id, work } = await api.recordingStart({ confirmed: true })
  await api.recordingFrame(frame(id, 0))
  const wav = await readFile(work.source)
  assert.equal(wav.readUInt32LE(40), 32000)
  await assert.rejects(api.recordingFrame(frame(id, 0)))
  assert.equal((await api.recordingPause({ id })).segments[0].text, '定稿1')
  const preview = (await api.recordingOrganize({ work: work.id })).preview
  assert.equal(calls.length, 0)
  await api.recordingFrame(frame(id, 1))
  await api.recordingPause({ id })
  await assert.rejects(api.recordingOrganize({ ...preview, target: 'other', confirmed: true, work: work.id }))
  await api.recordingOrganize({ ...preview, confirmed: true, work: work.id })
  const next = (await api.recordingOrganize({ work: work.id })).preview
  await api.recordingOrganize({ ...next, confirmed: true, work: work.id })
  assert.deepEqual(calls, ['[00:00:00] 定稿1', '[00:00:01] 定稿2'])
  await api.recordingFrame(frame(id, 2))
  const result = await api.recordingStop({ id })
  assert.equal(result.durationMs, 3000)
  assert.equal(result.segments.length, 3)
  assert.equal(await readFile(work.files.txt, 'utf8'), '定稿1\n定稿2\n定稿3\n')
  assert.match(await readFile(work.files.vtt, 'utf8'), /WEBVTT/)
  assert.match(await readFile(work.files.srt, 'utf8'), /00:00:02,000 --> 00:00:03,000/)
  const saved = await api.recordingStatus({ work: work.id })
  assert.equal(saved.notes.length, 2)
  assert.match(await readFile(saved.work.files.summary, 'utf8'), /整理稿2/)
  assert.equal((await readFile(work.source)).length, 96044)
})

test('模型不可用时保留音频，恢复后读取原录音补转写，无需外发', async () => {
  const { env } = await makeEnv()
  const deps = { env, localStatus: async () => ({ ready: false, reason: '缺模型' }) }
  const api = recordingActions(deps)
  const { id, work } = await api.recordingStart({ confirmed: true })
  await api.recordingFrame(frame(id, 0))
  const saved = await api.recordingStop({ id })
  assert.equal(saved.errors.length, 1)
  assert.equal(saved.segments.length, 0)
  Object.assign(deps, local())
  const retried = await api.recordingRetry({ work: work.id })
  assert.equal(retried.segments[0].text, '定稿1')
  assert.equal(retried.errors.length, 0)
  assert.equal(retried.work.id, work.id)
  assert.equal((await readFile(work.source)).length, 32044)
})

test('公共录音条只在主动开始后采集，暂停、结束和卸载都释放麦克风', async (t) => {
  let opened = 0
  let stopped = 0
  let node
  let cancelled = 0
  let done
  const element = () => ({ style: {}, setAttribute() {}, append() {}, remove() {} })
  const container = { ...element(), ownerDocument: { createElement: element } }
  const track = { stop: () => { stopped++ } }
  const restore = (name, value) => {
    const old = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name])
  }
  restore('navigator', { mediaDevices: { getUserMedia: async () => {
    opened++
    return { getAudioTracks: () => [track], getTracks: () => [track] }
  } } })
  restore('window', { AudioContext: class {
    sampleRate = 16000
    async resume() {}
    async close() {}
    createMediaStreamSource() { return { connect() {}, disconnect() {} } }
    createScriptProcessor() { return node = { connect() {}, disconnect() {} } }
  } })
  const events = []
  const bar = mountRecordingBar(container, {
    dictation: async () => ({
      push: (pcm) => events.push(pcm.length),
      pause: () => events.push('pause'),
      finish: () => 'done',
      cancel: () => { cancelled++ },
    }),
    onDone: (r) => { done = r },
  })
  const feed = () => node.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(500) } })
  assert.equal(opened, 0)
  await bar.start()
  feed()
  await bar.pause()
  assert.equal(stopped, 1)
  await bar.resume()
  feed()
  await bar.stop()
  assert.equal(stopped, 2)
  assert.equal(done, 'done')
  assert.deepEqual(events, [500, 'pause', 500])
  await bar.start()
  bar.dispose()
  assert.equal(stopped, 3)
  assert.equal(cancelled, 1)
})

test('既有文件转写保留原文、时间与说话人，独立保存整理稿，文稿改动后要求重新确认', async () => {
  const { env, home } = await makeEnv()
  const json = join(home, 'interview.json')
  const source = join(home, 'interview.wav')
  const transcript = { source, durationMs: 12000, segments: [{ startMs: 9000, endMs: 11500, speaker: '小林', text: '周五交付' }] }
  await writeFile(json, JSON.stringify(transcript))
  const work = await addWork({ kind: 'transcript', files: { json }, source }, env)
  const llm = { label: () => 'mock/model', complete: async ({ user }) => user }
  const actions = recordingActions({ env, llm })
  const preview = (await actions.recordingOrganize({ work: work.id })).preview
  transcript.segments[0].text = '周六交付'
  await writeFile(json, JSON.stringify(transcript))
  await assert.rejects(actions.recordingOrganize({ work: work.id, ...preview, confirmed: true }))
  const next = (await actions.recordingOrganize({ work: work.id })).preview
  const saved = await actions.recordingOrganize({ work: work.id, ...next, confirmed: true })
  assert.equal(saved.notes[0].text, '[00:00:09] 小林 周六交付')
  assert.deepEqual(JSON.parse(await readFile(json, 'utf8')), transcript)
  assert.match(await readFile(saved.files.summary, 'utf8'), /周六交付/)
  await loadState(env)
  assert.equal((await actions.recordingStatus({ work: work.id })).notes.length, 1)
})

test('卸载时保存已写入的尾句、释放识别器，未收到任何帧的会话不留空作品', async () => {
  const { env } = await makeEnv()
  const deps = { env, ...local() }
  const api = recordingActions(deps)
  const first = await api.recordingStart({ confirmed: true })
  const empty = await api.recordingStart({ confirmed: true })
  assert.equal(isRecordingWork(first.work.id), true)
  await api.recordingFrame(frame(first.id, 0))
  await shutdownRecordings(deps)
  assert.equal(isRecordingWork(first.work.id), false)
  assert.equal(getWork(empty.work.id), null)
  assert.equal(await readFile(first.work.files.txt, 'utf8'), '定稿1\n')
  await assert.rejects(api.recordingFrame(frame(first.id, 1)))
  await assert.rejects(api.recordingStop({ id: empty.id }))
})

test('卸载时正在初始化的识别器不会登记新作品', async () => {
  const { env } = await makeEnv()
  const ready = Promise.withResolvers()
  const deps = { env, ...local(), localStatus: () => ready.promise }
  const api = recordingActions(deps)
  const start = api.recordingStart({ confirmed: true })
  const stop = shutdownRecordings(deps)
  ready.resolve({ ready: true })
  await assert.rejects(start)
  await stop
  assert.equal(listWorks().length, 0)
})

test('整理和录音结束并发时，确认只消费一次，整理稿与尾句都能在重启后读回', async () => {
  const { env } = await makeEnv()
  const sent = Promise.withResolvers()
  const reply = Promise.withResolvers()
  const calls = []
  const llm = { label: () => 'mock/notes', complete: ({ user }) => { calls.push(user); sent.resolve(); return reply.promise } }
  const deps = { env, ...local(), llm }
  const api = recordingActions(deps)
  const { id, work } = await api.recordingStart({ confirmed: true })
  await api.recordingFrame(frame(id, 0))
  await api.recordingPause({ id })
  const { preview } = await api.recordingOrganize({ work: work.id })
  const request = { work: work.id, ...preview, confirmed: true }
  await assert.rejects(api.recordingOrganize({ ...request, token: 'invalid' }))
  const processing = api.recordingOrganize(request)
  await sent.promise
  await assert.rejects(api.recordingOrganize(request))
  await api.recordingFrame(frame(id, 1))
  await api.recordingStop({ id })
  assert.equal(isRecordingWork(work.id), true)
  reply.resolve('第一段整理')
  await processing
  await assert.rejects(api.recordingOrganize(request))
  await loadState(env)
  const result = await api.recordingStatus({ work: work.id })
  assert.deepEqual(calls, ['[00:00:00] 定稿1'])
  assert.equal(result.segments.length, 2)
  assert.equal(result.notes[0].through, 1)
  assert.equal((await api.recordingOrganize({ work: work.id })).preview.from, 1)
  await shutdownRecordings(deps)
})

test('卸载中止已发出的整理，旧回调和旧确认都不能再写入整理稿', async () => {
  const { env } = await makeEnv()
  const sent = Promise.withResolvers()
  const reply = Promise.withResolvers()
  const llm = { label: () => 'mock/notes', complete: ({ signal }) => { sent.resolve(signal); return reply.promise } }
  const deps = { env, ...local(), llm }
  const api = recordingActions(deps)
  const { id, work } = await api.recordingStart({ confirmed: true })
  await api.recordingFrame(frame(id, 0))
  await api.recordingPause({ id })
  const { preview } = await api.recordingOrganize({ work: work.id })
  const request = { work: work.id, ...preview, confirmed: true }
  const processing = api.recordingOrganize(request)
  const signal = await sent.promise
  await shutdownRecordings(deps)
  assert.equal(signal.aborted, true)
  reply.resolve('过期结果')
  await assert.rejects(processing)
  await assert.rejects(api.recordingOrganize(request))
  assert.deepEqual((await api.recordingStatus({ work: work.id })).notes, [])
})

test('断开的会话丢弃无效音频帧，未确认的会话不能被其他路由接管', async () => {
  const { env } = await makeEnv()
  const deps = { env, ...local() }
  const api = recordingActions(deps)
  const { id, work } = await api.recordingStart({ confirmed: true })
  await assert.rejects(api.recordingFrame({ id, sequence: 0, pcm: 'AAA' }))
  await assert.rejects(api.recordingFrame({ id, sequence: 0, pcm: 'AQ==' }))
  await assert.rejects(recordingActions({ env, ...local() }).recordingFrame(frame(id, 0)))
  await api.recordingFrame(frame(id, 0))
  await shutdownRecordings(deps)
  assert.equal((await readFile(work.source)).length, 32044)
})
