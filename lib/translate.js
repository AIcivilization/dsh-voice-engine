// lib/translate.js — 翻译配音：任何语言的声音或文字 → 另一种语言的声音
//
// 声音（音频、视频）：转写出带时间的句子 → 大模型逐句翻译（照顾原句时长）→ 按原来的时间建「按字幕时间」的配音工程
//   → 用选的声音导出：每句落在原句的位置，读不完的自动加快一点。
// 文字：分句 → 翻译 → 建普通配音工程 → 导出。
// 结果是一件作品：在声音工作台里能逐句听、改译文、换声音、交给 AI 改。
//
// 翻译一次送约 20 句（带上前几句做上下文），要求只回 JSON；缺句的拆小批再试，还缺就保留原文并标出来。

import { basename, extname } from 'node:path'
import { KINDS, codeOf, getProvider, onIds } from './engine/registry.js'
import { dshLlm } from './llm.js'
import { transcribe } from './listen.js'
import { createProject, splitSentences } from './project.js'
import { SpeakError } from './speak.js'
import { exportWork } from './studio.js'
import { createTimedProject, cuesFromTranscript } from './timed.js'
import { listWorks } from './works.js'

/** 常用的目标语种；也可以直接写任何语种的名字 */
export const LANGUAGES = [
  { code: 'zh', name: '中文（普通话）', en: 'Chinese (Mandarin)' },
  { code: 'en', name: '英语', en: 'English' },
  { code: 'yue', name: '粤语', en: 'Cantonese' },
  { code: 'ja', name: '日语', en: 'Japanese' },
  { code: 'ko', name: '韩语', en: 'Korean' },
  { code: 'fr', name: '法语', en: 'French' },
  { code: 'de', name: '德语', en: 'German' },
  { code: 'es', name: '西班牙语', en: 'Spanish' },
  { code: 'ru', name: '俄语', en: 'Russian' },
  { code: 'pt', name: '葡萄牙语', en: 'Portuguese' },
  { code: 'it', name: '意大利语', en: 'Italian' },
  { code: 'vi', name: '越南语', en: 'Vietnamese' },
  { code: 'th', name: '泰语', en: 'Thai' },
  { code: 'id', name: '印尼语', en: 'Indonesian' },
  { code: 'ar', name: '阿拉伯语', en: 'Arabic' },
  { code: 'hi', name: '印地语', en: 'Hindi' },
  { code: 'tr', name: '土耳其语', en: 'Turkish' },
]
const langName = (code) => LANGUAGES.find((l) => l.code === code)?.name ?? String(code || '').trim()

const paramError = (summary, hint = '') => new SpeakError({ kind: 'param', summary, hint })

// —— 翻译一组句子 ——

const systemPrompt = ({ from, to, timed }) => [
  `你是专业的配音翻译。把每一句从${from === 'auto' || !from ? '原文的语言' : langName(from)}翻译成${langName(to)}。`,
  '译文是要读出来给人听的：口语、自然、意思准确，不加解释、不加括号注释；人名、地名、术语按目标语言的习惯。',
  '原文可能是语音识别出来的，有错字就结合上下文理解，不要照着错的翻。',
  timed ? '每句后面的 [秒] 是原句的时长：译文读出来要尽量不超过它，必要时精简措辞，但不能丢意思。' : '',
  '某一句如果其实不是讲话（杂音、音乐被误识别的字），译文给空字符串。',
  '只输出一个 JSON 对象，不要任何解释或 Markdown 代码块：{"items":[{"i":编号,"t":"译文"}, …]}，每个编号都要有，顺序和输入一致。',
].filter(Boolean).join('\n')

/** 从回复里抠出 JSON 对象（容忍 ```json 包裹、前后的废话） */
export function extractJson(text) {
  const s = String(text || '')
  const start = s.indexOf('{')
  const end = s.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('回复里没有 JSON')
  return JSON.parse(s.slice(start, end + 1))
}

function batchPrompt(context, items, timed) {
  const out = []
  if (context.length) {
    out.push('前文（仅供参考，不用输出）：')
    for (const c of context) out.push(`- ${c}`)
  }
  out.push('需要翻译的句子：')
  for (const it of items) out.push(`${it.i}. ${it.text}${timed && it.seconds ? ` [${it.seconds.toFixed(1)}秒]` : ''}`)
  return out.join('\n')
}

async function pool(tasks, n) {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, async () => {
    while (next < tasks.length) {
      const t = tasks[next]
      next += 1
      await t()
    }
  }))
}

