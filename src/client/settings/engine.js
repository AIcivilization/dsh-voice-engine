import { L, S, T, ago, api, h, useEffect, useState } from '../core.js'
import { CopyLine } from './common.js'

const label = { display: 'flex', gap: 9, alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${T.border}` }

export function AppAccess({ status, busy, setSetting, error }) {
  const [usage, setUsage] = useState({})
  useEffect(() => { api('engineInfo').then(r => setUsage(r.outlets?.usage ?? {})).catch(() => {}) }, [])
  const settings = status?.settings
  const switchRow = (key, name, checked, patch) => h('label', { key, style: label },
    h('input', { type: 'checkbox', checked: Boolean(checked), disabled: busy || !settings,
      onChange: e => setSetting(patch(e.target.checked)) }), name)
  return h('div', { style: { maxWidth: 640, fontSize: 13 }, 'data-plugin-access': '' },
    h('div', { style: S.card },
      h('div', { style: S.title }, L('DSH 插件权限', 'DSH plugin permissions')),
      h('p', { style: S.muted }, L('当前 DSH 无法验证每个调用方的身份。以下选择对所有接入声音服务的插件生效。', 'These permissions apply to all DSH plugins using this service. The host cannot verify individual plugin identities.')),
      [
        ['network', L('允许使用已启用的联网声音', 'Allow enabled online voices')],
        ['clones', L('允许使用本机克隆和设计声音', 'Allow local cloned and designed voices')],
        ['asr', L('允许本机文件转写和实时听写', 'Allow on-device transcription and dictation')],
        ['tasks', L('允许在后台制作免费配音', 'Allow free background synthesis')],
      ].map(([key, name]) => switchRow(key, name, settings?.pluginAccess?.[key], on => ({ pluginAccess: { [key]: on } }))),
      h('p', { style: S.muted }, L('录音应用负责申请麦克风权限。关闭联网不会禁用独立的本机 HTTP 接口。', 'The recording app requests microphone access. Network settings here do not control the separate local HTTP API.')),
      error ? h('div', { role: 'alert', style: { color: T.danger } }, error) : null),
    h('div', { style: S.card },
      h('strong', null, L('共享付费额度', 'Share paid quotas')),
      h('p', { style: S.muted }, L('以下授权也适用于本机 HTTP 接口。仅分享你信任的来源。', 'These settings also apply to the local HTTP API.')),
      (status?.providers ?? []).filter(p => p.cost === 'paid').map(p =>
        switchRow(p.id, p.name, settings?.share?.[p.id], on => ({ share: { [p.id]: on } })))),
    h('div', { style: S.card },
      h('strong', null, L('最近调用', 'Recent activity')),
      Object.keys(usage).length ? Object.entries(usage).map(([key, u]) => h('div', { key, style: label }, key, ' · ', ago(u.at), L(` · ${u.calls} 次`, ` · ${u.calls} calls`))) : h('p', { style: S.muted }, L('暂无记录', 'No calls yet'))))
}

const formatSize = bytes => bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

export function FileSettings() {
  const [state, setState] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const refresh = async (clear = false) => {
    setBusy(true)
    setError('')
    try { setState(await api(clear ? 'studioClearCache' : 'studioStorage', { confirmed: clear }, 120000)) }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  useEffect(() => { refresh() }, [])
  return h('div', { style: { maxWidth: 600, fontSize: 13 }, 'data-storage': '' },
    h('div', { style: S.card },
      h('div', { style: S.title }, L('工作台文件', 'Studio files')),
      state ? h('div', null,
        h(CopyLine, { value: state.output }),
        h('p', { style: S.muted }, L(`已登记 ${state.works} 件作品。空间统计仅包含工作台目录和合成缓存。`, `${state.works} works. Sizes cover the studio folder and synthesis cache only.`)),
        [[L('文稿与导入素材', 'Scripts and uploads'), state.sources], [L('作品与成品', 'Works and outputs'), state.results],
          [L('旧版本', 'Earlier versions'), state.history], [L('合成缓存', 'Synthesis cache'), state.cache]].map(([name, size]) =>
          h('div', { key: name, style: { ...label, justifyContent: 'space-between' } }, name, formatSize(size))),
        h('p', { style: S.muted }, L('清除缓存将保留成品和原件。再次生成或修改时可能需要重新付费。', 'Sources and outputs will be kept. Future edits may incur new charges.')),
        h('button', { type: 'button', style: S.button, disabled: busy || !state.cache,
          onClick: () => { if (window.confirm(L(`清除 ${formatSize(state.cache)} 合成缓存？将来重新生成可能收费。`, 'Clear synthesis cache? Rebuilding may incur charges.'))) refresh(true) } }, L('清除合成缓存', 'Clear synthesis cache'))) : null,
      busy ? h('p', { style: S.muted }, L('统计中…', 'Calculating…')) : null,
      error ? h('p', { role: 'alert', style: { color: T.danger } }, error) : null))
}

export function DeveloperAccess() {
  return h('div', { style: { ...S.card, maxWidth: 640, fontSize: 13 } },
    h('div', { style: S.title }, L('在我的插件中使用', 'Use in my plugin')),
    h('p', null, L('通过 DSH 注入 voiceEngine。用户关闭工作台后，已授权的调用仍然可用。', 'Inject voiceEngine through DSH. Authorized calls work with the studio closed.')),
    h(CopyLine, { value: "ctx.inject(['voiceEngine'], c => { c.voiceEngine.speak('你好').then(({ audio }) => playAudio(audio)) })" }),
    h('p', { style: S.muted }, L('playAudio 由你的应用提供。也可以调用 play 让本机直接播放。', 'Supply playAudio in your app, or call play for playback on this device.')),
    [['speak / play', L('读一句话', 'Speak')], ['stream / speakStream', L('边生成边读', 'Stream')],
      ['transcribe / dictation', L('转写与实时听写', 'Transcription and dictation')], ['submitTask / subscribeTask', L('制作与进度', 'Background tasks')]].map(([name, title]) =>
      h('div', { key: name, style: { ...label, justifyContent: 'space-between' } }, title, h('code', null, name))),
    h('p', { style: S.muted }, L('先用 capabilities 查询可用能力。随包示例位于 examples/reminder，接口文档位于 docs/声音引擎接口.md。', 'Query capabilities first. See examples/reminder and docs/声音引擎接口.md in the package.')))
}
