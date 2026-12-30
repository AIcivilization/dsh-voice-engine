// lib/engine/providers/volc.js — 云端收费：火山引擎（豆包语音）声音复刻 2.0（接口在 lib/volc.js）
//
// 这一家现在只做克隆：音色就是用户训练到火山引擎的「克隆声音」，编号 volc:<火山的音色编号>。
// 后付费音色第一次正式合成会收槽位费（138 元），所以训练完先听火山给的免费样音，
// 用户在设置页点「确认使用」之前，这里拒绝合成。

import { getProfile, listProfiles, readRef, setProfileProvider } from '../../clone.js'
import { clearCreds, credsCached, loadCreds, saveCreds, tail } from '../../credstore.js'
import { SpeakError, countChars } from '../../speak.js'
import { getVoice, trainVoice, usable, volcSpeak, waitTrained } from '../../volc.js'
import { byIdOrName } from './util.js'

const ID = 'volc'
const FIELDS = ['apiKey']
const SLOT_FEE = 138

const recordOf = (profile) => profile?.providers?.[ID] ?? null
const trained = () => listProfiles().filter((p) => usable(recordOf(p)?.status))
const voiceList = () => trained().map((p) => ({ id: recordOf(p).voiceId, name: p.name, gender: p.gender, lang: 'zh', style: '克隆声音', clone: true, profileId: p.id }))

async function apiKeyOf(env) {
  const creds = credsCached(ID, env) ?? await loadCreds(ID, FIELDS, env)
  if (!creds?.apiKey) throw new SpeakError({ kind: 'credentials', summary: '还没有填火山引擎的 API Key', hint: '到「声音工作台 → 设置 → 本机与在线服务 → 火山引擎」填写' })
  return creds.apiKey
}

const netDeps = (deps) => ({ ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}), ...(deps.sleep ? { sleep: deps.sleep } : {}) })

