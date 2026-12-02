// 发回对话、打开音色库
import { L } from './core.js'

// —— 发回对话：同 dsh-vps-manager 的「让 AI 看看这个文件」——
export let composerOf = null
export function composerFor(sessionId) {
  try {
    return (sessionId && composerOf?.(sessionId)) || null
  } catch {
    return null
  }
}
export const draftOf = (input) => {
  try {
    const d = input.snapshot?.draft ?? input.state?.get?.()?.draft ?? ''
    return (typeof d === 'string' ? d : String(d?.text ?? '')).trim() // 草稿可能是 {text, references…}
  } catch {
    return ''
  }
}
/** @returns 'sent' 发出去了；'draft' 输入框里有没发的话；'none' 拿不到输入框 */
export async function sendToChat(sessionId, text) {
  const input = composerFor(sessionId)
  if (!input) return 'none'
  if (draftOf(input)) return 'draft'
  input.setDraft(text)
  for (let i = 0; i < 20 && !draftOf(input); i += 1) await new Promise((r) => setTimeout(r, 25))
  if (!draftOf(input)) return 'none'
  await input.submit('queue')
  return 'sent'
}

export const pickText = (voice) => L(`我选 ${voice.name}（${voice.code}）`, `I choose ${voice.name} (${voice.code})`)
export const SEND_ERROR = {
  draft: () => L('输入框里有没发的话，先发出去或清空，再点一次', 'The input box has unsent text. Send or clear it, then try again'),
  none: () => L('没能写入对话，请手动告诉 AI 你的选择', 'Could not write to the conversation. Tell the AI your choice directly'),
}

// —— 打开音色库：/voice-list 和模型都能触发，界面轮询时取走 ——
export let openSidebar = null
export const library = { query: null, listeners: new Set() }
export function openLibrary(request) {
  try {
    openSidebar?.()
  } catch (error) {
    console.warn('[dsh-voice-engine] 打不开声音工作台的音色页', error)
  }
  if (request?.query !== undefined) {
    library.query = request.query
    library.listeners.forEach((fn) => fn())
  }
}

export function setComposerOf(fn) {
  composerOf = fn
}
export function clearComposerOf(fn) {
  if (composerOf === fn) composerOf = null
}
export function setOpenSidebar(fn) {
  openSidebar = fn
}
