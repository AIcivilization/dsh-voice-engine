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

export const tail = (value, n = 4) => String(value ?? '').slice(-n)
