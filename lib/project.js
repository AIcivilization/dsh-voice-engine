// lib/project.js — 配音工程：以句为单位记录文稿和合成结果，改一句只重配一句
//
// 工程放在 <工作目录>/voice-output/<名字>/，用户能直接看到和备份：
//   manifest.json   文稿、音色、参数、每句的合成记录
//   <名字>.mp3 .srt .ass .vtt
//
// 关键约定（spike/M0-验证报告.md）：
//   - 按句合成，时间轴来自音素时长，音频和读音来自同一次合成（缓存里存在一起）
//   - 没有读音信息的 v2/tts 音色，句子时段按音频字节算，句内按字数估算，并标明来源

import { createHash, randomUUID } from 'node:crypto'
import { constants, copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { localFile, publishFiles, workDirectory, withWorkLock } from './work-files.js'
import { atomicWrite, paths } from './config.js'
import { SpeakError, countChars, describeResult, isCached, pcmDurationMs, planSynth, stripAnnotations, synthesize, writeOutput, xfyunChars } from './speak.js'
import { alignTokens, cuesFromTokens, estimateTokens, polishCues, toAss, toSrt, toVtt, tokenize } from './subtitle.js'
import { defaultVoiceAny, resolveVoice } from './voices.js'
import { parseVoice, planAny, synthesizeAny, wavToPcm } from './engine/index.js'
import { MING_EMOTIONS } from './engine/ming-controls.js'
import { cleanDelivery, fishScript } from './director.js'
import { instructionFor, SOLO_PACES, validDelivery } from './solo-controls.js'
import { chargeChars, hasCapability, isPaid } from './engine/registry.js'
import { addWork } from './works.js'
import { parseRhy, speechSpan } from './xf/rhy.js'
import { timeStretch } from './stretch.js'
import { hasMaterial, mixProject } from './mix.js'

const SCHEMA = 1
const CONCURRENCY = 2
const SPEECH_PAD_MS = 30 // 裁静音时保留一点，避免吃掉字头字尾
const MAX_DRIFT_MS = 200 // 音素合计和音频差这么多，就不能信音素时间了（M0 实测偏差是 0）
const FIT_PAID_LIMIT = 300 // 自动加速重新合成，收费的一次最多多花这么多字
const STOP_KINDS = new Set(['credentials', 'service', 'network', 'clock', 'quota', 'engine', 'source-off', 'volc-trial'])
// 语速、音调、音量只能整个工程一起调：单独调一句，听起来像换了个人（M2 验收实测）
const PROJECT_ONLY = ['speed', 'pitch', 'volume']
export const SUBTITLE_FORMATS = ['srt', 'ass', 'vtt']

const paramError = (summary, hint) => new SpeakError({ kind: 'param', summary, hint })

// —— 切句 ——

/** 按句末标点和换行切句。模型可以自己断句后传 sentences，这里是没传时的默认做法 */
export function splitSentences(text) {
  const out = []
  const push = (s) => {
    const clean = s.trim()
    // 单句超长也得能交给一次只接收短文的语音来源。
    const chars = Array.from(clean)
    for (let i = 0; i < chars.length;) {
      let end = Math.min(chars.length, i + 400)
      if (end < chars.length) {
        for (let j = end - 1; j > i + 260; j -= 1) {
          if (/[，、,：:\s]/u.test(chars[j])) { end = j + 1; break }
        }
      }
      const part = chars.slice(i, end).join('').trim()
      if (/[\p{L}\p{N}]/u.test(part)) out.push(part)
      i = end
    }
  }
  for (const para of String(text ?? '').split(/\r?\n+/)) {
    const chars = [...para]
    let current = ''
    for (let i = 0; i < chars.length; i += 1) {
      current += chars[i]
      // 3.14、v1.2 里的点不是句号
      const ends = /[。！？!?；;]/.test(chars[i]) || (chars[i] === '.' && !/[\p{L}\p{N}]/u.test(chars[i + 1] ?? ''))
      if (!ends) continue
      while (/[。！？!?；;.…”’」』）)]/.test(chars[i + 1] ?? '')) current += chars[(i += 1)]
      push(current)
      current = ''
    }
    push(current)
  }
  return out
}

// —— 音色 ——

/** 工程里存的音色编号：讯飞用原编码，别家「来源:声音」。名字也认 */
export function normalizeVoice(input) {
  if (input === undefined || input === null || String(input).trim() === '') return null
  const parsed = parseVoice(input)
  return parsed.provider === 'xfyun' ? (resolveVoice(parsed.id) ?? parsed.id) : `${parsed.provider}:${parsed.id}`
}

const voiceName = (code) => {
  try {
    return parseVoice(code).name
  } catch {
    return code
  }
}

/** 工程的语速是讯飞的 0–100（50 正常）；别家用倍数 */
const speedRatio = (speed = 50) => Math.min(2, Math.max(0.5, 1 + (speed - 50) / 50))

// —— 存取 ——

const rootOf = (cwd, env) => (cwd ? join(cwd, 'voice-output') : paths(env).output)

const cleanSegment = (s) => String(s ?? '').trim().replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40)

/** 工程名。可以带一层 /（有声书的章节：书名/c01），每段单独清理，.. 之类的会被丢掉，跳不出目录 */
function safeName(name) {
  const clean = String(name ?? '').split('/').map(cleanSegment).filter(Boolean).slice(0, 2).join('/')
  if (!clean) throw paramError('工程名不能为空', '给工程起个名字，比如「宣传片旁白」')
  return clean
}

// 名字里的 / 是子目录：有声书的章节是「书名/c01」
const dirOf = (name, cwd, env) => join(rootOf(cwd, env), ...safeName(name).split('/'))
const manifestPath = (dir) => join(dir, 'manifest.json')

// 任务、改动单与用户确认绑定到具体的稿件和参数。合成进度、自动适配与历史不改变稿件。
export function projectRevision(project) {
  const { sentences, lastBuild, builds, versions, spentChars, updatedAt, ...settings } = project
  const hash = createHash('sha256').update(JSON.stringify(settings))
  for (const { build, fit, speedBoost, ...line } of sentences) {
    if (line.speedFixed) line.speedBoost = speedBoost
    hash.update(JSON.stringify(line))
  }
  return hash.digest('hex')
}

