// DSH 的对话和工作台页签互斥。用宿主的外框插槽把工作台放在页签旁边，
// 保留原生消息、工具卡、审批和输入框。切页签时同一个舞台和撤销栈继续工作。
import { L, React, h, useRef, useState } from '../core.js'
import { composerFor } from '../chat.js'
import { sessionState } from './composition.js'
import { openChatTab, openStudioTab } from './open.js'
import { button } from './ui.js'

export const FrameContext = React.createContext(null)
export const StageFocus = React.createContext(null)

function Divider({ frame, stacked }) {
  const [ratio, setRatio] = useState(66)
  function resize(value) {
    const percent = Math.min(76, Math.max(40, Math.round(value)))
    frame.current.style.setProperty('--ve-ratio', percent + '%')
    setRatio(percent)
  }
  return h('div', {
    className: 've-divider', role: 'separator', tabIndex: 0,
    'aria-label': L('调整舞台和对话大小', 'Resize stage and chat'),
    'aria-orientation': stacked ? 'horizontal' : 'vertical',
    'aria-valuemin': 40, 'aria-valuemax': 76, 'aria-valuenow': ratio,
    onPointerDown: e => { if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId) },
    onPointerMove: e => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
      const box = frame.current.getBoundingClientRect()
      resize(100 * (stacked ? (e.clientY - box.top) / box.height : (e.clientX - box.left) / box.width))
    },
    onDoubleClick: () => resize(66),
    onKeyDown: e => {
      const step = { ArrowLeft: -3, ArrowUp: -3, ArrowRight: 3, ArrowDown: 3, Home: -100, End: 100 }[e.key]
      if (!step) return
      e.preventDefault()
      resize(ratio + step)
    },
  })
}

export function ViewSwitch({ mode, setMode }) {
  return h('div', { className: 've-switch', role: 'group', 'aria-label': L('舞台与对话', 'Stage and chat') },
    ...[['stage', L('只看舞台', 'Stage')], ['split', L('同屏', 'Split')], ['chat', L('只看对话', 'Chat')]].map(([key, label]) =>
      button(() => setMode(key), label, 've-lite', { key, 'data-stage-mode': key, 'aria-pressed': key === mode })))
}

export function StudioFrame({ children, StudioSession }) {
  const root = useRef(null)
  const native = useRef(null)
  const [focus, setFocus] = useState(null)
  const [owner, setOwner] = useState(null)
  const [collapsed, setCollapsed] = useState(false)
  const [stacked, setStacked] = useState(false)
  const [nav, setNav] = useState('')
  const [view, setView] = useState('')
  const id = owner?.sessionId
  React.useLayoutEffect(() => {
    if (!id) return
    setCollapsed(false)
    return sessionState(id).observe(state => setNav(state.nav))
  }, [id])

  React.useLayoutEffect(() => {
    if (!id) return
    const content = root.current.closest('[data-conversation-content]')
    // 只跟随本次出现的对话。其他会话、画廊和轨迹不应占用舞台或播放声音。
    const check = (mutations) => {
      // 正文、工具卡和草稿可能逐字变化，跳过页签内部的更新。
      if (mutations?.every(m => m.type === 'childList' &&
        m.target.closest?.('[data-chat-flow],[data-composer-seat]'))) return
      if (content?.hasAttribute('data-conversation-session') && content.dataset.conversationSession !== id) return setOwner(null)
      const area = native.current
      const current = area.querySelector('[data-ve-seat]') ? 'studio' : area.querySelector('[data-chat-flow]') ? 'chat' : ''
      setView(current)
      if (current !== 'chat') setCollapsed(false)
    }
    check()
    const observer = new MutationObserver(check)
    observer.observe(native.current, { childList: true, subtree: true })
    if (content) observer.observe(content, { attributes: true, attributeFilter: ['data-conversation-session'] })
    const resize = new ResizeObserver(([entry]) => setStacked(entry.contentRect.width < 895))
    resize.observe(root.current)
    return () => { observer.disconnect(); resize.disconnect() }
  }, [id])

  const stage = nav === 'stage'
  const visible = owner && (view === 'studio' || (stage && view === 'chat'))
  const mode = !visible ? '' : !stage ? 'work' : view === 'studio' ? 'stage' : collapsed ? 'chat' : 'split'
  const setMode = next => {
    setCollapsed(next === 'chat')
    if (next === 'stage') {
      if (view !== 'studio') openStudioTab(root.current)
    } else if (view !== 'chat') openChatTab(root.current)
  }
  const chat = () => {
    setMode('split')
    requestAnimationFrame(() => composerFor(id)?.focus?.())
  }
  const panel = { root, mode, setMode, chat, setFocus }
  return h(FrameContext.Provider, { value: setOwner },
    h('div', { ref: root, 'data-ve-frame': mode, 'data-ve-stacked': stacked || undefined, style: mode ? undefined : { display: 'contents' } },
      visible ? h(StudioSession, { ...owner, key: id, panel }) : null,
      visible ? h(Divider, { frame: root, stacked }) : null,
      h('div', { ref: native, 'data-ve-native': '', style: mode ? undefined : { display: 'contents' } },
        h(StageFocus.Provider, { value: stage && visible ? focus : null }, children))))
}
