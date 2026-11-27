// 工作台各页共用：放进对话输入框、确认花费、小按钮
import { API, L, S, T, h, lang, useState } from '../core.js'
import { copyText } from '../settings/common.js'

/**
 * 「添加到对话」：把一段说明接到输入框里已有的话后面，切回聊天页，不自动发送。
 * 不在 DSH 对话页里（拿不到输入框）就复制到剪贴板。
 */
export function useAddToChat(props) {
  const draft = props.useInput ? props.useInput((s) => s?.draft ?? '') : ''
  const [note, setNote] = useState('')
  const add = async (text) => {
    if (props.inputActions?.setDraft) {
      props.inputActions.setDraft(draft ? `${draft}\n${text}` : text)
      try {
        props.openView?.('chat', '')
      } catch {
        // 切不过去就留在这里
      }
      setNote(L('已放进对话输入框', 'Added to the chat box'))
    } else {
      setNote(await copyText(text) ? L('已复制，粘贴到对话里', 'Copied; paste it into the chat') : L('复制失败', 'Copy failed'))
    }
    setTimeout(() => setNote(''), 2500)
  }
  return { add, note }
}

export const small = () => ({ ...S.button, height: 26, padding: '0 9px', fontSize: 12 })

/** 要花钱、超过确认阈值时的提示条 */
export const ConfirmBar = ({ confirm, onConfirm, what }) => (confirm
  ? h('div', { style: { ...S.muted, margin: '8px 0', padding: '8px 10px', borderRadius: 8, background: T.layer } },
    L(`这次要合成 ${confirm.chars} 字，超过确认阈值 ${confirm.limit} 字，会扣你账号的额度。`, `This needs ${confirm.chars} characters, over the ${confirm.limit} threshold, and uses your quota.`),
    h('button', { type: 'button', onClick: onConfirm, style: { ...S.primary, height: 26, marginLeft: 6, background: T.danger } }, what ?? L('确认', 'Confirm')))
  : null)

export const Message = ({ error, notice }) => h('div', null,
  notice ? h('div', { style: { ...S.muted, color: T.ok, marginTop: 6 } }, notice) : null,
  error ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 6, whiteSpace: 'pre-wrap' } }, error) : null)

/**
 * 交给 AI：把指令发到当前 DSH 对话，由对话里的 AI 调 voice_studio 去做。
 * 输入框里有没发的话就不动它，只接在后面、不发送，告诉用户。
 * 返回 'sent' 已发出；'draft' 放进了输入框等用户发；'copied' 不在对话页，复制了
 */
export function useAskAI(props) {
  const draft = props.useInput ? props.useInput((s) => s?.draft ?? '') : ''
  return async (text, { openChat = false } = {}) => {
    const actions = props.inputActions
    if (!actions?.setDraft) return (await copyText(text)) ? 'copied' : 'failed'
    if (draft.trim() || typeof actions.submit !== 'function') {
      actions.setDraft(draft.trim() ? `${draft}\n\n${text}` : text)
      if (openChat) props.openView?.('chat', '')
      return 'draft'
    }
    actions.setDraft(text)
    await new Promise((r) => setTimeout(r, 30))
    actions.submit()
    if (openChat) props.openView?.('chat', '')
    return 'sent'
  }
}

export const ASK_NOTE = {
  sent: () => L('已交给 AI，它改好会交一份改动单过来', 'Sent to the AI; it will hand back a change sheet'),
  draft: () => L('输入框里有没发的话：指令接在后面了，发送后 AI 才开始', 'Your unsent draft is still in the chat box; the instruction was added after it'),
  copied: () => L('不在 DSH 对话里：指令已复制，粘贴到对话里发送', 'Not in a DSH chat: the instruction was copied'),
  failed: () => L('没发出去', 'Could not send'),
}

/** 上传到本机：原样存进输出目录的 uploads/，返回路径 */
export async function uploadFile(file) {
  const res = await fetch(API, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/octet-stream', 'x-voice-upload-name': encodeURIComponent(file.name), 'x-dsh-voice-engine-lang': lang() }, body: file })
  const data = await res.json().catch(() => ({}))
  if (!data.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data.file
}
