// test/mix.test.js — 素材轨：混音（淡入淡出、人声时压低、限幅）、导入、片段和轨的操作、钉住时间、AI 工具。全部不联网

import assert from 'node:assert/strict'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { mixProject } from '../lib/mix.js'
import { createActions } from '../lib/routes.js'
import { wavFromPcm } from '../lib/speak.js'
import { applyNow, exportPlan, importMaterial, propose, scriptOf, summarize, undo } from '../lib/studio.js'
import { buildToolDefinitions } from '../lib/tools.js'
import { fakeSynth, makeEnv } from './helpers.js'

const RATE = 16000
function tone(ms, amp = 0.3, rate = RATE, hz = 330) {
  const n = Math.round((ms / 1000) * rate)
  const pcm = Buffer.alloc(n * 2)
  for (let i = 0; i < n; i += 1) pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * amp * 32767), i * 2)
  return pcm
}
/** 一段里的最大音量（0–1） */
const peakIn = (pcm, rate, fromMs, toMs) => {
  let p = 0
  for (let i = Math.floor((fromMs / 1000) * rate); i < Math.min(pcm.length / 2, Math.floor((toMs / 1000) * rate)); i += 1) p = Math.max(p, Math.abs(pcm.readInt16LE(i * 2)) / 32768)
  return p
}

async function setup() {
  const made = await makeEnv()
  const synth = fakeSynth()
  const deps = { env: made.env, synth, findFfmpeg: async () => null }
  const actions = createActions(deps)
  const music = join(made.home, '背景.wav')
  await writeFile(music, wavFromPcm(tone(6000, 0.3), RATE))
  return { ...made, synth, deps, actions, music }
}

test('混音：片段放在自己的时间，淡入从零开始，人声说话时压低，总长按最晚结束的算，峰值不爆', async () => {
  const { home, env } = await makeEnv()
  const file = join(home, 'm.wav')
  await writeFile(file, wavFromPcm(tone(4000, 0.5), RATE))
  const voice = Buffer.alloc(RATE * 2 * 2) // 2 秒人声（静音也行，压低按位置算）
  const project = {
    materials: [{ id: 'm1', file, name: 'm', durationMs: 4000 }],
    tracks: [{ id: 't1', name: '音乐', kind: 'music', gainDb: 0, duck: true, clips: [{ id: 'c1', material: 'm1', startMs: 1000, inMs: 0, outMs: null, gainDb: 0, fadeInMs: 500, fadeOutMs: 0 }] }],
  }
  const r = await mixProject(project, { pcm: voice, sampleRate: RATE }, [{ startMs: 2500, endMs: 3500 }], env)
  assert.equal(r.totalMs, 5000)
  assert.ok(peakIn(r.pcm, RATE, 0, 990) < 0.001, '片段开始前没声音')
  assert.ok(peakIn(r.pcm, RATE, 1000, 1050) < 0.1, '淡入从零开始')
  const open = peakIn(r.pcm, RATE, 1800, 2200)
  const ducked = peakIn(r.pcm, RATE, 2800, 3200)
  assert.ok(open > 0.4, `没压低时 ${open}`)
  assert.ok(ducked < open / 3, `说话时压低了：${ducked} / ${open}`)

  // 两段很响的叠在一起：整体降下来，不爆
  project.tracks[0].duck = false
  project.tracks.push({ id: 't2', name: '再来', kind: 'sfx', gainDb: 6, clips: [{ id: 'c2', material: 'm1', startMs: 1000, inMs: 0, gainDb: 0 }] })
  const loud = await mixProject(project, { pcm: voice, sampleRate: RATE }, [], env)
  assert.ok(loud.limitedDb < 0)
  assert.ok(peakIn(loud.pcm, RATE, 0, 5000) <= 0.971)
})

