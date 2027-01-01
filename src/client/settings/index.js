// 声音来源页（在声音工作台里）和设置页（只剩一个入口）
import { library } from '../chat.js'
import { L, S, T, api, h, sourceListeners, useCallback, useEffect, useState } from '../core.js'
import { AppAccess, FileSettings, DeveloperAccess } from './engine.js'
import { ModelGuide } from './models.js'
import { useCardOpen } from './common.js'
import { OpenStudioButton } from '../studio/open.js'
import { CredentialsCard, EngineCard, InstallCard, VoiceStudioCard } from './sources.js'

/** 声音来源：开关各家、登录和 Key、下载本机的、收费确认阈值；最后是「可以这样说」 */
export function SourcesPage({ section, choice, onChoice, onUse } = {}) {
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [cards, toggleCard] = useCardOpen()

  const refresh = useCallback(() => api('status').then(setStatus).catch((e) => setError(e.message)), [])
  useEffect(() => {
    if (!['files', 'developer'].includes(section)) refresh()
    // 从其他程序切回时重新发现本机软件，不常驻轮询。
    if (section !== 'sources') return
    const onFocus = () => {
      refresh()
      sourceListeners.forEach((fn) => fn())
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh, section])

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
    sourceListeners.forEach((fn) => fn())
    if (!next) return refresh()
  }
  if (section === 'apps') return h(AppAccess, { status, busy: Boolean(busy), setSetting, error })
  if (section === 'files') return h(FileSettings)
  if (section === 'developer') return h(DeveloperAccess)
  const ready = (status?.scenes ?? []).filter((s) => s.status === 'available')
  // 每一家一张「开通」卡片，没勾选的也显示（先开通再勾选）：要填 Key 的给链接和填写框，本机的给下载按钮
  const needsCreds = (status?.providers ?? []).filter(p => p.setup?.type === 'credentials')
    .sort((a, b) => Number(b.id === 'moss-pro') - Number(a.id === 'moss-pro'))
  const installs = (status?.providers ?? []).filter(p => p.setup?.installable && (!status.guide || p.kind !== 'local'))

  return h('div', { 'data-studio-sources': '', style: { color: T.text, fontSize: 13, maxWidth: 680 } },
    status?.guide ? h(ModelGuide, { status, onStatus, choice, onChoice, onUse }) : null,
    status ? h(EngineCard, { status, open: cards.engine ?? true, onToggle: () => toggleCard('engine', true), settingsBusy: Boolean(busy), setSetting, onChanged: refresh }) : null,
    (status?.providers ?? []).filter((p) => p.setup?.type === 'voicestudio').map((p) => h(VoiceStudioCard, { key: p.id, provider: p, open: cards[`vs-${p.id}`] ?? p.on, onToggle: () => toggleCard(`vs-${p.id}`, p.on), onStatus })),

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
      h('div', { style: S.title }, L('可以这样说', 'Things you can say')),
      h('div', { style: S.muted }, L('在对话输入框里直接说需求，比如：', 'Say it in the chat box, for example:')),
      ready.map((scene) => h('div', { key: scene.id, style: { fontSize: 12.5, lineHeight: 1.7 } }, `${scene.name}：「${scene.say}」`)),
      h('div', { style: { ...S.muted, marginTop: 8 } }, L('命令清单发 /voice-help。', 'For commands send /voice-help.'))) : null)
}

// 安装后可直接进入单人配音，已有的草稿随当前会话保留。
export function SettingsSection() {
  return h('div', { 'data-settings-launcher': '', style: { color: T.text, fontSize: 13, maxWidth: 620 } },
    h('div', { style: S.card },
      h('strong', { style: { fontSize: 16 } }, L('AI 配音导演', 'AI Voice Director')),
      h('div', { style: { margin: '6px 0', lineHeight: 1.65 } },
        L('克隆声音，导入带时间的台词，AI 根据上下文逐句设计语气和节奏。选中几个字设置重音或停顿，再对比试听原声和导演版。',
          'Clone a voice and import a timed script. AI uses context to guide each line. Select words for emphasis or pauses, then compare the original and directed takes.')),
      h('div', { style: { ...S.muted, marginBottom: 12 } },
        L('本机可用 VoxCPM2。云端可用小米 MiMo 或 Fish Audio Drama 3，需自行配置 API Key。',
          'Use VoxCPM2 locally, or bring your own API key for Xiaomi MiMo or Fish Audio Drama 3 online.')),
      h(OpenStudioButton, { nav: 'solo', label: L('打开单人配音 →', 'Open solo dubbing →') })),
    h('div', { style: S.card },
      h('div', { style: S.title }, L('声音工作台', 'Voice Studio')),
      h('div', { style: { ...S.muted, marginBottom: 10, lineHeight: 1.6 } },
        L('在工作台里配音、转写或录音。进入设置可管理声音、模型和其他插件的使用权限。',
          'Dub, transcribe and record in the studio. Manage voices, models and plugin access in Settings.')),
      h(OpenStudioButton, { nav: 'create', secondary: true, label: L('打开声音工作台 →', 'Open the Voice Studio →') })))
}
