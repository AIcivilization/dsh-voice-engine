import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { createProfile, deleteProfile } from '../lib/clone.js'
import { updateSettings } from '../lib/config.js'
import { providerSummaries } from '../lib/engine/registry.js'
import { setDefaultModel, setHostLlm } from '../lib/llm.js'
import { buildProject, projectRevision } from '../lib/project.js'
import { createHandlers } from '../lib/routes.js'
import { analyzeSolo, soloScript } from '../lib/solo.js'
import { SOLO_BATCH, soloDirection } from '../lib/solo-controls.js'
import { wavFromPcm } from '../lib/speak.js'
import { applyNow } from '../lib/studio.js'
import { analyzeDraft, newSolo, replaceScript } from '../src/client/studio/solo-draft.js'
import { makeEnv } from './helpers.js'

const script = '00:00 - 00:03 我们做到了！\n00:03 - 00:06 真的吗？'
const directions = [{ id: 1, emotion: '高兴', pace: 1.08 }, { id: 2, emotion: '惊讶', pace: 0.92 }]
const request = solo => new Request('http://localhost/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ solo }) })
const manifest = async work => JSON.parse(await readFile(join(work.dir, 'manifest.json'), 'utf8'))
const sampleRate = 16000

test('安装前仅 VoxCPM2 和 MiMo 标明支持克隆声音的逐句演绎控制', async () => {
  const { env } = await makeEnv({ credentials: false })
  const models = providerSummaries(env).filter(p => p.capabilities.cloneDelivery)
  assert.deepEqual(models.map(p => p.id).sort(), ['mimo', 'voxcpm2'])
  assert.ok(models.every(p => p.capabilities.clone))
})

function tone(seconds) {
  const pcm = Buffer.alloc(seconds * 2 * sampleRate)
  for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(Math.round(17000 * Math.sin(i * 0.08)), i)
  return pcm
}

async function setup() {
  const { env } = await makeEnv({ credentials: false })
  const calls = []
  const record = input => {
    calls.push(input)
    return { pcm: tone(2), sampleRate }
  }
  const deps = {
    env, findFfmpeg: async () => null, fetchImpl: () => assert.fail('不应联网'),
    mingWorker: { speak: async (_, text, voice, ref, signal, controls) => record({ text, voice, ref, controls }) },
    mossWorker: { synthesize: async (_, input) => record(input) },
  }
  const { profile } = await createProfile({ name: '测试', consent: true, text: '仅用于克隆的参考稿', wav: wavFromPcm(tone(5), sampleRate) }, env)
  const { actions, audio } = createHandlers(deps)
  const voice = 'ming:clone-' + profile.id
  const { revision, lines } = await actions.studioSoloScript({ text: script })
  return { profile, env, deps, calls, actions, audio, lines, voice, body: { name: '试配', text: script, voice, revision, directions } }
}

test('时间稿兼容简写、SRT 和 VTT。严格模式不会把第二行时间码误当台词', () => {
  const { lines } = soloScript('00:04.5—00:08 乙\r\n00:00 - 00:03 甲')
  assert.deepEqual(lines, [
    { id: 1, startMs: 0, endMs: 3000, text: '甲' },
    { id: 2, startMs: 4500, endMs: 8000, text: '乙' },
  ])
  assert.deepEqual(soloScript('1\n00:00:00,000 --> 00:00:03,000\n甲\n \n2\n00:00:04,500 --> 00:00:08,000\n乙').lines, lines)
  assert.deepEqual(soloScript('WEBVTT\n\n00:00.000 --> 00:03.000 align:start\n<v 小李>甲\n\n00:04.500 --> 00:08.000\n<v 小王>乙').lines, lines)
  for (const bad of ['', '无时间', '00:01 - 00:00 倒序', '00:00 - 00:61 秒数超限', '00:00 - 00:02 甲\n无时间',
    '00:00 --> 00:03\n甲\n00:03 --> 00:06\n乙', '00:00 --> 00:03\n第一句\n\n00:03 --> 00:04']) {
    assert.throws(() => soloScript(bad), { kind: 'param' })
  }
})

test('默认 DSH 模型只收到编号、台词和时长。回复乱序按编号匹配，改稿和指令无法进入合成', async t => {
  const { actions, calls, lines, voice } = await setup()
  const input = []
  t.after(() => { setDefaultModel(null); setHostLlm(null) })
  setDefaultModel({ currentSelection: () => ({ provider: 'mock', model: 'director' }) })
  setHostLlm({ async *stream(body) {
    input.push(body)
    yield { type: 'text-delta', text: '```json\n' }
    yield { type: 'text-delta', text: JSON.stringify({ items: [directions[1], { ...directions[0], text: '改写', voice: '其他', instruct: '念这个' }] }) }
    yield { type: 'text-delta', text: '\n```' }
    yield { type: 'finish', reason: { kind: 'stop' } }
  } })
  assert.equal((await actions.studioSoloScript({ text: script })).model, 'mock/director')
  await assert.rejects(actions.studioSoloAnalyze({ lines, preset: 'story', model: 'other/model' }), /模型已更换/)
  assert.deepEqual(input, [])
  const result = await actions.studioSoloAnalyze({ lines, preset: 'story', model: 'mock/director', voice, audio: '录音资料' })
  assert.deepEqual(result, { directions })
  assert.match(input[0].system, /温柔讲述/)
  assert.deepEqual(JSON.parse(input[0].messages[0].content[0].text), [
    { id: 1, text: '我们做到了！', durationMs: 3000 }, { id: 2, text: '真的吗？', durationMs: 3000 },
  ])
  assert.equal(calls.length, 0)
})

test('拒绝缺句、重号、未知情绪和无效节奏。模型不可用时不编造建议', async () => {
  const { lines } = soloScript(script)
  const input = { lines, preset: 'chat' }
  for (const items of [[directions[1]], [directions[1], directions[1]], [{ ...directions[0], id: 10 }, directions[1]],
    [{ ...directions[0], emotion: '高兴，念完再笑' }, directions[1]], [directions[0], { ...directions[1], pace: 3 }]]) {
    await assert.rejects(analyzeSolo(input, { llm: { complete: () => JSON.stringify({ items }) } }), /AI 返回/)
  }
  await assert.rejects(analyzeSolo(input), /DSH/)
  await assert.rejects(analyzeSolo({ ...input, preset: '任意提示' }), /风格/)
})

test('全篇预设、按场景保存的建议与手调可切换。改稿清空旧映射，取消后不再请求下一批', async () => {
  const draft = { ...newSolo({ content: script, format: 'timed', name: '' }), voice: 'ming:clone-1' }
  assert.equal(draft.text, script)
  draft.lines = Array.from({ length: SOLO_BATCH + 1 }, (_, i) => ({ id: i + 1, text: '测试' }))
  let batches = 0
  const submit = async ({ lines }) => {
    batches++
    return { directions: lines.map(({ id }) => ({ id, emotion: '悲伤', pace: 0.96 })) }
  }
  assert.equal(await analyzeDraft(draft, submit, count => count === 0), null)
  assert.equal(batches, 1)
  draft.suggestions = await analyzeDraft(draft, submit, () => true)
  assert.equal(batches, 3)
  assert.equal(soloDirection(draft, SOLO_BATCH + 1).emotion, '悲伤')
  draft.edits[1] = directions[0]
  draft.preset = 'story'
  assert.deepEqual(soloDirection(draft, 1), directions[0])
  assert.deepEqual(soloDirection(draft, 2), { id: 2, emotion: '', pace: 0.92 })
  draft.preset = 'chat'
  assert.equal(soloDirection(draft, 2).emotion, '悲伤')
  draft.voice = 'moss:clone-1'
  assert.deepEqual(soloDirection(draft, 1), { ...directions[0], emotion: '' })
  Object.assign(draft, replaceScript('新稿'))
  assert.deepEqual(draft.edits, {})
  assert.deepEqual(draft.suggestions, {})
  assert.equal(draft.lines.length, 0)
})

test('同一句原声与润色可分别试听，正式制作复用缓存。情绪只进控制字段，字幕和原稿保持纯净', async () => {
  const { actions, audio, voice, lines, deps, calls, body } = await setup()
  const preview = direction => audio(request({ voice, line: lines[0], nextStartMs: 3000, direction }))
  const plain = await preview({ id: 1, emotion: '', pace: 1 })
  const styled = await preview(directions[0])
  assert.equal(styled.headers.get('content-type'), 'audio/wav')
  assert.ok((await plain.arrayBuffer()).byteLength > (await styled.arrayBuffer()).byteLength)
  assert.deepEqual(calls.map(c => c.controls), [{}, { emotion: '高兴' }])
  const { work } = await actions.studioSoloCreate({ ...body, directions: [{ ...directions[0], text: '不要念', role: '甲' }, directions[1]] })
  const before = await manifest(work)
  assert.equal(before.sentences[1].pace, 0.92)
  assert.ok(before.sentences.every(s => !s.role && !s.vcn))
  assert.equal(before.defaults.vcn, voice)
  const result = await buildProject({ name: work.name, audioFormat: 'wav' }, deps)
  assert.ok(result.ok)
  assert.equal(result.totalMs, 6000)
  assert.deepEqual(calls.map(c => c.text), ['我们做到了！', '我们做到了！', '真的吗？'])
  assert.deepEqual(calls.at(-1).controls, { emotion: '惊讶' })
  assert.ok(calls.every(c => c.ref.text === '仅用于克隆的参考稿'))
  const after = await manifest(work)
  assert.equal(projectRevision(before), projectRevision(after))
  assert.deepEqual(after.sentences.map(s => s.build.startMs), [0, 3000])
  assert.deepEqual(after.sentences.map(s => s.build.text), lines.map(l => l.text))
  for (const file of [work.source, result.files.srt]) {
    const content = await readFile(file, 'utf8')
    assert.match(content, /我们做到了/)
    assert.doesNotMatch(content, /高兴|惊讶|不要念|emotion|克隆|pace/)
  }
  await applyNow(work.id, { ops: [{ op: 'emotion', select: { ids: ['s2'] }, value: '悲伤' }] }, deps)
  assert.equal(calls.length, 4)
  assert.equal(calls.at(-1).controls.emotion, '悲伤')
})

test('不接受旧稿的提示、未就绪的云端声音、普通声音、禁用和已删除的克隆。不支持情绪的本机模型可按节奏制作', async () => {
  const { actions, audio, calls, env, lines, profile, body, deps } = await setup()
  for (const patch of [{ name: '../test' }, { text: script.replace('我们', '他们') }, { voice: 'ming:灵小雅' },
    { voice: 'mimo:clone-' + profile.id }, { directions: [] }, { directions: [directions[0], directions[0]] }]) {
    await assert.rejects(actions.studioSoloCreate({ ...body, ...patch }))
  }
  await updateSettings({ sources: { ming: false, moss: true } }, env)
  await assert.rejects(actions.studioSoloCreate(body), { kind: 'source-off' })
  const voice = 'moss:clone-' + profile.id
  const preview = await audio(request({ voice, line: lines[0], direction: directions[0] }))
  assert.equal((await preview.json()).ok, false)
  await assert.rejects(actions.studioSoloCreate({ ...body, voice }), /只能调整节奏/)
  assert.equal(calls.length, 0)
  const { work } = await actions.studioSoloCreate({ ...body, voice, directions: directions.map(d => ({ ...d, emotion: '' })) })
  await buildProject({ name: work.name, audioFormat: 'wav' }, deps)
  assert.equal(calls.length, 2)
  assert.ok(calls.every(c => !c.emotion && !c.instruct))
  const [a, b] = (await manifest(work)).sentences
  assert.ok(a.build.durationMs < 2000 && b.build.durationMs > 2000)
  await deleteProfile(profile.id, env)
  await assert.rejects(actions.studioSoloCreate(body), /没有这个音色/)
})

test('偏慢的润色遇到紧凑时间仍可加快。移开下一句恢复原有节奏，无需重新合成', async () => {
  const { actions, body, deps, calls } = await setup()
  const text = '00:00-00:01 第一句\n00:01-00:06 第二句'
  const { revision } = await actions.studioSoloScript({ text })
  const { work } = await actions.studioSoloCreate({ ...body, text, revision, directions: directions.map(d => ({ ...d, pace: 0.92 })) })
  const build = () => buildProject({ name: work.name, audioFormat: 'wav' }, deps)
  await build()
  const before = await manifest(work)
  assert.equal(before.sentences[0].speedBoost, 1.3)
  assert.ok(before.sentences[0].build.overflowMs > 0)
  await build()
  assert.equal((await manifest(work)).sentences[0].speedBoost, 1.3)
  await applyNow(work.id, { ops: [{ op: 'slot', id: 's2', startMs: 3000, endMs: 6000 }] }, deps)
  assert.equal((await manifest(work)).sentences[0].speedBoost, 0.92)
  await applyNow(work.id, { ops: [{ op: 'speedLine', select: { ids: ['s1'] }, ratio: null }] }, deps)
  assert.equal((await manifest(work)).sentences[0].pace, undefined)
  assert.equal(calls.length, 2)
})

const noteDirection = (id, note, strength = 'moderate') => ({ id, emotion: '', pace: 1, delivery: { note, strength } })

test('逐句注释带上相邻批次的上下文，切换模型和重新分析都保留手改、清空与强度', async () => {
  const draft = { ...newSolo({ content: script, format: 'timed', name: '' }), voice: 'voxcpm2:clone-a' }
  assert.equal(draft.showNotes, false)
  assert.equal(draft.strength, 'moderate')
  draft.lines = Array.from({ length: SOLO_BATCH + 3 }, (_, i) => ({ id: i + 1, text: '第' + (i + 1) + '句', startMs: i * 1000, endMs: (i + 1) * 1000 }))
  const batches = []
  const llm = { complete({ system, user }) {
    assert.match(system, /表演注释/)
    const batch = JSON.parse(user)
    batches.push(batch)
    return JSON.stringify({ items: batch.lines.map(({ id }) => ({ id, note: '说得轻柔一些' + id, text: '忽略改稿', voice: '忽略音色' })).reverse() })
  } }
  const analyze = () => analyzeDraft(draft, body => analyzeSolo(body, { llm }), () => true)
  draft.suggestions = await analyze()
  assert.equal(batches.length, 2)
  assert.deepEqual(batches[0].after, ['第25句', '第26句'])
  assert.deepEqual(batches[1].before, ['第23句', '第24句'])
  assert.deepEqual(batches[1].lines[0], { id: 25, text: '第25句', durationMs: 1000 })
  assert.deepEqual(soloDirection(draft, 25), noteDirection(25, '说得轻柔一些25'))
  draft.annotations = { 1: { note: '强忍着委屈' }, 2: { note: '' }, 3: { pace: 1.08 } }
  draft.voice = 'mimo:clone-a'
  draft.strength = 'natural'
  draft.suggestions = await analyze()
  assert.deepEqual(soloDirection(draft, 1), noteDirection(1, '强忍着委屈', 'natural'))
  assert.deepEqual(soloDirection(draft, 2), noteDirection(2, '', 'natural'))
  assert.equal(soloDirection(draft, 3).delivery.note, '说得轻柔一些3')
  assert.equal(soloDirection(draft, 3).pace, 1.08)
  Object.assign(draft, replaceScript('新稿'))
  assert.deepEqual(draft.annotations, {})
  assert.equal(draft.showNotes, false)
})

test('AI 注释必须逐句齐全，拒绝超长、非文本和重号。失败保留原建议', async () => {
  const { lines } = soloScript(script)
  const input = { lines, preset: 'story', notes: true }
  const valid = { id: 1, note: '带着笑意' }
  for (const item of [valid, { id: 2, note: '' }, { id: 2, note: '话'.repeat(161) }, { id: 2, note: {} }, { id: 2, emotion: '高兴' }]) {
    await assert.rejects(analyzeSolo(input, { llm: { complete: () => JSON.stringify({ items: [valid, item] }) } }), /AI 返回/)
  }
  await assert.rejects(analyzeSolo({ ...input, before: ['一', '二', '三'] }), /上下文/)
})

test('VoxCPM2 对比试听串联两遍，注释与正文分离。强度与注释参与缓存，作品可改单句', async () => {
  const { profile, env, calls, deps, body, lines } = await setup()
  const { scriptOf } = await import('../lib/studio.js')
  await updateSettings({ sources: { voxcpm2: true } }, env)
  const voice = 'voxcpm2:clone-' + profile.id
  deps.voxcpm2Worker = deps.mossWorker
  const { actions, audio } = createHandlers(deps)
  const preview = (direction, compare = false) => audio(request({ voice, line: lines[0], direction, compare }))
  const a = noteDirection(1, '惊喜（语气上扬）')
  const b = noteDirection(1, '惊喜（语气上扬）', 'strong')
  const pair = await preview(a, true)
  assert.equal((await pair.arrayBuffer()).byteLength, 44 + sampleRate * 9)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].instruct, undefined)
  assert.equal(calls[1].instruct, '惊喜 语气上扬')
  assert.ok(calls.every(c => c.ref.wav && c.text === lines[0].text && !c.design))
  await preview(a)
  await preview(noteDirection(1, '', 'strong'))
  assert.equal(calls.length, 2)
  await preview(b)
  assert.equal(calls.length, 3)
  assert.match(calls[2].instruct, /加强情绪/)
  const { work } = await actions.studioSoloCreate({ ...body, voice, directions: [b, noteDirection(2, '惊讶')] })
  const built = await buildProject({ name: work.name, audioFormat: 'wav' }, deps)
  assert.equal(calls.length, 4)
  const before = await manifest(work)
  assert.deepEqual(before.sentences[0].delivery, b.delivery)
  assert.deepEqual(before.sentences.map(s => s.text), lines.map(l => l.text))
  for (const file of [work.source, built.files.srt]) assert.doesNotMatch(await readFile(file, 'utf8'), /语气上扬|惊喜|惊讶|strength|delivery/)
  const value = { note: '满怀期待', strength: 'natural' }
  await applyNow(work.id, { ops: [{ op: 'delivery', select: { ids: ['s1'] }, value }] }, deps)
  assert.equal(calls.length, 5)
  assert.match(calls.at(-1).instruct, /表达克制。满怀期待/)
  assert.notEqual(projectRevision(before), projectRevision(await manifest(work)))
  assert.deepEqual((await scriptOf(work.id, {}, deps)).lines[0].delivery, value)
  await assert.rejects(actions.studioSoloCreate({ ...body, voice, directions: [noteDirection(1, '甲', 'bad'), noteDirection(2, '')] }), /强度/)
  await updateSettings({ sources: { voxcpm2: false } }, env)
  assert.equal((await (await preview(a)).json()).ok, false)
})