const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, k) => arr.slice(k * n, k * n + n))

/**
 * 逐句翻译。lines: [{ text, seconds? }]。返回 { texts: 译文数组（和 lines 对齐；翻不出的为 null）, failed, errors }
 */
export async function translateLines(lines, { from = 'auto', to, timed = false, batchSize = 20, concurrency = 3, signal, onProgress, llm = dshLlm() } = {}) {
  if (!to) throw paramError('要说翻译成哪种语言', `比如：${LANGUAGES.slice(0, 6).map((l) => l.code).join('、')}，或者直接写语种名`)
  const items = lines.map((l, i) => ({ i: i + 1, text: String(l.text ?? '').trim(), seconds: l.seconds }))
  const texts = items.map(() => null)
  const todo = items.filter((it) => it.text)
  let done = 0
  const errors = []
  const system = systemPrompt({ from, to, timed })
  await pool(chunk(todo, batchSize).map((batch) => async () => {
    let missing = batch
    for (let attempt = 0; attempt < 3 && missing.length; attempt += 1) {
      const parts = attempt === 0 ? [missing] : chunk(missing, Math.max(3, Math.ceil(batchSize / (2 * attempt))))
      const still = []
      for (const part of parts) {
        if (signal?.aborted) throw new SpeakError({ kind: 'aborted', summary: '已取消', hint: '' })
        try {
          const first = items.indexOf(part[0])
          const context = items.slice(Math.max(0, first - 3), first).map((x) => x.text).filter(Boolean)
          const json = extractJson(await llm.complete({ system, user: batchPrompt(context, part, timed), maxTokens: 16000, signal }))
          const got = new Map((Array.isArray(json.items) ? json.items : []).map((x) => [Number(x?.i), typeof x?.t === 'string' ? x.t.trim().slice(0, 2000) : null]))
          for (const it of part) {
            const t = got.get(it.i)
            if (typeof t === 'string') {
              texts[it.i - 1] = t
              done += 1
            } else still.push(it)
          }
        } catch (e) {
          if (signal?.aborted) throw e
          errors.push(e.message)
          still.push(...part)
        }
        onProgress?.(done, todo.length)
      }
      missing = still
    }
  }), concurrency)
  return { texts, failed: todo.length - done, errors: [...new Set(errors)].slice(0, 5) }
}

/**
 * 没选声音时，给目标语种挑一个：勾选了的来源里，先免费的、再收费的，第一个说这种语言的声音
 */
export function defaultVoiceFor(to, ids, env) {
  const order = [...(ids ?? onIds(env))].sort((a, b) => (KINDS[getProvider(a)?.kind]?.cost === 'paid') - (KINDS[getProvider(b)?.kind]?.cost === 'paid'))
  for (const id of order) {
    const p = getProvider(id)
    let voices = []
    try {
      voices = p?.voices?.(env) ?? []
    } catch {
      voices = []
    }
    const v = voices.find((x) => (x.lang === to || p.languages?.includes(to)) && !x.clone && !x.designed)
    if (v) return codeOf(p, v)
  }
  return null
}

// —— 翻译配音：一件作品 ——

const jobs = new Map()
let seq = 0
export const jobOf = (id) => jobs.get(String(id)) ?? null

