import test from 'node:test'
import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import { getMimoBalance } from '../lib/engine/providers/mimo.js'
import { clearCreds, saveCreds } from '../lib/credstore.js'
import { makeEnv } from './helpers.js'

const key = 'sk-fake-secret-mimo'
async function isolated(t) {
  const { home, env } = await makeEnv({ credentials: false })
  t.after(() => rm(home, { recursive: true, force: true }))
  return env
}

const info = { currency: 'CNY', total_available: '10.10', frozen_balance: '0.20', cash_balance: '0.00', gift_balance: '4.55' }
function response(fields = {}, available = true) {
  return Response.json({ object: 'balance', is_available: available, balance_infos: [{ ...info, ...fields }], private: key })
}

test('MiMo 未配置时不发请求，普通密钥只交给官方查询地址，按分扣除冻结金额', async (t) => {
  const env = await isolated(t)
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, ...init })
    return response()
  }
  const deps = { env, fetchImpl }
  const missing = await getMimoBalance(deps)
  assert.deepEqual([missing.status, missing.amount, missing.checkedAt, calls.length], ['unconfigured', null, null, 0])
  await saveCreds('mimo', { apiKey: key }, env)
  const result = await getMimoBalance(deps)
  assert.equal(calls.length, 1)
  const req = calls[0]
  assert.equal(req.url, 'https://api.xiaomimimo.com/v1/platform/balance')
  assert.equal(req.headers.authorization, `Bearer ${key}`)
  assert.deepEqual([req.method, req.redirect, req.cache, req.body], ['GET', 'error', 'no-store', undefined])
  assert.deepEqual(result, {
    provider: 'mimo', status: 'ok', amount: 9.9, currency: 'CNY', checkedAt: new Date(result.checkedAt).toISOString(),
    cash: 0, gift: 4.55, frozen: 0.2, available: true,
  })
  await clearCreds('mimo', env)
  assert.equal((await getMimoBalance(deps)).status, 'unconfigured')
  assert.equal(calls.length, 1)
})

test('MiMo 区分零余额、不可用账号、可选字段与不完整的金额', async (t) => {
  const env = await isolated(t)
  env.DSH_VOICE_MIMO_APIKEY = key
  const run = (fetchImpl) => getMimoBalance({ env, fetchImpl, force: true })
  const zero = await run(async () => response({ currency: 'USD', total_available: '0.00', frozen_balance: 0, cash_balance: null, gift_balance: undefined }, false))
  assert.deepEqual([zero.status, zero.currency, zero.amount, zero.available, zero.cash, zero.gift], ['ok', 'USD', 0, false, undefined, undefined])
  const disabled = await run(async () => response({}, false))
  assert.deepEqual([disabled.amount, disabled.available], [9.9, false])
  for (const fields of [
    { total_available: null }, { total_available: ' ' }, { total_available: '1.999' }, { total_available: true },
    { frozen_balance: undefined }, { frozen_balance: '' }, { frozen_balance: -1 }, { currency: 'EUR' },
  ]) {
    const result = await run(async () => response(fields))
    assert.deepEqual([result.status, result.amount], ['unavailable', null])
  }
})

test('MiMo 短缓存和强制刷新合并并发，换环境变量或更换文件密钥立即作废', async (t) => {
  const env = await isolated(t)
  const calls = []
  const deps = { env, fetchImpl: async (_, { headers }) => {
    calls.push(headers.authorization)
    return response({ total_available: calls.length })
  } }
  env.DSH_VOICE_MIMO_APIKEY = key
  const first = await getMimoBalance(deps)
  first.amount = 30
  assert.equal((await getMimoBalance(deps)).amount, 0.8)
  const force = () => getMimoBalance({ ...deps, force: true })
  const results = await Promise.all([force(), force(), getMimoBalance(deps)])
  assert.deepEqual(results.map((r) => r.amount), [1.8, 1.8, 1.8])
  env.DSH_VOICE_MIMO_APIKEY = 'next'
  assert.equal((await getMimoBalance(deps)).amount, 2.8)
  delete env.DSH_VOICE_MIMO_APIKEY
  await saveCreds('mimo', { apiKey: 'file-key' }, env)
  assert.equal((await getMimoBalance(deps)).amount, 3.8)
  await saveCreds('mimo', { apiKey: 'file-next' }, env)
  assert.equal((await getMimoBalance(deps)).amount, 4.8)
  assert.deepEqual(calls, [`Bearer ${key}`, `Bearer ${key}`, 'Bearer next', 'Bearer file-key', 'Bearer file-next'])
})

