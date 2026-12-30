import assert from 'node:assert/strict'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { loadState, paths, updateSettings } from '../lib/config.js'
import { createProfile, listProfiles, refFile } from '../lib/clone.js'
import { createHandlers } from '../lib/routes.js'
import { buildProject } from '../lib/project.js'
import { applyNow, scriptOf } from '../lib/studio.js'
import { planAny, synthesizeAny } from '../lib/engine/index.js'
import { cloneCodes, getProvider, isOn, parseVoice, searchProvider } from '../lib/engine/registry.js'
import { availableVoices, selectVoice } from '../lib/engine/service-access.js'
import { designRef, readDesign } from '../lib/engine/design.js'
import { downloadModel, removeMlxModel } from '../lib/engine/ming-install.js'
import { mingSpeaker } from '../lib/engine/ming-controls.js'
import { MOSS, TOKENIZER, VOX } from '../lib/engine/mlx-models.js'
import { KOKORO_VOICES } from '../lib/engine/providers/kokoro.js'
import { wavFromPcm } from '../lib/speak.js'
import { makeEnv } from './helpers.js'

const sampleRate = 16000
const pcm = Buffer.alloc(5 * 2 * sampleRate)
for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(Math.round(Math.sin(i * 0.1) * 20000), i)
const wav = wavFromPcm(pcm, sampleRate)
const prompt = { design: '柔和、沉稳的旁白', text: '山泉在石缝间流淌，白鹭飞过湖面。' }
const req = body => new Request('http://localhost/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

async function setup() {
  const { env } = await makeEnv()
  const calls = []
  const record = data => { calls.push(data); return { pcm, sampleRate } }
  const local = { synthesize: async (found, args) => record(args) }
  const deps = {
    env, mingWorker: { speak: async (found, text, voice, ref, signal, controls) => record({ text, voice, ref, ...controls }) },
    mossWorker: local, kokoroWorker: local, voxcpm2Worker: local,
  }
  return { ...createHandlers(deps), env, deps, calls }
}

test('本机设计只保存试听选中的音频，重启后可重用，不进入录音和云端克隆目录', async () => {
  const { api, audio, actions, env, deps, calls } = await setup()
  const preview = await (await api(req({ action: 'designPreview', ...prompt, emotion: '高兴', speed: 0.8 }))).json()
  assert.equal(preview.ok, true, JSON.stringify(preview.problem))
  assert.equal(preview.durationMs, 5000)
  assert.equal(calls[0].design, prompt.design)
  assert.equal(calls[0].speed, '慢速')
  assert.equal(calls[0].emotion, '高兴')
  assert.equal((await actions.designInfo()).designs.length, 0)
  await assert.rejects(actions.designSave({ name: '假', token: 'fake', wav }), /过期/)
  const { code, designs: [d] } = await actions.designSave({ name: '青山', token: preview.token })
  assert.match(code, /^ming:design-/)
  await assert.rejects(actions.designSave({ name: '重复', token: preview.token }), /过期/)
  assert.equal(calls.length, 1)
  await loadState(env)
  assert.equal(parseVoice(code).name, '青山')
  assert.deepEqual(listProfiles(), [])
  assert.equal(getProvider('mimo').voices().some(v => v.name === '青山'), false)
  assert.deepEqual(await readDesign(d.id, env), Buffer.from(preview.audio, 'base64'))
  const response = await audio(req({ designRef: d.id }))
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), wav)
  assert.ok(!availableVoices({ engine: 'ming' }, deps).voices.some(v => v.id === code))
  assert.throws(() => selectVoice({ voice: code }, deps), { kind: 'permission' })
  await updateSettings({ pluginAccess: { clones: true } }, env)
  assert.equal(selectVoice({ voice: code }, deps).id, code)
  await synthesizeAny({ voice: code, text: '新的文稿', format: 'wav', emotion: '悲伤', speed: 1.2 }, deps)
  const ref = designRef(d.id, env)
  assert.deepEqual(calls.at(-1).ref, ref)
  assert.equal(calls.at(-1).speed, '快速')
  assert.equal(calls.at(-1).emotion, '悲伤')
  await actions.designDelete({ id: d.id })
  await assert.rejects(stat(ref.wav), { code: 'ENOENT' })
  assert.throws(() => parseVoice(code), /没有这个音色/)
})

test('声音设计仅限已开启且支持设计的本机模型，未授权录音不能作为设计声音提交', async () => {
  const { actions, env, calls } = await setup()
  await assert.rejects(actions.designPreview({ ...prompt, provider: 'mimo' }), /本机模型/)
  await assert.rejects(actions.designPreview({ ...prompt, design: ' ' }), /描述/)
  await assert.rejects(actions.designPreview({ ...prompt, emotion: '未知' }), /情绪/)
  await updateSettings({ sources: { ming: false } }, env)
  await assert.rejects(actions.designPreview(prompt), { kind: 'source-off' })
  assert.equal(calls.length, 0)
})

