import assert from 'node:assert/strict'
import { stat, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { paths } from '../lib/config.js'
import { createActions } from '../lib/routes.js'
import { makeEnv, fakeSynth, CREDS } from './helpers.js'

const token = 'fake-token-for-test-only'
const rates = { v2: '5', hyper: '12.5' }
const xf = { provider: 'xfyun' }
const hyper = 'x5_lingxiaoxuan_flow'
const response = (left, usageUnitName) => Response.json({ flag: true, data: { left, usageUnitName, privateField: token } })

async function init(t, fetchImpl, options) {
  const { env, home } = await makeEnv(options)
  t.after(() => rm(home, { recursive: true, force: true }))
  return { env, actions: createActions({ env, fetchImpl, synth: fakeSynth(), findFfmpeg: async () => null }),
    file: join(paths(env).root, 'credentials', 'xfyun-quota.json') }
}

test('只填讯飞合成密钥可以本地算字符和换算积分，缺令牌不请求控制台', async t => {
  let calls = 0
  const { actions } = await init(t, async () => { calls++ })
  assert.equal((await actions.studioBalance(xf)).balance.status, 'needs-token')
  await actions.studioSaveXfQuota({ rates })
  const { balance } = await actions.studioBalance(xf)
  assert.deepEqual(balance.rates, { v2: 5, hyper: 12.5 })
  const { estimate } = await actions.studioDraftEstimate({ text: '旁白：你好 世界。', format: 'project', voice: hyper })
  assert.equal(estimate.billableChars, 6)
  assert.equal(estimate.engine, 'hyper')
  assert.equal((await actions.studioBalance({ provider: 'mimo' })).balance.status, 'unconfigured')
  await assert.rejects(actions.studioBalance({ provider: 'invalid' }))
  assert.equal(calls, 0)
})

test('只向官方控制台读两个服务，区分零与未知，按账号缓存，刷新重查，密钥和令牌不回传', async t => {
  const requests = []
  const { actions, file } = await init(t, async (url, options) => {
    requests.push({ url, options })
    return url.endsWith('/uts/usage') ? response('0', '字符') : response(9.5, '万字符')
  })
  assert.deepEqual(await actions.studioSaveXfQuota({ token, rates }), { saved: true })
  if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o600)
  const [{ balance }, concurrent] = await Promise.all([actions.studioBalance(xf), actions.studioBalance(xf)])
  assert.deepEqual(balance, concurrent.balance)
  assert.equal(balance.quotas.hyper.amount, 0)
  assert.equal(balance.quotas.hyper.kind, 'chars')
  assert.equal(balance.quotas.v2.amount, 9.5)
  assert.equal(balance.quotas.v2.kind, 'tenThousand')
  for (const secret of [token, ...Object.values(CREDS)]) assert.ok(!JSON.stringify(balance).includes(secret))
  assert.deepEqual((await actions.studioBalance(xf)).balance, balance)
  assert.equal(requests.length, 2)
  for (const { url, options } of requests) {
    assert.match(url, /^https:\/\/console\.xfyun\.cn\/dashboard\/cli\/v1\/apps\/abc12345\/capabilities\/(uts|tts)\/usage$/)
    assert.equal(options.method, 'GET')
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.Authorization, 'Bearer ' + token)
  }
  await actions.studioBalance({ ...xf, force: true })
  assert.equal(requests.length, 4)
  await actions.studioSaveXfQuota({ token: '', rates: { v2: '' } })
  const updated = (await actions.studioBalance(xf)).balance
  assert.equal(updated.status, 'ok')
  assert.deepEqual(updated.rates, { hyper: 12.5, v2: null })
  await actions.studioSaveXfQuota({ removeToken: true })
  assert.equal((await actions.studioBalance(xf)).balance.status, 'needs-token')
  await actions.clearCredentials(xf)
  await assert.rejects(stat(file), { code: 'ENOENT' })
  assert.equal((await actions.studioBalance(xf)).balance.status, 'unconfigured')
})

test('控制台缺字段、错误和异常均不显示零，不泄漏响应，服务独立返回', async t => {
  let mode = 'auth'
  const { actions } = await init(t, async url => {
    if (url.endsWith('/tts/usage')) return response(75, '次')
    if (mode === 'auth') return new Response(token, { status: 401 })
    if (mode === 'network') throw new Error(token)
    if (mode === 'missing') return response(null, '字符')
    if (mode === 'unit') return response(987)
    return Response.json({ flag: false, message: token })
  })
  await actions.studioSaveXfQuota({ token })
  for (mode of ['auth', 'network', 'missing', 'unit', 'permission']) {
    const { balance } = await actions.studioBalance({ ...xf, force: true })
    assert.equal(balance.quotas.v2.kind, 'calls')
    assert.deepEqual(balance.quotas.hyper, { status: 'unavailable', reason: mode, ...(mode === 'unit' ? { amount: 987 } : {}) })
    assert.ok(!JSON.stringify(balance).includes(token))
  }
})

test('替换讯飞 AppID 后清除旧令牌和费率，不让旧请求回填新账号', async t => {
  let complete, start
  const ready = new Promise(resolve => { start = resolve })
  const gate = new Promise(resolve => { complete = resolve })
  const { actions, file } = await init(t, async () => { start(); await gate; return response(42, '字符') })
  await actions.studioSaveXfQuota({ token, rates })
  const pending = actions.studioBalance(xf)
  await ready
  await actions.saveCredentials({ ...xf, ...CREDS, appId: 'xyz12345' })
  complete()
  assert.equal((await pending).balance.status, 'unconfigured')
  const { balance } = await actions.studioBalance(xf)
  assert.equal(balance.status, 'needs-token')
  assert.deepEqual(balance.rates, { hyper: null, v2: null })
  await assert.rejects(stat(file), { code: 'ENOENT' })
})

test('拒绝把合成密钥当令牌，拒绝无效积分比例，未配置时不保存', async t => {
  const { actions } = await init(t)
  for (const invalid of [CREDS.apiKey, CREDS.apiSecret, CREDS.appId, 'bad\nvalue', ['badvalue']]) {
    await assert.rejects(actions.studioSaveXfQuota({ token: invalid }))
  }
  for (const invalid of [0, -1, '3e4', '0.0000001', [7], 'NaN']) {
    await assert.rejects(actions.studioSaveXfQuota({ rates: { v2: invalid } }))
  }
  await actions.clearCredentials(xf)
  await assert.rejects(actions.studioSaveXfQuota({ token }))
})
