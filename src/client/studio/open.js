// 「打开声音工作台」：放在右侧音色库顶上。
// 工作台是对话标题下面的一个页签（「对话 | 声音工作台」）。DSH 不让插件从别处切换页签，这里替用户点那个页签；
// 新对话还没内容时 DSH 不显示标题和页签，就告诉用户怎么做。
import { L, S, T, h, useState } from '../core.js'

const LABELS = ['声音工作台', 'Voice Studio']

/** 找到页面上那个页签点一下；找不到返回 false */
export function openStudioTab() {
  try {
    const tab = [...document.querySelectorAll('[role="tab"]')].find((el) => LABELS.includes(el.textContent?.trim()))
    if (!tab) return false
    tab.click()
    return true
  } catch {
    return false
  }
}

export function StudioLauncher() {
  const [hint, setHint] = useState(false)
  const open = () => setHint(!openStudioTab())
  return h('div', { 'data-studio-launcher': '', style: { marginBottom: 12 } },
    h('button', { type: 'button', onClick: open, style: { ...S.primary, width: '100%', height: 34, fontSize: 13.5 } }, L('打开声音工作台 →', 'Open Voice Studio →')),
    h('div', { style: { fontSize: 11.5, color: T.secondary, marginTop: 5, lineHeight: 1.5 } },
      L('配音、有声书、按字幕配音、加背景音乐都在工作台里做，AI 帮你改。', 'Dubbing, audiobooks, subtitle timing and music, edited with the AI.')),
    hint ? h('div', { style: { ...S.muted, marginTop: 6, padding: '8px 10px', borderRadius: 8, background: T.layer, color: T.text } },
      L('工作台是对话标题下面的「声音工作台」页签。新对话还没有内容时 DSH 不显示这一行：在这个对话里先发一句话（比如「打开声音工作台」），或者打开一个已有内容的对话，再点这个按钮。',
        'The studio is the "Voice Studio" tab under the conversation title. DSH hides that row in an empty conversation: send a message first, or open a conversation that has messages, then press this button again.')) : null)
}