test('素材：导入复制进作品目录；放上去、挪、裁、淡入、调轨、删；只重新混音不重新合成；改动单写成一句话；能撤销', async () => {
  const ctx = await setup()
  const { work } = await ctx.actions.studioProjectCreate({ name: '剧', text: '第一句话。第二句话。' })
  const id = work.id
  await ctx.actions.studioExport({ id, confirmed: true })
  const voiceOnly = (await scriptOf(id, {}, ctx.deps)).totalMs

  const added = await ctx.actions.studioMaterialAdd({ id, file: ctx.music, kind: 'music', startMs: 500 })
  assert.equal(added.export.built, true)
  let s = await scriptOf(id, {}, ctx.deps)
  assert.equal(s.materials.length, 1)
  assert.ok(s.materials[0].file.includes(`${work.dir}/materials/`) || s.materials[0].file.includes('materials'))
  assert.ok((await stat(s.materials[0].file)).size > 0)
  assert.equal(s.tracks[0].duck, true, '音乐默认人声时压低')
  assert.equal(s.totalMs, 6500)

  const calls = ctx.synth.calls.length
  await applyNow(id, { ops: [{ op: 'clipSet', clip: 'c1', startMs: 1000, inMs: 1000, outMs: 4000, fadeInMs: 800, gainDb: -6 }], label: '调' }, ctx.deps)
  s = await scriptOf(id, {}, ctx.deps)
  assert.equal(s.totalMs, 4000)
  assert.equal(ctx.synth.calls.length, calls, '只重新混音')
  assert.equal((await exportPlan(id, ctx.deps)).pending, 0)

  const p = await propose(id, { title: '音乐小一点、不压低', ops: [{ op: 'trackSet', track: 't1', gainDb: -9, duck: false }] })
  assert.equal(p.variants[0].changed, 1)
  assert.equal(p.variants[0].resynth, 0)
  assert.match(p.variants[0].changes[0].after.text, /音乐 -9dB：背景 @1.0s -6dB 淡入0.8s/)

  await applyNow(id, { ops: [{ op: 'clipAdd', material: 'm1', track: 't1', startMs: 5000, outMs: 1000 }], label: '再放一段' }, ctx.deps)
  assert.equal((await scriptOf(id, {}, ctx.deps)).tracks[0].clips.length, 2)
  await applyNow(id, { ops: [{ op: 'clipDelete', clip: 'c2' }, { op: 'voiceGain', gainDb: 3 }], label: '删、人声大点' }, ctx.deps)
  s = await scriptOf(id, {}, ctx.deps)
  assert.equal(s.tracks[0].clips.length, 1)
  assert.equal(s.voiceGainDb, 3)

  await undo(id, {}, ctx.deps)
  await undo(id, {}, ctx.deps)
  await undo(id, {}, ctx.deps)
  await undo(id, {}, ctx.deps)
  s = await scriptOf(id, {}, ctx.deps)
  assert.equal(s.tracks.length, 0, '撤销到没有素材')
  assert.equal(s.totalMs, voiceOnly)
})

test('素材操作写错时说清楚', async () => {
  const ctx = await setup()
  const { work } = await ctx.actions.studioProjectCreate({ name: '剧', text: '一句。' })
  const id = work.id
  const { material } = await importMaterial(id, { file: ctx.music }, ctx.deps)
  await assert.rejects(applyNow(id, { ops: [{ op: 'clipAdd', material: 'm9' }] }, ctx.deps), /没有这个素材/)
  await assert.rejects(applyNow(id, { ops: [{ op: 'clipAdd', material: material.id, outMs: 99999 }] }, ctx.deps), /素材只有 6.0 秒/)
  await assert.rejects(applyNow(id, { ops: [{ op: 'clipAdd', material: material.id, gainDb: 40 }] }, ctx.deps), /-40 到 12/)
  await assert.rejects(applyNow(id, { ops: [{ op: 'clipSet', clip: 'c7', gainDb: 1 }] }, ctx.deps), /没有这段素材/)
  await assert.rejects(importMaterial(id, { file: join(ctx.home, 'x.txt') }, ctx.deps), /要是音频文件/)
  // 没有 ffmpeg 读不了 mp3：说清楚
  const mp3 = join(ctx.home, 'a.mp3')
  await writeFile(mp3, Buffer.from('ID3 not really'))
  await assert.rejects(importMaterial(id, { file: mp3 }, ctx.deps), (e) => /读不了这个音频/.test(e.message) && /ffmpeg/.test(e.hint))
  // 有声书要说哪一章
  const book = await ctx.actions.studioBookCreate({ name: '书', text: '第一章 一\n\n你好。\n\n第二章 二\n\n再见。' })
  await assert.rejects(importMaterial(book.work.id, { file: ctx.music }, ctx.deps), /chapter/)
  const inBook = await importMaterial(book.work.id, { file: ctx.music, chapter: 'c02' }, ctx.deps)
  assert.equal(inBook.chapter, 'c02')
})