const workOfDir = (dir) => listWorks({ kind: 'project', limit: 300 }).find((w) => w.dir === dir) ?? null
const safeName = (s) => String(s).replace(/[/\\:*?"<>|]+/g, '-').trim().slice(0, 40)

/**
 * 开始一件翻译配音（在后台跑，界面轮询 jobOf）。返回 job。
 * input: { file?（音频、视频）| text?, from, to, voice, name, asrEngine, cwd, confirmed }
 */
export function startTranslate(input, deps = {}) {
  if (!input?.file && !String(input?.text ?? '').trim()) throw paramError('要给一个音频、视频文件，或者一段文字')
  if (!input.to) throw paramError('要说翻译成哪种语言')
  const id = `t${Date.now().toString(36)}${(seq += 1)}`
  const job = { id, state: 'running', step: '准备', done: 0, total: 0, work: null, error: '', hint: '', needConfirm: null, abort: new AbortController() }
  jobs.set(id, job)
  job.promise = runTranslate(input, job, deps).then((r) => Object.assign(job, { state: 'done', step: '好了', ...r })).catch((e) => Object.assign(job, { state: 'error', error: e.message, hint: e.hint ?? '' }))
  return job
}

export function cancelTranslate(id) {
  jobOf(id)?.abort.abort()
}

/** 给界面看的样子（不带 promise、abort） */
export const jobView = (job) => job && { id: job.id, state: job.state, step: job.step, done: job.done, total: job.total, work: job.work, error: job.error, hint: job.hint, needConfirm: job.needConfirm, failed: job.failed ?? 0, kept: job.kept ?? 0 }

async function runTranslate({ file, text, from = 'auto', to, voice, name, asrEngine = 'auto', cwd, confirmed = false }, job, deps) {
  const env = deps.env ?? process.env
  const signal = job.abort.signal
  const llm = deps.llm ?? dshLlm()
  // 没选声音：挑一个说目标语言的；一个都没有就说清楚，不要用中文声音读外语
  if (!voice) {
    voice = defaultVoiceFor(to, undefined, env)
    if (!voice && LANGUAGES.some((l) => l.code === to)) throw new SpeakError({ kind: 'param', summary: `勾选的声音来源里没有说${langName(to)}的声音`, hint: '勾选 Edge（免费，有十几种外语），或者自己选一个声音' })
  }
  const title = safeName(name || `${file ? basename(file, extname(file)) : String(text).trim().slice(0, 12)}-${langName(to)}`) || `翻译-${langName(to)}`
  let created
  let kept = 0
  let failed = 0
  if (file) {
    job.step = '听原声（转写）'
    const heard = await transcribe({ file, engine: asrEngine, language: ['zh', 'en', 'yue', 'ja', 'ko'].includes(from) ? from : 'auto', cwd, signal }, { ...deps, env, waitMs: 600000 })
    if (heard.needConfirm) throw new SpeakError({ kind: 'confirm', summary: '请重新确认本次云端转写', hint: '录音或转写选项已变化，请重新选择文件并确认' })
    signal.throwIfAborted()
    if (heard.status === 'running') throw new SpeakError({ kind: 'engine', summary: '讯飞还在转写这个文件', hint: '过一会儿再点一次，不会重复扣费' })
    if (heard.empty) throw new SpeakError({ kind: 'audio', summary: '原声里没听出文字', hint: heard.hint ?? '' })
    const { cues, durationMs } = await cuesFromTranscript(heard.files.json)
    job.step = `翻译成${langName(to)}`
    job.total = cues.length
    const r = await translateLines(cues.map((c) => ({ text: c.text, seconds: (c.endMs - c.startMs) / 1000 })), { from, to, timed: true, signal, llm, onProgress: (d) => { job.done = d } })
    signal.throwIfAborted()
    failed = r.failed
    if (r.failed === cues.length) throw new SpeakError({ kind: 'engine', summary: '一句都没翻译出来', hint: r.errors[0] ?? '再试一次；还不行就在 DSH 里换个默认模型' })
    // 不是讲话的（译文为空）去掉；翻不出的保留原文，作品里能看到、能改
    const out = []
    cues.forEach((c, k) => {
      const t = r.texts[k]
      if (t === '') return
      if (t === null) kept += 1
      out.push({ ...c, text: t ?? c.text })
    })
    job.step = '按原来的时间排好'
    created = await createTimedProject({ name: title, cues: out, vcn: voice || undefined, durationMs, cwd }, { env })
  } else {
    const sentences = splitSentences(String(text))
    if (!sentences.length) throw paramError('这段文字里没有句子')
    job.step = `翻译成${langName(to)}`
    job.total = sentences.length
    const r = await translateLines(sentences.map((s) => ({ text: s })), { from, to, signal, llm, onProgress: (d) => { job.done = d } })
    signal.throwIfAborted()
    failed = r.failed
    if (r.failed === sentences.length) throw new SpeakError({ kind: 'engine', summary: '一句都没翻译出来', hint: r.errors[0] ?? '再试一次' })
    const out = sentences.map((s, k) => r.texts[k] ?? s).filter((t, k) => r.texts[k] !== '')
    kept = r.texts.filter((t) => t === null).length
    job.step = '建配音工程'
    created = await createProject({ name: title, sentences: out.map((t) => ({ text: t })), vcn: voice || undefined, cwd }, { env })
  }
  const work = workOfDir(created.dir)
  if (!work) throw new SpeakError({ kind: 'engine', summary: '作品建好了，但作品列表里找不到', hint: created.dir })
  job.work = work
  job.step = '合成'
  const exported = await exportWork(work.id, { confirmed, signal }, { ...deps, env })
  return { work, failed, kept, needConfirm: exported.needConfirm ? { paidChars: exported.paidChars } : null }
}
