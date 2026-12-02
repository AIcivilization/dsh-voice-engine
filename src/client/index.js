// 入口：把界面挂到 DSH 上。界面崩了不能影响命令和 AI 工具，注册一律包在 try/catch 里
import { clearComposerOf, sendToChat, setComposerOf, setOpenSidebar } from './chat.js'
import { L, h, setLocaleService } from './core.js'
import { VoiceLibrary } from './library.js'
import { PickerDock } from './picker.js'
import { SettingsSection } from './settings/index.js'
import { STUDIO_ID, StudioView } from './studio/index.js'
import { StudioStrip } from './studio/strip.js'
import { HeroStudioButton, StudioFooterButton } from './studio/open.js'

// —— 挂载 ——
const name = 'dsh-voice-engine-client'
const inject = ['slots']
const SIDEBAR_TAB_ID = 'dsh-voice-engine/voices'
const SIDEBAR_KIND = 'dsh-voice-engine-voices'
const GuideIcon = () => h('span', { style: { fontSize: 20 } }, '🎙')

function apply(ctx) {
  try {
    ctx.inject?.(['locale'], (scope) => {
      const svc = scope.locale ?? scope.get?.('locale')
      if (svc) setLocaleService(svc)
    })
  } catch (error) {
    console.warn('[dsh-voice-engine] 拿不到语言服务，按网页语言显示', error)
  }
  try {
    ctx.inject?.(['sessions', 'conversation'], (scope) => {
      const sessions = scope.get?.('sessions') ?? scope.sessions
      const reader = (sessionId) => {
        const actx = sessions?.scope?.(sessionId)
        const input = actx?.get?.('conversation')?.input?.for?.(actx)
        return input && typeof input.setDraft === 'function' && typeof input.submit === 'function' ? input : null
      }
      setComposerOf(reader)
      scope.effect?.(() => () => {
        clearComposerOf(reader)
      }, 'dsh-voice-engine: composer')
    })
  } catch (error) {
    console.warn('[dsh-voice-engine] 拿不到对话输入框', error)
  }
  try {
    ctx.inject?.(['sidebarRight', 'sidebarRightTabs'], (scope) => {
      const right = scope.get?.('sidebarRight') ?? scope.sidebarRight
      const tabs = scope.get?.('sidebarRightTabs') ?? scope.sidebarRightTabs
      if (!right?.openTab || !tabs?.register) return
      setOpenSidebar(() => right.openTab(SIDEBAR_KIND))
      const effect = (fn, label) => (scope.effect ? scope.effect(fn, label) : fn())
      effect(() => tabs.register({
        id: SIDEBAR_TAB_ID,
        kind: SIDEBAR_KIND,
        priority: 'extension',
        keepMounted: true,
        title: () => L('声音引擎', 'Voice Engine'),
        guide: [{
          id: 'xfyun-voices',
          order: 70,
          title: () => L('声音引擎', 'Voice Engine'),
          description: () => L('找音色、试听、对比，选一个当默认', 'Find, listen, compare, and pick a default voice'),
          icon: GuideIcon,
        }],
      }), 'dsh-voice-engine: sidebar type')
      const slots = scope.slots ?? ctx.slots
      const body = () => slots.register({ name: 'sidebar.right.pane.tab', key: SIDEBAR_TAB_ID }, VoiceLibrary)
      effect(() => (slots.inject ? slots.inject('sidebar.right.pane.tab', body) : body()), 'dsh-voice-engine: sidebar body')
    })
  } catch (error) {
    console.warn('[dsh-voice-engine] 拿不到右侧栏', error)
  }
  try {
    ctx.slots.inject('conversation.composer.dock', () =>
      ctx.slots.register({ name: 'conversation.composer.dock', id: 'dsh-voice-engine', order: 45 }, PickerDock))
  } catch (error) {
    console.warn('[dsh-voice-engine] 音色候选条注册失败', error)
  }
  // 工作台入口：左侧栏底部「设置」旁边，空对话那一行
  try {
    ctx.slots.inject('sidebar.footer.action', () =>
      ctx.slots.register({ name: 'sidebar.footer.action', id: 'dsh-voice-engine/studio', order: 40 }, StudioFooterButton))
  } catch (error) {
    console.warn('[dsh-voice-engine] 左侧栏入口注册失败', error)
  }
  try {
    ctx.slots.inject('conversation.hero.options', () =>
      ctx.slots.register({ name: 'conversation.hero.options', id: 'dsh-voice-engine/studio', order: 40 }, HeroStudioButton))
  } catch (error) {
    console.warn('[dsh-voice-engine] 新对话入口注册失败', error)
  }
  // 输入框上方：AI 在工作台里干什么（切到哪个页签都看得到）
  try {
    ctx.slots.inject('conversation.input.dock', () =>
      ctx.slots.register({ name: 'conversation.input.dock', id: 'dsh-voice-engine/studio-strip', order: 44 }, StudioStrip))
  } catch (error) {
    console.warn('[dsh-voice-engine] 工作台状态条注册失败', error)
  }
  // 声音工作台：对话上方那一排页签（对话 / 轨迹 / 画廊……）里的一个
  try {
    ctx.slots.inject('conversation.view', () =>
      ctx.slots.register({ name: 'conversation.view', id: STUDIO_ID, order: 45, label: () => L('声音工作台', 'Voice Studio') }, StudioView))
  } catch (error) {
    console.warn('[dsh-voice-engine] 声音工作台注册失败', error)
  }
  try {
    ctx.slots.inject('settings.section', () =>
      ctx.slots.register({ name: 'settings.section', id: 'dsh-voice-engine', order: 40, label: () => L('声音引擎', 'Voice Engine') }, SettingsSection))
  } catch (error) {
    console.warn('[dsh-voice-engine] 设置页注册失败', error)
  }
}

export { name, inject, apply }
export const __test = { L, sendToChat }
