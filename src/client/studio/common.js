// 工作台各页共用：放进对话输入框、确认花费、小按钮
import { API, L, S, T, h, lang, useState } from '../core.js'
import { copyText } from '../settings/common.js'

/**
 * 「添加到对话」：把一段说明接到输入框里已有的话后面，切回聊天页，不自动发送。
 * 不在 DSH 对话页里（拿不到输入框）就复制到剪贴板。
 */
/** DSH 的草稿可能是字符串，也可能是 {text, references…} */
export const draftText = (d) => (typeof d === 'string' ? d : String(d?.text ?? ''))

export function useAddToChat(props) {
  const draft = draftText(props.useInput ? props.useInput((s) => s?.draft ?? '') : '')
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
 * 交给 AI：工作台不自己发消息，只把话放进 DSH 原生输入框，用户看一眼按发送。
 * 输入框里已经有字就接在后面。放好后把光标放进输入框。
 * 返回 'draft' 放进了输入框；'copied' 不在对话页，复制了；'failed'
 */
export function useAskAI(props) {
  const draft = draftText(props.useInput ? props.useInput((s) => s?.draft ?? '') : '')
  return async (text) => {
    const actions = props.inputActions
    if (!actions?.setDraft) return (await copyText(text)) ? 'copied' : 'failed'
    const old = draft
    actions.setDraft(old.trim() ? `${old.trimEnd()}\n\n${text}` : text)
    focusComposer()
    return 'draft'
  }
}

export const ASK_NOTE = {
  draft: () => L('已放进下面的输入框，补一句要求或直接按发送', 'Added to the chat box below; add details or just send'),
  copied: () => L('不在 DSH 对话里：已复制，粘贴到对话里发送', 'Not in a DSH chat: copied, paste it into the chat'),
  failed: () => L('没放进去', 'Could not add it'),
}

/** 把光标放进 DSH 的输入框（找不到就算了） */
export function focusComposer() {
  setTimeout(() => {
    try {
      const boxes = [...document.querySelectorAll('[contenteditable="true"], textarea')]
        .filter((el) => !el.closest('[data-studio]') && el.offsetParent !== null)
      const box = boxes[boxes.length - 1]
      if (!box) return
      box.focus()
      if (box.isContentEditable) {
        const range = document.createRange()
        range.selectNodeContents(box)
        range.collapse(false)
        const sel = window.getSelection()
        sel?.removeAllRanges()
        sel?.addRange(range)
      }
    } catch {
      // 不影响放进去的字
    }
  }, 60)
}

/** 上传到本机：原样存进输出目录的 uploads/，返回路径 */
export async function uploadFile(file) {
  const res = await fetch(API, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/octet-stream', 'x-voice-upload-name': encodeURIComponent(file.name), 'x-dsh-voice-engine-lang': lang() }, body: file })
  const data = await res.json().catch(() => ({}))
  if (!data.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data.file
}