test('MiMo 更换密钥时丢弃未完成的旧账号余额，旧请求不能覆盖新缓存', async (t) => {
  const env = await isolated(t)
  await saveCreds('mimo', { apiKey: key }, env)
  let release
  const started = new Promise((resolve) => {
    release = resolve
  })
  let complete
  const old = getMimoBalance({ env, fetchImpl: () => new Promise((resolve) => {
    complete = resolve
    release()
  }) })
  await started
  await saveCreds('mimo', { apiKey: 'new-key' }, env)
  const deps = { env, fetchImpl: async () => response() }
  const fresh = await getMimoBalance(deps)
  complete(response({ total_available: 100 }))
  const abandoned = await old
  assert.deepEqual([abandoned.status, abandoned.amount], ['unavailable', null])
  assert.deepEqual(await getMimoBalance(deps), fresh)
})

test('MiMo 查询失败时不回传凭据、原始响应和网络异常', async (t) => {
  const env = await isolated(t)
  env.DSH_VOICE_MIMO_APIKEY = key
  for (const fetchImpl of [
    ...[302, 401, 403, 429, 500].map((status) => async () => new Response(key, { status })),
    async () => new Response(key),
    async () => Response.json({ error: { message: key } }),
    async () => { throw new Error(key) },
  ]) {
    const result = await getMimoBalance({ env, fetchImpl, force: true })
    assert.deepEqual([result.status, result.amount], ['unavailable', null])
    assert.ok(result.reason)
    assert.ok(!JSON.stringify(result).includes(key))
  }
})

test('MiMo 超时覆盖取响应和读取正文，强制重试可恢复', async (t) => {
  const env = await isolated(t)
  env.DSH_VOICE_MIMO_APIKEY = key
  for (const body of [false, true]) {
    let signal
    const fetchImpl = async (_, init) => {
      signal = init.signal
      const stalled = new Promise(() => {})
      return body ? { ok: true, status: 200, json: () => stalled } : stalled
    }
    const result = await getMimoBalance({ env, fetchImpl, force: true, timeoutMs: 20 })
    assert.equal(signal.aborted, true)
    assert.equal(result.status, 'unavailable')
    assert.match(result.reason, /超时/)
  }
  assert.equal((await getMimoBalance({ env, fetchImpl: async () => response(), force: true })).amount, 9.9)
})

test('MiMo 成功缓存 60 秒，失败仅缓存 5 秒，失败不沿用旧余额', async (t) => {
  const env = await isolated(t)
  env.DSH_VOICE_MIMO_APIKEY = key
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  let calls = 0
  const deps = { env, fetchImpl: async () => ++calls === 2 ? new Response('', { status: 429 }) : response() }
  assert.equal((await getMimoBalance(deps)).status, 'ok')
  now += 59999
  assert.equal((await getMimoBalance(deps)).status, 'ok')
  now += 1
  assert.equal((await getMimoBalance(deps)).amount, null)
  now += 4999
  assert.equal((await getMimoBalance(deps)).status, 'unavailable')
  now += 1
  assert.equal((await getMimoBalance(deps)).status, 'ok')
  assert.equal(calls, 3)
})

test('MiMo 在查询期间撤下环境变量后不能交付旧余额', async (t) => {
  const env = await isolated(t)
  env.DSH_VOICE_MIMO_APIKEY = key
  const result = await getMimoBalance({ env, fetchImpl: async () => {
    delete env.DSH_VOICE_MIMO_APIKEY
    return response()
  } })
  assert.deepEqual([result.status, result.amount], ['unavailable', null])
})
