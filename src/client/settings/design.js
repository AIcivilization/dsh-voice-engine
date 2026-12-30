import { L, S, T, api, h, sourceListeners, useEffect, useState } from '../core.js'
import { play, stopPlayer } from '../player.js'
import { MING_EMOTIONS } from '../../../lib/engine/ming-controls.js'

const emotionEn = ['Happy', 'Sad', 'Angry', 'Afraid', 'Disgusted', 'Surprised', 'Neutral']
const select = { ...S.input, width: 'auto', height: 29 }
export function EmotionPicker({ value, onChange, disabled }) {
  return h('label', { className: 've-row ve-tight' }, L('情绪', 'Emotion'),
    h('select', { value, disabled, style: select, onChange: e => onChange(e.target.value) },
      value === '?' ? h('option', { value: '?', disabled: true }, L('多种', 'Mixed')) : null,
      h('option', { value: '' }, L('自然', 'Natural')),
      MING_EMOTIONS.map((v, i) => h('option', { key: v, value: v }, L(v, emotionEn[i])))))
}

export function Delivery({ emotion, speed, onChange, disabled, stepped = true }) {
  return h('div', { className: 've-row', 'data-delivery': '', style: { flexWrap: 'wrap', margin: '8px 0' } },
    stepped ? h(EmotionPicker, { value: emotion, disabled, onChange: v => onChange({ emotion: v }) }) : null,
    h('label', { className: 've-row ve-tight' }, L('语速', 'Speed'),
      h('select', { value: speed, disabled, style: select, onChange: e => onChange({ speed: Number(e.target.value) }) },
        (stepped ? [0.8, 1, 1.2] : [0.8, 0.9, 1, 1.1, 1.2, 1.5]).map((v, i) => h('option', { key: v, value: v },
          stepped ? [L('慢速', 'Slow'), L('正常', 'Normal'), L('快速', 'Fast')][i] : v + '×')))))
}

const examples = () => [
  [L('纪录片旁白', 'Narration'), L('一位中年男性，声音低沉温暖，语气沉稳，像在讲述一部自然纪录片。', 'A warm, low male voice, calm and measured, narrating a nature documentary.')],
  [L('分享好消息', 'Good news'), L('一位年轻女性，声音清亮，语气轻快，像在跟好朋友分享好消息。', 'A clear, bright female voice sharing exciting news with a friend.')],
]
export function DesignPage({ onUse, initial, choose }) {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [sample, setSample] = useState(null)
  const [name, setName] = useState('')
  const [draft, setDraft] = useState({ provider: initial, design: examples()[0][1], text: L('清晨，第一缕阳光照进山谷。远处的白鹭，正慢慢飞向湖面。', 'In the morning, light fills the valley. A flock of white birds flies gently towards the lake.'), emotion: '', speed: 1 })
  useEffect(() => {
    api('designInfo').then(setData).catch(e => setError(e.message))
  }, [])
  const provider = data?.providers.find(p => p.id === draft.provider) || data?.providers.find(p => p.on && p.ready) || data?.providers[0]
  const edit = patch => { setDraft({ ...draft, ...patch }); setSample(null); setError('') }
  const run = async (action, body) => {
    if (busy) return
    stopPlayer()
    setBusy(action)
    setError('')
    try {
      const r = await api(action, body, 240000)
      if (action === 'designPreview') setSample(r)
      else {
        setData({ ...data, designs: r.designs })
        if (r.code) { setName(''); setSample(null) }
        sourceListeners.forEach(fn => fn())
      }
    } catch (e) { setError(e.message) }
    finally { setBusy('') }
  }
  const button = (label, onClick, disabled, primary = false) => h('button', { type: 'button', style: primary ? S.primary : S.button, disabled: !!busy || disabled, onClick }, label)
  const field = (label, key, maxLength) => h('label', { style: { display: 'block', marginTop: 10 } }, label,
    h('textarea', { rows: 2, maxLength, disabled: !!busy, style: { ...S.input, height: 'auto', marginTop: 6, padding: 8, lineHeight: 1.6 }, value: draft[key], onChange: e => edit({ [key]: e.target.value }) }))
  return h('div', { 'data-voice-design': '' },
    h('div', { style: S.card },
      h('div', { className: 've-row' },
        h('strong', null, L('描述想要的声音', 'Describe a voice')),
        data?.providers.length ? h('select', { style: select, disabled: !!busy, value: provider?.id, 'aria-label': L('设计模型', 'Model'), onChange: e => edit({ provider: e.target.value, emotion: '', speed: 1 }) },
          data.providers.map(p => h('option', { key: p.id, value: p.id }, p.name))) : null),
      h('p', { style: S.muted }, L('在本机生成。保存后用这次样音作参考，换文稿时尽量保持音色。', 'Generated locally. The saved sample guides the voice on new scripts.')),
      provider?.on && provider.ready ? h('div', null,
        h('div', { className: 've-row' }, examples().map(([label, design]) => h('button', { type: 'button', key: label, disabled: !!busy, style: S.button, onClick: () => edit({ design }) }, label))),
        field(L('音色、语气和场景', 'Timbre, delivery and setting'), 'design', 240),
        field(L('试听稿，建议读 5 到 15 秒', 'Sample script, aim for 5 to 15 seconds'), 'text', 120),
        provider.id === 'ming' ? h(Delivery, { ...draft, disabled: !!busy, onChange: edit }) : null,
        button(busy === 'designPreview' ? L('正在合成…', 'Generating…') : sample ? L('再生成一版', 'Try again') : L('生成试听', 'Generate sample'),
          () => run('designPreview', { ...draft, provider: provider.id }), !draft.design.trim() || !draft.text.trim(), !sample),
        sample ? h('div', { style: { marginTop: 10 } },
          h('audio', { key: sample.token || sample.durationMs, src: 'data:audio/wav;base64,' + sample.audio, controls: true, autoPlay: true, style: { width: '100%' } }),
          sample.problem ? h('div', { style: S.muted }, sample.problem) : h('div', { className: 've-row' },
            h('input', { value: name, maxLength: 20, placeholder: L('给声音起个名字', 'Voice name'), style: { ...S.input, flex: 1 }, onChange: e => setName(e.target.value) }),
            button(L('保存这版声音', 'Save voice'), () => run('designSave', { name, token: sample.token }), !name.trim(), true))) : null)
        : provider ? button(L('安装或启用所选模型', 'Install or enable model'), () => choose('design', provider.id)) : null,
      error ? h('p', { role: 'alert', style: { color: T.danger } }, error) : null),
    data?.designs.map(d => h('div', { key: d.id, style: S.card },
      h('div', { className: 've-row' }, h('strong', { className: 've-grow' }, d.name), data.providers.find(p => p.id === d.provider)?.name,
        button(L('样音', 'Sample'), () => play(d.id, { designRef: d.id }).catch(e => setError(e.message))),
        button(L('用于创作', 'Use voice'), () => onUse(d.provider + ':' + d.id), !data.providers.some(p => p.id === d.provider && p.on && p.ready)),
        button(L('删除', 'Delete'), () => { if (window.confirm(L('删除「' + d.name + '」？用这个声音的作品将无法重新合成。', 'Delete this voice? Existing projects using it cannot be regenerated.'))) run('designDelete', { id: d.id }) })),
      h('div', { style: S.muted }, d.design))))
}
