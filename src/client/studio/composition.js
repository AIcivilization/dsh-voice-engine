// 纯数据层。只在当前窗口内按会话保留状态，不把对话文稿写进浏览器持久存储。
const sessions = new Map()

export function sessionState(id) {
  if (id && sessions.has(id)) return sessions.get(id)
  let snapshot = {
    nav: 'create', mode: 'text', origin: 'create', open: null,
    content: '', name: '', format: '', voice: '', file: '',
    busy: '', error: '', notice: '', unfinished: null, version: 0,
  }
  const listeners = new Set()
  const state = {
    read: () => snapshot,
    update(patch) {
      snapshot = { ...snapshot, ...patch }
      listeners.forEach((fn) => fn(snapshot))
    },
    observe(fn) {
      listeners.add(fn)
      fn(snapshot)
      return () => listeners.delete(fn)
    },
  }
  if (id) sessions.set(id, state)
  return state
}

export const textFile = /\.(txt|md|docx|srt|vtt)$/i
export const mediaFile = /\.(mp3|wav|m4a|aac|flac|ogg|opus|amr|aiff?|mp4|mov|mkv|webm|avi)$/i
export function countChars(text) {
  let count = 0
  for (const c of text) if (!/\s/.test(c)) count++
  return count
}

const subtitle = /^[ \t]*(?:\d+:)?\d{1,2}:\d{2}[.,]\d+\s*-->[^\r\n]*[\r\n]+/m
export function inferFormat(text, name, chars) {
  if (/\.(srt|vtt)$/i.test(name) || subtitle.test(text)) return 'timed'
  if (chars >= 10000 || /^(?:第[一二三四五六七八九十百千万零〇两\d]+[章节回卷]|chapter\s+\d+)/im.test(text)) return 'book'
  return 'project'
}

// 试听只取可朗读内容，跳过 SRT/VTT 编号、时间和角色。按 Unicode 字符截断超长首句。
export function firstLine(text, format) {
  let source = text.trimStart()
  if (format === 'timed') {
    const time = subtitle.exec(source)
    if (!time) return ''
    source = source.slice(time.index + time[0].length).replace(/<[^>]*>/g, '').trimStart()
  } else {
    source = source.replace(/^[^：:\s]{1,12}[：:]\s*/, '')
  }
  const line = source.slice(0, 400).split(/(?<=[。！？!?])|(?<=\.)\s|[\r\n]/)[0]
  return [...line].slice(0, 200).join('').trim()
}

export function voiceInfo(data, code) {
  const chosen = code || data?.default?.code
  const provider = data?.providers.find((p) => p.voices.some((v) => v.code === chosen))
  const voice = provider?.voices.find((v) => v.code === chosen)
  return {
    provider, voice,
    ready: Boolean(voice && provider.ready && !['unavailable', 'denied'].includes(voice.status)),
    paid: Boolean(voice?.paid || provider?.cost === 'paid' || provider?.tier === 'paid'),
    limited: provider?.tier === 'limited',
    network: voice?.network ?? provider?.network ?? (provider?.kind !== 'local'),
  }
}

export function draftPurpose(format, content = '') {
  if (format === 'book') return 'book'
  if (format === 'timed') return 'video'
  const speakers = new Set()
  for (const m of content.slice(0, 3000).matchAll(/^([^：:\s]{1,12})[：:]\s*\S/gm)) speakers.add(m[1])
  return speakers.size >= 2 ? 'dialogue' : 'read'
}

// 尊重本稿选择和用户指定的默认声音。自动选声只用就绪的普通免费音色。
export function currentVoice(data, code, purpose = 'read') {
  const selected = voiceInfo(data, code)
  if (!data || code || data.default?.chosen) return selected
  for (const id of data.guide?.ranks?.[purpose] ?? []) {
    const p = data.providers.find(row => row.id === id && row.ready && row.kind === 'local' && row.cost === 'free')
    const voice = p?.voices.find(v => !v.designed && !v.paid && v.status === 'ok')
    if (voice) return voiceInfo(data, voice.code)
  }
  if (selected.ready && !selected.paid && !selected.limited) return selected
  let online
  for (const p of data.providers) {
    if (!p.ready || p.kind === 'clone' || p.cost !== 'free' || (p.tier && p.tier !== 'free')) continue
    const candidate = p.voices.find((v) => !v.designed && !v.paid && !['unavailable', 'denied'].includes(v.status))
    if (!candidate) continue
    const info = voiceInfo(data, candidate.code)
    if (!info.network) return info
    online ??= info
  }
  return online || selected
}

// 从最新文本创建，不复用导入前的文件路径。工程名须为单个目录，重做同一份稿也不覆盖旧作。
export function creationRequest({ content, name, format }, code, now = new Date()) {
  const text = content.trim()
  const title = (name.replace(/\.[^.]*$/, '') || (format === 'timed' ? firstLine(text, format) : text))
    .slice(0, 96).split(/[\r\n。！？!?]/)[0].replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 23)
  const stamp = now.toISOString().slice(5, 23).replace(/[-T:.]/g, '')
  const body = { name: `${title || 'Voice'}-${stamp}`, text }
  if (format === 'book') return ['studioBookCreate', { ...body, narrator: code }]
  return [format === 'timed' ? 'studioTimedCreate' : 'studioProjectCreate', { ...body, voice: code }]
}

// 旧版服务只返回 job。新版还可能先返回按当前文稿重算的收费确认。
export async function controlTask(job, op, submit, confirm) {
  const request = { id: job.id, op }
  const knownCost = op === 'resume' && job.paidChars > 0
  if (knownCost && !confirm(job.paidChars)) return null
  let result = await submit(knownCost ? { ...request, confirmed: true, paidChars: job.paidChars } : request)
  if (op === 'resume' && result.needConfirm) {
    if (!confirm(result.paidChars)) return null
    result = await submit({ ...request, confirmed: true, paidChars: result.paidChars })
  }
  return result.job
}

// 翻译接口给的推荐声音可能缺模型或没有授权。只能改选同语种的就绪免费声音。
export function translationVoice(data, target, suggestion) {
  if (!data || target === 'other') return ''
  const candidates = {
    providers: data.providers
      .filter((p) => p.kind !== 'clone')
      .map((p) => ({ ...p, voices: p.voices.filter((v) => !v.designed && (v.lang === target || v.languages?.includes(target))) })),
    default: { code: suggestion },
  }
  const chosen = currentVoice(candidates, '')
  return chosen.ready && !chosen.paid && !chosen.limited ? chosen.voice.code : ''
}

// 请求提交后即使切换到其他页也要保留任务编号，返回时继续查同一个任务。
export async function submitTranslation(session, submit) {
  const prior = session.read().translationJob
  if (prior && ['starting', 'running'].includes(prior.state)) return
  session.update({ translationJob: { state: 'starting' } })
  try {
    const job = await submit()
    session.update({ translationJob: job })
  } catch (e) {
    session.update({ translationJob: { state: 'error', error: e.message } })
  }
}

// 如果预估和实际的收费范围不同，只授权服务端刚刚核对过的那份文稿。
export async function startProduction(workId, paid, chars, submit, confirm) {
  const first = await submit({ workId, confirmed: paid, ...(paid ? { paidChars: chars } : {}) })
  if (!first.needConfirm) return first
  const paidChars = first.paidChars ?? first.chars
  if (!confirm(paidChars)) return first
  return submit({ workId, confirmed: true, revision: first.revision, paidChars })
}