async function loadProject(name, cwd, env) {
  const dir = dirOf(name, cwd, env)
  try {
    if (!await localFile(rootOf(cwd, env), manifestPath(dir))) throw Object.assign(new Error('清单不存在或不是普通文件'), { code: 'ENOENT' })
    const project = JSON.parse(await readFile(manifestPath(dir), 'utf8'))
    if (project?.name !== safeName(name) || !Array.isArray(project.sentences) || !Number.isSafeInteger(project.builds) || project.builds < 0) throw new Error('工程信息无效')
    return { dir, project }
  } catch (error) {
    if (error.code === 'ENOENT') throw paramError(`没有这个工程：${name}`, '用 action=list 查看工程，或用 action=create 新建')
    throw paramError(`工程文件损坏：${manifestPath(dir)}（${error.message}）`, '请用户检查这个文件')
  }
}

async function saveProject(dir, project) {
  project.updatedAt = new Date().toISOString()
  await atomicWrite(manifestPath(dir), JSON.stringify(project, null, 2) + '\n')
}

const workDir = (dir, name) => safeName(name).includes('/') ? dirname(dir) : dir

// —— 词表和每句的实际内容 ——

function checkGlossaryEntry(word, marked) {
  if (stripAnnotations(marked) !== word || marked === word) {
    throw paramError(`词表「${word}」的写法不对：${marked}`, '值是加了读音标注的同一个词，如 "调用": "调[=diao4]用"')
  }
}

export function applyGlossary(text, glossary = {}) {
  const words = Object.keys(glossary).sort((a, b) => b.length - a.length)
  if (!words.length) return text
  const escape = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // 已经带标注的字不再套词表，免得标注叠加
  const pattern = new RegExp(`(?:${words.map(escape).join('|')})(?!\\[=)`, 'g')
  return text.replace(pattern, (w) => glossary[w] ?? w)
}

/** 这句实际用的音色：单句指定的 > 角色表里这个角色的 > 工程默认的 */
export function voiceOf(project, sentence) {
  return sentence.vcn ?? (sentence.role ? project.cast?.[sentence.role] : undefined) ?? project.defaults.vcn
}

/** 这句实际的语速（0–100）：工程的语速，再乘上这句的加速倍数（按字幕时间做时自动加快，或者单独调的） */
export function lineSpeed(project, sentence) {
  const base = project.defaults.speed ?? 50
  const boost = sentence.speedBoost ?? 1
  if (boost === 1) return base
  return Math.max(0, Math.min(100, Math.round(50 + (speedRatio(base) * boost - 1) * 50)))
}

export function emotionOf(project, sentence) {
  return voiceOf(project, sentence)?.startsWith('ming:') ? (sentence.emotion ?? project.defaults.emotion ?? '') : ''
}

/** 是否支持精确倍速。Ming 对整篇采用语速档位，对单句和字幕对齐继续用变速不变调。 */
export function nativeSpeed(vcn) {
  try {
    const provider = parseVoice(vcn).provider
    return provider === 'xfyun' || (hasCapability(provider, 'speed') && !hasCapability(provider, 'speedSteps'))
  } catch {
    return false
  }
}

function effective(project, sentence) {
  const { pitch, volume } = project.defaults
  const vcn = voiceOf(project, sentence)
  return { vcn, speed: nativeSpeed(vcn) ? lineSpeed(project, sentence) : project.defaults.speed, pitch, volume, text: applyGlossary(sentence.text, project.glossary) }
}

/** 每句这次要发什么，和上次比变没变，有没有缓存 */
export async function planSentence(project, sentence, env) {
  const input = effective(project, sentence)
  const provider = parseVoice(input.vcn).provider
  if (provider !== 'xfyun') {
    // 别家：不认读音标注就去掉；只有收费的才算花费
    const body = hasCapability(provider, 'annotate') ? input.text : stripAnnotations(input.text)
    const speed = speedRatio(input.speed)
    const emotion = emotionOf(project, sentence)
    const instruct = instructionFor(input.vcn, sentence.delivery, body)
    const any = await planAny({ voice: input.vcn, text: body, emotion, instruct, speed, format: 'wav' }, env)
    return {
      sentence,
      input,
      plan: { code: any.voice, engine: provider, body: any.body, key: any.key, other: true, speed, emotion, instruct, warnings: body !== input.text ? ['这个来源不认读音标注，已去掉'] : [] },
      changed: sentence.build?.key !== any.key,
      cached: any.cached,
      chars: isPaid(provider) ? chargeChars(provider, provider === 'fish' ? fishScript(any.body, instruct) : any.body) : 0,
    }
  }
  const plan = planSynth(input)
  return {
    sentence,
    input,
    plan,
    changed: sentence.build?.key !== plan.key,
    cached: await isCached(plan.key, env),
    chars: xfyunChars(plan.body),
  }
}

async function planSentences(project, env) {
  const out = []
  for (const sentence of project.sentences) out.push(await planSentence(project, sentence, env))
  return out
}

const scriptChars = (project) => project.sentences.reduce((n, s) => n + countChars(s.text), 0)

// —— 操作 ——

/** 角色表 { 角色: 音色 }：值是 null 或空表示删掉这个角色 */
function normalizeCast(cast, base = {}) {
  const out = { ...base }
  for (const [role, voice] of Object.entries(cast ?? {})) {
    const name = String(role).trim().slice(0, 20)
    if (!name) continue
    if (voice === null || voice === '') delete out[name]
    else out[name] = normalizeVoice(voice)
  }
  return out
}

/** sentences 可以是字符串，也可以是 { text, role }（有声书、分角色对白） */
const slotOf = (slot) => (slot && Number.isFinite(slot.startMs) && Number.isFinite(slot.endMs) && slot.endMs > slot.startMs ? { startMs: Math.round(slot.startMs), endMs: Math.round(slot.endMs) } : null)
const sentenceOf = (s, i) => {
  if (typeof s === 'string') return { id: `s${i + 1}`, text: s.trim() }
  const slot = slotOf(s?.slot)
  if (s?.emotion && !MING_EMOTIONS.includes(s.emotion)) throw paramError(`第 ${i + 1} 句的情绪无效`)
  if (s?.delivery != null && !validDelivery(s.delivery, String(s?.text ?? '').trim())) throw paramError(`第 ${i + 1} 句的情绪注释无效`)
  if (s?.pace != null && !SOLO_PACES.includes(s.pace)) throw paramError(`第 ${i + 1} 句的节奏无效`)
  return {
    id: `s${i + 1}`, text: String(s?.text ?? '').trim(),
    ...(s?.role ? { role: String(s.role).trim().slice(0, 20) } : {}), ...(slot ? { slot } : {}),
    ...(s?.emotion ? { emotion: s.emotion } : {}),
    ...(s?.delivery ? { delivery: cleanDelivery(s.delivery) } : {}),
    ...(s?.pace && s.pace !== 1 ? { pace: s.pace, speedBoost: s.pace } : {}),
  }
}

