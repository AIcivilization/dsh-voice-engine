// 选声音：先选哪一家（免费、收费分组），再选音色；可以先试听
import { GROUPS, L, S, T, TRY_TEXT, api, h, pname, sourceListeners, useEffect, useState } from '../core.js'
import { confirmUsage } from '../confirm.js'
import { voiceInfo } from './composition.js'
import { play, player, usePlayer } from '../player.js'

/**
 * 音色表缓存一会儿就够；克隆了新声音、改了来源勾选（sourceListeners）就作废重读。
 * 以前读一次用到底：克隆的新声音要重启 DSH 才出现在菜单里
 */
let cache = null
let cachedAt = 0
const FRESH_MS = 15000
export async function loadVoices(force = false) {
  if (!cache || force || Date.now() - cachedAt > FRESH_MS) {
    cachedAt = Date.now()
    cache = api('studioVoices', {}, 30000).catch((error) => { cache = null; throw error })
  }
  return cache
}
sourceListeners.add(() => { cache = null })

export function useVoices() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let seq = 0
    const refresh = () => {
      const id = ++seq
      loadVoices().then((d) => {
        if (seq === id) { setData(d); setError('') }
      }).catch((e) => {
        if (seq === id) { setData(null); setError(e.message) }
      })
    }
    refresh()
    sourceListeners.add(refresh)
    return () => { seq++; sourceListeners.delete(refresh) }
  }, [])
  return { data, error }
}

// 试听用这种语言说一句；中文用界面的试听句
const TRY_BY_LANG = {
  en: 'Hello, this is my voice.', yue: '你好，呢個係我嘅聲音。', ja: 'こんにちは、これは私の声です。', ko: '안녕하세요, 제 목소리입니다.',
  fr: 'Bonjour, voici ma voix.', de: 'Hallo, das ist meine Stimme.', es: 'Hola, esta es mi voz.', ru: 'Здравствуйте, это мой голос.',
  pt: 'Olá, esta é a minha voz.', it: 'Ciao, questa è la mia voce.', vi: 'Xin chào, đây là giọng nói của tôi.', th: 'สวัสดี นี่คือเสียงของฉัน',
  id: 'Halo, ini suara saya.', ar: 'مرحبا، هذا صوتي.', hi: 'नमस्ते, यह मेरी आवाज़ है।', tr: 'Merhaba, bu benim sesim.',
}
const tryTextFor = (lang) => TRY_BY_LANG[lang] ?? TRY_TEXT()

const genderOf = (g) => (g === 'male' ? L('男', 'M') : g === 'female' ? L('女', 'F') : g === 'child' ? L('童', 'Kid') : '')

/**
 * value 是音色编号；onChange(code, voice, provider)。给了 emptyLabel 就多一项「不指定」（值是空），也不自动填默认音色。
 * 给了 lang 就只列说这种语言的声音（翻译配音用），没有这种语言的来源不列
 */
export function VoicePicker({ value, onChange, compact, emptyLabel, lang, trialText, hidePreview }) {
  usePlayer()
  const { data: raw, error: loadError } = useVoices()
  const data = raw && lang ? { ...raw, providers: raw.providers.map((p) => ({ ...p, voices: p.voices.filter((v) => v.lang === lang || v.languages?.includes(lang)) })).filter((p) => p.voices.length) } : raw
  const [error, setError] = useState('')
  const [providerId, setProviderId] = useState('')
  useEffect(() => {
    if (!value && !emptyLabel && voiceInfo(data, '').ready) onChange?.(data.default.code)
  }, [raw])
  if (loadError) return h('div', { style: { ...S.muted, color: T.danger } }, loadError)
  if (!data) return h('div', { style: S.muted }, L('读取声音…', 'Loading voices…'))
  if (lang && !data.providers.length) return h('div', { style: { ...S.muted, color: T.danger } }, L('勾选的声音来源里没有说这种语言的声音：到「声音来源」勾选 Edge（免费，有十几种外语）', 'No ticked source speaks this language: tick Edge under Sources'))
  const owner = data.providers.find((p) => p.voices.some((v) => v.code === value))
  const current = owner?.id || data.providers.find((p) => p.id === providerId)?.id || data.providers.find((p) => p.ready && p.voices.length)?.id || data.providers[0]?.id
  const provider = data.providers.find((p) => p.id === current)
  const voice = provider?.voices.find((v) => v.code === value)
  const select = { ...S.input, width: 'auto', minWidth: 0, flex: compact ? '1 1 120px' : '0 1 auto' }
  const sample = !trialText && provider?.id === 'xfyun' && voice?.hasSample
  const canPlay = sample || voiceInfo(data, value).ready
  const tryKey = `try:${value}:${trialText ?? ''}`
  const tryIt = () => {
    if (!voice || !canPlay) return
    setError('')
    const text = trialText || tryTextFor(lang || voice.lang)
    if (!sample && player.key !== tryKey && voiceInfo(data, value).paid && !confirmUsage(voice.name, [...text].length, true)) return
    play(tryKey, sample ? { code: voice.code } : { code: voice.code, text }).catch((e) => setError(e.message))
  }
  return h('div', { 'data-studio-picker': '', style: { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' } },
    h('select', { 'aria-label': L('来源', 'Source'), value: current, onChange: (e) => { setProviderId(e.target.value); const p = data.providers.find((x) => x.id === e.target.value); if (p?.voices[0]) onChange?.(p.voices[0].code, p.voices[0], p) }, style: select },
      GROUPS.map((g) => {
        const list = data.providers.filter(g.test)
        return list.length ? h('optgroup', { key: g.id, label: g.title() }, list.map((p) => h('option', { key: p.id, value: p.id, disabled: !p.voices.length }, `${pname(p)}${p.ready ? '' : L('（现在用不了）', ' (unavailable)')}`))) : null
      })),
    h('select', { 'aria-label': L('音色', 'Voice'), value: voice ? value : '', onChange: (e) => { const v = provider.voices.find((x) => x.code === e.target.value); onChange?.(e.target.value, v, v ? provider : null) }, style: { ...select, flex: '1 1 160px' } },
      emptyLabel ? h('option', { value: '' }, emptyLabel) : voice ? null : h('option', { value: '' }, L('选一个音色', 'Choose a voice')),
      (provider?.voices ?? []).map((v) => h('option', { key: v.code, value: v.code }, [v.name, genderOf(v.gender), v.style, v.paid ? L('收费', 'Paid') : ''].filter(Boolean).join(' · ')))),
    hidePreview ? null : h('button', { type: 'button', onClick: tryIt, disabled: !voice || !canPlay, style: { ...S.button, height: 30 } }, player.key === tryKey ? (player.loading ? '…' : L('停止', 'Stop')) : L('试听', 'Listen')),
    error ? h('div', { role: 'alert', style: { ...S.muted, color: T.danger } }, error) : null,
    voice && provider?.ready && voice.status === 'denied' ? h('span', { style: { ...S.muted, color: T.danger } }, L('音色未授权，请重新选择。', 'This voice is not licensed. Choose another.')) : null,
    provider && !provider.ready ? h('div', { style: { fontSize: 11.5, color: T.danger, flexBasis: '100%' } }, provider.reason) : null)
}

/** 这个音色属于收费的来源吗 */
export async function isPaidVoice(code) {
  const data = await loadVoices()
  return voiceInfo(data, code).paid
}
