// 输入框正上方的一条：AI 在声音工作台里干什么、交了什么。切到哪个页签都看得到。
// 进度来自 AI 调 voice_studio 时服务端记下的（lib/activity.js），不读聊天记录。
import { StageFocus } from './stage-frame.js'
import { composerFor, draftOf } from '../chat.js'
import { L, React, T, api, h, useEffect, useState } from '../core.js'
import { noteSession, openChatTab, openStudioTab, openWorkInStudio } from './open.js'

const FAST_MS = 1200 // AI 正在干活时
const SLOW_MS = 3000

const dot = (color, pulse) => h('span', { style: { width: 7, height: 7, borderRadius: 4, background: color, flexShrink: 0, ...(pulse ? { animation: 'dshVoicePulse 1.1s ease-in-out infinite' } : {}) } })
const link = (label, onClick, attrs = {}) => h('button', { type: 'button', onClick, ...attrs, style: { border: 'none', background: 'transparent', color: T.accent, fontSize: 12, padding: '0 2px', cursor: 'pointer', flexShrink: 0 } }, label)

function StageStrip({ focus }) {
  const { selected, cursor, preview, sessionId } = focus
  const index = cursor.handle
  const cue = typeof index === 'number' ? L('途经点 ' + index, 'Point ' + index)
    : index === 'from' ? L('起点', 'Start') : index === 'to' ? L('终点', 'End') : ''
  const single = typeof index === 'number'
    ? L(`只把第 ${index} 个途经点往后移半米，其他点和时间不变，试听这一段。`, `Move waypoint ${index} back half a meter, keep all other points and times, then preview.`)
    : selected?.stops?.length >= 2
      ? L('让选中声音的第 2 个途经点移到我正后方两米，其他点不变。', 'Move waypoint 2 of the selected sound two meters behind me. Keep the rest.')
      : L('选中的声音降低 2 dB，其他不变。', 'Lower the selected sound by 2 dB. Keep the rest.')
  const all = L('全场左右镜像，保留各轨高度、时间和音量。', 'Mirror the stage left to right, preserving height, timing and volume.')
  const example = (title, prompt) => link(title, () => {
    const input = composerFor(sessionId)
    if (!input) return
    if (!draftOf(input)) input.setDraft(prompt)
    input.focus?.()
  }, { title: prompt })
  return h('div', { 'data-stage-strip': '', style: { display: 'flex', alignItems: 'center', gap: 9, margin: '5px 4px', fontSize: 12, color: T.secondary } },
    h('strong', { style: { flex: 1, whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden', fontWeight: 550 } },
      [selected?.name || L('声音舞台', 'Sound Stage'), cue, cursor.time.toFixed(2) + 's'].filter(Boolean).join(' · ')),
    selected ? link(cursor.playing ? L('暂停', 'Pause') : L('试听此处', 'Preview'), preview, { 'data-preview': '' }) : null,
    selected ? example(L('单轨示例', 'Track prompt'), single) : null,
    example(L('全场示例', 'Scene prompt'), selected ? all : L('用内置素材安排雨夜重逢，脚步从身后走到左前方。', 'Use the built-in rain and footsteps. Walk from behind me to the front left.')))
}

export function StudioStrip(props) {
  const sessionId = String(props?.sessionId ?? props?.session?.sessionId ?? '')
  const [state, setState] = useState({ focus: null, activity: null })
  const [hidden, setHidden] = useState('') // 用户关掉的那条进度

  useEffect(() => noteSession(sessionId), [sessionId])
  useEffect(() => {
    if (!sessionId) return undefined
    let alive = true
    let timer = null
    const poll = async () => {
      if (!alive) return
      let next = null
      if (!document.hidden) {
        next = await api('studioActivity', { sessionId }, 8000).catch(() => null)
        // /voice-studio 发来的：等页签出来就切过去
        if (alive && next?.open) {
          for (let i = 0; i < 40 && alive && !openStudioTab(); i += 1) await new Promise((r) => setTimeout(r, 150))
        }
        if (alive && next) setState((old) => (old.activity?.id === next.activity?.id && JSON.stringify(old.focus) === JSON.stringify(next.focus) ? old : next))
      }
      if (alive) timer = setTimeout(poll, next?.activity?.state === 'working' ? FAST_MS : SLOW_MS)
    }
    poll()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [sessionId])

  const stage = React.useContext(StageFocus)
  if (stage?.sessionId === sessionId) return h(StageStrip, { focus: stage })
  const { focus, activity } = state
  const act = activity && activity.state !== 'idle' && activity.id !== hidden ? activity : null
  if (!act && !focus) return null

  const close = () => {
    setHidden(act.id)
    api('studioActivityClear', { sessionId }).catch(() => {})
  }
  const where = focus
    ? h('span', { 'data-strip-focus': '', style: { color: T.secondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 } },
      L(`🎙 工作台：《${focus.title}》${focus.selected.length ? ` · 已选 ${focus.selected.length} 句` : ''}`, `🎙 Studio: "${focus.title}"${focus.selected.length ? ` · ${focus.selected.length} selected` : ''}`))
    : null
  const color = !act ? T.tertiary : act.state === 'working' ? T.accent : act.state === 'proposed' ? '#d9822b' : act.state === 'error' ? T.danger : '#2ea043'
  const label = act ? L(act.state === 'working' ? `AI ${act.text}…` : act.state === 'proposed' ? `AI ${act.text}` : act.state === 'error' ? `AI 出错了：${act.text}` : `AI ${act.text}`, act.text) : null

  return h('div', { 'data-studio-strip': act?.state ?? 'focus', style: { width: '100%', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 8, padding: '5px 10px', margin: '4px 0', borderRadius: 9, fontSize: 12, lineHeight: 1.5, background: T.layer, border: `0.5px solid ${act?.state === 'proposed' ? 'rgba(217,130,43,0.55)' : T.border}`, color: T.text, order: 0 } },
    h('style', null, '@keyframes dshVoicePulse{0%,100%{opacity:1}50%{opacity:.25}}'),
    act ? dot(color, act.state === 'working') : null,
    act ? h('span', { 'data-strip-text': '', style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flexShrink: 1 } }, label) : where,
    h('div', { style: { flex: 1 } }),
    act && act.work && (act.state === 'proposed' || act.state === 'done')
      ? link(act.state === 'proposed' ? L('去看改动单', 'Open sheet') : L('去看', 'Open'), () => openWorkInStudio(act.work, act.proposal ?? null), { 'data-strip-open': '' })
      : null,
    act ? link(L('AI 原话', 'AI reply'), () => openChatTab(), { 'data-strip-chat': '', title: L('切到对话页签看 AI 说了什么', 'Switch to the Chat tab') }) : null,
    act && act.state !== 'working' ? h('button', { type: 'button', 'aria-label': L('关闭', 'Close'), onClick: close, style: { border: 'none', background: 'transparent', color: T.tertiary, cursor: 'pointer', fontSize: 13, padding: '0 2px' } }, '×') : null)
}
