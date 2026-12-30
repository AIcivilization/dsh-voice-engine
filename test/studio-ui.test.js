// 工作台的会话、文稿和插件公共选声器。使用临时目录及本地模拟合成，测试不发起外部请求。
import assert from 'node:assert/strict'
import { buildSync } from 'esbuild'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import { controlTask, startProduction, submitTranslation, translationVoice, countChars, creationRequest, currentVoice, firstLine, inferFormat, sessionState } from '../src/client/studio/composition.js'
import { mountVoicePicker } from '../sdk/voice-picker.js'
import { createActions } from '../lib/routes.js'
import { fakeSynth, makeEnv } from './helpers.js'

test('工作台草稿及选择按会话隔离。离开页签时的异步更新保留，匿名页签互不见稿', () => {
  const a = sessionState('first')
  const b = sessionState('second')
  const views = []
  const close = a.observe((state) => views.push(state))
  a.update({ content: '手动修改', name: '旧稿.txt', voice: 'id:a' })
  a.update({ mode: 'listen', file: '/sample.wav' })
  close()
  a.update({ nav: 'settings' })
  assert.equal(views.length, 3)
  assert.equal(b.read().content, '')
  assert.equal(b.read().file, '')
  assert.notEqual(sessionState(''), sessionState(''))
  const back = sessionState('first')
  assert.equal(back.read().nav, 'settings')
  back.update({ mode: 'text', nav: 'create' })
  assert.equal(back.read().content, '手动修改')
  assert.equal(back.read().voice, 'id:a')
  assert.equal(back.read().file, '/sample.wav')
})

test('首句试听排除角色、字幕编号和时间，按 Unicode 计数。大稿识别有声书', () => {
  assert.equal(firstLine(' 张三：这是第一句。下一句。', 'project'), '这是第一句。')
  assert.equal(firstLine('It costs 1.5 dollars. More.', 'project'), 'It costs 1.5 dollars.')
  const vtt = 'WEBVTT\r\n\r\n1\r\n00:01.000 --> 00:02.000\r\n<v 阿明>你好！</v>'
  assert.equal(inferFormat(vtt, '', 50000), 'timed')
  assert.equal(firstLine(vtt, 'timed'), '你好！')
  assert.equal(firstLine('时码缺失', 'timed'), '')
  assert.equal(countChars(firstLine('😀'.repeat(300), 'project')), 200)
  const text = '谢'.repeat(1_000_000)
  assert.equal(inferFormat(text, '', countChars(text)), 'book')
  assert.equal(inferFormat('第三章 争论\n下一页', '小说.md', 7), 'book')
  assert.equal(inferFormat('普通文字', '采访.txt', 4), 'project')
})