test('情绪、快慢同时作用于试听和计划，命中同一条缓存，改情绪只重做选中句', async () => {
  const { actions, audio, env, deps, calls } = await setup()
  const options = { voice: 'ming:灵小雅', text: '清晨。', speed: 1.2, emotion: '高兴', format: 'wav' }
  const res = await audio(req({ ...options, code: options.voice }))
  assert.match(res.headers.get('content-type'), /^audio\//)
  assert.equal(calls[0].emotion, '高兴')
  assert.equal(calls[0].speed, '快速')
  assert.equal((await synthesizeAny(options, deps)).cached, true)
  assert.ok((await planAny(options, env)).cached)
  assert.ok(!(await planAny({ ...options, emotion: '中性' }, env)).cached)
  await assert.rejects(synthesizeAny({ ...options, emotion: '随便写' }, deps), { kind: 'param' })
  const { work } = await actions.studioProjectCreate({ ...options, name: '情绪', text: '清晨。天亮了。' })
  await buildProject({ name: work.name }, deps)
  assert.equal(calls.at(-1).emotion, '高兴')
  assert.equal(calls.at(-1).speed, '快速')
  const before = calls.length
  await applyNow(work.id, { ops: [{ op: 'emotion', value: '惊讶', select: { ids: ['s2'] } }] }, deps)
  assert.equal(calls.length, before + 1)
  assert.equal(calls.at(-1).emotion, '惊讶')
  assert.deepEqual((await scriptOf(work.id, {}, deps)).lines.map(l => l.emotion), ['高兴', '惊讶'])
  const book = await actions.studioBookCreate({ ...options, name: '情绪书', narrator: options.voice, draftOnly: true })
  const timed = await actions.studioTimedCreate({ ...options, name: '情绪字幕', text: '1\n00:00:00,000 --> 00:00:05,000\n清晨。' })
  for (const dir of [join(book.work.dir, 'c01'), timed.work.dir]) {
    const { defaults } = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
    assert.equal(defaults.speed, 60)
    assert.equal(defaults.emotion, '高兴')
  }
})

test('MOSS、Vox 使用本机参考，Kokoro 编号与中英文、性别和语速匹配，未安装不自动启用', async () => {
  const { env, actions, deps, calls } = await setup()
  const sources = { moss: true, 'kokoro-onnx': true, voxcpm2: true }
  for (const id of Object.keys(sources)) assert.equal(isOn(id, env), false)
  await updateSettings({ sources }, env)
  const { profile } = await createProfile({ name: '我的声音', wav, consent: true, text: '湖面' }, env)
  for (const id of ['moss', 'voxcpm2']) {
    const code = id + ':clone-' + profile.id
    assert.ok(cloneCodes(profile.id, env).includes(code))
    assert.ok(searchProvider(id, { lang: 'en' }, env).voices.some(v => v.code === code))
    await synthesizeAny({ voice: code, text: 'Today is May 1.', format: 'wav' }, deps)
    assert.equal(calls.at(-1).text, 'Today is May 1.')
    assert.deepEqual(calls.at(-1).ref, { wav: refFile(profile.id, env) })
  }
  const preview = await actions.designPreview({ ...prompt, provider: 'voxcpm2' })
  const { code, designs: [d] } = await actions.designSave({ token: preview.token, name: '晴空' })
  for (const voice of [code, 'moss:' + d.id]) {
    await synthesizeAny({ voice, text: '下午2点', format: 'wav' }, deps)
    assert.equal(calls.at(-1).ref.wav, designRef(d.id, env).wav)
    assert.equal(calls.at(-1).text, '下午两点')
  }
  assert.equal(new Set(KOKORO_VOICES.map(v => v.sid)).size, 103)
  assert.equal(searchProvider('kokoro-onnx', { lang: 'zh', gender: 'male' }, env).total, 45)
  for (const [voice, sid] of [['zf_001', 3], ['zm_009', 58], ['af_sol', 1], ['zm_100', 102]]) {
    await synthesizeAny({ voice: 'kokoro-onnx:' + voice, text: '2', speed: 1.25, format: 'wav' }, deps)
    assert.deepEqual(calls.at(-1), { text: sid === 1 ? '2' : '二', sid, speed: 1.25 })
  }
})

test('下载校验错误不标记安装完成，卸载只在最后一个 MLX 模型移走后清理运行环境', async () => {
  const { env } = await setup()
  const root = paths(env).root
  for (const model of [MOSS, TOKENIZER, VOX]) {
    assert.match(model.revision, /^[a-f0-9]{40}$/)
    assert.ok(model.files.every(f => /^[a-f0-9]{64}$/.test(f.sha256)))
    assert.ok(model.sources.every(source => source.includes(model.revision)))
  }
  const dir = join(root, 'moss', 'model')
  const bad = { files: [{ name: 'a', sha256: 'bad', size: 1 }], sources: ['data:,'] }
  await assert.rejects(downloadModel(dir, () => {}, new AbortController().signal, bad), /校验/)
  await assert.rejects(stat(join(dir, '.verified')), { code: 'ENOENT' })
  await writeFile(join(dir, '.verified'), 'ok')
  const runtime = join(root, 'ming', 'env')
  await mkdir(runtime, { recursive: true })
  await removeMlxModel('ming', env)
  assert.ok((await stat(runtime)).isDirectory())
  await removeMlxModel('moss', env)
  await assert.rejects(stat(runtime), { code: 'ENOENT' })
})

test('MOSS 的异常长音只重试两次，不把坏样音写入缓存', async () => {
  const { env, deps } = await setup()
  await updateSettings({ sources: { moss: true } }, env)
  const seeds = []
  const options = { voice: 'moss:valley', text: '你好。', format: 'wav' }
  deps.mossWorker.synthesize = async (_, { seed }) => {
    seeds.push(seed)
    return { pcm: Buffer.alloc(2 * 14 * sampleRate), sampleRate }
  }
  await assert.rejects(synthesizeAny(options, deps), /异常长/)
  assert.deepEqual(seeds, [42, 43, 44])
  assert.equal((await planAny(options, env)).cached, false)
})

test('Ming 优先用对应的情绪版本，缺少版本时不拼造新编号', () => {
  assert.equal(mingSpeaker('灵阅川_中性', '愤怒'), '灵阅川_生气')
  assert.equal(mingSpeaker('灵心恬_中性', '高兴'), '灵心恬_高兴')
  assert.equal(mingSpeaker('灵风信_中性', '惊讶'), '灵风信_中性')
  assert.equal(mingSpeaker('灵小雅', '高兴'), '灵小雅')
})
