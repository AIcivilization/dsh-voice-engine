// test/timed.test.js — 按字幕时间表做：读字幕、钉时间、读不完自动加快（能调语速的重新合成，不能的变速不变调）、超时标出来、AI 修。全部不联网

import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { buildProject, composeTimed, showProject } from '../lib/project.js'
import { createActions } from '../lib/routes.js'
import { timeStretch } from '../lib/stretch.js'
import { applyNow, checkWork, propose, scriptOf } from '../lib/studio.js'
import { createTimedProject, parseCues, parseTime } from '../lib/timed.js'
import { buildToolDefinitions } from '../lib/tools.js'
import { addWork } from '../lib/works.js'
import { fakeSynth, makeEnv } from './helpers.js'

/** 一段正弦：有声音，能看出音高 */
function sine(ms, rate = 24000, hz = 220) {
  const n = Math.round((ms / 1000) * rate)
  const pcm = Buffer.alloc(n * 2)
  for (let i = 0; i < n; i += 1) pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * 12000), i * 2)
  return pcm
}
const pitchOf = (pcm, rate) => {
  let zc = 0
  for (let i = 1; i < pcm.length / 2; i += 1) if (pcm.readInt16LE((i - 1) * 2) < 0 && pcm.readInt16LE(i * 2) >= 0) zc += 1
  return zc / (pcm.length / 2 / rate)
}

/** 假的 Ming：每个字 200 毫秒的声音（Ming 不能调语速） */
const fakeMing = () => {
  const calls = []
  return { calls, speak: async (_found, text, voice) => { calls.push({ text, voice }); return { pcm: sine([...text].filter((c) => /\p{L}/u.test(c)).length * 200), sampleRate: 24000 } } }
}

async function setup() {
  const made = await makeEnv()
  const synth = fakeSynth()
  const ming = fakeMing()
  const deps = { env: made.env, synth, mingWorker: ming, findFfmpeg: async () => null }
  return { ...made, synth, ming, deps, actions: createActions(deps) }
}

const SRT = `1
00:00:01,000 --> 00:00:03,000
大家好

2
00:00:03,200 --> 00:00:04,000
<i>这一句稍微有点长</i>

3
00:00:05,000 --> 00:00:05,600
♪

4
00:00:05,000 --> 00:00:06,000
这一句实在太长了根本读不完

5
00:00:06,000 --> 00:00:08,000
{\\an8}谢谢`

test('读字幕：SRT、VTT 都认；去掉样式；只有音乐符号的不读；VTT 的说话人带上', () => {
  assert.equal(parseTime('00:01:02,345'), 62345)
  assert.equal(parseTime('01:02.5'), 62500)
  assert.equal(parseTime('1:00:00.000'), 3600000)
  const cues = parseCues(SRT)
  assert.deepEqual(cues.map((c) => c.text), ['大家好', '这一句稍微有点长', '这一句实在太长了根本读不完', '谢谢'])
  assert.deepEqual(cues[1], { startMs: 3200, endMs: 4000, text: '这一句稍微有点长' })
  const vtt = parseCues('WEBVTT\n\n00:00.500 --> 00:02.000 align:start\n<v 张三>你好\n\n00:02.500 --> 00:03.000\n<v.loud 李四>再见')
  assert.deepEqual(vtt.map((c) => [c.speaker, c.text]), [['张三', '你好'], ['李四', '再见']])
  assert.throws(() => parseCues('没有时间的文字'), /没读出字幕/)
})

test('变速不变调：长度按倍数变，音高不变', () => {
  const rate = 24000
  const pcm = sine(2000, rate)
  for (const f of [1.3, 0.8]) {
    const out = timeStretch(pcm, rate, f)
    assert.ok(Math.abs(out.length / 2 / rate - 2 / f) < 0.02, `${f} 倍长度不对`)
    assert.ok(Math.abs(pitchOf(out, rate) - 220) < 3, `${f} 倍音高变了`)
  }
  assert.equal(timeStretch(pcm, rate, 1), pcm)
})

test('按时间拼：每句从字幕开始放；上一句没读完就接在后面，记下晚了多少、超了多少；最后补到原长', () => {
  const rate = 16000
  const seg = (ms, slot) => ({ pcm: sine(ms, rate), sampleRate: rate, speech: null, slot })
  const r = composeTimed([seg(500, { startMs: 1000, endMs: 2000 }), seg(1500, { startMs: 2000, endMs: 2500 }), seg(300, { startMs: 2600, endMs: 3000 })], { durationMs: 6000 })
  assert.equal(r.placed[0].startMs, 1000)
  assert.equal(r.placed[1].startMs, 2000)
  assert.ok(r.placed[1].overflowMs > 800, JSON.stringify(r.placed[1]))
  assert.ok(r.placed[2].lateMs > 800)
  assert.equal(r.totalMs, 6000)
})

test('能调语速的来源（讯飞）：读不完的重新合成快一点；再导出不越调越快；超了的标出来', async () => {
  const { env, deps, synth } = await setup()
  await createTimedProject({ name: '字幕', cues: parseCues(SRT), durationMs: 9000 }, { env })
  const r = await buildProject({ name: '字幕' }, deps)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.ok(r.timed.sped.includes('s3'))
  const p = await showProject({ name: '字幕' }, { env })
  assert.equal(p.sentences[0].startMs, 1000)
  assert.equal(p.sentences[2].speedBoost, 1.3) // 封顶
  assert.ok(p.sentences[2].overflowMs > 0) // 假合成不管语速，还是超
  assert.ok(synth.calls.some((c) => c.text.includes('根本读不完')))
  const calls = synth.calls.length
  const again = await buildProject({ name: '字幕' }, deps)
  assert.deepEqual(again.resynthesized, [])
  assert.equal(synth.calls.length, calls)
})

