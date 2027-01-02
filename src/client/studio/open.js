// 「打开声音工作台」：左侧栏底部、空对话那一行、设置页都有这个按钮，都走 openStudioAnywhere。
// 工作台是对话标题下面的一个页签（「对话 | 声音工作台」）。DSH 不让插件从别处切换页签，这里替用户点那个页签。
// 空对话里 DSH 不显示页签：先替用户发一条 /voice-studio（宿主命令，不走模型、不花 token），对话有了内容页签就出来了。
// 不在对话里（比如在插件页）：先点「新建会话」，再照上面做。
import { sendToChat } from '../chat.js'
import { L, S, T, h, useEffect, useState } from '../core.js'
import { draftText } from './common.js'

const LABELS = ['声音工作台', 'Voice Studio']
const CHAT_LABELS = ['对话', 'Chat', 'Conversation']

/** 找到对话标题下面那排页签里的某一个点一下；找不到返回 false */
function clickTab(labels, anchor) {
  try {
    let scope = anchor?.parentElement || document
    while (scope) {
      const tab = [...scope.querySelectorAll('[role="tab"]')].find(el => labels.includes(el.textContent?.trim()))
      if (tab) {
        tab.click()
        return true
      }
      scope = scope.parentElement
    }
    return false
  } catch {
    return false
  }
}

export const openStudioTab = anchor => clickTab(LABELS, anchor)
export const openChatTab = anchor => clickTab(CHAT_LABELS, anchor)

/** 状态条上点「去看」：切到工作台，打开那件作品 */
// 工作台可能还没挂上（刚切页签），所以先存着，工作台挂上时取走；已经挂着的收事件
// pendingOpen：{ work, proposal } 打开作品；{ nav } 切到工作台里的某一页（voices、clone、sources、outlet）
export const OPEN_EVENT = 'dsh-voice-engine:open-work'
let pendingOpen = null
export function takePendingOpen(sessionId) {
  if (sessionId && pendingOpen?.sessionId && pendingOpen.sessionId !== sessionId) return null
  const r = pendingOpen
  pendingOpen = null
  return r
}
const notify = () => window.dispatchEvent(new CustomEvent(OPEN_EVENT))
export function openWorkInStudio(work, proposal = null) {
  pendingOpen = { work, proposal, sessionId: currentSession() }
  const ok = openStudioTab()
  notify()
  return ok
}
/** 打开工作台的某一页；不在对话里就先开一个对话 */
export async function openStudioAt(nav) {
  const request = { nav, sessionId: currentSession() }
  pendingOpen = request
  const r = await openStudioAnywhere()
  if (pendingOpen === request && (r === 'none' || r === 'draft')) pendingOpen = null
  notify()
  return r
}

// —— 屏幕上的对话：输入框上方的状态条挂上时登记（每个对话都有一条，空对话也有） ——
const mounted = []
export function noteSession(sessionId) {
  if (!sessionId) return () => {}
  const entry = { sessionId }
  mounted.push(entry)
  return () => {
    const i = mounted.indexOf(entry)
    if (i >= 0) mounted.splice(i, 1)
  }
}
const currentSession = () => mounted[mounted.length - 1]?.sessionId ?? ''

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function until(fn, tries = 30, ms = 150) {
  for (let i = 0; i < tries; i += 1) {
    const v = fn()
    if (v) return v
    await wait(ms)
  }
  return null
}

function clickNewSession() {
  try {
    const btn = [...document.querySelectorAll('button')].find((b) => ['新建会话', '新会话', 'New session', 'New Session'].includes((b.getAttribute('aria-label') || b.textContent || '').trim()))
    if (!btn) return false
    btn.click()
    return true
  } catch {
    return false
  }
}

/**
 * 从哪儿都能打开工作台。
 * @returns {'tab'|'pending'|'draft'|'none'} tab 已切过去；pending 命令发了、页签还没出来（状态条稍后会切）；
 *   draft 空对话的输入框里有没发的话，没动它；none 找不到对话
 */
export async function openStudioAnywhere(hint = '') {
  if (openStudioTab()) return 'tab'
  let sessionId = hint || currentSession()
  if (!sessionId) {
    if (!clickNewSession()) return 'none'
    sessionId = await until(currentSession)
    if (!sessionId) return 'none'
  }
  // 空对话：DSH 要真有一条消息才出页签（命令不算）。发一句「打开声音工作台」，AI 只回一句（系统提示里说好了）
  const sent = await sendOpenPhrase(sessionId)
  if (sent !== 'sent') return sent === 'draft' ? 'draft' : 'none'
  return (await until(openStudioTab, 80)) ? 'tab' : 'pending'
}