test('钉住时间：普通作品按现在的位置钉住，之后句子能挪', async () => {
  const ctx = await setup()
  const { work } = await ctx.actions.studioProjectCreate({ name: '剧', text: '第一句话。第二句话。' })
  const id = work.id
  await assert.rejects(applyNow(id, { ops: [{ op: 'pinAll' }] }, ctx.deps), /先导出一次/)
  await ctx.actions.studioExport({ id, confirmed: true })
  const before = (await scriptOf(id, {}, ctx.deps)).lines
  await applyNow(id, { ops: [{ op: 'pinAll' }], label: '钉住' }, ctx.deps)
  const pinned = await scriptOf(id, {}, ctx.deps)
  assert.equal(pinned.timed, true)
  assert.deepEqual(pinned.lines.map((l) => l.slot.startMs), before.map((l) => l.startMs))
  await applyNow(id, { ops: [{ op: 'slot', id: 's2', startMs: before[1].startMs + 1000 }], label: '挪' }, ctx.deps)
  const moved = (await scriptOf(id, {}, ctx.deps)).lines[1]
  assert.equal(moved.startMs, before[1].startMs + 1000)
  await assert.rejects(applyNow(id, { ops: [{ op: 'pinAll' }] }, ctx.deps), /已经是按时间排的/)
})

test('AI 工具：import_audio 只导入不放；read 看得到素材和轨；改动单放上去', async () => {
  const ctx = await setup()
  const { work } = await ctx.actions.studioProjectCreate({ name: '剧', text: '一句话。' })
  const id = work.id
  await ctx.actions.studioExport({ id, confirmed: true })
  const defs = await buildToolDefinitions({ get: () => ({ request: async () => 'allowed-once' }) }, ctx.deps)
  const tool = defs.find((d) => d.name === 'voice_studio')
  const exec = { agent: { session: { header: { cwd: ctx.cwd } } } }
  const imported = await tool.execute({ action: 'import_audio', work: id, file: ctx.music, name: '雨声' }, exec)
  assert.equal(imported.ok, true, JSON.stringify(imported))
  assert.match(tool.output.render({}, imported)[0].text, /已导入素材「雨声」，编号 m1.*clipAdd/)
  assert.equal((await scriptOf(id, {}, ctx.deps)).tracks.length, 0, '只导入，没放上去')
  const proposed = await tool.execute({ action: 'propose', work: id, title: '加雨声', ops: [{ op: 'clipAdd', material: 'm1', kind: 'sfx', startMs: 0, fadeInMs: 1000 }] }, exec)
  assert.equal(proposed.ok, true, JSON.stringify(proposed))
  const accepted = await tool.execute({ action: 'accept', work: id, proposal: proposed.proposal.id }, exec)
  assert.equal(accepted.ok, true)
  const read = await tool.execute({ action: 'read', work: id }, exec)
  assert.match(tool.output.render({}, read)[0].text, /素材：m1 雨声 6.0s；轨：t1 音效 \[c1 m1 @0ms 淡入1000\]/)
  const summary = await summarize(id, ctx.deps)
  assert.equal(summary.mix[0].tracks[0].kind, 'sfx')
  assert.equal(summary.mix[0].tracks[0].duck, false, '音效默认不压低')
  const raw = JSON.parse(await readFile(join(work.dir, 'manifest.json'), 'utf8'))
  assert.equal(raw.lastBuild.mixRev, raw.mixRev, '收下后已经混好了')
})
