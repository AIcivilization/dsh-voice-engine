// MOSS 云端按输入字符计费。和本机 moss: 分开，绝不上传本机录音或自动切到云端。
// https://platform.moss.cn/docs/reference/speech/ 与 /docs/reference/voices-public/
import { getState, saveState, updateSettings } from '../../config.js'
import { clearCreds, credsCached, loadCreds, saveCreds, tail } from '../../credstore.js'
import { SpeakError } from '../../speak.js'
import { decodeWav, postJson } from './http.js'
import { byIdOrName } from './util.js'

const id = 'moss-pro'
const model = 'moss-tts-2.0-pro-preview'
const api = 'https://api.moss.cn/v1/audio'
const billableChars = text => [...String(text ?? '').trim()].length
const pricePer10k = 0.20
const price = `云端收费，按输入字符计费，参考价 ${pricePer10k.toFixed(2)} 元 / 万字符。`
const error = (kind, summary, hint = '') => new SpeakError({ kind, summary, hint })
const voices = () => getState().mossProVoices ?? []
const credentials = env => env.MOSS_API_KEY ? { source: 'env', apiKey: env.MOSS_API_KEY } : credsCached(id, env)
const load = (env = process.env) => loadCreds(id, ['apiKey'], env)
const auth = apiKey => ({ authorization: 'Bearer ' + apiKey })

function checkStatus(status) {
  if (status >= 200 && status < 300) return
  if (status === 401 || status === 403) throw error('credentials', 'MOSS API Key 无效或没有权限', '请查看 MOSS 控制台的 API Keys 和账号权限')
  if (status === 402) throw error('quota', 'MOSS 账号积分不足', '请到 MOSS 控制台查看余额')
  if (status === 429) throw error('quota', 'MOSS 请求过于频繁', '请稍后再试或降低并发数')
  if (status === 404) throw error('engine', 'MOSS 模型或音色不可用', '请在本机与在线服务中重新同步 MOSS Pro 音色')
  throw error('engine', 'MOSS 请求失败（HTTP ' + status + '）', '请检查输入内容、账号权限或稍后重试')
}

const languages = { 'zh-CN': 'zh', 'en-US': 'en', 'ja-JP': 'ja', 'ko-KR': 'ko', 'pt-PT': 'pt',
  farsi: 'fa', french: 'fr', german: 'de', norwegian: 'no', polish: 'pl', russian: 'ru', spanish: 'es' }

// 只保留显示和调用需要的公开字段，丢弃临时签名 URL、响应头等数据。
function publicVoice(row) {
  const code = row?.id || row?.voice_id
  if (typeof code !== 'string' || !/^[a-zA-Z0-9_.-]{1,150}$/.test(code)) return null
  const tags = Array.isArray(row.tags) ? row.tags.filter(t => typeof t === 'string').slice(0, 4) : []
  const lang = Object.hasOwn(languages, row.language) ? languages[row.language] : String(row.language || 'und').split('-')[0].slice(0, 3)
  return { id: code, name: String(row.name || row.voice_name || code).slice(0, 80), lang,
    gender: ['male', 'female'].includes(row.gender) ? row.gender : 'unknown', style: tags.join(' · ').slice(0, 100) }
}

async function catalog(apiKey, { fetchImpl = fetch } = {}) {
  if (!apiKey) throw error('credentials', '请先填写 MOSS API Key')
  const found = new Map()
  const seen = new Set()
  const signal = AbortSignal.timeout(30000)
  let after = ''
  // 上游每页最多 150 条。限制请求次数，避免无效游标导致循环。
  for (let page = 0; page < 10; page++) {
    const url = new URL(api + '/voices/public')
    url.searchParams.set('limit', '150')
    if (after) url.searchParams.set('after', after)
    let data
    try {
      const response = await fetchImpl(url.href, { method: 'GET', headers: auth(apiKey), redirect: 'error', signal })
      checkStatus(response.status)
      data = await response.json()
    } catch (e) {
      if (e instanceof SpeakError) throw e
      throw error('network', '无法读取 MOSS 公开音色，请检查网络后重试')
    }
    if (!Array.isArray(data?.data)) throw error('engine', 'MOSS 音色列表格式不正确')
    for (const row of data.data) {
      const v = publicVoice(row)
      if (v) found.set(v.id, v)
    }
    if (!data.has_more) break
    after = data.next_cursor
    if (typeof after !== 'string' || !after || seen.has(after)) throw error('engine', 'MOSS 音色分页异常，请重新同步')
    seen.add(after)
  }
  if (!found.size) throw error('engine', '这个 MOSS 账号没有可用的公开音色')
  return [...found.values()].sort((a, b) => Number(b.lang === 'zh') - Number(a.lang === 'zh'))
}