export async function createProject({ name, sentences, text, sourceText, vcn, emotion, speed, pitch, volume, gapMs, targetSeconds, glossary, cast, timing, cwd }, { env = process.env } = {}) {
  if (emotion && !MING_EMOTIONS.includes(emotion)) throw paramError('未知的 Ming 情绪')
  const dir = dirOf(name, cwd, env)
  return withWorkLock(workDir(dir, name), async () => {
    const list = (Array.isArray(sentences) && sentences.length ? sentences : splitSentences(text)).map(sentenceOf).filter((s) => s.text).map((s, i) => ({ ...s, id: `s${i + 1}` }))
    if (!list.length) throw paramError('工程没有内容', '请传 sentences（已断好的句子，推荐）或 text')
    for (const [word, marked] of Object.entries(glossary ?? {})) checkGlossaryEntry(word, marked)
    const project = {
      schema: SCHEMA,
      name: safeName(name),
      createdAt: new Date().toISOString(),
      // 音色在创建时定下来，免得默认音色变了之后整个工程都要重配
      defaults: { vcn: normalizeVoice(vcn) ?? normalizeVoice(defaultVoiceAny(env)), speed: speed ?? 50, ...(emotion ? { emotion } : {}), pitch: pitch ?? 50, volume: volume ?? 50 },
      cast: normalizeCast(cast),
      gapMs: gapMs ?? null,
      targetMs: targetSeconds ? Math.round(targetSeconds * 1000) : null,
      glossary: glossary ?? {},
      nextId: list.length + 1,
      spentChars: 0,
      builds: 0,
      sentences: list,
      lastBuild: null,
      ...(timing?.mode === 'subtitle' ? { timing: { mode: 'subtitle', maxBoost: Math.min(1.6, Math.max(1, Number(timing.maxBoost) || 1.3)), durationMs: Math.round(Number(timing.durationMs) || 0) } } : {}),
    }
    await workDirectory(dirname(dir))
    try {
      await mkdir(dir, { mode: 0o700 })
    } catch (error) {
      if (error.code === 'EEXIST') throw paramError('工程或目录「' + project.name + '」已经存在', '请换个名字')
      throw error
    }
    await saveProject(dir, project)
    if (!project.name.includes('/')) {
      const inputVtt = /^\s*WEBVTT/.test(sourceText ?? '')
      const source = join(dir, project.timing ? (inputVtt ? '.source.vtt' : '.source.srt') : '.source.txt')
      const original = sourceText || text || (project.timing ? toSrt(list.map(s => ({ ...s.slot, text: s.text }))) : null)
      await writeFile(source, original || list.map(s => s.role ? `${s.role}：${s.text}` : s.text).join('\n'), { mode: 0o600 })
      await addWork({ kind: 'project', key: `project:${dir}`, title: project.name, name: project.name, cwd: cwd ?? null, dir, source, voice: project.defaults.vcn, chars: scriptChars(project), sentences: project.sentences.length }, env)
    }
    return { ok: true, created: true, dir, ...summarize(project) }
  })
}

function summarize(project) {
  return {
    name: project.name,
    vcn: project.defaults.vcn,
    voiceName: voiceName(project.defaults.vcn),
    cast: project.cast ?? {},
    speed: project.defaults.speed,
    ...(project.defaults.emotion ? { emotion: project.defaults.emotion } : {}),
    gapMs: project.gapMs,
    targetMs: project.targetMs,
    chars: scriptChars(project),
    builds: project.builds,
    glossary: project.glossary,
    sentences: project.sentences.map((s) => ({
      id: s.id,
      text: s.text,
      ...(s.vcn !== undefined ? { vcn: s.vcn } : {}),
      ...(s.role !== undefined ? { role: s.role } : {}),
      ...(s.gapAfterMs !== undefined ? { gapAfterMs: s.gapAfterMs } : {}),
      ...(s.slot ? { slot: s.slot } : {}),
      ...(s.emotion ? { emotion: s.emotion } : {}),
      ...(s.speedBoost ? { speedBoost: s.speedBoost } : {}),
      ...(s.build ? { durationMs: s.build.durationMs, startMs: s.build.startMs, endMs: s.build.endMs, readings: s.build.readings, ...(s.build.overflowMs ? { overflowMs: s.build.overflowMs } : {}), ...(s.build.lateMs ? { lateMs: s.build.lateMs } : {}) } : {}),
    })),
    lastBuild: project.lastBuild ? { at: project.lastBuild.at, totalMs: project.lastBuild.totalMs, files: project.lastBuild.files } : null,
    ...(project.timing ? { timing: project.timing } : {}),
  }
}

export async function listProjects({ cwd }, { env = process.env } = {}) {
  const root = rootOf(cwd, env)
  const names = await readdir(root).catch(() => [])
  const projects = []
  for (const name of names) {
    try {
      const p = JSON.parse(await readFile(manifestPath(join(root, name)), 'utf8'))
      projects.push({ name: p.name, sentences: p.sentences.length, chars: scriptChars(p), totalMs: p.lastBuild?.totalMs ?? null, updatedAt: p.updatedAt })
    } catch { /* 不是工程目录 */ }
  }
  return { ok: true, projects }
}

export async function showProject({ name, cwd }, { env = process.env } = {}) {
  const { dir, project } = await loadProject(name, cwd, env)
  return { ok: true, dir, ...summarize(project) }
}

