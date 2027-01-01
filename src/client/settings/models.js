import { L, S, T, api, h, pname, useState } from '../core.js'
import { play, player, stopPlayer, usePlayer } from '../player.js'
import { InstallCard } from './sources.js'

export const purposes = () => ({
  read: L('日常朗读', 'Reading'), video: L('视频配音', 'Video'),
  book: L('有声书', 'Audiobook'), dialogue: L('多角色对话', 'Dialogue'),
  clone: L('声音克隆', 'Clone a voice'), design: L('声音设计', 'Design a voice'),
})

function deviceLabel(device) {
  const { platform, arch, ram, gpu, vram } = device
  const os = platform === 'win32' ? 'Windows' : platform === 'darwin' ? (arch === 'arm64' ? 'Mac · Apple Silicon' : 'Mac') : platform
  const graphics = gpu ? [gpu, vram ? vram + ' GB' : ''].join(' ').trim() : platform === 'win32' ? 'CPU' : ''
  return [os, ram + ' GB ' + L('内存', 'RAM'), graphics].filter(Boolean).join(' · ')
}

function explanation(id, purpose) {
  if (id === 'moss') return purpose === 'clone'
    ? L('轻量克隆，一段授权录音就能试读。', 'Clone a voice locally from a licensed recording.')
    : L('占用小，适合长时间朗读，无需独立显卡。', 'Lightweight narration without a dedicated GPU.')
  if (id === 'ming') return ({
    book: L('有多种旁白音色，可以按章节调整语速。', 'Choose a narrator and adjust the pace.'),
    dialogue: L('多种男女声，同一角色也能逐句调整情绪。', 'Multiple speakers and line-by-line emotion control.'),
    design: L('用文字描述音色，生成后可以保存并复用。', 'Describe a voice, preview it and save it.'),
    video: L('能调整语速和情绪，方便配合画面节奏。', 'Control pace and expression for each shot.'),
  })[purpose] || L('可直接选用多种中文音色，支持语速和情绪调节。', 'Chinese voices with pace and emotion control.')
  if (id === 'voxcpm2') return L('适合多语种旁白，可逐句定制克隆声音的语气。', 'Create multilingual narration and direct your cloned voice line by line.')
  if (purpose === 'read') return L('用「山谷」直接朗读，或设计自己的旁白音色。', 'Narrate with Valley or design your own voice.')
  if (purpose === 'clone') return L('用授权录音克隆音色，适合多语种朗读。', 'Clone a licensed recording for multilingual narration.')
  return L('按描述创作角色，用保存的样音继续配音。', 'Design a character and reuse the saved voice.')
}

export function ModelGuide({ status, onStatus, choice, onChoice, onUse }) {
  usePlayer()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { guide } = status
  if (!guide?.models.length) return null
  const labels = purposes()
  const task = choice?.purpose || 'read'
  const best = guide.ranks[task]?.[0]
  const candidates = guide.models.filter(m => !['clone', 'design'].includes(task) || m[task])
  const chosen = candidates.find(m => m.id === choice?.id) || candidates.find(m => m.id === best) || candidates[0]
  const provider = status.providers.find(p => p.id === chosen?.id)
  const change = (purpose, id = '') => {
    setError('')
    stopPlayer()
    onChoice({ purpose, id })
  }
  const use = async () => {
    setError('')
    setBusy(true)
    try {
      if (!provider.on) {
        await api('engineSettings', { sources: { [provider.id]: true } })
        await onStatus()
      }
      if (task === 'clone' || task === 'design') return onUse(task, provider.id)
      const { providers } = await api('studioVoices')
      const voice = providers.find(p => p.id === provider.id)?.voices.find(v => !v.designed && v.status === 'ok')
      if (!voice) throw new Error(L('未找到可用的本机音色，请重新选择。', 'No voice is available. Choose another model.'))
      onUse(task, provider.id, voice.code)
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }
  const sample = 'example:' + provider?.id
  const row = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 7, marginTop: 10 }
  return h('div', { 'data-model-guide': task, style: S.card },
    h('div', { style: { ...row, marginTop: 0 } },
      h('strong', null, L('本机声音', 'On-device voices')),
      h('span', { style: { ...S.muted, color: T.ok } }, L('离线免费', 'Free offline')),
      h('span', { style: S.muted }, deviceLabel(guide.device))),
    guide.device.platform === 'win32' ? h('div', { style: { ...S.muted, marginTop: 6 } },
      L('Windows 本机推理试用中。显卡加速不可用时，同一模型会改用 CPU。', 'Windows preview. If GPU acceleration fails, the same model retries on CPU.')) : null,
    h('div', { style: row }, Object.entries(labels).filter(([key]) =>
      !['design', 'clone'].includes(key) || guide.models.some(m => m[key])
    ).map(([key, label]) => h('button', { key, type: 'button', 'data-purpose': key,
      disabled: busy, 'aria-pressed': task === key, style: task === key ? S.primary : S.button,
      onClick: () => change(key) }, label))),
    provider ? h('div', { style: row },
      h('label', { style: S.muted }, L('自己选模型　', 'Model  '),
        h('select', { 'data-local-model': '', disabled: busy, style: { ...S.input, width: 'auto', maxWidth: '100%' },
          value: provider.id, onChange: e => change(task, e.target.value) },
        candidates.map(m => h('option', { key: m.id, value: m.id },
          m.name, status.providers.find(p => p.id === m.id)?.capabilities?.cloneDelivery ? L(' · AI 配音导演', ' · AI Voice Director') : '', m.id === best ? L(' · 推荐', ' · Recommended') : '', m.ready ? L(' · 已安装', ' · Installed') : '')))),
      h('button', { type: 'button', style: S.button, 'data-model-sample': provider.id,
        title: L('听同一段中文样音，无需下载模型', 'Compare the same Chinese sample before downloading'),
        onClick: () => play(sample, { modelSample: provider.id }).catch(e => setError(e.message)) },
      player.key === sample ? L('停止', 'Stop') : L('试听样音', 'Listen')),
      provider.ready ? h('button', { type: 'button', disabled: busy, style: S.primary, onClick: use },
        !provider.on ? L('启用并使用', 'Enable and use') : ['clone', 'design'].includes(task) ? labels[task] : L('用于本次创作', 'Use for this draft')) : null) : null,
    best && provider?.id === best ? h('div', { style: { ...S.muted, marginTop: 10 } },
      h('strong', { style: { color: T.accent } }, L('推荐 ', 'Recommended · '), pname(provider)), '　', explanation(best, task)) : null,
    provider ? h(InstallCard, { key: provider.id, provider, open: true, embedded: true, onStatus }) : null,
    error ? h('div', { role: 'alert', style: { color: T.danger } }, error) : null)
}
