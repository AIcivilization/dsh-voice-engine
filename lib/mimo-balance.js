// https://mimo.mi.com/docs/zh-CN/api/asset/balance-get
import { createHash } from 'node:crypto'
import { paths } from './config.js'
import { credsCached, loadCreds } from './credstore.js'

const URL = 'https://api.xiaomimimo.com/v1/platform/balance'
const cache = new Map()

const empty = { provider: 'mimo', amount: null, currency: 'CNY', checkedAt: null }
const unavailable = (reason) => ({ ...empty, status: 'unavailable', reason, checkedAt: new Date().toISOString() })

// 接口以两位小数字符串表示金额。按分相减，缺字段、空字符串都不能当成 0。
function cents(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(value))
  if (!match) return null
  const result = Number(match[1] + match[2] + (match[3] ?? '').padEnd(2, '0'))
  return Number.isSafeInteger(result) ? result : null
}

function parseBalance(data) {
  const info = Array.isArray(data?.balance_infos) ? data.balance_infos[0] : null
  const currency = info?.currency
  const total = cents(info?.total_available)
  const frozen = cents(info?.frozen_balance)
  if (!['CNY', 'USD'].includes(currency) || total === null || frozen === null || frozen < 0 || !Number.isSafeInteger(total - frozen)) {
    return unavailable('小米 MiMo 未返回有效的余额信息')
  }
  const cash = cents(info.cash_balance)
  const gift = cents(info.gift_balance)
  // total_available 已含赠金和可用授信，只需扣除冻结金额。
  return {
    provider: 'mimo', status: 'ok', amount: (total - frozen) / 100, currency,
    checkedAt: new Date().toISOString(), available: total > frozen && data.is_available !== false,
    frozen: frozen / 100,
    ...(cash !== null ? { cash: cash / 100 } : {}),
    ...(gift !== null ? { gift: gift / 100 } : {}),
  }
}

async function query(apiKey, { fetchImpl = fetch, timeoutMs = 8000 }) {
  const controller = new AbortController()
  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      controller.abort()
      resolve(unavailable('小米 MiMo 余额查询超时'))
    }, timeoutMs)
  })
  async function request() {
    const response = await fetchImpl(URL, {
      method: 'GET', redirect: 'error', cache: 'no-store', signal: controller.signal,
      headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' },
    })
    if (response.status === 401 || response.status === 403) return unavailable('请检查小米 MiMo 普通 API Key 和查询权限')
    if (response.status === 429) return unavailable('小米 MiMo 查询过于频繁，请稍后再试')
    if (!response.ok || response.redirected) return unavailable('小米 MiMo 暂时无法查询余额')
    return parseBalance(await response.json())
  }
  try {
    return await Promise.race([request(), timeout])
  } catch {
    // 网络错误、解析错误以及服务端错误正文都可能包含凭据。
    return unavailable('小米 MiMo 余额查询失败，请稍后再试')
  } finally {
    clearTimeout(timer)
  }
}

export async function getMimoBalance(deps = {}) {
  const env = deps.env ?? process.env
  const root = paths(env).root
  // 每次核对当前环境变量或文件凭据，不沿用上次查询时的账号。
  const creds = await loadCreds('mimo', ['apiKey'], env)
  const apiKey = typeof creds?.apiKey === 'string' ? creds.apiKey.trim() : ''
  if (!apiKey) {
    cache.delete(root)
    return { ...empty, status: 'unconfigured', reason: '还没有填小米 MiMo 的 API Key' }
  }
  const fingerprint = createHash('sha256').update(apiKey).digest('hex')
  let entry = cache.get(root)
  if (entry?.fingerprint !== fingerprint) {
    entry = { fingerprint }
    cache.set(root, entry)
  }
  if (!entry.pending && (deps.force || !entry.value || Date.now() >= entry.expires)) {
    entry.pending = query(apiKey, deps).then((result) => {
      entry.value = result
      entry.expires = Date.now() + (result.status === 'ok' ? 60000 : 5000)
      entry.pending = null
      return result
    })
  }
  const result = entry.pending ? await entry.pending : entry.value
  const current = env.DSH_VOICE_MIMO_APIKEY || (creds.source === 'file' && credsCached('mimo', env)?.apiKey)
  if (cache.get(root) !== entry || typeof current !== 'string' || current.trim() !== apiKey) {
    if (cache.get(root) === entry) cache.delete(root)
    return unavailable('小米 MiMo 凭据已变更，请重新查询')
  }
  return { ...result }
}
