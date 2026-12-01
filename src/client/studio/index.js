// 声音工作台：对话上方的一个页签（conversation.view）。
// 首页一个输入框（想做什么声音？）+ 作品；打开作品进作品页：剧本、指令框、改动单、历史。AI 驱动，人说、指、听。
import { L, S, T, h, useState } from '../core.js'
import { play, stopPlayer } from '../player.js'
import { MyVoicesCard } from '../settings/clone.js'
import { HomePage } from './home.js'
import { TranscriptView } from './listen.js'
import { WorkPage } from './work.js'

export const STUDIO_ID = 'dsh-voice-engine/studio'

export function StudioView(props) {
  const [open, setOpen] = useState(null) // 打开的作品
  const [voices, setVoices] = useState(false)
  const [version, setVersion] = useState(0)
  const back = () => { stopPlayer(); setOpen(null); setVersion((n) => n + 1) }
  const onOpen = (work) => {
    if (work.kind === 'audio') return play(`work:${work.id}`, { work: work.id }).catch(() => {})
    stopPlayer()
    setVoices(false)
    setOpen(work)
    return undefined
  }
  const page = !open ? h(HomePage, { ...props, onOpen, version })
    : open.kind === 'transcript' ? h(TranscriptView, { ...props, id: open.id, onBack: back, onOpen })
      : h(WorkPage, { ...props, key: open.id, id: open.id, onBack: back })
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
