// 声音工作台：对话上方的一个页签（conversation.view）。声音引擎的所有界面都在这里，左边一条导航：
//   作品（首页、作品页）· 转写（声音转文字）· 翻译（任何语言 → 另一种语言的声音）· 音色（音色库）· 克隆声音 · 声音来源（开通、登录、Key、下载）· 对外接口
// 跟 AI 说话只用 DSH 原生输入框；工作台负责放素材、看、听、选句子、收改动单。
import { VoiceLibrary } from '../library.js'
import { L, T, api, h, useEffect, useState } from '../core.js'
import { play, stopPlayer } from '../player.js'
import { MyVoicesCard } from '../settings/clone.js'
import { SourcesPage } from '../settings/index.js'
import { OutletCard } from '../settings/outlet.js'
import { HomePage } from './home.js'
import { OPEN_EVENT, takePendingOpen } from './open.js'
import { ListenPage, TranscriptView } from './listen.js'
import { TranslatePage } from './translate.js'
import { WorkPage } from './work.js'

export const STUDIO_ID = 'dsh-voice-engine/studio'

const NAV = () => [
  { id: 'works', icon: '🎬', label: L('作品', 'Work') },
  { id: 'listen', icon: '📝', label: L('转写', 'Transcribe') },
  { id: 'translate', icon: '🌐', label: L('翻译', 'Translate') },
  { id: 'voices', icon: '🎧', label: L('音色', 'Voices') },
  { id: 'clone', icon: '🧬', label: L('克隆声音', 'Cloned voices') },
  { id: 'sources', icon: '🔌', label: L('声音来源', 'Sources') },
  { id: 'outlet', icon: '🔗', label: L('对外接口', 'Outlet') },
]
// 切页签时工作台会重新挂上：记住在哪一页
let lastNav = 'works'
// 版本号读一次就够
let versionOnce = null
const loadVersion = () => (versionOnce ??= api('about').then((r) => r.version).catch(() => ''))

