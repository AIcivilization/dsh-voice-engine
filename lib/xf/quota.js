// 与官方 @xfyun/cli 的 console quota 相同。只查当前 AppID 的两种合成服务。
// 合成密钥与控制台令牌分开，前者不能代替后者。控制台响应仅提取用量字段。
import { join } from 'node:path'
import { readFile, rm } from 'node:fs/promises'
import { atomicWrite, credentialStatus, getState, loadCredentials, paths } from '../config.js'
import { withWorkLock } from '../work-files.js'

const fileOf = env => join(paths(env).root, 'credentials', 'xfyun-quota.json')
const cache = new Map()
const services = { hyper: 'uts', v2: 'tts' }

function rate(value) {
  if (value == null || value === '') return null
  if (!['string', 'number'].includes(typeof value) || !/^\d{1,9}(\.\d{1,6})?$/.test(String(value)) || Number(value) <= 0) throw new Error('积分换算请填写正数，最多 6 位小数，留空可取消')
  return Number(value)
}

async function readOptions(env, appId) {
  try {
    const saved = JSON.parse(await readFile(fileOf(env), 'utf8'))
    if (saved?.appId === appId) return saved
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('无法读取讯飞额度设置')
  }
  return {}
}

export async function clearXfQuota(env) {
  const file = fileOf(env)
  await withWorkLock(file, async () => {
    await rm(file, { force: true })
    cache.delete(file)
  })
}

export async function saveXfQuota({ token, removeToken, rates }, env) {
  if ((token != null && typeof token !== 'string') || (rates != null && (typeof rates !== 'object' || Array.isArray(rates)))) throw new Error('请检查额度设置')
  const file = fileOf(env)
  return withWorkLock(file, async () => {
    const creds = await loadCredentials(env)
    if (!credentialStatus(creds).configured) throw new Error('请先配置讯飞 AppID 和合成密钥')
    const { appId } = creds
    const old = await readOptions(env, appId)
    const next = removeToken === true ? '' : String(token ?? '').trim() || old.token || ''
    if (next && (!/^[\x21-\x7e]{8,4096}$/.test(next) || [creds.apiKey, creds.apiSecret, appId].includes(next))) {
      throw new Error('请使用讯飞控制台生成的 CLI 访问令牌')
    }
    const normalized = {}
    for (const engine of Object.keys(services)) {
      normalized[engine] = rate(rates && Object.hasOwn(rates, engine) ? rates[engine] : old.rates?.[engine])
    }
    if (next || normalized.hyper || normalized.v2) await atomicWrite(file, JSON.stringify({ appId, token: next, rates: normalized }))
    else await rm(file, { force: true })
    cache.delete(file)
    return { saved: true }
  })
}

function parseQuota(data, engine) {
  const raw = data?.left
  if (!['number', 'string'].includes(typeof raw) || !/^\d+(\.\d+)?$/.test(String(raw)) ||
      Math.abs(Number(raw)) > Number.MAX_SAFE_INTEGER) return { status: 'unavailable', reason: 'missing' }
  const unit = [data.usageUnitName, data.usageUnit].find(x => typeof x === 'string' && /^[a-zA-Z\u4e00-\u9fa5]{1,16}$/.test(x.trim()))?.trim()
  const amount = Number(raw)
  if (!unit) return { status: 'unavailable', reason: 'unit', amount }
  const characters = /^(字符|字符数|字符量|个字符|字|字数|chars?|characters?)$/i.test(unit)
  const calls = /^(次|次数|调用次数|count|calls?|requests?|times?)$/i.test(unit)
  const kind = characters ? 'chars' : calls ? 'calls' : /^万字符$/.test(unit) ? 'tenThousand' : 'other'
  return { status: 'ok', engine, amount, unit, kind }
}

async function query(appId, token, engine, fetchImpl) {
  try {
    const url = 'https://console.xfyun.cn/dashboard/cli/v1/apps/' + encodeURIComponent(appId) + '/capabilities/' + services[engine] + '/usage'
    const response = await fetchImpl(url, {
      method: 'GET', headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(8000),
    })
    if (!response.ok || response.redirected) return { status: 'unavailable', reason: [401,403].includes(response.status) ? 'auth' : 'network' }
    const body = await response.json()
    if (body?.flag !== true) return { status: 'unavailable', reason: 'permission' }
    return parseQuota(body.data, engine)
  } catch {
    return { status: 'unavailable', reason: 'network' }
  }
}

export async function getXfQuota({ env = process.env, fetchImpl = fetch, force = false } = {}) {
  const creds = await loadCredentials(env)
  const empty = { provider: 'xfyun', status: 'unconfigured', checkedAt: null, quotas: {}, rates: {} }
  if (!credentialStatus(creds).configured) return empty
  const { appId } = creds
  const file = fileOf(env)
  const config = await readOptions(env, appId)
  const token = config.token
  const rates = { hyper: rate(config.rates?.hyper), v2: rate(config.rates?.v2) }
  if (!token) return { ...empty, rates, status: 'needs-token', hasToken: false }
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(appId)) throw new Error('请检查讯飞 AppID')
  const old = cache.get(file)
  const calls = getState().usage[new Date().toISOString().slice(0, 10)]?.calls ?? 0
  if (old && old.appId === appId && old.token === token && (old.pending || (!force && calls === old.calls && Date.now() < old.expiry))) return old.result
  const entry = { pending: true, token, appId, calls }
  entry.result = Promise.all(Object.keys(services).map(async engine =>
    [engine, await query(appId, token, engine, fetchImpl)])).then(rows => {
    const ok = rows.every(([, q]) => q.status === 'ok')
    entry.pending = false
    entry.expiry = Date.now() + (ok ? 60000 : 5000)
    if (cache.get(file) !== entry) return empty
    return { ...empty, status: rows.some(([, q]) => q.status === 'ok') ? 'ok' : 'unavailable',
      hasToken: true, rates, quotas: Object.fromEntries(rows), checkedAt: new Date().toISOString() }
  })
  cache.set(file, entry)
  return entry.result
}