/** 按句修改。edits 里的 op：set（默认）、delete、insert（插到 id 这句后面，不传 id 插到开头） */
export async function editProject({ name, edits, glossary, vcn, speed, pitch, volume, gapMs, targetSeconds, cast, cwd }, { env = process.env, workLock } = {}) {
  const dir = dirOf(name, cwd, env)
  return withWorkLock(workDir(dir, name), async () => {
    const { project } = await loadProject(name, cwd, env)
    for (const edit of edits ?? []) {
      const op = edit.op ?? 'set'
      const index = project.sentences.findIndex((s) => s.id === edit.id)
      if (op === 'insert') {
        if (edit.id && index < 0) throw paramError(`没有这一句：${edit.id}`, '用 action=show 查看句子编号')
        const text = String(edit.text ?? '').trim()
        if (!text) throw paramError('插入的句子是空的', '请传 text')
        const added = { id: `s${project.nextId}`, text }
        project.nextId += 1
        applySentenceFields(added, edit)
        project.sentences.splice(edit.id ? index + 1 : 0, 0, added)
        continue
      }
      if (index < 0) throw paramError(`没有这一句：${edit.id}`, '用 action=show 查看句子编号')
      if (op === 'delete') {
        if (project.sentences.length === 1) throw paramError('不能删掉最后一句', '要废弃整个工程请新建一个')
        project.sentences.splice(index, 1)
        continue
      }
      if (op !== 'set') throw paramError(`不认识的操作：${op}`, 'op 只能是 set、delete、insert')
      applySentenceFields(project.sentences[index], edit)
    }
    for (const [word, marked] of Object.entries(glossary ?? {})) {
      if (marked === null || marked === '') {
        delete project.glossary[word]
      } else {
        checkGlossaryEntry(word, marked)
        project.glossary[word] = marked
      }
    }
    if (vcn !== undefined) project.defaults.vcn = normalizeVoice(vcn) ?? project.defaults.vcn
    if (cast !== undefined) project.cast = normalizeCast(cast, project.cast)
    if (speed !== undefined) project.defaults.speed = speed
    if (pitch !== undefined) project.defaults.pitch = pitch
    if (volume !== undefined) project.defaults.volume = volume
    if (gapMs !== undefined && gapMs !== project.gapMs) {
      project.gapMs = gapMs
      project.mixRev = (project.mixRev ?? 0) + 1
    }
    if (targetSeconds !== undefined) project.targetMs = targetSeconds ? Math.round(targetSeconds * 1000) : null
    await saveProject(dir, project)
    return { ok: true, edited: true, ...(await diffOf(project, env)) }
  }, workLock)
}

function applySentenceFields(sentence, edit) {
  if (edit.text !== undefined) {
    const text = String(edit.text).trim()
    if (!text) throw paramError('句子不能改成空的', '要去掉这一句请用 op=delete')
    sentence.text = text
  }
  const refused = PROJECT_ONLY.filter((key) => edit[key] !== undefined)
  if (refused.length) {
    throw paramError(`不能单独调一句的 ${refused.join('、')}，这样听起来像换了个人`, '要改语气就改这句的文字；要调快慢，用 edit 的顶层 speed 调整个工程')
  }
  if (edit.vcn === null) delete sentence.vcn
  else if (edit.vcn !== undefined) sentence.vcn = normalizeVoice(edit.vcn)
  if (edit.role === null || edit.role === '') delete sentence.role
  else if (edit.role !== undefined) sentence.role = String(edit.role).trim().slice(0, 20)
  if (edit.gapAfterMs === null) delete sentence.gapAfterMs
  else if (edit.gapAfterMs !== undefined) sentence.gapAfterMs = edit.gapAfterMs
}

/** 和上次导出比，哪些句子要重新合成，要花多少字 */
async function diffOf(project, env) {
  const planned = await planSentences(project, env)
  const previous = project.lastBuild?.order ?? []
  const ids = new Set(project.sentences.map((s) => s.id))
  const kindOfChange = (before, after) => {
    if (before === undefined) return 'new'
    if (before === after) return 'params'
    return stripAnnotations(before) === stripAnnotations(after) ? 'reading' : 'text'
  }
  const changed = planned.filter((p) => p.changed).map((p) => {
    const before = p.sentence.build?.text
    const change = kindOfChange(before, p.plan.body)
    // 只改读音时原文一样，要把标注显示出来才看得出改了什么
    const show = change === 'reading' ? (t) => t : stripAnnotations
    return { id: p.sentence.id, change, ...(before !== undefined ? { before: show(before) } : {}), after: show(p.plan.body), cached: p.cached }
  })
  const removed = previous.filter((p) => !ids.has(p.id))
  const oldIds = new Set(previous.map(p => p.id))
  const moved = previous.filter((p) => ids.has(p.id)).map((p) => p.id).join() !== project.sentences.filter((s) => oldIds.has(s.id)).map((s) => s.id).join()
  return {
    name: project.name,
    changed,
    removed,
    reordered: moved,
    mixStale: (project.lastBuild?.mixRev ?? 0) !== (project.mixRev ?? 0),
    unchanged: planned.length - changed.length,
    charsToSynth: planned.filter((p) => !p.cached).reduce((n, p) => n + p.chars, 0),
  }
}

export async function diffProject({ name, cwd }, { env = process.env } = {}) {
  const { project } = await loadProject(name, cwd, env)
  return { ok: true, ...(await diffOf(project, env)) }
}

/** 导出前算花费，工具用它决定要不要请用户确认 */
export async function planBuild({ name, cwd }, { env = process.env } = {}) {
  const { project } = await loadProject(name, cwd, env)
  const planned = await planSentences(project, env)
  const newChars = planned.filter((p) => !p.cached).reduce((n, p) => n + p.chars, 0)
  return { newChars, spentChars: project.spentChars, scriptChars: scriptChars(project),
    revisions: new Map([[project.name, projectRevision(project)]]) }
}

// 使用同一笔报价覆盖全部章节和工作线程。只有实际请求来源时才占用额度。
export function quotedBuild(deps, { revisions, newChars }) {
  let remaining = newChars
  return { ...deps, revisions, beforeSynthesis(voice, cost) {
    deps.beforeSentence?.(voice)
    if (!Number.isSafeInteger(cost) || cost < 0 || cost > remaining) throw paramError('用量已变化，请重新确认再制作')
    deps.beforeSynthesis?.(voice, cost)
    remaining -= cost
  } }
}

// —— 拼接 ——

/** 16 位单声道线性重采样。工程里可能同时有 24k 的超拟人和 16k 的 v2 */
export function resamplePcm(pcm, from, to) {
  if (from === to) return pcm
  const inCount = Math.floor(pcm.length / 2)
  const outCount = Math.round((inCount * to) / from)
  const out = Buffer.alloc(outCount * 2)
  if (!inCount) return out
  for (let i = 0; i < outCount; i += 1) {
    const pos = (i * from) / to
    const left = Math.min(Math.floor(pos), inCount - 1)
    const right = Math.min(left + 1, inCount - 1)
    const frac = pos - left
    const a = pcm.readInt16LE(left * 2)
    const b = pcm.readInt16LE(right * 2)
    out.writeInt16LE(Math.round(a + (b - a) * frac), i * 2)
  }
  return out
}

const msToBytes = (ms, rate) => Math.floor((ms * rate) / 1000) * 2