export default {
  id: ID,
  name: '火山引擎',
  nameEn: 'Volcengine',
  kind: 'cloud-paid',
  defaultOn: false, // 新加的收费来源：用户自己勾选才用，免得只选了免费的用户突然多一家收费的
  note: `扣你的火山引擎额度：把「克隆声音」训练到云端，合成约 3 元/万字，音色槽位 ${SLOT_FEE} 元/个`,
  capabilities: { clone: true, speed: true },
  setup: {
    type: 'credentials',
    fields: [{ key: 'apiKey', label: 'API Key', secret: true }],
    load: (env = process.env) => loadCreds(ID, FIELDS, env),
    async save(values, env = process.env) {
      const apiKey = String(values.apiKey ?? '').trim()
      if (!apiKey) throw new SpeakError({ kind: 'param', summary: '缺少 API Key', hint: '在火山引擎控制台「API Key管理」复制' })
      if (/\s/.test(apiKey) || apiKey.length < 16) throw new SpeakError({ kind: 'param', summary: 'API Key 看起来不对', hint: '复制控制台「API Key管理」里完整的那一串，不要带空格' })
      await saveCreds(ID, { apiKey }, env)
      return {}
    },
    /** 用一个不存在的音色查一次：只要火山认这个 Key，就会回「没有这个音色」而不是鉴权失败 */
    async check(env = process.env, deps = {}) {
      const steps = []
      const creds = credsCached(ID, env) ?? await loadCreds(ID, FIELDS, env)
      if (!creds?.apiKey) {
        steps.push({ id: 'credentials', title: '火山引擎 API Key', ok: false, detail: '还没有填', fix: '在火山引擎控制台「API Key管理」复制一个' })
        return { ok: false, steps }
      }
      try {
        await getVoice({ apiKey: creds.apiKey, customId: 'dshvoicecheck' }, netDeps(deps))
        steps.push({ id: 'credentials', title: '火山引擎 API Key', ok: true, detail: `能用（尾号 ${tail(creds.apiKey)}）` })
      } catch (error) {
        const authOk = error.kind === 'volc' && /45001107|45001001/.test(error.message)
        steps.push(authOk
          ? { id: 'credentials', title: '火山引擎 API Key', ok: true, detail: `能用（尾号 ${tail(creds.apiKey)}）` }
          : { id: 'credentials', title: '火山引擎 API Key', ok: false, detail: error.message, fix: error.hint })
      }
      return { ok: steps.every((s) => s.ok), steps }
    },
    clear: (env = process.env) => clearCreds(ID, env),
    state(env = process.env) {
      const creds = credsCached(ID, env)
      return {
        configured: Boolean(creds?.apiKey),
        summary: creds?.apiKey ? `已配置（尾号 ${tail(creds.apiKey)}）` : '还没填，火山引擎用不了',
        detail: creds?.apiKey ? `已配置（API Key 尾号 ${tail(creds.apiKey)}）${creds.source === 'env' ? '，来自环境变量' : ''}。在「克隆声音」里点「训练到火山引擎」。` : '',
        help: '还没有火山引擎账号：先注册登录（要实名认证），打开豆包语音控制台，开通「豆包声音复刻模型2.0」（用后付费音色还要开通「后付费音色服务」），再到「API Key管理」新建一个复制过来。密钥只保存在本机。',
        links: [
          { label: '注册 / 登录火山引擎', url: 'https://console.volcengine.com/auth/login' },
          { label: '豆包语音控制台（开通服务）', url: 'https://console.volcengine.com/speech/new' },
          { label: 'API Key 管理', url: 'https://console.volcengine.com/speech/new/setting/apikeys' },
        ],
        canClear: Boolean(creds?.apiKey) && creds.source !== 'env',
      }
    },
  },
  status(env = process.env) {
    return credsCached(ID, env)?.apiKey ? { ready: true } : { ready: false, reason: '还没有填火山引擎的 API Key', fix: '到「声音工作台 → 设置 → 本机与在线服务」填写' }
  },
  voices: voiceList,
  findVoice: (text) => byIdOrName(voiceList(), text),

  clone: {
    needsTraining: true,
    slotFee: SLOT_FEE,
    /** 这个「克隆声音」在火山的情况，给界面看 */
    describe(profile) {
      const r = recordOf(profile)
      return r ? { mode: r.mode, status: r.status, voiceId: r.voiceId, activated: Boolean(r.activated), demoAudio: r.demoAudio, demoAt: r.demoAt, trainingsLeft: r.trainingsLeft } : null
    },
    code: (profile) => (usable(recordOf(profile)?.status) ? `${ID}:${recordOf(profile).voiceId}` : null),
    /**
     * 上传录音训练。mode：postpaid 后付费（我们起名，首次正式合成收槽位费）；prepaid 预付费（speakerId 是控制台买好的 S_ 编号）
     */
    async train(profile, { mode = 'postpaid', speakerId } = {}, deps = {}) {
      const env = deps.env ?? process.env
      const apiKey = await apiKeyOf(env)
      if (mode === 'prepaid' && !String(speakerId ?? '').trim()) throw new SpeakError({ kind: 'param', summary: '预付费要填音色编号', hint: '在火山引擎控制台「音色库」复制一个 S_ 开头的编号' })
      const ids = mode === 'prepaid' ? { speakerId: String(speakerId).trim() } : { customId: `dshvoice-${profile.id}` }
      let r = await trainVoice({ apiKey, ...ids, wav: await readRef(profile.id, env), text: profile.text }, netDeps(deps))
      if (r.status === 'training' || (r.status === 'success' && !r.demoAudio)) r = await waitTrained(ids, { apiKey, ...netDeps(deps) })
      const record = {
        mode,
        ...ids,
        // 文档没写后付费合成时用自定义名字还是返回的编号：返回了编号就用它，没有就用自定义名字
        voiceId: r.speakerId ?? ids.speakerId ?? ids.customId,
        status: r.status,
        ...(r.demoAudio ? { demoAudio: r.demoAudio, demoAt: new Date().toISOString() } : {}),
        ...(r.trainingsLeft !== undefined ? { trainingsLeft: r.trainingsLeft } : {}),
        activated: mode === 'prepaid', // 预付费的槽位已经买了，不会再收槽位费
        trainedAt: new Date().toISOString(),
      }
      await setProfileProvider(profile.id, ID, record, env)
      if (r.status === 'failed') throw new SpeakError({ kind: 'volc', summary: '火山引擎训练失败', hint: '换一段更清楚的录音再试；预付费每个编号最多训练 15 次' })
      return record
    },
    /** 用户亲手点「确认使用」：后付费音色之后第一次合成会收槽位费 */
    async activate(profile, env = process.env) {
      const r = recordOf(profile)
      if (!usable(r?.status)) throw new SpeakError({ kind: 'param', summary: '这个声音还没在火山引擎训练好', hint: '先训练' })
      await setProfileProvider(profile.id, ID, { ...r, activated: true, activatedAt: new Date().toISOString() }, env)
    },
    /** 重新查一次状态，顺便拿新的试听样音（样音一小时后失效） */
    async refresh(profile, deps = {}) {
      const env = deps.env ?? process.env
      const r = recordOf(profile)
      if (!r) return null
      const fresh = await getVoice({ apiKey: await apiKeyOf(env), ...(r.customId ? { customId: r.customId } : { speakerId: r.speakerId }) }, netDeps(deps))
      const next = { ...r, status: fresh.status, ...(fresh.demoAudio ? { demoAudio: fresh.demoAudio, demoAt: new Date().toISOString() } : {}) }
      await setProfileProvider(profile.id, ID, next, env)
      return next
    },
  },

  async synthesize({ text, voice, speed = 1, signal }, deps = {}) {
    const env = deps.env ?? process.env
    const profile = getProfile(voiceList().find((v) => v.id === voice)?.profileId)
    const r = recordOf(profile)
    if (!r || !usable(r.status)) throw new SpeakError({ kind: 'param', summary: `火山引擎上没有训练好的音色：${voice}`, hint: '到「声音工作台 → 设置 → 克隆声音」训练到火山引擎' })
    if (!r.activated) {
      throw new SpeakError({
        kind: 'volc-trial',
        summary: `「${profile.name}」在火山引擎还是试用：第一次正式合成会收 ${SLOT_FEE} 元音色槽位费`,
        hint: '请用户到「声音工作台 → 设置 → 克隆声音」先听免费的试听样音，满意了点「确认使用」；或者先用本机的 ming:clone- 编号',
      })
    }
    const mp3 = await volcSpeak({ apiKey: await apiKeyOf(env), speaker: r.voiceId, text, speed, signal }, netDeps(deps))
    return { mp3, charged: countChars(text), warnings: ['这是克隆声音合成的：发布时要标明是 AI 合成'] }
  },
}
