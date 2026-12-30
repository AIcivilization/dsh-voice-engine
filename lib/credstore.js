// lib/credstore.js — 讯飞以外各家来源的凭据
//
// 一家一个文件：$DSH_HOME/dsh-voice-engine/credentials/<来源编号>.json，权限 600。
// 讯飞沿用原来的 credentials.json（lib/config.js），不搬，免得老用户要重填。
// 密钥只进不出：任何接口都不返回它，状态里只有尾号。
// 来源的 status() 是同步的，所以读过的放在内存里；插件启动和设置页打开时会先读一遍。

import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicWrite, paths } from './config.js'

const cache = new Map()
const fileOf = (id, env) => join(paths(env).root, 'credentials', `${id}.json`)
const keyOf = (id, env) => `${paths(env).root}\u0000${id}`

/** 环境变量优先，方便不开界面的部署：DSH_VOICE_<来源编号大写>_<字段大写>，如 DSH_VOICE_VOLC_APIKEY */
function fromEnv(id, fields, env) {
  const values = Object.fromEntries(fields.map((f) => [f, env[`DSH_VOICE_${id.toUpperCase()}_${f.toUpperCase()}`]]))
  return fields.every((f) => values[f]) ? { ...values, source: 'env' } : null
}

export async function loadCreds(id, fields, env = process.env) {
  let creds = fromEnv(id, fields, env)
  if (!creds) {
    try {
      creds = { ...JSON.parse(await readFile(fileOf(id, env), 'utf8')), source: 'file' }
    } catch {
      creds = null
    }
  }
  cache.set(keyOf(id, env), creds)
  return creds
}

/** 读过才有；没读过当没填 */
export const credsCached = (id, env = process.env) => cache.get(keyOf(id, env)) ?? null

export async function saveCreds(id, values, env = process.env) {
  await atomicWrite(fileOf(id, env), `${JSON.stringify(values, null, 2)}\n`)
  cache.set(keyOf(id, env), { ...values, source: 'file' })
}

export async function clearCreds(id, env = process.env) {
  await rm(fileOf(id, env), { force: true })
  cache.set(keyOf(id, env), null)
}

export const tail = (value, n = 4) => !value ? '' : String(value).length <= n ? '••••' : String(value).slice(-n)

// —— DSH 自己的凭据库 ——
// DSH 登录 DeepSeek 用的 Key 存在它的凭据库里（编号 DEEPSEEK_API_KEY）。DeepSeek 语音直接用它，用户什么都不用填。
// 只读，从不写、不删：删了会连带影响 DSH 自己用模型。

let dshCredentials = null
const ambient = new Map()

/** 插件启动时由 lib/index.js 交进来（ctx 的 credentials 服务）；没有这个服务时一直是 null */
export function setDshCredentials(service) {
  dshCredentials = service && typeof service.resolve === 'function' ? service : null
  ambient.clear()
}

/** 读 DSH 凭据库里的一项；环境变量同名的优先。读不到返回 null。读过的记在内存里，给同步的 status() 用 */
export async function resolveAmbient(ref, env = process.env) {
  let value = env[ref] || null
  if (!value && dshCredentials) {
    try {
      value = (await dshCredentials.resolve(ref))?.value ?? null
    } catch {
      value = null
    }
  }
  ambient.set(ref, value ? { value, source: env[ref] ? 'env' : 'dsh' } : null)
  return value
}

export const ambientCached = (ref) => ambient.get(ref) ?? null