/**
 * 拼成一条音频，算出每句在成品里的位置。
 * gap 为 null 时保留合成自带的句首句尾静音，听感和 M0 验证过的一致；
 * 设了 gap 就裁掉静音换成固定间隔。v2 没有音素信息，不裁，只加间隔。
 */
// 按旧成品的实际采样点数锁定一句。超过温和变速范围时不截字、不挤走后一句。
function fitLine(buffer, seg, rate) {
  if (!seg.lockMs) return buffer
  const target = seg.lockSamples && seg.lockRate === rate ? seg.lockSamples * 2 : msToBytes(seg.lockMs, rate)
  const factor = buffer.length / target
  if (factor > 1.25 || factor < 0.8 || !Number.isFinite(factor)) {
    throw paramError('改后的句子与原时长差距过大，未覆盖成品', '请调整文字，或取消锁定时长后再试')
  }
  const stretched = timeStretch(buffer, rate, factor)
  if (stretched.length === target) return stretched
  const fitted = Buffer.alloc(target)
  stretched.copy(fitted)
  return fitted
}

export function compose(segments, { gapMs = null } = {}) {
  const rate = Math.max(...segments.map((s) => s.sampleRate))
  const parts = []
  const placed = []
  let bytes = 0
  segments.forEach((seg, i) => {
    const pcm = resamplePcm(seg.pcm, seg.sampleRate, rate)
    const gapAfter = seg.gapAfterMs ?? gapMs
    const gapBefore = i === 0 ? gapMs : (segments[i - 1].gapAfterMs ?? gapMs)
    let from = 0
    let to = pcm.length
    if (seg.speech && gapBefore !== null) from = msToBytes(Math.max(0, seg.speech.startMs - SPEECH_PAD_MS), rate)
    if (seg.speech && gapAfter !== null) to = Math.min(pcm.length, msToBytes(seg.speech.endMs + SPEECH_PAD_MS, rate))
    if (to <= from) { from = 0; to = pcm.length }
    const fromMs = (from / 2 / rate) * 1000
    const startMs = (bytes / 2 / rate) * 1000
    const block = fitLine(pcm.subarray(from, to), seg, rate)
    parts.push(block)
    bytes += block.length
    placed.push({ samples: block.length / 2, startMs: Math.round(startMs), endMs: Math.round((bytes / 2 / rate) * 1000), offsetMs: startMs - fromMs })
    if (i < segments.length - 1 && gapAfter !== null && gapAfter > 0) {
      const silence = Buffer.alloc(msToBytes(gapAfter, rate))
      parts.push(silence)
      bytes += silence.length
    }
  })
  return { pcm: Buffer.concat(parts), sampleRate: rate, placed, totalMs: Math.round((bytes / 2 / rate) * 1000) }
}

const MIN_GAP_MS = 80 // 按字幕时间放时，上一句读完到下一句开始至少隔这么久
const LAST_SLACK_MS = 600 // 最后一句可以比字幕多读这么久

/** 有声的部分（字节）：有音素时间就用它，没有就按音量找 */
function voicedSpan(pcm, rate, speech) {
  if (speech) {
    const from = msToBytes(Math.max(0, speech.startMs - SPEECH_PAD_MS), rate)
    const to = Math.min(pcm.length, msToBytes(speech.endMs + SPEECH_PAD_MS, rate))
    if (to > from) return { from, to }
  }
  const gate = 0.012 * 32768
  let first = -1
  let last = -1
  for (let i = 0; i + 1 < pcm.length; i += 2) {
    if (Math.abs(pcm.readInt16LE(i)) > gate) {
      if (first < 0) first = i
      last = i
    }
  }
  if (first < 0) return { from: 0, to: pcm.length }
  const pad = msToBytes(SPEECH_PAD_MS, rate)
  return { from: Math.max(0, first - pad), to: Math.min(pcm.length, last + 2 + pad) }
}

/** 一句去掉首尾静音后多长 */
export const voicedMs = (pcm, rate, speech) => {
  const { from, to } = voicedSpan(pcm, rate, speech)
  return ((to - from) / 2 / rate) * 1000
}

/**
 * 按字幕时间拼：每句从自己的开始时间放（上一句没读完就接在后面），去掉首尾静音，最后补到原长。
 * 返回每句的位置，还有晚了多少（lateMs）、超出到下一句的时间多少（overflowMs）
 */
export function composeTimed(segments, { durationMs = 0, minGapMs = MIN_GAP_MS } = {}) {
  const rate = Math.max(...segments.map((s) => s.sampleRate))
  const parts = []
  const placed = []
  let bytes = 0
  const nowMs = () => (bytes / 2 / rate) * 1000
  segments.forEach((seg, i) => {
    const pcm = resamplePcm(seg.pcm, seg.sampleRate, rate)
    const { from, to } = voicedSpan(pcm, rate, seg.speech)
    const want = seg.slot ? seg.slot.startMs : nowMs() + minGapMs
    const earliest = i ? nowMs() + minGapMs : 0
    const target = Math.max(want, earliest)
    const pad = msToBytes(target - nowMs(), rate)
    if (pad > 0) {
      parts.push(Buffer.alloc(pad))
      bytes += pad
    }
    const startMs = nowMs()
    const block = fitLine(pcm.subarray(from, to), seg, rate)
    parts.push(block)
    bytes += block.length
    const endMs = nowMs()
    const next = segments.slice(i + 1).find((x) => x.slot)?.slot
    const roomEnd = next ? next.startMs - minGapMs : seg.slot ? seg.slot.endMs + LAST_SLACK_MS : endMs
    placed.push({
      samples: block.length / 2,
      startMs: Math.round(startMs),
      endMs: Math.round(endMs),
      offsetMs: startMs - (from / 2 / rate) * 1000,
      lateMs: seg.slot ? Math.max(0, Math.round(startMs - seg.slot.startMs)) : 0,
      overflowMs: Math.max(0, Math.round(endMs - roomEnd)),
    })
  })
  const tail = msToBytes(durationMs - nowMs(), rate)
  if (tail > 0) {
    parts.push(Buffer.alloc(tail))
    bytes += tail
  }
  return { pcm: Buffer.concat(parts), sampleRate: rate, placed, totalMs: Math.round(nowMs()) }
}