test('导入后改稿用可见内容创建可编辑作品。书稿和字幕不发送旧文件路径，收费未确认不启动任务', async () => {
  const { env } = await makeEnv()
  const synth = fakeSynth()
  const api = createActions({ env, synth, fetchImpl: async () => assert.fail('不能联网') })
  const text = '新的首句。'
  const code = 'x5_lingxiaoxuan_flow'
  const time = new Date('2026-12-29T08:00:00.001Z')
  const [action, body] = creationRequest({ content: text, name: 'A/B.txt', format: 'project' }, code, time)
  assert.equal(action, 'studioProjectCreate')
  assert.doesNotMatch(body.name, /\//)
  const { work } = await api[action](body)
  assert.equal(work.title, 'A-B')
  assert.equal((await api.studioWork({ id: work.id })).script.lines[0].text, text)
  assert.equal((await api.studioJobStart({ workId: work.id, confirmed: false })).needConfirm, true)
  assert.equal(synth.calls.length, 0)
  const [bookAction, book] = creationRequest({ content: text, name: '书.txt', format: 'book', file: '旧稿.txt' }, code)
  assert.equal(bookAction, 'studioBookCreate')
  assert.equal(book.narrator, code)
  assert.equal(book.text, text)
  assert.ok(!Object.hasOwn(book, 'file'))
  const srt = '1\n00:00:01,000 --> 00:00:03,000\n' + text
  const [timedAction, timed] = creationRequest({ content: srt, name: '节目.srt', format: 'timed', file: '旧稿.srt' }, code)
  assert.equal(timedAction, 'studioTimedCreate')
  assert.ok(!Object.hasOwn(timed, 'file'))
  const result = await api[timedAction](timed)
  assert.equal((await api.studioWork({ id: result.work.id })).script.lines[0].text, text)
})

test('自动选择就绪免费音色，保留已选音色，识别克隆音色各自的收费和联网状态', () => {
  const data = { default: { code: 'paid', chosen: false }, providers: [
    { cost: 'paid', ready: true, voices: [{ code: 'paid' }] },
    { cost: 'free', ready: true, tier: 'limited', voices: [{ code: 'limited' }] },
    { cost: 'free', kind: 'clone', ready: true, voices: [{ code: 'clone', paid: true, network: true }] },
    { cost: 'free', network: true, ready: true, voices: [{ code: 'online' }] },
    { cost: 'free', network: false, ready: true, voices: [{ code: 'old', status: 'denied' }, { code: 'local' }] },
  ] }
  assert.equal(currentVoice(data, '').voice.code, 'local')
  assert.equal(currentVoice(data, 'old').ready, false)
  assert.equal(currentVoice(data, 'missing').ready, false)
  assert.equal(currentVoice(data, 'clone').paid, true)
  assert.equal(currentVoice(data, 'clone').network, true)
  assert.equal(currentVoice(data, 'limited').limited, true)
  data.default.chosen = true
  assert.equal(currentVoice(data, '').voice.code, 'paid')
})

test('公共选声器只返回稳定编号，不自动试音。刷新不修改选择，权限撤销后原编号仍可见', () => {
  const node = tag => ({
    tag, children: [], style: {},
    append(...children) { this.children.push(...children) },
    replaceChildren() { this.children = [] },
    remove() { this.removed = true },
  })
  const container = { ...node('div'), ownerDocument: { createElement: node } }
  const value = 'edge:id'
  const edge = { id: value, name: '晓晓', provider: 'edge', tier: 'free', network: true }
  const paid = { id: 'cloud:id', name: '<b>测试</b>', provider: 'cloud', tier: 'paid', network: true }
  const voices = [edge, edge, paid, { id: 'hidden', ready: false }]
  const events = []
  const picker = mountVoicePicker(container, { voices: { voices }, value, onChange: (...args) => events.push(args) })
  const [label] = container.children
  const [, select] = label.children
  assert.equal(select.children.length, 3)
  assert.equal(select.children[1].children.length, 1)
  assert.match(select.children[2].children[0].textContent, /<b>测试<\/b> · 联网 · 收费/)
  picker.update({ voices: [paid], locale: 'en' })
  assert.equal(events.length, 0)
  assert.equal(picker.value, value)
  assert.equal(select.children[0].disabled, true)
  assert.match(select.children[0].textContent, /unavailable/)
  select.value = paid.id
  select.onchange()
  select.value = ''
  select.onchange()
  assert.deepEqual(events, [[paid.id, paid], ['', null]])
  picker.update({ voices: [null, { id: 21 }, { id: 'off', open: false }, { id: 'test', paid: true, free: true }] })
  assert.equal(select.children.length, 2)
  assert.match(select.children[1].children[0].textContent, /Paid/)
  picker.update({ voices: { voices: 'invalid' } })
  assert.equal(select.disabled, true)
  picker.update({ voices: [] })
  assert.equal(select.disabled, true)
  picker.destroy()
  assert.ok(label.removed)
  assert.equal(select.onchange, null)
})

test('恢复任务先确认收费，拒绝保持原任务，新计费请求不能当作任务记录展示', async () => {
  const job = { id: 'j', state: 'paused', paidChars: 50 }
  const requests = []
  const send = async (body) => {
    requests.push(body)
    if (!body.confirmed) return { needConfirm: true, paidChars: 100 }
    return { job: { ...job, state: 'queued' } }
  }
  assert.equal(await controlTask(job, 'resume', send, () => false), null)
  assert.equal(requests.length, 0)
  assert.equal(await controlTask({ id: 'j' }, 'resume', send, () => false), null)
  assert.deepEqual(requests, [{ id: 'j', op: 'resume' }])
  const updated = await controlTask({ id: 'j' }, 'resume', send, (amount) => amount === 100)
  assert.equal(updated.state, 'queued')
  assert.deepEqual(requests.at(-1), { id: 'j', op: 'resume', confirmed: true, paidChars: 100 })
  await controlTask(job, 'resume', send, amount => amount === 50)
  assert.deepEqual(requests.at(-1), { id: 'j', op: 'resume', confirmed: true, paidChars: 50 })
})

test('生成时只为最新计费字数和版本重新确认。拒绝后不再发请求', async () => {
  const calls = []
  const submit = async (body) => {
    calls.push(body)
    return body.revision === 'r2' ? { job: { id: 'job' } } : { needConfirm: true, revision: 'r2', paidChars: 200 }
  }
  const declined = await startProduction('work', false, 100, submit, () => false)
  assert.ok(declined.needConfirm)
  assert.deepEqual(calls, [{ workId: 'work', confirmed: false }])
  const result = await startProduction('work', true, 100, submit, n => n === 200)
  assert.equal(result.job.id, 'job')
  assert.deepEqual(calls.slice(1), [
    { workId: 'work', confirmed: true, paidChars: 100 },
    { workId: 'work', confirmed: true, paidChars: 200, revision: 'r2' },
  ])
})

test('翻译提交时切页保留任务，不重复提交。缺失语种不误用其他语言或克隆', async () => {
  const data = { providers: [
    { kind: 'clone', ready: true, cost: 'free', voices: [{ code: 'private', lang: 'en' }] },
    { kind: 'local', ready: false, cost: 'free', voices: [{ code: 'offline', lang: 'en' }] },
    { kind: 'cloud', ready: true, cost: 'paid', voices: [{ code: 'paid', lang: 'de' }] },
    { kind: 'local', ready: true, cost: 'free', voices: [{ code: 'zh', lang: 'zh' }, { code: 'en', lang: 'en' }] },
  ] }
  assert.equal(translationVoice(data, 'en', 'offline'), 'en')
  assert.equal(translationVoice(data, 'fr', 'zh'), '')
  assert.equal(translationVoice(data, 'de', 'paid'), '')
  assert.equal(translationVoice(data, 'other', 'en'), '')
  const session = sessionState('translate')
  let resolve
  const pending = submitTranslation(session, () => new Promise((r) => { resolve = r }))
  session.update({ nav: 'settings' })
  await submitTranslation(session, () => assert.fail('不应重复提交'))
  assert.equal(session.read().translationJob.state, 'starting')
  resolve({ id: 't1', state: 'running' })
  await pending
  assert.equal(sessionState('translate').read().translationJob.id, 't1')
  assert.equal(session.read().nav, 'settings')
  assert.equal(sessionState('other').read().translationJob, undefined)
  session.update({ translationJob: null })
  await submitTranslation(session, () => { throw new Error('请求失败') })
  assert.equal(session.read().translationJob.error, '请求失败')
})

test('翻译与克隆的录音在授权前离开、权限被拒、启动出错或切页时都释放麦克风，不会触发后台上传', async () => {
  // 模拟 DSH 给出的 React hooks 和浏览器 API。录音器使用源码打包，不接触真实设备。
  const bundle = buildSync({
    entryPoints: ['src/client/settings/clone.js'], bundle: true, write: false,
    format: 'iife', globalName: 'component', external: ['react'],
  }).outputFiles[0].text
  let grant, released = 0, started = 0, uploaded = 0
  const cleanups = []
  const React = { useState: x => [x, () => {}], useRef: current => ({ current }), useEffect: f => cleanups.push(f()) }
  class Recorder {
    start() { started++; this.state = 'recording' }
    stop() { this.state = 'inactive'; this.onstop() }
  }
  const window = { MediaRecorder: Recorder }
  const navigator = { mediaDevices: { getUserMedia: () => new Promise((resolve) => { grant = resolve }) } }
  const stream = { getTracks: () => [{ stop() { released++ } }] }
  const { useRecorder } = runInNewContext(bundle + '\ncomponent', { require: () => React, window, navigator, setInterval, clearInterval, Blob })
  const mount = () => useRecorder(1000, () => { uploaded++ })
  const first = mount()
  const pending = first.start()
  cleanups.pop()()
  grant(stream)
  await pending
  assert.equal(started, 0)
  assert.equal(released, 1)

  const second = mount()
  const running = second.start()
  grant(stream)
  await running
  cleanups.pop()()
  assert.equal(started, 1)
  assert.equal(released, 2)
  assert.equal(uploaded, 0)

  const third = mount()
  window.MediaRecorder = class { constructor() { throw new Error('codec') } }
  const failed = third.start()
  grant(stream)
  await assert.rejects(failed, /codec/)
  assert.equal(released, 3)
  navigator.mediaDevices.getUserMedia = async () => { throw new Error('permission') }
  await assert.rejects(third.start(), /permission/)
  navigator.mediaDevices.getUserMedia = async () => stream
  window.MediaRecorder = Recorder
  await third.start()
  third.stop()
  cleanups.pop()()
  assert.equal(uploaded, 1)
  assert.equal(released, 4)
})