// 空对话那一行的按钮拿得到 DSH 给的 inputActions，优先用它
const inputsBySession = new Map()
async function sendOpenPhrase(sessionId) {
  const text = L('打开声音工作台', '打开声音工作台') // 系统提示认这句中文，界面英文时也发它
  const actions = inputsBySession.get(sessionId)
  if (actions?.setDraft && actions?.submit) {
    const draft = String(actions.draft?.() ?? '').trim()
    if (draft) return 'draft'
    actions.setDraft(text)
    await wait(80)
    actions.submit()
    return 'sent'
  }
  return sendToChat(sessionId, text)
}

export const OPEN_NOTE = {
  draft: () => L('这个对话的输入框里有没发的话：先发出去或清空，再点一次。', 'The chat box has unsent text: send or clear it, then try again.'),
  none: () => L('没找到对话：先新建一个对话，再点一次。', 'No conversation found: start one, then try again.'),
}

/** 左侧栏底部、「设置」旁边：随时能点 */
export function StudioFooterButton(props) {
  const wide = props?.wide !== false
  const [note, setNote] = useState('')
  const open = async () => {
    const r = await openStudioAnywhere()
    setNote(OPEN_NOTE[r]?.() ?? '')
    if (OPEN_NOTE[r]) setTimeout(() => setNote(''), 5000)
  }
  return h('div', { 'data-studio-footer': '', style: { position: 'relative' } },
    h('button', { type: 'button', onClick: open, title: L('声音工作台', 'Voice Studio'), 'aria-label': L('声音工作台', 'Voice Studio'),
      style: { display: 'flex', alignItems: 'center', gap: 8, width: '100%', height: 32, padding: wide ? '0 10px' : 0, justifyContent: wide ? 'flex-start' : 'center', border: 'none', borderRadius: 8, background: 'transparent', color: T.text, fontSize: 13.5, cursor: 'pointer' } },
      h('span', { 'aria-hidden': true, style: { fontSize: 15 } }, '🎙'),
      wide ? h('span', null, L('声音工作台', 'Voice Studio')) : null),
    note ? h('div', { role: 'status', style: { position: 'absolute', bottom: 36, left: 0, width: 220, zIndex: 20, padding: '8px 10px', borderRadius: 8, background: T.layer, border: `0.5px solid ${T.border}`, color: T.text, fontSize: 12, lineHeight: 1.5 } }, note) : null)
}

/** 新对话那一行（选工作区、模式的旁边）：空对话里就能进工作台。空对话没有状态条，这里登记这个对话 */
export function HeroStudioButton(props) {
  const sessionId = String(props?.sessionId ?? props?.session?.sessionId ?? '')
  const [note, setNote] = useState('')
  const draft = props?.useInput ? props.useInput((st) => st?.draft ?? '') : ''
  useEffect(() => noteSession(sessionId), [sessionId])
  useEffect(() => {
    if (!sessionId || !props?.inputActions) return undefined
    inputsBySession.set(sessionId, { setDraft: props.inputActions.setDraft, submit: props.inputActions.submit, draft: () => draftText(draft) })
    return () => inputsBySession.delete(sessionId)
  }, [sessionId, props?.inputActions, draft])
  const open = async () => {
    const r = await openStudioAnywhere(sessionId)
    setNote(OPEN_NOTE[r]?.() ?? '')
  }
  return h('span', { 'data-studio-hero': '', style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
    h('button', { type: 'button', onClick: open, title: note || L('打开声音工作台', 'Open the Voice Studio'), style: { ...S.button, height: 26, fontSize: 12, borderRadius: 13, display: 'inline-flex', alignItems: 'center', gap: 4 } }, '🎙 ', L('声音工作台', 'Voice Studio')),
    note ? h('span', { style: { fontSize: 11.5, color: T.secondary } }, note) : null)
}

/** 设置页等处的「打开声音工作台」按钮；nav 指定打开哪一页 */
export function OpenStudioButton({ nav = '', label, secondary = false }) {
  const [note, setNote] = useState('')
  const open = async () => {
    const r = await (nav ? openStudioAt(nav) : openStudioAnywhere())
    setNote(OPEN_NOTE[r]?.() ?? '')
  }
  return h('div', { 'data-open-studio': '' },
    h('button', { type: 'button', onClick: open, style: { ...(secondary ? S.button : S.primary), height: 32, padding: '0 16px', fontSize: 13.5 } }, label ?? L('打开声音工作台 →', 'Open the Voice Studio →')),
    note ? h('div', { style: { ...S.muted, marginTop: 6 } }, note) : null)
}