// 润色的节奏是首选值。时间不足时仍可自动加快，挪出空隙后恢复首选节奏。
export function timedPace(naturalMs, preferred, slot, next, maxBoost = 1.3) {
  const room = Math.max(300, (next ? next.startMs - MIN_GAP_MS : slot.endMs + LAST_SLACK_MS) - slot.startMs)
  return naturalMs > room * preferred ? Math.min(maxBoost, Math.ceil((naturalMs / room) * 100) / 100 + 0.03) : preferred
}

/**
 * 按字幕时间做：读不完的句子加快一点（最多 maxBoost 倍）；以前加快过、现在放得下的放慢回来。
 * 改了倍数的句子返回出来，由调用方重新合成。手动定过语速（speedFixed）的不动
 */
export function fitBoosts(project, planned, results) {
  const maxBoost = project.timing?.maxBoost ?? 1.3
  const changed = []
  planned.forEach((p, i) => {
    const s = p.sentence
    if (!s.slot || s.lockMs || s.speedFixed || !results[i]) return
    const r = results[i]
    const parsed = r.rhy ? parseRhy(r.rhy) : null
    const d = voicedMs(r.pcm, r.sampleRate, parsed ? speechSpan(parsed) : null)
    const next = planned.slice(i + 1).find((x) => x.sentence.slot)?.sentence.slot
    const current = s.speedBoost ?? 1
    // 不加速时多长：记住第一次量到的，免得每次导出都在加速后的长度上再算一遍、越调越快
    const sig = `${voiceOf(project, s)}|${s.text}|${project.defaults.speed}|${emotionOf(project, s)}`
    // 本机克隆在拼接时才变速，此处拿到的是原速音频。
    const atNormal = !nativeSpeed(voiceOf(project, s)) ? d : s.fit?.sig === sig ? s.fit.naturalMs : d * current
    s.fit = { sig, naturalMs: Math.round(atNormal) }
    const target = timedPace(atNormal, s.pace ?? 1, s.slot, next, maxBoost)
    if (Math.abs(target - current) < 0.03) return
    if (target === 1) delete s.speedBoost
    else s.speedBoost = target
    changed.push(i)
  })
  return changed
}

// —— 导出 ——

/** 一句的字幕，时间相对这句音频的开头 */
export function sentenceCues(text, result, { maxWidth } = {}) {
  const tokens = tokenize(text)
  const parsed = result.rhy ? parseRhy(result.rhy) : null
  const audioMs = pcmDurationMs(result.pcm, result.sampleRate)
  let report = { missed: [], extra: [], lost: false }
  let source = 'phoneme'
  let driftMs = 0
  if (parsed?.units.length) {
    report = alignTokens(tokens, parsed.units)
    driftMs = Math.round(Math.abs(parsed.totalMs - audioMs))
    if (report.lost || driftMs > MAX_DRIFT_MS) source = 'estimate'
  } else {
    source = 'bytes'
    estimateTokens(tokens, 0, Math.round(audioMs))
  }
  return { cues: cuesFromTokens(tokens, { maxWidth }), report, source, driftMs }
}

function shift(cues, offsetMs) {
  const move = (ms) => Math.round(ms + offsetMs)
  return cues.map((c) => ({ ...c, startMs: move(c.startMs), endMs: move(c.endMs), words: c.words.map((w) => ({ ...w, startMs: move(w.startMs), endMs: move(w.endMs) })) }))
}

function durationCheck(project, totalMs) {
  if (!project.targetMs) return { ok: true, skipped: true, actualMs: totalMs }
  const tolerance = Math.max(1000, project.targetMs * 0.03)
  const deltaMs = totalMs - project.targetMs
  return { ok: Math.abs(deltaMs) <= tolerance, actualMs: totalMs, targetMs: project.targetMs, deltaMs, toleranceMs: Math.round(tolerance) }
}

function coverageCheck(records, cues) {
  const problems = []
  for (const r of records) {
    if (r.durationMs <= 0) problems.push(`${r.id} 没有音频`)
    if (r.report.missed.length) problems.push(`${r.id} 可能漏读：${r.report.missed.join('')}`)
    if (r.report.extra.length) problems.push(`${r.id} 读音里有原文没有的内容：${r.report.extra.join('')}`)
    if (r.report.lost) problems.push(`${r.id} 读音和原文对不上，这句字幕时间不准`)
    if (r.driftMs > MAX_DRIFT_MS) problems.push(`${r.id} 音素时长和音频差 ${r.driftMs} 毫秒，这句字幕时间不准`)
  }
  cues.forEach((c, i) => {
    if (i && c.startMs < cues[i - 1].endMs) problems.push(`字幕 ${i} 和 ${i + 1} 时间重叠`)
  })
  return { ok: problems.length === 0, problems }
}

/** 讯飞以外的来源合成一句，变成和讯飞结果一样的形状（PCM），好拼接 */
async function synthesizeOther(p, signal, deps) {
  const r = await synthesizeAny({ voice: p.input.vcn, text: p.plan.body, emotion: p.plan.emotion, instruct: p.plan.instruct, speed: p.plan.speed, format: 'wav', signal }, deps)
  const decoded = wavToPcm(r.audio)
  if (!decoded) throw new SpeakError({ kind: 'engine', summary: `${voiceName(p.input.vcn)} 给的是 ${r.format}，拼接要 wav`, hint: '装 ffmpeg（brew install ffmpeg）后再导出' })
  return { ...decoded, rhy: null, cached: r.cached, charged: r.charged, vcn: r.voice, text: p.plan.body, warnings: [...(p.plan.warnings ?? []), ...(r.warnings ?? [])] }
}

const describeAny = (r) => (r.rhy !== undefined && r.rhy === null && r.vcn && String(r.vcn).includes(':')
  ? { durationMs: Math.round(pcmDurationMs(r.pcm, r.sampleRate)), warnings: r.warnings ?? [] }
  : describeResult(r))

