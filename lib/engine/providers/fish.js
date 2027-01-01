// Fish Audio 官方云端。临时克隆随本次请求发送参考音和原话，不创建远程声音档案。
import { CLONE_PREFIX, ensureCleanRef, getProfile, listProfiles, readRef } from '../../clone.js'
import { updateSettings } from '../../config.js'
import { clearCreds, credsCached, loadCreds, saveCreds, tail } from '../../credstore.js'
import { fishScript } from '../../director.js'
import { L } from '../../i18n.js'
import { SpeakError } from '../../speak.js'
import { decodeWav } from './http.js'
import { byIdOrName } from './util.js'

const id = 'fish'
const host = 'https://api.fish.audio'
const fail = (kind, summary, hint = '') => new SpeakError({ kind, summary, hint })
const load = (env = process.env) => loadCreds(id, ['apiKey'], env)
const credentials = env => credsCached(id, env)
const voices = () => [
  { id: 'f3a2b90078d54a65af4b95f63bc7798e', name: 'Sheila', lang: 'en', gender: 'female' },
  { id: 'bf322df2096a46f18c579d0baa36f41d', name: 'Adrian', lang: 'en', gender: 'male' },
  ...listProfiles().map(p => ({ id: CLONE_PREFIX + p.id, name: p.name, lang: 'zh', gender: p.gender, style: '克隆声音', clone: true })),
]

async function request(path, key, options, { fetchImpl = fetch } = {}) {
  if (!key) throw fail('credentials', '请先在「本机与在线服务」填写 Fish Audio API Key')
  const timeout = AbortSignal.timeout(path === '/apikey/self' ? 20000 : 120000)
  let response
  try {
    response = await fetchImpl(host + path, {
      ...options, redirect: 'error', headers: { ...options.headers, authorization: 'Bearer ' + key },
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
    })
  } catch {
    options.signal?.throwIfAborted()
    throw fail('network', '无法连接 Fish Audio', '请检查网络后重试')
  }
  const { status } = response
  if (status === 401 || status === 403) throw fail('credentials', 'Fish Audio API Key 无效或缺少权限', '请确认密钥有效且具有 tts:write 权限')
  if (status === 402) throw fail('quota', 'Fish Audio API 余额不足', '请查看 API 账单和密钥的消费上限')
  if (status === 429) throw fail('quota', 'Fish Audio 请求过于频繁', '请稍后再试')
  if (!response.ok) throw fail('engine', 'Fish Audio 请求失败（HTTP ' + status + '）', '请检查参考录音、原话和台词长度')
  return response
}

async function verify(key, deps) {
  const response = await request('/apikey/self', key, { method: 'GET' }, deps)
  const info = await response.json().catch(() => null)
  if (!Array.isArray(info?.effective_scopes)) throw fail('engine', '无法确认 Fish Audio 密钥权限')
  if (!info.effective_scopes.includes('tts:write')) throw fail('credentials', '请为 Fish Audio 密钥开通 tts:write 语音合成权限')
  return report(true, L('已验证合成权限，未调用语音合成。', 'Permission verified without generating audio.'))
}
const report = (ok, detail) => ({ ok, steps: [{ id: 'credentials', title: 'Fish Audio API Key', ok, detail }] })

// /v1/tts 的 references 必须用 MessagePack，audio 为原始二进制。只编码固定的单人请求。
// fixmap(3) {text, format, references: fixarray(1) [fixmap(2) {audio, text}]}。
// 用 str32 和 bin32 传可变内容，长度按字节计，避免给插件引入运行时依赖。
function cloneBody(text, wav, transcript) {
  function packet(type, data) {
    const header = Buffer.alloc(5)
    header[0] = type
    header.writeUInt32BE(data.length, 1)
    return Buffer.concat([header, data])
  }
  const str = value => packet(0xdb, Buffer.from(value))
  return Buffer.concat([
    Buffer.from([0x83]), str('text'), str(text), str('format'), str('wav'), str('references'),
    Buffer.from([0x91, 0x82]), str('audio'), packet(0xc6, wav), str('text'), str(transcript),
  ])
}

