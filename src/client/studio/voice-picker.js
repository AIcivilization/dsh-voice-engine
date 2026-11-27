// 选声音：先选哪一家（免费、收费分组），再选音色；可以先试听
import { GROUPS, L, S, T, TRY_TEXT, api, h, pname, useEffect, useState } from '../core.js'
import { play, player, usePlayer } from '../player.js'

/** 读一次就够：音色表不常变；来源勾选变了由调用方 reload */
let cache = null
export async function loadVoices(force = false) {
  if (!cache || force) cache = api('studioVoices', {}, 30000).catch((error) => { cache = null; throw error })
  return cache
}

const genderOf = (g) => (g === 'male' ? L('男', 'M') : g === 'female' ? L('女', 'F') : g === 'child' ? L('童', 'Kid') : '')

/** value 是音色编号；onChange(code, voice, provider)。给了 emptyLabel 就多一项「不指定」（值是空），也不自动填默认音色 */
export function VoicePicker({ value, onChange, compact, emptyLabel }) {
  usePlayer()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [providerId, setProviderId] = useState('')
  useEffect(() => {
    loadVoices().then((d) => {
      setData(d)
      // 没选过就用默认音色
      if (!value && !emptyLabel && d.default?.code) onChange?.(d.default.code)
    }).catch((e) => setError(e.message))
  }, [])
  if (error) return h('div', { style: { ...S.muted, color: T.danger } }, error)
  if (!data) return h('div', { style: S.muted }, L('读取声音…', 'Loading voices…'))
  const owner = data.providers.find((p) => p.voices.some((v) => v.code === value))
  const current = providerId || owner?.id || data.providers[0]?.id
  const provider = data.providers.find((p) => p.id === current)
  const voice = provider?.voices.find((v) => v.code === value)
  const select = { ...S.input, width: 'auto', minWidth: 0, flex: compact ? '1 1 120px' : '0 1 auto' }
  const tryKey = `try:${value}`
  const tryIt = () => {
    if (!voice) return
    // 讯飞有免费样音的放样音；别家合成一句试听用的话
    play(tryKey, provider.id === 'xfyun' && voice.hasSample !== false ? { code: voice.code } : { code: voice.code, text: TRY_TEXT() }).catch(() => {})
  }
  return h('div', { 'data-studio-picker': '', style: { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' } },
    h('select', { 'aria-label': L('来源', 'Source'), value: current, onChange: (e) => { setProviderId(e.target.value); const p = data.providers.find((x) => x.id === e.target.value); if (p?.voices[0]) onChange?.(p.voices[0].code, p.voices[0], p) }, style: select },
      GROUPS.map((g) => {
        const list = data.providers.filter(g.test)
        return list.length ? h('optgroup', { key: g.id, label: g.title() }, list.map((p) => h('option', { key: p.id, value: p.id }, `${pname(p)}${p.ready ? '' : L('（现在用不了）', ' (unavailable)')}`))) : null
      })),
    h('select', { 'aria-label': L('音色', 'Voice'), value: voice ? value : '', onChange: (e) => { const v = provider.voices.find((x) => x.code === e.target.value); onChange?.(e.target.value, v, v ? provider : null) }, style: { ...select, flex: '1 1 160px' } },
      emptyLabel ? h('option', { value: '' }, emptyLabel) : voice ? null : h('option', { value: '' }, L('选一个音色', 'Choose a voice')),
      (provider?.voices ?? []).map((v) => h('option', { key: v.code, value: v.code }, [v.name, genderOf(v.gender), v.style].filter(Boolean).join(' · ')))),
    h('button', { type: 'button', onClick: tryIt, disabled: !voice, style: { ...S.button, height: 30 } }, player.key === tryKey ? (player.loading ? '…' : L('停止', 'Stop')) : L('试听', 'Listen')),
    provider && !provider.ready ? h('div', { style: { fontSize: 11.5, color: T.danger, flexBasis: '100%' } }, provider.reason) : null)
}

/** 这个音色属于收费的来源吗 */
export async function isPaidVoice(code) {
  const data = await loadVoices()
  return data.providers.find((p) => p.voices.some((v) => v.code === code))?.cost === 'paid'
}
