// 工作台只接管对话页签的内容区。DSH 的输入框、会话、候选条都由宿主保留。
import { VoiceLibrary } from '../library.js'
import { L, React, api, h, useEffect, useRef, useState } from '../core.js'
import { stopPlayer } from '../player.js'
import { DesignPage } from '../settings/design.js'
import { MyVoicesCard } from '../settings/clone.js'
import { SourcesPage } from '../settings/index.js'
import { OutletCard } from '../settings/outlet.js'
import { HomePage } from './home.js'
import { FrameContext, StudioFrame, ViewSwitch } from './stage-frame.js'
import { OPEN_EVENT, openStudioTab, takePendingOpen } from './open.js'
import { Recording } from './recording.js'
import { SoloPage } from './solo.js'
import { SoundStage } from './sound-stage.js'
import { TranscriptView } from './listen.js'
import { TranslatePage } from './translate.js'
import { WorkPage } from './work.js'
import { WorksList } from './works.js'
import { firstLine, inferFormat, sessionState } from './composition.js'
import { button, icon, orb, studioCss, tile } from './ui.js'
import { useVoices } from './voice-picker.js'

export const STUDIO_ID = 'dsh-voice-engine/studio'

const sections = () => [
  ['voices', L('默认声音', 'Default voice'), '', 'voice'],
  ['design', L('声音设计', 'Voice design'), L('用文字描述、试听并保存本机声音', 'Describe, audition and save local voices'), 'voice'],
  ['clone', L('克隆声音', 'Cloned voices'), L('录制和管理已授权的声音', 'Record and manage licensed voices'), 'mic'],
  ['sources', L('本机与在线服务', 'Local and online services'), L('声音来源、模型与账号', 'Sources, models and accounts'), 'gear'],
  ['apps', L('已接入的应用', 'Connected apps'), L('查看与管理授权', 'Review access'), 'apps'],
  ['files', L('文件与空间', 'Files and storage'), '', 'files'],
  ['developer', L('开发者接入', 'Developer access'), L('插件服务与接入说明', 'Services and integration guide'), 'developer'],
  ['outlet', L('对外接口', 'Local API'), L('本机 HTTP 服务与令牌', 'Local HTTP server and token'), 'audio'],
]

function Settings({ go }) {
  const [version, setVersion] = useState('')
  const { data } = useVoices()
  useEffect(() => { api('about').then((r) => setVersion(r.version)).catch(() => {}) }, [])
  return h('div', null,
    h('div', { className: 've-row' },
      h('strong', { className: 've-title' }, L('设置', 'Settings')),
      version ? h('span', { className: 've-dim ve-edge', 'data-studio-version': version }, L('声音引擎', 'Voice Engine'), ' v', version) : null),
    h('div', { className: 've-card ve-gap', style: { padding: '4px 12px' } },
      sections().filter(([id]) => id === 'design' ? data?.guide?.canDesign : id === 'clone' ? data?.guide?.canClone : true)
        .map(([id, title, label, glyph]) => h('div', { className: 've-entry', key: id },
        button(() => go(id), [
          id === 'voices' ? orb() : tile(glyph),
          h('span', { className: 've-grow' }, h('strong', null, title),
            h('span', { className: 've-dim' }, id === 'voices' ? data?.default?.name : label)),
          icon('arrow'),
        ], 've-item', { 'data-nav': id })))))
}

// DSH 有时直接更换会话属性，用 key 隔离上一会话的输入、选区和未完成的请求。
export function StudioView(props) {
  const sessionId = String(props.sessionId ?? props.session?.sessionId ?? '')
  const setOwner = React.useContext(FrameContext)
  React.useLayoutEffect(() => {
    if (setOwner && sessionId) setOwner({ ...props, sessionId })
  }, [setOwner, sessionId])
  return setOwner && sessionId ? h('div', { 'data-ve-seat': '', hidden: true })
    : h(StudioSession, { ...props, key: sessionId })
}

export function ConversationFrame(props) {
  return h(StudioFrame, { ...props, StudioSession })
}

