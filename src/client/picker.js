// 输入框上方：AI 请用户选音色时出现
import { SEND_ERROR, openLibrary, pickText, sendToChat } from './chat.js'
import { L, S, T, api, h, useEffect, useState } from './core.js'
import { stopPlayer } from './player.js'
import { CompareList } from './voice-row.js'

// —— 输入框下方：模型请用户选音色时才出现 ——
export function PickerDock(props) {
  const sessionId = props?.sessionId ? String(props.sessionId) : ''
  const [pending, setPending] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!sessionId) return undefined
    let alive = true
    const poll = () => {
      if (document.hidden) return
      api('picker', { sessionId }, 8000).then((r) => {
        if (!alive) return
        setPending((old) => (old?.id === r.pending?.id ? old : r.pending))
        if (r.openLibrary) openLibrary(r.openLibrary)
      }).catch(() => {})
    }
    poll()
    const timer = setInterval(poll, 2500)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [sessionId])
  if (!pending) return null
  const close = () => {
    stopPlayer()
    setPending(null)
    setError('')
    api('pickerClear', { sessionId }).catch(() => {})
  }
  const onPick = async (voice) => {
    const outcome = await sendToChat(sessionId, pickText(voice))
    if (outcome === 'sent') return close()
    return setError((SEND_ERROR[outcome] ?? SEND_ERROR.none)())
  }
  return h('div', { 'data-voice-picker': '', style: { width: '100%', boxSizing: 'border-box', border: `0.5px solid ${T.border}`, borderRadius: 10, padding: '10px 12px', margin: '6px 0', background: T.layer, order: 1 } },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 } },
      h('div', { style: { flex: 1, fontSize: 13, fontWeight: 600, color: T.text } }, pending.question || L('选一个音色，可以先听听', 'Choose a voice. You can listen first')),
      h('button', { type: 'button', onClick: close, style: { ...S.button, height: 24 } }, L('关闭', 'Close'))),
    h(CompareList, { key: pending.id, voices: pending.voices, initialText: pending.sampleText, onPick, pickLabel: L('选这个', 'Choose') }),
    error ? h('div', { style: { fontSize: 12, color: T.danger, marginTop: 6 } }, error) : null)
}
