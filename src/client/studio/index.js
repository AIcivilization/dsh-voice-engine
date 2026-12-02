// 声音工作台：对话上方的一个页签（conversation.view）。
// 跟 AI 说话只用 DSH 原生输入框；工作台负责放素材、看、听、选句子、收改动单。
// 首页：放素材 + 作品；打开作品进作品页：剧本、改动单、历史。
import { L, S, T, api, h, useEffect, useState } from '../core.js'
import { play, stopPlayer } from '../player.js'
import { MyVoicesCard } from '../settings/clone.js'
import { HomePage } from './home.js'
import { OPEN_EVENT, takePendingOpen } from './open.js'
import { TranscriptView } from './listen.js'
import { WorkPage } from './work.js'

export const STUDIO_ID = 'dsh-voice-engine/studio'

export function StudioView(props) {
  const [open, setOpen] = useState(null) // 打开的作品
  const [voices, setVoices] = useState(false)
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
    setVoices(false)
    setOpen(work)
    return undefined
  }
  // 输入框上方状态条点「去看」：打开那件作品，滚到那张改动单
  useEffect(() => {
    const take = () => {
      const req = takePendingOpen()
      if (!req?.work) return
      stopPlayer()
      setVoices(false)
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
  const page = !open ? h(HomePage, { ...props, onOpen, version })
    : open.kind === 'transcript' ? h(TranscriptView, { ...props, id: open.id, onBack: back, onOpen })
      : h(WorkPage, { ...props, key: open.id, id: open.id, initialSelected: open.selected, initialChapter: open.chapter, onBack: back })
  return h('div', { 'data-studio': '', style: { height: '100%', overflowY: 'auto', boxSizing: 'border-box', padding: '14px 20px', color: T.text, fontSize: 13 } },
    h('div', { style: { maxWidth: 1240, margin: '0 auto' } },
      !open ? h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 } },
        h('div', { style: { fontSize: 15, fontWeight: 700 } }, L('声音工作台', 'Voice Studio')),
        h('span', { style: { fontSize: 12, color: T.tertiary } }, L('你说要什么，AI 来做；你听、你挑、你拍板', 'You say it, the AI makes it; you listen and decide')),
        h('div', { style: { flex: 1 } }),
        h('button', { type: 'button', 'data-studio-voices': '', onClick: () => setVoices(!voices), style: { ...S.button, ...(voices ? { borderColor: T.accent, color: T.accent } : {}) } }, L('克隆声音', 'Cloned voices'))) : null,
      !open && voices ? h('div', { style: { maxWidth: 820, margin: '10px auto' } }, h(MyVoicesCard, { open: true, onToggle: () => setVoices(false) })) : null,
      page))
}