const report = (ok, detail, fix) => ({ ok, steps: [{ id: 'credentials', title: 'MOSS Pro', ok, detail, fix }] })
const synced = list => report(true, '已同步 ' + list.length + ' 个公开音色。未调用语音合成。')
const getKey = async env => credentials(env)?.apiKey || (await load(env))?.apiKey

function languageFor(text) {
  if (/[ぁ-ヿ]/u.test(text)) return 'Japanese'
  if (/\p{Script=Hangul}/u.test(text)) return 'Korean'
  if (/\p{Script=Han}/u.test(text)) return 'Chinese'
  // 不把其它拉丁字母语言一律当英语，交给服务识别。
  return undefined
}

export default {
  id, name: 'MOSS Pro 云端', nameEn: 'MOSS Pro Cloud', kind: 'cloud-paid', defaultOn: false,
  note: 'MOSS-TTS-2.0-Pro-Preview · ' + price, capabilities: {},
  setup: {
    type: 'credentials', fields: [{ key: 'apiKey', label: 'MOSS API Key', secret: true }], load,
    state(env = process.env) {
      const creds = credentials(env)
      const configured = !!creds?.apiKey
      const fromEnv = creds?.source === 'env'
      const label = fromEnv ? '使用环境变量' : '已保存到本机'
      return {
        configured, canClear: configured && !fromEnv, fromEnv,
        summary: configured ? label + ' · ' + voices().length + ' 个公开音色' : '填写自己的 API Key · 云端收费',
        detail: (configured ? label + '，密钥尾号 ' + tail(creds.apiKey) + '。' : '') + price,
        help: 'MOSS-TTS-2.0-Pro-Preview · ' + price + '验证密钥只查询公开音色，合成时才会发送文稿。本机 MOSS Nano 无需密钥。',
        links: [{ label: 'MOSS 控制台', url: 'https://platform.moss.cn/' },
          { label: '官方定价', url: 'https://platform.moss.cn/pricing' },
          { label: '接口说明', url: 'https://platform.moss.cn/docs/reference/speech/' }],
      }
    },
    async save(values, env = process.env, deps = {}) {
      const key = String(values.apiKey ?? '').trim()
      if (!/^[!-~]+$/.test(key)) throw error('param', '请填写完整的 MOSS API Key，不要带空格')
      if (credentials(env)?.source === 'env') throw error('credentials', '正在使用环境变量中的 MOSS API Key，请在环境变量中修改')
      // 先检测再替换，填错新 Key 时保留原账号和原音色。
      const list = await catalog(key, deps)
      await saveCreds(id, { apiKey: key }, env)
      getState().mossProVoices = list
      if (values.enable === true) await updateSettings({ sources: { [id]: true } }, env)
      else await saveState(env)
      return { doctor: synced(list) }
    },
    async check(env = process.env, deps = {}) {
      try {
        const key = await getKey(env)
        const list = await catalog(key, deps)
        if (key !== credentials(env)?.apiKey) return report(false, '密钥已更改，请重新同步音色')
        getState().mossProVoices = list
        await saveState(env)
        return synced(list)
      } catch (e) { return report(false, e.message, e.hint) }
    },
    async clear(env = process.env) {
      await clearCreds(id, env)
      delete getState().mossProVoices
      await updateSettings({ sources: { [id]: false }, share: { [id]: false } }, env)
    },
  },
  status(env = process.env) {
    if (!credentials(env)?.apiKey) return { ready: false, reason: '还没有填写 MOSS API Key', fix: '请在「本机与在线服务」中配置 MOSS Pro 云端' }
    return voices().length ? { ready: true } : { ready: false, reason: '请在 MOSS Pro 云端卡片中同步公开音色' }
  },
  voices, billableChars, pricePer10k, findVoice: text => byIdOrName(voices(), text),
  async synthesize({ text, voice, signal, speed = 1 }, deps = {}) {
    const key = await getKey(deps.env ?? process.env)
    if (!key) throw error('credentials', '请先填写 MOSS API Key')
    const body = { model, input: text, voice_id: voice, language: languageFor(text), response_format: 'wav', delivery_method: 'audio', stream: false }
    const response = await postJson(api + '/speech', body, { headers: auth(key), fetchImpl: deps.fetchImpl, signal })
    checkStatus(response.status)
    const audio = decodeWav(response.body)
    if (!audio?.pcm.length || !audio.sampleRate) throw error('engine', 'MOSS Pro 未返回有效的 WAV 音频')
    return { ...audio, charged: billableChars(text), warnings: speed === 1 ? [] : ['MOSS Pro 使用自然语速'] }
  },
}
