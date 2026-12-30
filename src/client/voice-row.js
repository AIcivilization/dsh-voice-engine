// 一行音色、几个音色对比
import { confirmUsage } from './confirm.js'
import { L, S, STATUS, T, TRY_TEXT, api, h, useCallback, useEffect, useRef, useState, voiceMeta } from './core.js'
import { play, player, stopPlayer, untilStopped, usePlayer } from './player.js'

/** 听之前就说清楚花不花钱 */
export function costLabel({ voice, text, cost, heard }) {
  if (voice.free) return { text: heard ? L('听过，不扣钱', 'Free, cached') : voice.kind === 'local' ? L('免费 · 本机合成', 'Free · on this computer') : L('免费 · 联网合成', 'Free · online'), color: T.ok }
  if (!text && voice.hasSample) return { text: L('免费样音', 'Free sample'), color: T.ok }
  if (cost?.cached) return { text: L('听过，不扣字', 'Cached, free'), color: T.ok }
  if (cost?.chars) return { text: L(`试听约扣 ${cost.chars} 字`, `About ${cost.chars} characters`), color: T.secondary }
  return { text: L('试听要合成，会扣字', 'Trial uses characters'), color: T.secondary }
}

/** 一行音色。text 是试听文字；没有文字时，有样音就放样音，没有就合成一句默认的 */
export function VoiceRow({ voice, text, cost, isDefault, onPick, pickLabel, compared, onCompare, onChanged, compact }) {
  const p = usePlayer()
  const [error, setError] = useState('')
  const [heard, setHeard] = useState(false)
  const [used, setUsed] = useState(null)
  const trial = text || (voice.hasSample ? '' : voice.trialText || TRY_TEXT())
  const key = `${voice.code}:${trial}`
  useEffect(() => {
    setHeard(false)
    setUsed(null)
  }, [trial])
  const onPlay = () => {
    if (p.key !== key && trial && !voice.free && !confirmUsage(voice.name, [...trial].length, true)) return
    setError('')
    play(key, trial ? { code: voice.code, text: trial } : { code: voice.code })
      .then((r) => {
        if (!r) return
        setUsed(r)
        if (trial) setHeard(true)
      })
      .catch((e) => {
        setError(e.message)
        onChanged?.()
      })
  }
  const playing = p.key === key
  const status = (STATUS[voice.status] ?? STATUS.unknown)()
  const price = costLabel({ voice, text: trial, cost: cost ?? voice.trial, heard })
  return h('div', { 'data-voice-voice': voice.code, style: { padding: '8px 0', borderBottom: `0.5px solid ${T.border}` } },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
      h('button', { type: 'button', onClick: onPlay, disabled: voice.status === 'unavailable', 'aria-label': playing ? L('停止', 'Stop') : L('试听', 'Listen'), title: voice.status === 'unavailable' ? L('这个引擎现在用不了，看上面的说明', 'This engine is unavailable; see the note above') : price.text, style: { ...S.button, width: 30, padding: 0, flex: '0 0 auto', ...(voice.status === 'unavailable' ? { opacity: 0.4, cursor: 'default' } : {}) } }, playing ? (p.loading ? '…' : '■') : '▶'),
      h('div', { style: { flex: 1, minWidth: 0 } },
        h('div', { style: { fontSize: 13, fontWeight: 500, color: T.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
          voice.name,
          isDefault ? h('span', { style: { marginLeft: 6, fontSize: 11, fontWeight: 400, color: T.accent } }, L('默认', 'Default')) : null,
          h('span', { style: { marginLeft: 6, fontSize: 11, fontWeight: 400, color: status.color } }, status.label)),
        compact ? null : h('div', { style: { fontSize: 11.5, color: T.secondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, voiceMeta(voice) || voice.code),
        h('div', { style: { fontSize: 11, color: price.color } },
          used ? [used.durationMs ? L(`${(used.durationMs / 1000).toFixed(1)} 秒 · `, `${(used.durationMs / 1000).toFixed(1)}s · `) : '', used.charged ? L(`刚扣 ${used.charged} 字`, `Used ${used.charged} characters`) : L('未扣字', 'Free')].join('') : price.text)),
      onCompare ? h('button', { type: 'button', onClick: () => onCompare(voice), 'aria-pressed': Boolean(compared), style: { ...S.button, flex: '0 0 auto', padding: '0 8px', ...(compared ? { borderColor: T.accent, color: T.accent } : {}) } }, compared ? L('已加入', 'Added') : L('对比', 'Compare')) : null,
      onPick ? h('button', { type: 'button', onClick: () => onPick(voice), style: { ...S.button, flex: '0 0 auto', padding: '0 8px' } }, pickLabel ?? L('选用', 'Use')) : null),
    error ? h('div', { style: { fontSize: 12, color: T.danger, marginTop: 4, lineHeight: 1.5 } }, error) : null)
}

/** 同一句话听几个音色。文字可改，花多少字先算好写在按钮上，点了才花 */
export function CompareList({ voices, initialText, isDefault, onPick, pickLabel, onRemove, onChanged }) {
  usePlayer()
  const [text, setText] = useState(initialText ?? '')
  const [plan, setPlan] = useState(null)
  const [error, setError] = useState('')
  const [running, setRunning] = useState(false)
  const cancel = useRef(false)
  const inFlight = useRef('')
  const request = useRef(0)
  const clean = text.trim()
  const codes = voices.map((v) => v.code).join()
  const refresh = useCallback(() => {
    const id = ++request.current
    if (!clean) {
      setPlan(null)
      setError('')
      return undefined
    }
    return api('trialPlan', { codes: voices.map((v) => v.code), text: clean }).then((r) => {
      if (request.current !== id) return
      setPlan({ ...r, text: clean, codes })
      setError('')
    }).catch((e) => { if (request.current === id) setError(e.message) })
  }, [clean, codes])
  useEffect(() => {
    const timer = setTimeout(refresh, 300)
    return () => {
      clearTimeout(timer)
      request.current++
      cancel.current = true
      if (inFlight.current && player.key === inFlight.current) stopPlayer()
    }
  }, [refresh])
  const current = plan?.text === clean && plan?.codes === codes ? plan : null
  const costOf = (code) => current?.voices?.find((v) => v.code === code)
  const needText = !clean && voices.some((v) => !v.hasSample)
  const playable = voices.filter((v) => clean || v.hasSample)
  const playAll = async () => {
    const paid = playable.filter((v) => !v.free && clean)
    if (paid.length && !confirmUsage(paid.map((v) => v.name).join(', '), [...clean].length * paid.length, true)) return
    setError('')
    setRunning(true)
    cancel.current = false
    try {
      for (const voice of playable) {
        if (cancel.current) break
        inFlight.current = `${voice.code}:${clean}`
        const r = await play(inFlight.current, clean ? { code: voice.code, text: clean } : { code: voice.code })
        if (!r || player.key !== inFlight.current) break
        const audio = player.audio
        await untilStopped()
        // 只有自然播放完成才轮到下一条。用户点停、改稿或离开时不再发起下一次试听。
        if (!audio?.ended) break
      }
    } catch (e) {
      setError(`${e.message}`)
      onChanged?.()
    } finally {
      inFlight.current = ''
      setRunning(false)
      if (!cancel.current) refresh()
    }
  }
  const stopAll = () => {
    cancel.current = true
    stopPlayer()
  }
  const charge = current?.charge ?? 0
  return h('div', { 'data-voice-compare': '' },
    h('textarea', { value: text, rows: 2, onChange: (e) => setText(e.target.value), placeholder: L('写一句你的文案，用它来对比。不写就放免费样音', 'Type a line to compare with. Leave empty to play free samples'), style: { ...S.input, height: 'auto', padding: '6px 8px', resize: 'vertical', lineHeight: 1.5 } }),
    voices.map((voice) => h('div', { key: voice.code, style: { display: 'flex', alignItems: 'center', gap: 6 } },
      h('div', { style: { flex: 1, minWidth: 0 } }, h(VoiceRow, { voice, text: clean, cost: costOf(voice.code), isDefault: isDefault?.(voice), onPick, pickLabel, onChanged, compact: Boolean(onRemove) })),
      onRemove ? h('button', { type: 'button', 'aria-label': L('移出对比', 'Remove'), onClick: () => onRemove(voice), style: { ...S.button, flex: '0 0 auto', width: 26, padding: 0 } }, '×') : null)),
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' } },
      running
        ? h('button', { type: 'button', onClick: stopAll, style: S.button }, L('停止', 'Stop'))
        : h('button', { type: 'button', onClick: playAll, disabled: !playable.length || Boolean(error) || Boolean(clean && !current), style: { ...S.primary, ...(!playable.length || error ? { opacity: 0.45, cursor: 'default' } : {}) } },
            clean && !current ? L('估算用量…', 'Estimating…') : clean ? (charge ? L(`连续试听（约扣 ${charge} 字）`, `Play all (about ${charge} characters)`) : L('连续试听（不扣字）', 'Play all (free)')) : L('连续放样音（免费）', 'Play samples (free)')),
      needText ? h('span', { style: S.muted }, L('没有样音的音色要写一句才能听', 'Voices without a sample need text')) : null,
      null),
    error ? h('div', { style: { fontSize: 12, color: T.danger, marginTop: 6, lineHeight: 1.5 } }, error) : null)
}