export async function buildProject({ name, formats, audioFormat = 'mp3', karaoke = false, portrait = false, maxWidth, cwd, signal }, deps = {}) {
  const env = deps.env ?? process.env
  const dir = dirOf(name, cwd, env)
  return withWorkLock(workDir(dir, name), async () => {
    const { project } = await loadProject(name, cwd, env)
    if (!['mp3', 'wav'].includes(audioFormat)) throw paramError('只支持 mp3 和 wav')
    if (deps.revisions && deps.revisions.get(project.name) !== projectRevision(project)) throw paramError('文稿或音色已更新，请重新提交制作')
    // 试听时只在内存改一句，共用实际导出流程（含配乐和时间），不写作品清单或成品。
    const preview = deps.previewLine
    if (preview) {
      const line = project.sentences.find(s => s.id === preview.id)
      if (!line?.build || line.text !== preview.before || line.build.key !== preview.key) throw paramError('原文已变，请刷新后重试')
      line.text = preview.text
      line.lockMs = preview.lockMs
      line.lockSamples = preview.lockSamples
      line.lockRate = preview.lockRate
    }
    const wanted = (formats?.length ? formats : ['srt']).map((f) => String(f).toLowerCase())
    const unknown = wanted.filter((f) => !SUBTITLE_FORMATS.includes(f))
    if (unknown.length) throw paramError(`不支持的字幕格式：${unknown.join('、')}`, `可选：${SUBTITLE_FORMATS.join('、')}`)

    for (const material of project.materials ?? []) {
      if (!await localFile(join(dir, 'materials'), material.file)) throw paramError('找不到已导入的素材，请重新导入')
    }
    const planned = await planSentences(project, env)
    if (preview) {
      if (planned.some(p => p.sentence.id !== preview.id && (!p.cached || p.changed))) throw paramError('其他句子的音频未就绪，请先生成当前版本')
      if (planned.some(p => p.chars && !p.cached) && !preview.confirmed) throw paramError('试听会用收费额度，请先确认')
    }
    const render = (p) => {
      const guarded = { ...deps, beforeSynthesis() {
        signal?.throwIfAborted()
        if (preview && (p.sentence.id !== preview.id || (p.chars && !preview.confirmed))) throw paramError('试听条件已变化，请重新确认')
        deps.beforeSynthesis?.(p.input.vcn, p.chars)
      } }
      return p.plan.other ? synthesizeOther(p, signal, guarded) : synthesize({ ...p.input, signal }, guarded)
    }
    const results = new Array(planned.length)
    const failed = []
    let stopped = null
    let next = 0
    const worker = async () => {
      while (next < planned.length && !stopped && !signal?.aborted) {
        const index = next
        next += 1
        const p = planned[index]
        try {
          deps.beforeSentence?.(p.input.vcn)
          results[index] = await render(p)
          deps.onSentence?.({ chars: countChars(p.plan.body), cached: results[index].cached })
        } catch (error) {
          if (!(error instanceof SpeakError)) {
            stopped = 'engine'
            throw error
          }
          if (deps.stopOnFailure) stopped = error.kind
          failed.push({ id: p.sentence.id, text: stripAnnotations(p.plan.body), kind: error.kind, error: error.message, hint: error.hint, alternatives: error.alternatives })
          if (STOP_KINDS.has(error.kind)) stopped = error.kind
        }
      }
    }
    const workers = await Promise.allSettled(Array.from({ length: CONCURRENCY }, worker))
    const rejected = workers.find(w => w.status === 'rejected')
    if (rejected) throw rejected.reason

    let spent = planned.reduce((n, p, i) => n + (results[i] && !results[i].cached ? p.chars : 0), 0)
    project.spentChars += spent
    if (failed.length || stopped || signal?.aborted) {
      if (!preview) await saveProject(dir, project)
      return {
        ok: false,
        kind: failed[0]?.kind ?? 'aborted',
        error: failed.length ? `${failed.length} 句合成失败，没有导出` : '已中止，没有导出',
        hint: failed[0]?.hint ?? '再次调用 build 继续，已合成的句子不重复扣量',
        failed,
        ...(failed[0]?.alternatives?.length ? { alternatives: failed[0].alternatives } : {}),
        doneSentences: results.filter(Boolean).length,
        totalSentences: planned.length,
        chars: spent,
      }
    }

    // 按字幕时间做：读不完的句子加快一点重新合成一遍（只这些句子；收费的这一步最多多花 FIT_PAID_LIMIT 字）
    const timed = project.timing?.mode === 'subtitle'
    const fitted = []
    if (timed && !preview && !signal?.aborted) {
      const previous = planned.map(p => p.sentence.speedBoost)
      const restoreBoost = i => {
        if (previous[i] === undefined) delete planned[i].sentence.speedBoost
        else planned[i].sentence.speedBoost = previous[i]
      }
      const redo = fitBoosts(project, planned, results)
      if (redo.length) {
        const replanned = await planSentences(project, env)
        let paidBudget = deps.beforeSynthesis ? 0 : FIT_PAID_LIMIT
        for (const i of redo) {
          if (signal?.aborted) break
          const p = replanned[i]
          deps.beforeSentence?.(p.input.vcn)
          if (!nativeSpeed(p.input.vcn)) {
            // 不能调语速的来源：不用重新合成，下面拼接时直接变速
            planned[i] = { ...p, changed: true }
            fitted.push(p.sentence.id)
            continue
          }
          if (p.chars && !p.cached && p.chars > paidBudget) { restoreBoost(i); continue } // 太贵就不自动加速，标出来让人决定
          try {
            const r = await render(p)
            if (!r.cached) {
              spent += p.chars
              project.spentChars += p.chars
              paidBudget -= p.chars
            }
            planned[i] = { ...p, changed: true }
            results[i] = r
            fitted.push(p.sentence.id)
          } catch (error) {
            if (!(error instanceof SpeakError)) throw error
            restoreBoost(i) // 加速失败时，保留与实际音频一致的参数
          }
        }
      }
    }

    // 不能调语速的来源，要加快的句子在这里变速不变调
    planned.forEach((p, i) => {
      const boost = p.sentence.speedBoost
      if (boost && boost !== 1 && results[i] && !nativeSpeed(p.input.vcn)) results[i] = { ...results[i], pcm: timeStretch(results[i].pcm, results[i].sampleRate, boost), rhy: null }
    })

    const segments = planned.map((p, i) => {
      const r = results[i]
      const parsed = r.rhy ? parseRhy(r.rhy) : null
      return { pcm: r.pcm, sampleRate: r.sampleRate, lockMs: p.sentence.lockMs, lockSamples: p.sentence.lockSamples, lockRate: p.sentence.lockRate, speech: parsed ? speechSpan(parsed) : null, gapAfterMs: p.sentence.gapAfterMs ?? null, slot: p.sentence.slot ?? null }
    })
    let { pcm, sampleRate, placed, totalMs } = timed ? composeTimed(segments, { durationMs: project.timing.durationMs }) : compose(segments, { gapMs: project.gapMs })
    // 素材轨（音乐、音效、录音）混到人声下面
    let mix = null
    if (hasMaterial(project) || project.voiceGainDb) {
      mix = await mixProject(project, { pcm, sampleRate }, placed, env)
      pcm = mix.pcm
      totalMs = mix.totalMs
    }

    if (preview) {
      const at = placed[planned.findIndex(p => p.sentence.id === preview.id)]
      return { ok: true, sampleRate, pcm: pcm.subarray(msToBytes(Math.max(0, at.startMs - 2000), sampleRate), msToBytes(at.endMs + 2000, sampleRate)), chars: spent }
    }

    let cues = []
    const records = planned.map((p, i) => {
      const r = results[i]
      const { cues: own, report, source, driftMs } = sentenceCues(p.plan.body, r, { maxWidth })
      let local = shift(own, placed[i].offsetMs)
      if (p.sentence.lockMs && local.length) {
        const { startMs, endMs } = placed[i]
        const factor = (endMs - startMs) / Math.max(1, local.at(-1)?.endMs - startMs)
        const align = ms => Math.round(Math.min(endMs, Math.max(startMs, startMs + (ms - startMs) * factor)))
        const adjusted = c => ({ ...c, startMs: align(c.startMs), endMs: align(c.endMs) })
        local = local.map(c => ({ ...adjusted(c), words: c.words.map(adjusted) }))
      }
      cues = cues.concat(local)
      const described = describeAny(r)
      p.sentence.build = {
        key: p.plan.key,
        text: p.plan.body,
        vcn: p.plan.code,
        engine: p.plan.engine,
        durationMs: described.durationMs,
        samples: placed[i].samples, sampleRate,
        startMs: placed[i].startMs,
        endMs: placed[i].endMs,
        ...(placed[i].overflowMs ? { overflowMs: placed[i].overflowMs } : {}),
        ...(placed[i].lateMs ? { lateMs: placed[i].lateMs } : {}),
        ...(described.readings ? { readings: described.readings } : {}),
        timing: source,
      }
      return { id: p.sentence.id, durationMs: described.durationMs, readings: described.readings, changed: p.changed, report, source, driftMs, warnings: r.warnings ?? [] }
    })
    cues = polishCues(cues)

    const base = project.title ? cleanSegment(project.title) || project.name.split('/').pop() : project.name.split('/').pop()
    if (signal?.aborted) return { ok: false, kind: 'aborted', error: '已停止，合成的片段已缓存' }
    if (project.lastBuild?.files) {
      // 对旧版的可播放文件也做快照。后续改稿不会覆盖这些副本。
      const old = project.lastBuild
      const backup = join(dir, '.versions', String(project.builds))
      await workDirectory(join(dir, '.versions'))
      await workDirectory(backup)
      const archived = {}
      for (const [key, path] of Object.entries(old.files)) {
        if (typeof path !== 'string' || dirname(path) !== dir || !await localFile(dir, path)) continue
        if (!['audio', ...SUBTITLE_FORMATS].includes(key) || !['mp3', 'wav', 'srt', 'ass', 'vtt'].includes(path.split('.').pop())) continue
        const target = join(backup, `${base}.${path.split('.').pop()}`)
        try {
          const tmp = join(backup, '.' + key + '.tmp-' + randomUUID())
          await copyFile(path, tmp, constants.COPYFILE_EXCL)
          try { await rename(tmp, target) } finally { await rm(tmp, { force: true }) }
          archived[key] = target
        } catch (e) { if (e.code !== 'ENOENT') throw e }
      }
      if (archived.audio) {
        project.versions ??= []
        project.versions.push({ number: project.builds, at: old.at, totalMs: old.totalMs, files: archived })
      }
    }
    const stage = await mkdtemp(join(dir, '.render-'))
    let files, audio, checks, timing
    let publishing = false
    try {
      audio = await writeOutput({ pcm, sampleRate }, { file: join(stage, `${base}.${audioFormat}`), format: audioFormat }, env)
      const staged = { audio: audio.file }
      for (const format of wanted) {
        const content = format === 'srt' ? toSrt(cues) : format === 'vtt' ? toVtt(cues) : toAss(cues, { karaoke, portrait })
        staged[format] = join(stage, `${base}.${format}`)
        await writeFile(staged[format], content)
      }

      files = Object.fromEntries(Object.entries(staged).map(([key, path]) => [key, join(dir, basename(path))]))
      checks = {
        duration: durationCheck(project, totalMs),
        coverage: coverageCheck(records, cues),
      }
      timing = { phoneme: 0, bytes: 0, estimate: 0 }
      for (const r of records) timing[r.source] += 1
      project.builds += 1
      project.lastBuild = {
        at: new Date().toISOString(),
        totalMs,
        files,
        checks,
        order: project.sentences.map((s) => ({ id: s.id, text: stripAnnotations(s.text) })),
        mixRev: project.mixRev ?? 0,
      }
      await saveProject(stage, project)
      const changes = Object.entries(staged).map(([key, path]) => [path, files[key]])
      changes.push([manifestPath(stage), manifestPath(dir)])
      publishing = true
      await publishFiles(stage, changes, signal)
    } finally {
      if (!publishing) await rm(stage, { force: true, recursive: true })
    }

    const changed = records.filter((r) => r.changed)
    if (!project.name.includes('/')) await addWork({ kind: 'project', key: `project:${dir}`, title: project.name, name: project.name, cwd: cwd ?? null, dir, file: files.audio, files, versions: project.versions, voice: project.defaults.vcn, durationMs: totalMs, chars: scriptChars(project), sentences: records.length }, env)
    return {
      ok: true,
      built: true,
      name: project.name,
      dir,
      files,
      totalMs,
      sentences: records.length,
      cues: cues.length,
      resynthesized: changed.map((r) => r.id),
      ...(timed ? {
        timed: {
          sped: fitted,
          overflow: planned.map((p, i) => ({ id: p.sentence.id, overflowMs: placed[i].overflowMs, lateMs: placed[i].lateMs, speedBoost: p.sentence.speedBoost ?? 1 })).filter((x) => x.overflowMs > 0),
        },
      } : {}),
      reused: records.length - changed.length,
      chars: spent,
      spentChars: project.spentChars,
      builds: project.builds,
      timing,
      maxDriftMs: Math.max(...records.map((r) => r.driftMs)),
      checks,
      // 只给这次变了的句子的读音：没变的上次已经查过，省上下文
      pronunciation: changed.filter((r) => r.readings?.includes('[')).map((r) => ({ id: r.id, readings: r.readings })),
      warnings: [...new Set(records.flatMap((r) => r.warnings)), ...(audio.note ? [audio.note] : [])],
    }
  }, deps.workLock)
}
