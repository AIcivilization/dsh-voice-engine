// lib/activity.js — 工作台和对话之间的「现场」：按对话存放
//
// focus：用户在这个对话的声音工作台里正看着哪件作品、哪一章、选了哪几句。
//   用户在 DSH 原生输入框里说「这几句」「这个作品」，AI 用 voice_studio focus 就知道指的是什么。
// activity：AI 调 voice_studio 时记下在干什么、交了什么，输入框上方那条状态条轮询它。
//   切到别的页签也能看到 AI 的进度，不用去翻聊天记录。
// 都只放在内存里：重启就没了，没关系。

import { forgetStage, stageContext } from './stage-ai.js'

const FOCUS_EXPIRE_MS = 6 * 60 * 60 * 1000
const ACTIVITY_EXPIRE_MS = 30 * 60 * 1000
const MAX_SELECTED = 300
const MAX_LINES = 12

const focus = new Map()
const activity = new Map()
const openRequests = new Map() // 请界面切到工作台页签（/voice-studio 发来），界面轮询时取走
const OPEN_EXPIRE_MS = 2 * 60 * 1000

const keyOf = (sessionId) => String(sessionId ?? '')

/** 工作台告诉我们用户在看什么；work 为空表示回到了首页 */
export function setFocus(sessionId, { work, title, kind, chapter, selected, lines, positionMs } = {}, now = Date.now) {
  const key = keyOf(sessionId)
  if (!key) return null
  if (!work) {
    focus.delete(key)
    return null
  }
  forgetStage(key)
  const entry = {
    work: String(work),
    title: String(title ?? ''),
    kind: kind === 'book' ? 'book' : 'project',
    chapter: chapter ? String(chapter) : null,
    ...(Number.isFinite(positionMs) ? { positionMs: Math.max(0, Math.round(positionMs)) } : {}),
    selected: Array.isArray(selected) ? selected.slice(0, MAX_SELECTED).map(String) : [],
    // 选中句子的原文（前几句），附给 AI 用
    lines: Array.isArray(lines) ? lines.slice(0, MAX_LINES).map((l) => ({ id: String(l?.id ?? ''), role: String(l?.role ?? '').slice(0, 40), text: String(l?.text ?? '').slice(0, 300) })) : [],
    at: now(),
  }
  focus.set(key, entry)
  return entry
}

export function focusOf(sessionId, now = Date.now) {
  const entry = focus.get(keyOf(sessionId))
  if (!entry) return null
  if (now() - entry.at > FOCUS_EXPIRE_MS) {
    focus.delete(keyOf(sessionId))
    return null
  }
  return entry
}

/**
 * AI 的进度。state：
 * working 正在做（text 说在做什么）；proposed 交了改动单（proposal）；done 改好了；error 出错了
 */
export function setActivity(sessionId, entry, now = Date.now) {
  const key = keyOf(sessionId)
  if (!key) return null
  const old = activity.get(key)
  const next = { ...entry, id: `${now()}-${(old?.seq ?? 0) + 1}`, seq: (old?.seq ?? 0) + 1, at: now() }
  activity.set(key, next)
  return next
}

export function activityOf(sessionId, now = Date.now) {
  const entry = activity.get(keyOf(sessionId))
  if (!entry) return null
  if (now() - entry.at > ACTIVITY_EXPIRE_MS) {
    activity.delete(keyOf(sessionId))
    return null
  }
  return entry
}

/** 放回之前那条（原样，包括编号：用户关掉过的不会再冒出来） */
export function restoreActivity(sessionId, entry) {
  const key = keyOf(sessionId)
  if (!key) return
  if (entry) activity.set(key, entry)
  else activity.delete(key)
}

export function clearActivity(sessionId) {
  activity.delete(keyOf(sessionId))
}

/** voice_studio 每个动作开始时，状态条上说什么 */
export function workingText(action, title) {
  const of = title ? `《${title}》` : ''
  switch (action) {
    case 'list': return '在看你的作品'
    case 'read':
    case 'lines':
    case 'focus': return `在看${of || '作品'}`
    case 'check': return `在给${of || '作品'}做体检`
    case 'propose': return `在写${of}的改动单`
    case 'accept': return `在改${of}`
    case 'undo': return `在撤销${of}的上一步`
    case 'start_job': return `在安排${of}的后台制作`
    case 'job': return '在查看制作进度'
    case 'export': return `在导出${of}`
    case 'create_timed': return '在按字幕时间新建作品'
    case 'import_audio': return `在往${of}导入素材`
    default: return '在处理作品'
  }
}

/**
 * 每轮附给 AI 的现场说明（DSH 的 runtime context）：用户此刻在工作台里看什么。
 * 没打开作品时返回空串，DSH 就什么都不附；没变化时 DSH 也不重复发。
 */
export function focusContext(sessionId) {
  const stage = stageContext(sessionId)
  if (stage) return stage
  const f = focusOf(sessionId)
  if (!f) return ''
  return [
    `用户此刻在「声音工作台」页签里打开了作品《${f.title}》（voice_studio 的作品编号 ${f.work}${f.chapter ? `，章节 ${f.chapter}` : ''}）。`,
    ...(f.positionMs ? [`上一次播放定位在本章 ${f.positionMs} 毫秒处。用户指“刚才那句”时，用 lines 和时间范围确认。`] : []),
    f.selected.length
      ? `用户在剧本里选中了 ${f.selected.length} 句：${f.selected.slice(0, 60).join('、')}${f.selected.length > 60 ? ' …' : ''}。${f.lines.length ? `\n${f.lines.map((l) => `${l.id} 〈${l.role}〉${l.text}`).join('\n')}` : ''}`
      : '用户没有选中句子。',
    '用户说「这个作品」「这几句」「选中的」「这里」时指的就是这些：直接用 voice_studio 改（交改动单），不要让用户再贴原文。',
  ].join('\n')
}

/** /voice-studio：请这个对话的界面切到声音工作台页签 */
export function requestStudioOpen(sessionId, now = Date.now) {
  const key = keyOf(sessionId)
  if (!key) return false
  openRequests.set(key, now())
  return true
}

/** 界面取走切页签的请求（只生效一次，过期作废） */
export function takeStudioOpen(sessionId, now = Date.now) {
  const key = keyOf(sessionId)
  const at = openRequests.get(key)
  if (at === undefined) return false
  openRequests.delete(key)
  return now() - at <= OPEN_EXPIRE_MS
}

/** 空对话里点「声音工作台」时替用户发的那句话（DSH 要真有一条消息，对话才会出现页签） */
export const OPEN_PHRASE = '打开声音工作台'

/** 固定附在系统提示里：这句话是按钮发的，简短回一句就行，省 token */
export const OPEN_PHRASE_PROMPT = `用户只发了「${OPEN_PHRASE}」这一句时，是声音工作台的按钮替用户发的，用来打开对话标题下的「声音工作台」页签：只回一句「声音工作台已打开：素材放在页签里，要求在这里跟我说。」不要调用任何工具。`
