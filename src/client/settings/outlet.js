// 设置页：声音引擎出口
import { API, L, S, T, ago, api, h, pname, sourceListeners, useEffect, useState } from '../core.js'
import { CardHead, CopyLine } from './common.js'

/**
 * 声音引擎出口：给别的软件用。DSH 插件自动接上；别的软件按它认得的格式接：
 * 多数软件用 OpenAI 格式，自己写程序用本机接口或 SDK。
 * 本机接口的开关、收费来源要不要对外，都在这里。
 */
export function OutletCard({ open, onToggle }) {
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState('')
  const load = () => api('engineInfo').then(setInfo).catch((e) => setError(e.message))
  useEffect(() => {
    load()
    sourceListeners.add(load)
    const timer = setInterval(() => { if (!document.hidden) load() }, 15000) // 「最近谁用了」跟着更新
    return () => {
      sourceListeners.delete(load)
      clearInterval(timer)
    }
  }, [])
  const change = async (patch) => {
    setBusy(true)
    setError('')
    try {
      setInfo(await api('engineSettings', patch))
      sourceListeners.forEach((fn) => fn())
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const getToken = async () => {
    try {
      const r = await api('engineToken')
      setToken(r.token)
      return r.token
    } catch (e) {
      setError(e.message)
      return ''
    }
  }
  const list = info?.providers ?? []
  const paid = list.filter((p) => p.cost === 'paid')
  const usage = info?.outlets?.usage ?? {}
  const base = info?.url ? `${info.url}/v1` : ''
  const used = (kind) => (usage[kind] ? L(`最近 ${ago(usage[kind].at)}，共 ${usage[kind].calls} 次`, `last ${ago(usage[kind].at)}, ${usage[kind].calls} calls`) : L('还没用过', 'not used yet'))
  // 接上的：用过的出口和自动接上的
  const connected = [
    usage.openai || usage.mimo ? L('别的软件', 'other software') : null,
    usage.http || usage.stream ? L('本机接口', 'local API') : null,
    usage.plugins || usage.realtime || info?.outlets?.realtime ? L('DSH 插件', 'DSH plugins') : null,
  ].filter(Boolean)
  const summary = !info ? '' : !info.running ? L('本机接口关着', 'Local API off') : connected.length ? L(`已接上：${connected.join('、')}`, `Connected: ${connected.join(', ')}`) : L('运行中，还没有软件接上', 'Running, nothing connected yet')
  const box = { padding: '8px 10px', borderRadius: 8, background: T.layer, margin: '6px 0' }
  const way = (title, note, body) => h('div', { style: box },
    h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4 } },
      h('span', { style: { fontSize: 12.5, fontWeight: 600 } }, title),
      h('span', { style: { fontSize: 11, color: T.secondary, marginLeft: 'auto' } }, note)),
    body)
  const step = (text) => h('div', { style: { fontSize: 12, lineHeight: 1.6, color: T.secondary } }, text)
  // 收费的来源要用户另外允许才对外：免得别的程序花用户的钱
  const share = (p) => h('label', { key: p.id, style: { display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 8, cursor: p.on ? 'pointer' : 'default', opacity: p.on ? 1 : 0.5 } },
    h('input', { type: 'checkbox', checked: Boolean(p.share && p.on), disabled: busy || !p.on, onChange: (e) => change({ share: { [p.id]: e.target.checked } }), style: { marginTop: 3 } }),
    h('span', null,
      h('div', null, L(`允许别的软件用${p.name}`, `Let other software use ${pname(p)}`)),
      h('div', { style: S.muted }, L(`会扣你的${p.name}额度，一次最多按确认阈值那么多字。不打开时，别的软件只能用勾选了的免费来源。`, `Uses your ${pname(p)} quota, capped per request by the confirmation threshold. When off, other software can only use the free sources you ticked.`))))

  return h('div', { 'data-voice-card': 'outlet', style: S.card },
    h(CardHead, { title: L('声音引擎出口', 'Voice outlet'), open, onToggle, summary, summaryColor: connected.length ? T.ok : T.secondary }),
    h('div', { style: { ...S.muted, marginTop: 8 } }, L('给所有需要声音的软件用：DSH 里的插件自动能用；别的软件填上地址和令牌就能接上，用的是你在「接入口」勾选的声音，包括「克隆声音」。', 'For any software that needs a voice: DSH plugins use it automatically; other software connects with the address and token. It uses the sources ticked under Voice sources, including Cloned voices.')),
    error ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 6 } }, error) : null,
    open && info ? h('div', { style: { borderTop: `0.5px solid ${T.border}`, marginTop: 10, paddingTop: 10 } },
      h('label', { style: { display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 8, cursor: 'pointer' } },
        h('input', { type: 'checkbox', checked: info.enabled, disabled: busy, onChange: (e) => change({ engineApi: e.target.checked }), style: { marginTop: 3 } }),
        h('span', null,
          h('div', null, L('打开给别的软件用的本机接口', 'Enable the local API for other software')),
          h('div', { style: S.muted }, info.running ? L('只有这台电脑上的软件能连，要带令牌。', 'Only software on this computer can connect, with the token.') : L('没有运行。关着时 DSH 里的插件照样能用。', 'Not running. DSH plugins still work while it is off.')))),
      info.running ? h('div', { style: { marginBottom: 8 } },
        h(CopyLine, { label: L('地址', 'Address'), value: base }),
        h(CopyLine, { label: L('令牌', 'Token'), value: token || getToken, mask: true, onCopy: setToken })) : null,
      paid.map(share),

      h('div', { style: { ...S.title, margin: '10px 0 2px' } }, L('怎么接', 'How to connect')),
      way(L('OpenAI 格式（多数软件）', 'OpenAI format (most apps)'), used('openai'), h('div', null,
        step(L('软件里选「OpenAI 兼容」或「自定义 OpenAI」的语音，填：', 'In the app, pick OpenAI-compatible speech and fill in:')),
        info.running ? h('div', null,
          h(CopyLine, { label: 'Base URL', value: base }),
          step(L('API Key 填令牌；模型填 tts-1；音色填声音引擎的编号（alloy 这类名字会用你的默认音色）', 'API key: the token; model: tts-1; voice: a voice engine id (names like alloy use your default voice)'))) : step(L('先打开上面的本机接口', 'Turn on the local API above first')))),
      way(L('DSH 插件', 'DSH plugins'), used('plugins'), h('div', null,
        step(L('别的插件注入 voiceEngine 服务就能用，不用地址和令牌：', 'Other plugins inject the voiceEngine service; no address or token needed:')),
        h(CopyLine, { value: "ctx.inject(['voiceEngine'], (c) => c.voiceEngine.speak('你好', { voice: 'ming:灵小雅' }))" }))),
      way(L('自己写程序', 'Your own code'), used('http'), h('div', null,
        step(L('本机接口（合成、查音色、实时发音）和 Node.js 的 SDK，说明在插件目录的 docs/声音引擎接口.md。地址和令牌也在：', 'The native local API (speech, voices, real-time) and the Node.js SDK are documented in docs/声音引擎接口.md. Address and token are also in:')),
        h(CopyLine, { value: info.file })))) : null)
}
