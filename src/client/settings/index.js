// 声音来源页（在声音工作台里）和设置页（只剩一个入口）
import { library } from '../chat.js'
import { L, S, T, api, h, sourceListeners, useCallback, useEffect, useState } from '../core.js'
import { useCardOpen } from './common.js'
import { OpenStudioButton } from '../studio/open.js'
import { CredentialsCard, EngineCard, InstallCard, VoiceStudioCard } from './sources.js'

/** 声音来源：开关各家、登录和 Key、下载本机的、收费确认阈值；最后是「可以这样说」 */
export function SourcesPage() {
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [cards, toggleCard] = useCardOpen()

  const refresh = useCallback(() => api('status').then(setStatus).catch((e) => setError(e.message)), [])
  useEffect(() => {
    refresh()
  }, [refresh])

  const setSetting = async (patch) => {
    setBusy('settings')
    setError('')
    try {
      await api('settings', patch)
      await refresh()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  const onStatus = (next) => {
    if (next) setStatus(next)
    else refresh()
    sourceListeners.forEach((fn) => fn())
  }
  const ready = (status?.scenes ?? []).filter((s) => s.status === 'available')
  // 每一家一张「开通」卡片，没勾选的也显示（先开通再勾选）：要填 Key 的给链接和填写框，本机的给下载按钮
  const needsCreds = (status?.providers ?? []).filter((p) => p.setup?.type === 'credentials')
  const installs = (status?.providers ?? []).filter((p) => p.setup?.installable)

  return h('div', { 'data-studio-sources': '', style: { color: T.text, fontSize: 13, maxWidth: 680 } },
    status ? h(EngineCard, { status, open: cards.engine ?? true, onToggle: () => toggleCard('engine', true), settingsBusy: Boolean(busy), setSetting, onChanged: refresh }) : null,

    needsCreds.map((p) => {
      const setup = status.setups?.[p.id]
      const fallback = p.on && !setup?.configured // 勾选了又没填好的默认展开
      // 讯飞沿用 0.7.0 的 creds，展开状态不丢
      const key = p.id === 'xfyun' ? 'creds' : `creds-${p.id}`
      return h(CredentialsCard, { key: p.id, provider: p, setup, open: cards[key] ?? fallback, onToggle: () => toggleCard(key, fallback), onStatus })
    }),
    (status?.providers ?? []).filter((p) => p.setup?.type === 'voicestudio').map((p) => h(VoiceStudioCard, { key: p.id, provider: p, open: cards[`vs-${p.id}`] ?? p.on, onToggle: () => toggleCard(`vs-${p.id}`, p.on), onStatus })),
    installs.map((p) => h(InstallCard, { key: p.id, provider: p, open: cards[`install-${p.id}`] ?? (p.on && !p.ready), onToggle: () => toggleCard(`install-${p.id}`, p.on && !p.ready), onStatus })),
    error ? h('div', { style: { ...S.muted, color: T.danger, marginBottom: 8 } }, error) : null,

    status ? h('div', { style: S.card },
      h('div', { style: S.title }, L('可以这样说', 'Things you can say')),
      h('div', { style: S.muted }, L('在对话输入框里直接说需求，比如：', 'Say it in the chat box, for example:')),
      ready.map((scene) => h('div', { key: scene.id, style: { fontSize: 12.5, lineHeight: 1.7 } }, `${scene.name}：「${scene.say}」`)),
      h('div', { style: { ...S.muted, marginTop: 8 } }, L('命令清单发 /voice-help。', 'For commands send /voice-help.'))) : null)
}

/** 设置页：声音引擎的东西都搬进了声音工作台，这里只留入口 */
export function SettingsSection() {
  return h('div', { 'data-settings-launcher': '', style: { color: T.text, fontSize: 13, maxWidth: 620 } },
    h('div', { style: S.card },
      h('div', { style: S.title }, L('声音工作台', 'Voice Studio')),
      h('div', { style: { ...S.muted, marginBottom: 10, lineHeight: 1.6 } },
        L('作品、音色、克隆声音、声音来源（开通、登录、Key、下载 Ming）、对外接口，都在声音工作台里。左侧栏底部也有入口。',
          'Work, voices, cloned voices, sources (sign-up, keys, Ming download) and the outlet are all in the Voice Studio. There is also an entry at the bottom of the left sidebar.')),
      h(OpenStudioButton, { nav: 'sources', label: L('打开声音工作台 →', 'Open the Voice Studio →') })))
}