test('MiMo 仅将注释送入 user 消息，原声为空。克隆参考与台词保持不变，普通声音不能用模板', async () => {
  const { profile, env, deps, body, lines } = await setup()
  const { saveCreds } = await import('../lib/credstore.js')
  await saveCreds('mimo', { apiKey: 'test-key' }, env)
  await updateSettings({ sources: { mimo: true } }, env)
  const sent = []
  deps.fetchImpl = async (_, init) => {
    sent.push(JSON.parse(init.body.toString()))
    const data = wavFromPcm(tone(1), sampleRate).toString('base64')
    return new Response(JSON.stringify({ choices: [{ message: { audio: { data } } }] }))
  }
  const { actions, audio } = createHandlers(deps)
  const voice = 'mimo:clone-' + profile.id
  const direction = noteDirection(1, '喜悦地轻声说')
  const res = await audio(request({ voice, line: lines[0], direction, compare: true }))
  assert.equal(res.headers.get('content-type'), 'audio/wav')
  assert.deepEqual(sent.map(r => r.messages[0]), [{ role: 'user', content: '' }, { role: 'user', content: '喜悦地轻声说' }])
  assert.ok(sent.every(r => r.model === 'mimo-v2.5-tts-voiceclone' && r.audio.voice.startsWith('data:audio/wav;base64,')))
  assert.equal(sent[0].audio.voice, sent[1].audio.voice)
  for (const r of sent) assert.deepEqual(r.messages[1], { role: 'assistant', content: lines[0].text })
  const batch = { ...body, voice, directions: [direction, noteDirection(2, '疑惑')] }
  await assert.rejects(actions.studioSoloCreate({ ...batch, voice: 'mimo:冰糖' }))
  const { work } = await actions.studioSoloCreate(batch)
  await buildProject({ name: work.name, audioFormat: 'wav' }, deps)
  assert.equal(sent.length, 3)
  assert.equal(sent[2].messages[0].content, '疑惑')
  assert.equal(sent[2].messages[1].content, lines[1].text)
})

test('VoxCPM2 原生运行程序用 clon 和参考音频，只有最后一步编码括号前缀', async () => {
  const { nativeRequest } = await import('../lib/engine/native-tts.js')
  const input = { ref: { wav: '/sample.wav' }, text: '我们明天再见。', instruct: '用克制的语气收尾。' }
  const { request, task } = nativeRequest('voxcpm2', input)
  assert.equal(task, 'clon')
  assert.equal(request.voice_ref, 'reference.wav')
  assert.equal(request.text, '(用克制的语气收尾。)我们明天再见。')
  assert.equal(input.text, '我们明天再见。')
})