test('不能调语速的来源（Ming）：不重新合成，拼接时变速不变调，放得进去', async () => {
  const { env, deps, ming } = await setup()
  // 「这一句稍微有点长」8 个字 1.6 秒，留给它的是 3200 到 5000（下一句开始）减去间隔：放不下，要快约 1.0x–1.3x
  const cues = [{ startMs: 0, endMs: 1000, text: '你好' }, { startMs: 3200, endMs: 4000, text: '这一句稍微有点长了呀' }, { startMs: 5000, endMs: 6000, text: '好' }]
  await createTimedProject({ name: '明', cues, vcn: 'ming:灵小雅', durationMs: 7000 }, { env })
  const r = await buildProject({ name: '明', audioFormat: 'wav' }, deps)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(ming.calls.length, 3, '加快不用重新合成')
  const p = await showProject({ name: '明' }, { env })
  const s2 = p.sentences[1]
  assert.ok(s2.speedBoost > 1 && s2.speedBoost <= 1.3, `倍数 ${s2.speedBoost}`)
  assert.ok(s2.endMs - s2.startMs < 2000 / s2.speedBoost + 100, '变短了')
  assert.ok(!s2.overflowMs, '放进去了')
})

test('作品页：改时间、挪、单独调快慢；体检列出超时的句子；从转写、从字幕文件新建；AI 工具 create_timed', async () => {
  const ctx = await setup()
  const created = await ctx.actions.studioTimedCreate({ name: '片子', text: SRT })
  const id = created.work.id
  assert.equal(created.cues, 4)
  await ctx.actions.studioExport({ id, confirmed: true })
  const check = await checkWork(id, ctx.deps)
  const over = check.issues.find((i) => i.key === 'overflow')
  assert.ok(over && over.lines.includes('s3'), JSON.stringify(check.issues.map((i) => i.key)))
  assert.match(over.ask, /改写成更短/)

  const p = await propose(id, { title: '修超时', variants: [
    { label: '改写', ops: [{ op: 'text', id: 's3', text: '这句太长读不完' }] },
    { label: '往后挪', ops: [{ op: 'shift', select: { ids: ['s3', 's4'] }, ms: 500 }] },
    { label: '再快点', ops: [{ op: 'speedLine', select: { ids: ['s3'] }, ratio: 1.5 }] },
  ] })
  assert.equal(p.variants[1].resynth, 0, '挪时间不用重新合成')
  assert.equal(p.variants[1].paidChars, 0)
  assert.deepEqual(p.variants[1].changes.map((c) => c.what), [['slot'], ['slot']])
  assert.deepEqual(p.variants[2].changes[0].what, ['speed'])

  await applyNow(id, { ops: [{ op: 'slot', id: 's2', startMs: 3300, endMs: 4100 }], label: '挪 s2' }, ctx.deps)
  const lines = (await scriptOf(id, {}, ctx.deps)).lines
  assert.deepEqual(lines[1].slot, { startMs: 3300, endMs: 4100 })
  assert.equal(lines[1].startMs, 3300, '导出后就在新位置')
  await assert.rejects(applyNow(id, { ops: [{ op: 'speedLine', select: { ids: ['s1'] }, ratio: 3 }] }, ctx.deps), /0.7–1.6/)

  // 从转写建：说话人变成角色
  const dir = join(ctx.home, 't')
  await mkdir(dir, { recursive: true })
  const files = { txt: join(dir, 'a.txt'), srt: join(dir, 'a.srt'), vtt: join(dir, 'a.vtt'), json: join(dir, 'a.json') }
  await writeFile(files.json, JSON.stringify({ durationMs: 5000, segments: [{ startMs: 0, endMs: 1500, speaker: '说话人1', text: '你好' }, { startMs: 2000, endMs: 3000, speaker: '说话人2', text: '再见' }] }))
  const t = await addWork({ kind: 'transcript', key: 'transcript:x', title: '会.m4a', source: join(dir, 'x.m4a'), file: files.txt, files }, ctx.env)
  const redub = await ctx.actions.studioTimedCreate({ transcript: t.id })
  const redubLines = (await scriptOf(redub.work.id, {}, ctx.deps)).lines
  assert.deepEqual(redubLines.map((l) => l.role), ['说话人1', '说话人2'])
  assert.equal(redub.work.title, '会-重配')

  // AI 工具：从字幕文件建
  const srtFile = join(ctx.home, 'clip.srt')
  await writeFile(srtFile, SRT)
  const defs = await buildToolDefinitions({ get: () => ({ request: async () => 'allowed-once' }) }, ctx.deps)
  const tool = defs.find((d) => d.name === 'voice_studio')
  const made = await tool.execute({ action: 'create_timed', file: srtFile, name: '工具建的' }, { agent: { session: { header: { cwd: ctx.cwd } } } })
  assert.equal(made.ok, true, JSON.stringify(made))
  assert.match(tool.output.render({}, made)[0].text, /按字幕时间做的配音/)
})