export function StudioView(props) {
  const [open, setOpen] = useState(null) // 打开的作品
  const [nav, setNavState] = useState(lastNav)
  const setNav = (id) => { lastNav = id; setNavState(id) }
  const [appVersion, setAppVersion] = useState('')
  useEffect(() => { loadVersion().then(setAppVersion) }, [])
  const [version, setVersion] = useState(0)
  const sessionId = props.sessionId ? String(props.sessionId) : ''
  const back = () => {
    stopPlayer()
    setOpen(null)
    setVersion((n) => n + 1)
    if (sessionId) api('studioFocus', { sessionId }).catch(() => {}) // 不看作品了：AI 那边的「正在看」也清掉
  }
  const onOpen = (work) => {
    if (work.kind === 'audio') return play(`work:${work.id}`, { work: work.id }).catch(() => {})
    stopPlayer()
    setNav('works')
    setOpen(work)
    return undefined
  }
  // 输入框上方状态条点「去看」：打开那件作品，滚到那张改动单
  useEffect(() => {
    const take = () => {
      const req = takePendingOpen()
      if (req?.nav) return setNav(req.nav)
      if (!req?.work) return undefined
      stopPlayer()
      setNav('works')
      setOpen((cur) => (cur?.id === req.work ? cur : { id: req.work, kind: 'project' }))
      if (req.proposal) {
        let tries = 0
        const find = () => {
          const el = document.querySelector(`[data-proposal="${CSS.escape(req.proposal)}"]`)
          if (el) return el.scrollIntoView({ behavior: 'smooth', block: 'center' })
          tries += 1
          if (tries < 20) setTimeout(find, 150)
          return undefined
        }
        setTimeout(find, 100)
      }
      return undefined
    }
    take()
    // 切去对话页签再切回来，页面是重新挂上的：接着打开刚才在看的作品
    if (sessionId) {
      api('studioActivity', { sessionId }, 8000).then((r) => {
        const f = r?.focus
        if (f?.work) setOpen((cur) => cur ?? { id: f.work, kind: f.kind, selected: f.selected, chapter: f.chapter })
      }).catch(() => {})
    }
    window.addEventListener(OPEN_EVENT, take)
    return () => window.removeEventListener(OPEN_EVENT, take)
  }, [])
  const worksPage = !open ? h(HomePage, { ...props, onOpen, version })
    : open.kind === 'transcript' ? h(TranscriptView, { ...props, id: open.id, onBack: back, onOpen })
      : h(WorkPage, { ...props, key: open.id, id: open.id, initialSelected: open.selected, initialChapter: open.chapter, onBack: back })
  const page = nav === 'listen' ? h(ListenPage, props)
    : nav === 'translate' ? h(TranslatePage, { ...props, onOpen })
    : nav === 'voices' ? h(VoiceLibrary, props)
    : nav === 'clone' ? h('div', { style: { maxWidth: 760 } }, h(MyVoicesCard, { open: true, onToggle: () => {} }))
      : nav === 'sources' ? h(SourcesPage)
        : nav === 'outlet' ? h('div', { style: { maxWidth: 760 } }, h(OutletCard, { open: true, onToggle: () => {} }))
          : worksPage
  const working = nav === 'works' && open // 作品页要宽：导航收成一列图标
  const rail = h('nav', { 'data-studio-nav': nav, 'aria-label': L('声音工作台', 'Voice Studio'), style: { width: working ? 44 : 128, flexShrink: 0, position: 'sticky', top: 0, alignSelf: 'flex-start', display: 'flex', flexDirection: 'column', gap: 2, paddingTop: 2 } },
    !working ? h('div', { style: { fontSize: 14.5, fontWeight: 700, padding: '2px 8px 8px' } }, L('声音工作台', 'Voice Studio')) : null,
    NAV().map((item) => h('button', { key: item.id, type: 'button', 'data-nav': item.id, title: item.label, 'aria-current': nav === item.id ? 'page' : undefined,
      onClick: () => { if (item.id === nav && item.id === 'works' && open) back(); else setNav(item.id) },
      style: { display: 'flex', alignItems: 'center', gap: 8, height: 32, padding: working ? 0 : '0 8px', justifyContent: working ? 'center' : 'flex-start', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 13, textAlign: 'left',
        background: nav === item.id ? T.layer : 'transparent', color: nav === item.id ? T.text : T.secondary, fontWeight: nav === item.id ? 600 : 400 } },
      h('span', { 'aria-hidden': true, style: { fontSize: 14 } }, item.icon),
      working ? null : h('span', null, item.label))),
    appVersion ? h('div', { 'data-studio-version': appVersion, title: L(`声音引擎 ${appVersion}`, `Voice Engine ${appVersion}`), style: { marginTop: 14, padding: working ? 0 : '0 8px', fontSize: 11, color: T.tertiary, textAlign: working ? 'center' : 'left', fontVariantNumeric: 'tabular-nums' } }, working ? `v${appVersion.split('.').slice(0, 2).join('.')}` : L(`声音引擎 v${appVersion}`, `Voice Engine v${appVersion}`)) : null)
  // data-conversation-composer-overlay：告诉 DSH 这个页签自己滚动（同「轨迹」「统计」）。DSH 就把输入框浮在上面，
  // 并用 --dsh-composer-height 告诉我们输入框现在多高：底部留出这么多，内容不会压在输入框底下
  return h('div', { 'data-studio': '', 'data-conversation-composer-overlay': '', style: { height: '100%', overflowY: 'auto', boxSizing: 'border-box', padding: '14px 16px calc(var(--dsh-composer-height, 152px) + 24px)', color: T.text, fontSize: 13 } },
    h('div', { style: { display: 'flex', gap: 14, maxWidth: 1320, margin: '0 auto' } },
      rail,
      h('div', { style: { flex: 1, minWidth: 0 } },
        nav === 'works' && !open ? h('div', { style: { fontSize: 12, color: T.tertiary, margin: '4px 0 6px' } }, L('你说要什么，AI 来做；你听、你挑、你拍板', 'You say it, the AI makes it; you listen and decide')) : null,
        page)))
}
