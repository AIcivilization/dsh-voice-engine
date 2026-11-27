// 设置页共用的小部件
import { L, S, T, h, useState } from '../core.js'

// —— 设置页 ——
export function DoctorResult({ report }) {
  if (!report) return null
  return h('div', { style: { marginTop: 10 } },
    report.steps.map((step) => h('div', { key: step.id, style: { fontSize: 12.5, lineHeight: 1.6, marginBottom: 4 } },
      h('span', { style: { color: step.ok ? T.ok : T.danger, marginRight: 6 } }, step.ok ? '✓' : '✗'),
      `${step.title}：${step.detail}`,
      step.fix ? h('div', { style: { ...S.muted, marginLeft: 18 } }, step.fix) : null)))
}

// 设置页的卡片可以折叠，开合记在浏览器里
export const CARDS_KEY = 'dsh-voice-engine.settings-cards'
export function useCardOpen() {
  const [open, setOpen] = useState(() => {
    try {
      return JSON.parse(window.localStorage.getItem(CARDS_KEY) ?? '{}') ?? {}
    } catch {
      return {}
    }
  })
  const toggle = (id, fallback) => setOpen((old) => {
    const next = { ...old, [id]: !(old[id] ?? fallback) }
    try {
      window.localStorage.setItem(CARDS_KEY, JSON.stringify(next))
    } catch {
      // 存不了就只在这次有效
    }
    return next
  })
  return [open, toggle]
}

/** 卡片标题行：点一下展开或收起，右边是收起时也要看到的一句状态 */
export function CardHead({ title, open, onToggle, summary, summaryColor }) {
  return h('button', { type: 'button', onClick: onToggle, 'aria-expanded': open, title: open ? L('收起', 'Collapse') : L('展开详细', 'Show details'), style: { display: 'flex', alignItems: 'center', gap: 6, width: '100%', padding: 0, border: 'none', background: 'transparent', color: T.text, cursor: 'pointer', textAlign: 'left' } },
    h('span', { style: { width: 12, color: T.secondary, flex: '0 0 auto' } }, open ? '▾' : '▸'),
    h('span', { style: { fontSize: 13, fontWeight: 600, flex: '0 0 auto' } }, title),
    summary ? h('span', { style: { marginLeft: 'auto', fontSize: 12, color: summaryColor ?? T.secondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 } }, summary) : null)
}

/** 复制到剪贴板；不行就选中让用户自己复制 */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** 一行可复制的值：地址、令牌、代码 */
export function CopyLine({ label, value, mask, onCopy }) {
  const [done, setDone] = useState(false)
  const [show, setShow] = useState(!mask)
  const copy = async () => {
    const text = typeof value === 'function' ? await value() : value
    if (!text) return
    if (await copyText(text)) {
      setDone(true)
      setTimeout(() => setDone(false), 1500)
    }
    onCopy?.(text)
  }
  return h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, margin: '3px 0' } },
    label ? h('span', { style: { fontSize: 12, color: T.secondary, width: 72, flex: '0 0 auto' } }, label) : null,
    h('code', { style: { flex: 1, minWidth: 0, fontSize: 12, padding: '3px 7px', borderRadius: 6, background: T.layer, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, mask && !show ? '••••••••••••••••' : (typeof value === 'function' ? L('点「复制」取得', 'Press Copy') : value)),
    mask ? h('button', { type: 'button', onClick: async () => { if (!show && typeof value === 'function') onCopy?.(await value()); setShow(!show) }, style: { ...S.button, height: 24, padding: '0 8px', fontSize: 12 } }, show ? L('隐藏', 'Hide') : L('显示', 'Show')) : null,
    h('button', { type: 'button', onClick: copy, style: { ...S.button, height: 24, padding: '0 8px', fontSize: 12, ...(done ? { color: T.ok, borderColor: T.ok } : {}) } }, done ? L('已复制', 'Copied') : L('复制', 'Copy')))
}