// 在工作台根节点上切换，保留表单、录音和正在播放的舞台。部分宿主只允许铺满窗口。
function useStudioFullscreen(root) {
  const [mode, setMode] = useState('')
  useEffect(() => {
    const sync = () => setMode(current => current === 'window' ? current : root.current?.matches(':fullscreen') ? 'screen' : '')
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  useEffect(() => {
    if (mode !== 'window') return
    const element = root.current
    const escape = event => {
      if (event.key === 'Escape' && !event.defaultPrevented && !event.currentTarget.querySelector('dialog[open]')) setMode('')
    }
    // 舞台在独立文档里，键盘事件不会冒泡到工作台。
    let stageDocument
    const connectStage = () => {
      stageDocument?.removeEventListener('keydown', escape)
      stageDocument = element.querySelector('.ve-stage iframe')?.contentDocument
      stageDocument?.addEventListener('keydown', escape)
    }
    connectStage()
    element.addEventListener('load', connectStage, true)
    document.addEventListener('keydown', escape)
    return () => {
      element.removeEventListener('load', connectStage, true)
      document.removeEventListener('keydown', escape)
      stageDocument?.removeEventListener('keydown', escape)
    }
  }, [mode])

  async function toggle() {
    const element = root.current
    if (mode === 'window') return setMode('')
    if (document.fullscreenElement === element) return document.exitFullscreen()
    if (document.fullscreenEnabled) {
      try {
        await element.requestFullscreen()
        return
      } catch {
        if (!element.isConnected) return
      }
    }
    setMode('window')
  }
  return [mode, toggle]
}

function StudioSession(props) {
  const sessionId = String(props.sessionId ?? props.session?.sessionId ?? '')
  const [session] = useState(() => sessionState(sessionId))
  const [state, setState] = useState(session.read)
  const [restoring, setRestoring] = useState(() => sessionId && ['book', 'project'].includes(state.open?.kind))
  const root = useRef(null)
  const { panel } = props
  const [fullscreen, toggleFullscreen] = useStudioFullscreen(panel?.root || root)
  const { nav, mode, open, version } = state
  useEffect(() => session.observe(setState), [session])

  const go = (to, work = null) => {
    const old = session.read()
    const patch = {}
    if (['listen', 'record', 'text'].includes(to)) {
      if (to !== old.mode) Object.assign(patch, { error: '', notice: '' })
      patch.mode = to
      to = 'create'
    }
    if (to === 'detail') patch.origin = ['create', 'solo'].includes(old.nav) ? old.nav : 'works'
    patch.soloSetup = old.nav === 'solo' && to === 'sources'
    if (old.open && !work && sessionId) api('studioFocus', { sessionId }).catch(() => {})
    stopPlayer()
    setRestoring(false)
    session.update({ ...patch, nav: to, open: work, version: old.version + 1 })
    if (root.current) root.current.scrollTop = 0
    if (panel && to === 'stage') panel.setMode('split')
    if (panel && to !== 'stage' && old.nav === 'stage') openStudioTab(panel.root.current)
  }
  const onOpen = (work) => go('detail', work)
  useEffect(() => {
    let timer
    let active = true
    const take = () => {
      const req = takePendingOpen(sessionId)
      if (!req) return
      clearTimeout(timer)
      if (req.nav) return go(req.nav)
      if (!req.work) return
      const current = session.read().open
      if (current?.id !== req.work) onOpen({ id: req.work, kind: 'project' })
      if (req.proposal) {
        let tries = 0
        const find = () => {
          const el = root.current?.querySelector(`[data-proposal="${CSS.escape(req.proposal)}"]`)
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
          else if (++tries < 20) timer = setTimeout(find, 150)
        }
        timer = setTimeout(find, 100)
      }
    }
    const before = session.read()
    take()
    // 只在用户没有新操作时恢复服务端选区，避免迟到的响应抢走文稿或覆盖深链接。
    if (sessionId && before === session.read() && ((!before.version && !before.content && !before.file) || restoring)) {
      api('studioActivity', { sessionId }, 8000).then(({ focus }) => {
        if (!active || before !== session.read() || !focus?.work || (before.open && before.open.id !== focus.work)) return
        session.update({ nav: 'detail', open: { id: focus.work, kind: focus.kind, selected: focus.selected, chapter: focus.chapter } })
      }).catch(() => {}).finally(() => { if (active) setRestoring(false) })
    } else setRestoring(false)
    window.addEventListener(OPEN_EVENT, take)
    return () => { active = false; clearTimeout(timer); window.removeEventListener(OPEN_EVENT, take) }
  }, [])
  const section = sections().find(([id]) => nav === id)
  const current = section ? 'settings' : nav === 'detail' ? 'works' : ['translate', 'solo'].includes(nav) ? 'create' : nav
  const onBack = () => go(state.origin)
  const common = { ...props, sessionId, go, session, state, onOpen, onBack, version }
  const content = () => {
    if (open) {
      if (restoring) return h('div', { className: 've-dim' }, L('恢复选区…', 'Restoring selection…'))
      const detail = { ...props, sessionId, key: open.id, id: open.id, onBack, onOpen }
      return open.kind === 'transcript' ? h(TranscriptView, detail)
        : h(WorkPage, { ...detail, initialSelected: open.selected, initialChapter: open.chapter })
    }
    if (nav === 'works') return h(WorksList, { version, onOpen, go, session })
    if (nav === 'stage') return h(SoundStage, { session, sessionId, panel })
    if (nav === 'settings') return h(Settings, { go })
    if (nav === 'solo') return h(SoloPage, common)
    if (nav === 'translate') return h('div', null,
      button(() => go('create'), [icon('back'), L('创作', 'Create')], 've-lite'),
      h(TranslatePage, { ...props, onOpen, session, initialFile: mode === 'listen' ? state.file : '', initialText: mode === 'text' ? state.content : '' }))
    if (!section) return h(HomePage, common)
    const choose = (purpose, id) => {
      session.update({ modelChoice: { purpose, id } })
      go('sources')
    }
    const useVoice = (voice, patch = {}) => {
      session.update({ voice, error: '', unfinished: null, delivery: null, ...patch })
      go('text')
    }
    const useModel = (purpose, id, voice) => {
      if (state.soloSetup && purpose === 'clone') {
        session.update({ solo: { ...session.read().solo, engine: id } })
        return go('solo')
      }
      if (purpose === 'design' || purpose === 'clone') {
        session.update({ modelChoice: { purpose, id } })
        go(purpose)
      } else useVoice(voice, { purpose, modelChoice: { purpose, id } })
    }
    const initial = state.modelChoice?.purpose === nav ? state.modelChoice.id : ''
    const trial = firstLine(state.content, state.format || inferFormat(state.content, state.name, 0))
    return h('div', { style: { maxWidth: 760, margin: '0 auto' } },
      h('div', { className: 've-row', style: { marginBottom: 12 } },
        state.soloSetup ? button(() => go('solo'), [icon('back'), L('单人配音', 'Solo dubbing')], 've-lite')
          : button(() => go('settings'), [icon('back'), L('设置', 'Settings')], 've-lite'),
        h('strong', { className: 've-title' }, section[1])),
      nav === 'voices' ? h(VoiceLibrary, { ...props, initialText: trial, go })
        : nav === 'design' ? h(DesignPage, { initial, choose, onUse: useVoice })
        : nav === 'clone' ? h(MyVoicesCard, { open: true, initial, choose, onUse: useVoice, onToggle: () => {} })
          : nav === 'outlet' ? h(OutletCard, { open: true, onToggle: () => {} })
            : h(SourcesPage, { section: nav, choice: state.modelChoice, onChoice: modelChoice => session.update({ modelChoice }), onUse: useModel }))
  }
  const tab = (id, label) => button(() => go(id), label, id === 'settings' ? 've-lite' : '', { 'data-nav': id, 'aria-current': current === id ? 'page' : undefined })
  const screenLabel = fullscreen ? L('退出全屏', 'Exit full screen') : L('全屏', 'Full screen')
  return h('div', { ref: root, 'data-studio': '', 'data-studio-fullscreen': fullscreen || undefined, 'data-conversation-composer-overlay': '' },
    h('style', null, studioCss),
    h('div', { className: nav === 'stage' ? 've-wrap ve-stage' : open ? 've-wrap ve-wide' : 've-wrap' },
      h('div', { className: 've-row ve-head' },
        h('div', { className: 've-row ve-brand' }, h('span', { className: 've-logo' }, icon('voice', 21)), L('声音工作台', 'Voice Studio')),
        h('nav', { className: 've-row ve-tight', 'data-studio-nav': nav, 'aria-label': L('声音工作台', 'Voice Studio') },
          tab('create', L('创作', 'Create')),
          tab('stage', [icon('stage', 19), L('声音舞台', 'Sound Stage')]),
          tab('works', L('作品', 'Works'))),
        h('div', { className: 've-row ve-tight ve-edge ve-actions' },
          panel && nav === 'stage' ? h(ViewSwitch, panel) : null,
          tab('settings', [icon('gear'), L('设置', 'Settings')]),
          button(toggleFullscreen, [icon(fullscreen ? 'shrink' : 'expand'), h('span', null, screenLabel)], 've-lite ve-fullscreen', {
            title: fullscreen ? L('退出工作台全屏 (Esc)', 'Exit full screen (Esc)') : L('声音工作台全屏', 'Full screen Voice Studio'),
            'aria-label': screenLabel, 'aria-pressed': Boolean(fullscreen),
          }))),
      h('div', { className: 've-main' },
        nav === 'create' && mode === 'record' ? content() : null,
        h(Recording, { ...common, visible: nav === 'create' && mode === 'record', onReturn: () => go('record'), onDone: () => session.update({ version: session.read().version + 1 }) }),
        nav === 'create' && mode === 'record' ? null : content(),
        nav === 'create' ? h(WorksList, { recent: true, version, onOpen, go, session }) : null)))
}
