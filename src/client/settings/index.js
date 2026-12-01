// 设置页
import { library } from '../chat.js'
import { L, S, T, api, h, sourceListeners, useCallback, useEffect, useState } from '../core.js'
import { MyVoicesCard } from './clone.js'
import { useCardOpen } from './common.js'
import { OutletCard } from './outlet.js'
import { CredentialsCard, EngineCard, InstallCard } from './sources.js'

export function SettingsSection() {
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

  return h('div', { style: { color: T.text, fontSize: 13, maxWidth: 620 } },
    status ? h(EngineCard, { status, open: cards.engine ?? false, onToggle: () => toggleCard('engine', false), settingsBusy: Boolean(busy), setSetting, onChanged: refresh }) : null,
    status ? h(OutletCard, { open: cards.outlet ?? false, onToggle: () => toggleCard('outlet', false) }) : null,
    status ? h(MyVoicesCard, { open: cards.clone ?? false, onToggle: () => toggleCard('clone', false) }) : null,

    needsCreds.map((p) => {
      const setup = status.setups?.[p.id]
      const fallback = p.on && !setup?.configured // 勾选了又没填好的默认展开
      // 讯飞沿用 0.7.0 的 creds，展开状态不丢
      const key = p.id === 'xfyun' ? 'creds' : `creds-${p.id}`
      return h(CredentialsCard, { key: p.id, provider: p, setup, open: cards[key] ?? fallback, onToggle: () => toggleCard(key, fallback), onStatus })
    }),
    installs.map((p) => h(InstallCard, { key: p.id, provider: p, open: cards[`install-${p.id}`] ?? (p.on && !p.ready), onToggle: () => toggleCard(`install-${p.id}`, p.on && !p.ready), onStatus })),
    error ? h('div', { style: { ...S.muted, color: T.danger, marginBottom: 8 } }, error) : null,

    status ? h('div', { style: S.card },
      h('div', { style: S.title }, L(`场景（${ready.length} / ${status.scenes.length} 可用）`, `Scenes (${ready.length} of ${status.scenes.length} ready)`)),
      h('div', { style: S.muted }, L('直接在对话里说需求就行，比如：', 'Just say what you need in a conversation, for example:')),
      ready.map((scene) => h('div', { key: scene.id, style: { fontSize: 12.5, lineHeight: 1.7 } }, `${scene.name}：「${scene.say}」`)),
      h('div', { style: { ...S.muted, marginTop: 8 } }, L('命令清单发 /voice-help，音色库在对话页右侧栏。', 'For commands send /voice-help. The voice library is in the right sidebar of a conversation.'))) : null)
}