export default {
  id, name: 'Fish Audio · Drama 3', kind: 'cloud-paid', defaultOn: false,
  note: '云端收费。使用自己的 Fish Audio API Key，支持声音克隆、局部演绎和停顿。',
  capabilities: { clone: true, cloneDelivery: true, scopedDelivery: true },
  clone: { code: profile => id + ':' + CLONE_PREFIX + profile.id },
  cacheTag: voice => 'drama-3-' + (getProfile(voice)?.cleaned ?? 0),
  billableChars: text => [...text].length,
  setup: {
    type: 'credentials', fields: [{ key: 'apiKey', label: 'Fish Audio API Key', secret: true }], load,
    async save(values, env = process.env, deps = {}) {
      const apiKey = String(values.apiKey ?? '').trim()
      if (!/^[\x21-\x7e]{8,512}$/.test(apiKey)) throw fail('param', '请粘贴完整的 Fish Audio API Key')
      if (credentials(env)?.source === 'env') throw fail('credentials', '正在使用环境变量中的密钥')
      const doctor = await verify(apiKey, deps)
      await saveCreds(id, { apiKey }, env)
      if (values.enable === true) await updateSettings({ sources: { [id]: true } }, env)
      return { doctor }
    },
    async check(env = process.env, deps = {}) {
      try { return await verify((credentials(env) ?? await load(env))?.apiKey, deps) }
      catch (error) { return report(false, error.message) }
    },
    async clear(env = process.env) {
      await clearCreds(id, env)
      await updateSettings({ sources: { [id]: false }, share: { [id]: false } }, env)
    },
    state(env = process.env) {
      const creds = credentials(env)
      const fromEnv = creds?.source === 'env'
      const configured = Boolean(creds?.apiKey)
      return {
        configured, fromEnv, canClear: configured && !fromEnv,
        summary: configured ? L('已配置（尾号 ' + tail(creds.apiKey) + '）', 'Key ending in ' + tail(creds.apiKey)) : L('需自行申请 API Key', 'Bring your own API key'),
        detail: fromEnv ? L('密钥来自环境变量。', 'Using the environment key.') : L('已配置。可在此更新密钥。', 'Connected. Update your key here.'),
        help: L('在官网注册或登录，创建带 tts:write 权限的密钥，再粘贴到下方。', 'Register or sign in, create a key with tts:write and paste it below.'),
        links: [
          { label: L('注册 / 登录并获取 API Key', 'Register / Sign in for API key'), url: 'https://fish.audio/app/developers/api-keys/' },
          { label: L('API 账单', 'API billing'), url: 'https://fish.audio/app/developers/billing/' },
          { label: L('价格', 'Pricing'), url: 'https://docs.fish.audio/developer-guide/models-pricing/pricing-and-rate-limits' },
          { label: L('使用条款', 'Terms'), url: 'https://fish.audio/terms/' },
        ],
      }
    },
  },
  status(env = process.env) {
    return credentials(env)?.apiKey ? { ready: true } : { ready: false, reason: '尚未填写 Fish Audio API Key', fix: '请到「本机与在线服务」配置' }
  },
  voices,
  findVoice: text => byIdOrName(voices(), text),
  async synthesize({ voice, text, instruct, speed = 1, signal }, deps = {}) {
    const env = deps.env ?? process.env
    const key = (credentials(env) ?? await load(env))?.apiKey
    const clone = voice.startsWith(CLONE_PREFIX)
    const script = fishScript(text, clone ? instruct : null)
    const warnings = []
    let body
    if (clone) {
      const profile = getProfile(voice)
      if (!profile?.text?.trim()) throw fail('param', 'Fish Audio 克隆需要录音和准确的原话')
      await ensureCleanRef(profile.id, env)
      body = cloneBody(script, await readRef(profile.id, env), profile.text)
      warnings.push('请仅使用已获授权的声音，发布时注明 AI 合成')
    } else body = JSON.stringify({ text: script, reference_id: voice, format: 'wav' })
    if (Math.abs(speed - 1) > 0.01) warnings.push('Drama 3 采用原始语速，可在单人配音中调整节奏')
    const response = await request('/v1/tts', key, {
      method: 'POST', headers: { model: 'drama-3', 'content-type': clone ? 'application/msgpack' : 'application/json' }, body, signal,
    }, deps)
    const audio = decodeWav(Buffer.from(await response.arrayBuffer()))
    if (!audio?.pcm.length) throw fail('engine', 'Fish Audio 没有返回有效的 WAV 音频')
    return { ...audio, warnings, charged: [...script].length }
  },
}
