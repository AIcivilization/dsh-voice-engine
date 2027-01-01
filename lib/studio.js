// lib/studio.js — AI 驱动的声音作品：一套操作，人和 AI 共用
//
// 作品 = 最近作品里的一个配音工程或一本有声书。每句台词有个编号：工程里是 s3，有声书里是 c01/s3（章/句）。
//
// 改东西只有一条路：
//   1. 操作（ops）：「挑出哪些 + 做什么」，比如 { op: 'voice', select: { roles: ['阿明'] }, voice: 'ming:灵楷' }
//   2. 改动单（proposal）：AI 交上来的一组操作，可以有几个方案（variants）。先算出改哪几句、前后什么样、要花多少钱，
//      这时什么都没改、没花钱
//   3. 收下（accept）：备份要改的文件，写进去，记一步历史；免费的马上重新合成改过的句子，收费的等用户点导出
//   4. 撤销（undo）：把备份放回去，按缓存重新合成（合成过的不再花钱）
// 人在界面上直接改，也是 1 → 3，只是不经过改动单。
//
// 状态记在作品目录的 studio.json：{ rev, proposals, history }。rev 每变一次加一，界面靠它知道 AI 改了东西。

import { createHash, randomBytes } from 'node:crypto'
import { constants, copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { localFile, publishFiles, workDirectory, withWorkLock as withLock } from './work-files.js'
import { atomicWrite, settingsCached } from './config.js'
import { SpeakError, countChars, xfyunChars } from './speak.js'
import { parseVoice } from './engine/index.js'
import { cleanDelivery } from './director.js'
import { supportsNotes, validDelivery } from './solo-controls.js'
import { MING_EMOTIONS } from './engine/ming-controls.js'
import { isPaid } from './engine/registry.js'
import { buildProject, diffProject, normalizeVoice, projectRevision, quotedBuild, emotionOf, voiceOf } from './project.js'
import { buildBook, projectName } from './book.js'
import { getWork } from './works.js'
import { runChecks } from './checks.js'
import { LIMITS, TRACK_KINDS, describeTracks, probeMaterial } from './mix.js'

export const NARRATOR = '旁白'
const MAX_PROPOSALS = 20
const MAX_HISTORY = 30
const MAX_MARKS = 200
const MAX_CHANGES_SHOWN = 300
const OPS = ['voice', 'replaceVoice', 'cast', 'role', 'mergeRole', 'text', 'replace', 'delete', 'insert', 'emotion', 'delivery', 'speed', 'speedLine', 'slot', 'shift', 'clipAdd', 'clipSet', 'clipDelete', 'trackSet', 'trackDelete', 'voiceGain', 'pinAll']

const paramError = (summary, hint = '') => new SpeakError({ kind: 'param', summary, hint })
const clone = (v) => JSON.parse(JSON.stringify(v))
const newId = (prefix) => `${prefix}${randomBytes(4).toString('hex')}`

async function writeJson(file, value) {
  await atomicWrite(file, JSON.stringify(value, null, 2) + '\n')
}
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'))

// —— 同一件作品一次只做一件事 ——
// —— 作品 → 一组工程（有声书每章一个） ——

export function workOf(id) {
  const work = getWork(id)
  if (!work) throw paramError('没有这件作品', '用 voice_studio 的 action=list 看最近的作品')
  if (work.kind !== 'project' && work.kind !== 'book') throw paramError('这件作品不能编辑', '只有配音工程和有声书能改')
  return work
}

/** 读出作品现在的样子：{ work, book?, units: [{ key, title, name, file, project }] } */
async function loadState(work, onlyChapter) {
  if (work.kind === 'project') {
    const file = join(work.dir, 'manifest.json')
    if (!await localFile(work.dir, file)) throw paramError('工程文件不在了', work.dir)
    const project = await readJson(file)
    if (project?.name !== work.name || !Array.isArray(project.sentences)) throw paramError('工程信息无效')
    return { work, units: [{ key: '', title: work.title, name: work.name, file, project }] }
  }
  const bookPath = join(work.dir, 'book.json')
  if (!await localFile(work.dir, bookPath)) throw paramError('有声书文件不在了', work.dir)
  const book = await readJson(bookPath).catch(() => { throw paramError('有声书文件不在了', work.dir) })
  if (book?.name !== work.name || !Array.isArray(book.chapters)) throw paramError('书稿信息无效')
  const units = []
  for (const ch of book.chapters) {
    if (!/^c\d+$/.test(ch?.id)) throw paramError('章节编号无效')
    if (onlyChapter != null && ch.id !== (onlyChapter || book.chapters[0]?.id) && ch.title !== onlyChapter) continue
    const file = join(work.dir, ch.id, 'manifest.json')
    if (!await localFile(work.dir, file)) throw paramError('章节文件无效')
    const project = await readJson(file)
    if (project?.name !== projectName(book, ch) || !Array.isArray(project.sentences)) throw paramError('章节内容无效')
    units.push({ key: ch.id, title: ch.title, name: project.name, file, project })
  }
  return { work, book, bookPath, units }
}

function revisionOf(state, revisions = new Map()) {
  const hash = createHash('sha256')
  for (const unit of state.units) {
    const revision = projectRevision(unit.project)
    revisions.set(unit.name, revision)
    hash.update(revision)
  }
  return hash.digest('hex')
}

const lineId = (unit, s) => (unit.key ? `${unit.key}/${s.id}` : s.id)
const roleOf = (s) => s.role || NARRATOR

const voiceInfo = (code) => {
  if (!code) return { code: '', name: '' }
  try {
    const p = parseVoice(code)
    return { code, name: p.name, provider: p.provider, paid: isPaid(p.provider) }
  } catch {
    return { code, name: code, provider: '', paid: false }
  }
}

/** 名字、编号、不带前缀的名字都认 */
function voiceMatches(code, wanted) {
  if (!code) return false
  const v = voiceInfo(code)
  return wanted.some((w) => {
    const s = String(w ?? '').trim()
    return s && (s === code || s === v.name || code.endsWith(`:${s}`) || safeNormalize(s) === code)
  })
}
function safeNormalize(v) {
  try {
    return normalizeVoice(v)
  } catch {
    return null
  }
}
function voiceArg(v, what = '音色') {
  if (v === null || v === '' || v === undefined) return null
  try {
    const code = normalizeVoice(v)
    parseVoice(code) // 带前缀但不存在的，这里报错
    return code
  } catch (error) {
    throw paramError(`${what}不对：${v}（${error.message}）`, '用 voice_voices 查可用的编号，或者写音色名')
  }
}

// —— 挑句子 ——

/**
 * select：{ ids, chapters, roles, voices, text, all }，几项同时给就是「并且」。
 * ids 是句子编号（工程 s3，有声书 c01/s3）；roles 里「旁白」指没有角色的句子；voices 按实际用的声音挑（编号或名字）。
 */
function matcher(select, state) {
  const sel = select ?? {}
  const keys = ['ids', 'chapters', 'roles', 'voices', 'text', 'startMs', 'endMs', 'all'].filter((k) => sel[k] !== undefined && sel[k] !== null && !(Array.isArray(sel[k]) && !sel[k].length) && sel[k] !== '')
  if (!keys.length) throw paramError('没说要改哪些句子', 'select 至少给一项：ids、roles、voices、text、chapters，或 all: true')
  const start = sel.startMs ?? 0
  const end = sel.endMs ?? Number.MAX_SAFE_INTEGER
  if (!Number.isFinite(start) || start < 0 || !Number.isFinite(end) || end <= start) throw paramError('时间范围不正确，请用毫秒表示起点和终点')
  const ids = sel.ids ? new Set(sel.ids.map(String)) : null
  const chapters = sel.chapters ? new Set(sel.chapters.map(String)) : null
  const roles = sel.roles ? sel.roles.map((r) => (String(r).trim() || NARRATOR)) : null
  return (unit, s) => {
    if (ids && !ids.has(lineId(unit, s)) && !(!unit.key && ids.has(s.id))) return false
    if (chapters && !chapters.has(unit.key) && !chapters.has(unit.title)) return false
    if (roles && !roles.includes(roleOf(s))) return false
    if (sel.voices && !voiceMatches(voiceOf(unit.project, s), sel.voices)) return false
    if (sel.startMs != null || sel.endMs != null) {
      const time = s.build ?? s.slot
      if (!time || time.endMs <= start || time.startMs >= end) return false
    }
    if (sel.text && !s.text.includes(String(sel.text))) return false
    return true
  }
}

function eachSelected(state, select, fn) {
  const match = matcher(select, state)
  let n = 0
  for (const unit of state.units) {
    for (const s of [...unit.project.sentences]) {
      if (match(unit, s)) {
        fn(unit, s)
        n += 1
      }
    }
  }
  return n
}

function findLine(state, id) {
  for (const unit of state.units) {
    const s = unit.project.sentences.find((x) => lineId(unit, x) === id || (!unit.key && x.id === id))
    if (s) return { unit, s }
  }
  throw paramError(`没有这一句：${id}`, '用 action=lines 看句子编号')
}

// —— 操作 ——

/** 素材轨的操作改哪个工程：有声书要说是哪一章 */
function unitFor(state, op) {
  if (state.units.length === 1 && !state.book) return state.units[0]
  const unit = state.units.find((u) => u.key === op.chapter || u.title === op.chapter)
  if (!unit) throw paramError('有声书要给 chapter（哪一章）', '比如 chapter: "c01"')
  return unit
}

const inRange = (v, [lo, hi], what) => {
  const n = Number(v)
  if (!Number.isFinite(n) || n < lo || n > hi) throw paramError(`${what}要在 ${lo} 到 ${hi} 之间`)
  return Math.round(n * 10) / 10
}
const KIND_NAMES = { music: '音乐', sfx: '音效', recording: '录音' }

function findClip(p, clipId) {
  for (const t of p.tracks ?? []) {
    const c = (t.clips ?? []).find((x) => x.id === clipId)
    if (c) return { track: t, clip: c }
  }
  throw paramError(`没有这段素材：${clipId}`, '用 action=read 看素材轨')
}
function findTrack(p, ref) {
  const t = (p.tracks ?? []).find((x) => x.id === ref || x.name === ref)
  if (!t) throw paramError(`没有这条轨：${ref}`)
  return t
}

/** 素材片段的参数（startMs、inMs、outMs、gainDb、fadeInMs、fadeOutMs、muted） */
function setClipFields(clip, op, material) {
  if (op.startMs !== undefined) clip.startMs = Math.max(0, Math.round(Number(op.startMs) || 0))
  if (op.inMs !== undefined) clip.inMs = Math.max(0, Math.round(Number(op.inMs) || 0))
  if (op.outMs !== undefined) clip.outMs = op.outMs === null ? null : Math.round(Number(op.outMs))
  const end = clip.outMs ?? material.durationMs
  if (end > material.durationMs + 5) throw paramError(`素材只有 ${(material.durationMs / 1000).toFixed(1)} 秒，outMs 太大`)
  if ((clip.inMs ?? 0) >= end - 20) throw paramError('裁得只剩不到一点了：inMs 要比 outMs 小')
  if (op.gainDb !== undefined) clip.gainDb = inRange(op.gainDb, LIMITS.gainDb, '音量（dB）')
  if (op.fadeInMs !== undefined) clip.fadeInMs = inRange(op.fadeInMs, LIMITS.fadeMs, '淡入（毫秒）')
  if (op.fadeOutMs !== undefined) clip.fadeOutMs = inRange(op.fadeOutMs, LIMITS.fadeMs, '淡出（毫秒）')
  if (op.muted !== undefined) clip.muted = Boolean(op.muted)
}

function mixOp(state, op) {
  const unit = unitFor(state, op)
  const p = unit.project
  p.tracks ??= []
  p.materials ??= []
  switch (op.op) {
    case 'voiceGain':
      p.voiceGainDb = inRange(op.gainDb, LIMITS.gainDb, '人声音量（dB）')
      break
    case 'clipAdd': {
      const material = p.materials.find((m) => m.id === op.material || m.file === op.material || m.name === op.material)
      if (!material) throw paramError(`没有这个素材：${op.material}`, '先 import_audio 导入，用返回的素材编号')
      let track = op.track ? (p.tracks.find((t) => t.id === op.track || t.name === op.track)) : null
      if (!track) {
        const kind = TRACK_KINDS.includes(op.kind) ? op.kind : 'music'
        if (p.tracks.length >= LIMITS.tracks) throw paramError(`最多 ${LIMITS.tracks} 条素材轨`)
        track = { id: `t${(p.trackSeq ?? 0) + 1}`, name: String(op.track || KIND_NAMES[kind]).slice(0, 20), kind, gainDb: 0, muted: false, duck: kind === 'music', clips: [] }
        p.trackSeq = (p.trackSeq ?? 0) + 1
        p.tracks.push(track)
      }
      if (p.tracks.reduce((n, t) => n + t.clips.length, 0) >= LIMITS.clips) throw paramError(`最多 ${LIMITS.clips} 段素材`)
      const clip = { id: `c${(p.clipSeq ?? 0) + 1}`, material: material.id, startMs: 0, inMs: 0, outMs: null, gainDb: 0, fadeInMs: 0, fadeOutMs: 0 }
      p.clipSeq = (p.clipSeq ?? 0) + 1
      setClipFields(clip, op, material)
      track.clips.push(clip)
      break
    }
    case 'clipSet': {
      const { clip } = findClip(p, op.clip)
      const material = p.materials.find((m) => m.id === clip.material)
      setClipFields(clip, op, material)
      if (op.track) {
        const to = findTrack(p, op.track)
        for (const t of p.tracks) t.clips = t.clips.filter((c) => c !== clip)
        to.clips.push(clip)
      }
      break
    }
    case 'clipDelete': {
      const { track, clip } = findClip(p, op.clip)
      track.clips = track.clips.filter((c) => c !== clip)
      break
    }
    case 'trackSet': {
      const t = findTrack(p, op.track)
      if (op.name !== undefined) t.name = String(op.name).trim().slice(0, 20) || t.name
      if (op.gainDb !== undefined) t.gainDb = inRange(op.gainDb, LIMITS.gainDb, '音量（dB）')
      if (op.muted !== undefined) t.muted = Boolean(op.muted)
      if (op.duck !== undefined) t.duck = Boolean(op.duck)
      if (op.duckDb !== undefined) t.duckDb = inRange(op.duckDb, [-40, 0], '压低多少（dB）')
      break
    }
    case 'trackDelete': {
      const t = findTrack(p, op.track)
      p.tracks = p.tracks.filter((x) => x !== t)
      break
    }
    default:
      break
  }
  p.mixRev = (p.mixRev ?? 0) + 1
  return 1
}

function applyOp(state, op) {
  const kind = op?.op
  if (!OPS.includes(kind)) throw paramError(`不认识的操作：${kind}`, `可用：${OPS.join('、')}`)
  const castSet = (role, voice) => {
    const name = String(role ?? '').trim() || NARRATOR
    for (const unit of state.units) {
      const p = unit.project
      if (name === NARRATOR) {
        if (voice) p.defaults.vcn = voice
      } else {
        p.cast ??= {}
        if (voice) p.cast[name] = voice
        else delete p.cast[name]
      }
    }
    if (state.book) {
      if (name === NARRATOR) {
        if (voice) state.book.narrator = voice
      } else if (voice) {
        state.book.cast[name] = voice
      } else {
        delete state.book.cast[name]
      }
    }
  }
  switch (kind) {
    case 'voice': {
      const voice = voiceArg(op.voice)
      const n = eachSelected(state, op.select, (_u, s) => {
        if (voice) s.vcn = voice
        else delete s.vcn
      })
      return n
    }
    case 'replaceVoice': {
      if (!op.from) throw paramError('replaceVoice 要 from（换掉哪个声音）')
      const to = voiceArg(op.to, '新的音色')
      if (!to) throw paramError('replaceVoice 要 to（换成哪个声音）')
      const from = [op.from]
      let n = 0
      for (const unit of state.units) {
        const p = unit.project
        for (const s of p.sentences) if (voiceMatches(voiceOf(p, s), from)) n += 1
        if (voiceMatches(p.defaults.vcn, from)) p.defaults.vcn = to
        for (const [r, v] of Object.entries(p.cast ?? {})) if (voiceMatches(v, from)) p.cast[r] = to
        for (const s of p.sentences) if (s.vcn && voiceMatches(s.vcn, from)) s.vcn = to
      }
      if (state.book) {
        if (voiceMatches(state.book.narrator, from)) state.book.narrator = to
        for (const [r, v] of Object.entries(state.book.cast)) if (voiceMatches(v, from)) state.book.cast[r] = to
      }
      return n
    }
    case 'cast':
      if (!op.role) throw paramError('cast 要 role（哪个角色）')
      castSet(op.role, voiceArg(op.voice))
      return 1
    case 'role': {
      const role = String(op.role ?? '').trim()
      return eachSelected(state, op.select, (_u, s) => {
        if (!role || role === NARRATOR) delete s.role
        else s.role = role.slice(0, 20)
      })
    }
    case 'mergeRole': {
      const from = String(op.from ?? '').trim()
      const to = String(op.to ?? '').trim() || NARRATOR
      if (!from || from === to) throw paramError('mergeRole 要 from 和 to，而且不一样')
      let n = 0
      for (const unit of state.units) {
        const p = unit.project
        for (const s of p.sentences) {
          if (roleOf(s) !== from) continue
          n += 1
          if (to === NARRATOR) delete s.role
          else s.role = to
        }
        if (p.cast?.[from] && to !== NARRATOR && !p.cast[to]) p.cast[to] = p.cast[from]
        if (p.cast) delete p.cast[from]
      }
      if (state.book) {
        if (state.book.cast[from] && to !== NARRATOR && !state.book.cast[to]) state.book.cast[to] = state.book.cast[from]
        delete state.book.cast[from]
      }
      return n
    }
    case 'replace': {
      const from = String(op.from ?? '')
      const to = String(op.to ?? '')
      if (!from || !to.trim()) throw paramError('需要明确原文和改后的文字')
      const matches = []
      eachSelected(state, { ...op.select, text: from }, (unit, s) => matches.push({ unit, s }))
      if (matches.length !== 1 || matches[0].s.text.split(from).length !== 2) {
        throw paramError(matches.length ? '有多处相同的原文，请指定句子编号或更完整的原文' : '所选范围内没有这段原文')
      }
      const { unit, s } = matches[0]
      return applyOp(state, { op: 'text', id: lineId(unit, s), text: s.text.replace(from, () => to), lockTiming: op.lockTiming !== false })
    }
    case 'text': {
      const text = String(op.text ?? '').trim()
      if (!text) throw paramError('text 不能是空的', '要去掉这一句用 delete')
      const { s } = findLine(state, String(op.id))
      if (op.before != null && op.before !== s.text) throw paramError('原文已经改变，请刷新后再修改')
      if (op.lockTiming) {
        if (!s.build || !(s.build.endMs > s.build.startMs)) throw paramError('需要先完成一次制作才能锁定时长')
        s.lockMs = s.build.endMs - s.build.startMs
        s.lockSamples = s.build.samples
        s.lockRate = s.build.sampleRate
      } else {
        delete s.lockMs
        delete s.lockSamples
        delete s.lockRate
      }
      if (s.text !== text && s.delivery?.cues) delete s.delivery.cues
      s.text = text
      return 1
    }
    case 'delete': {
      let n = 0
      for (const unit of state.units) {
        const match = matcher(op.select, state)
        const keep = unit.project.sentences.filter((s) => !match(unit, s))
        if (!keep.length) throw paramError(`「${unit.title}」不能一句都不剩`, '少删几句，或者换个说法')
        n += unit.project.sentences.length - keep.length
        unit.project.sentences = keep
      }
      return n
    }
    case 'insert': {
      const text = String(op.text ?? '').trim()
      if (!text) throw paramError('insert 要 text')
      const { unit, s } = op.after ? findLine(state, String(op.after)) : { unit: state.units[0], s: null }
      const p = unit.project
      const added = { id: `s${p.nextId}`, text, ...(op.role && op.role !== NARRATOR ? { role: String(op.role).slice(0, 20) } : {}) }
      p.nextId += 1
      p.sentences.splice(s ? p.sentences.indexOf(s) + 1 : 0, 0, added)
      return 1
    }
    case 'clipAdd': case 'clipSet': case 'clipDelete': case 'trackSet': case 'trackDelete': case 'voiceGain':
      return mixOp(state, op)
    case 'pinAll': {
      // 把现在的排法钉成时间，之后可以在时间轴上拖句子
      const unit = unitFor(state, op)
      const p = unit.project
      if (p.timing) throw paramError('已经是按时间排的了')
      if (!p.lastBuild) throw paramError('先导出一次，才知道每句在哪', '点「导出改动」')
      p.timing = { mode: 'subtitle', maxBoost: 1.3, durationMs: 0 }
      for (const s of p.sentences) {
        if (s.build) s.slot = { startMs: s.build.startMs, endMs: s.build.endMs }
        if (s.build) s.build.key = `stale:${s.build.key}`
      }
      return p.sentences.length
    }
    case 'delivery': {
      if (!validDelivery(op.value)) throw paramError('请检查情绪注释和演绎强度')
      return eachSelected(state, op.select, (unit, s) => {
        if (!supportsNotes(voiceOf(unit.project, s))) throw paramError('逐句注释仅支持 VoxCPM2、MiMo 和 Fish Audio Drama 3 克隆声音')
        if (!validDelivery(op.value, s.text)) throw paramError('局部演绎标记与台词不匹配')
        s.delivery = cleanDelivery(op.value)
      })
    }
    case 'emotion': {
      const emotion = op.value ?? ''
      if (emotion !== '' && !MING_EMOTIONS.includes(emotion)) throw paramError('请选用 Ming 支持的情绪')
      return eachSelected(state, op.select, (unit, s) => {
        if (!voiceOf(unit.project, s).startsWith('ming:')) throw paramError('情绪调节只适用于 Ming 音色')
        s.emotion = emotion
      })
    }
    case 'speedLine': {
      // 单独调几句的快慢（按字幕时间做时用）：ratio 是倍数，null 交回自动
      const ratio = op.ratio === null || op.ratio === undefined ? null : Number(op.ratio)
      if (ratio !== null && (!Number.isFinite(ratio) || ratio < 0.7 || ratio > 1.6)) throw paramError('speedLine 的 ratio 在 0.7–1.6 之间（1 是正常，1.2 快两成）；null 交回自动')
      return eachSelected(state, op.select, (_u, s) => {
        delete s.lockMs
        delete s.lockSamples
        delete s.lockRate
        delete s.pace
        if (ratio === null) { delete s.speedBoost; delete s.speedFixed } else { s.speedBoost = Math.round(ratio * 100) / 100; s.speedFixed = true }
        if (s.build) s.build.key = `stale:${s.build.key}` // 不能调语速的来源靠拼接时变速：要重新拼（走缓存，不花钱）
      })
    }
    case 'slot': {
      const { unit, s } = findLine(state, String(op.id))
      if (!unit.project.timing) throw paramError('这个作品不是按字幕时间做的，没有时间可以改')
      const startMs = Math.round(Number(op.startMs))
      const endMs = Math.round(Number(op.endMs ?? (s.slot ? startMs + (s.slot.endMs - s.slot.startMs) : NaN)))
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs <= startMs) throw paramError('slot 要 startMs 和 endMs（毫秒），结束要晚于开始')
      s.slot = { startMs, endMs }
      if (s.build) s.build.key = `stale:${s.build.key}` // 位置变了要重新拼（走缓存，不花钱）
      return 1
    }
    case 'shift': {
      const ms = Math.round(Number(op.ms))
      if (!Number.isFinite(ms) || !ms) throw paramError('shift 要 ms：往后挪是正数，往前是负数（毫秒）')
      return eachSelected(state, op.select, (unit, s) => {
        if (!unit.project.timing || !s.slot) throw paramError('这个作品不是按字幕时间做的，没有时间可以挪')
        const startMs = Math.max(0, s.slot.startMs + ms)
        s.slot = { startMs, endMs: startMs + (s.slot.endMs - s.slot.startMs) }
        if (s.build) s.build.key = `stale:${s.build.key}`
      })
    }
    case 'speed': {
      const v = Math.round(Number(op.value))
      if (!Number.isFinite(v) || v < 0 || v > 100) throw paramError('speed 是 0–100（50 是正常，60 约 1.2 倍）')
      for (const unit of state.units) unit.project.defaults.speed = v
      return state.units.length
    }
    default:
      return 0
  }
}

// —— 改了什么 ——

function snapshotLines(state) {
  const out = new Map()
  for (const unit of state.units) {
    for (const s of unit.project.sentences) {
      out.set(lineId(unit, s), { unit: unit.key, chapter: unit.title, role: roleOf(s), text: s.text, lockTiming: Boolean(s.lockMs), voice: voiceOf(unit.project, s), emotion: emotionOf(unit.project, s), delivery: s.delivery, speed: `${unit.project.defaults.speed}×${s.speedBoost ?? 1}`, slot: s.slot ? `${s.slot.startMs}-${s.slot.endMs}` : '' })
    }
  }
  return out
}

/** 前后对比：每句改了什么；要重新合成的里面，收费的字数 */
function compare(before, after) {
  const a = snapshotLines(before)
  const b = snapshotLines(after)
  const changes = []
  let paidChars = 0
  let resynth = 0
  for (const [id, now] of b) {
    const old = a.get(id)
    const what = []
    if (!old) what.push('new')
    else {
      if (old.voice !== now.voice) what.push('voice')
      if (old.text !== now.text) what.push('text')
      if (old.role !== now.role) what.push('role')
      if (old.emotion !== now.emotion) what.push('emotion')
      if (JSON.stringify(old.delivery) !== JSON.stringify(now.delivery)) what.push('delivery')
      if (old.speed !== now.speed) what.push('speed')
      if (old.slot !== now.slot) what.push('slot')
    }
    if (!what.length) continue
    const needSynth = what.some((w) => w !== 'role' && w !== 'slot') || old?.voice !== now.voice
    if (needSynth) {
      resynth += 1
      const info = voiceInfo(now.voice)
      if (info.paid) paidChars += info.provider === 'xfyun' ? xfyunChars(now.text) : countChars(now.text)
    }
    changes.push({ id, what, chapter: now.chapter, before: old ? { role: old.role, text: old.text, voice: old.voice, voiceName: voiceInfo(old.voice).name, speed: old.speed, emotion: old.emotion, ...(old.delivery ? { delivery: old.delivery } : {}), slot: old.slot } : null, after: { role: now.role, text: now.text, voice: now.voice, voiceName: voiceInfo(now.voice).name, paid: voiceInfo(now.voice).paid, lockTiming: now.lockTiming, speed: now.speed, emotion: now.emotion, ...(now.delivery ? { delivery: now.delivery } : {}), slot: now.slot } })
  }
  for (const [id, old] of a) if (!b.has(id)) changes.push({ id, what: ['delete'], chapter: old.chapter, before: { role: old.role, text: old.text, voice: old.voice, voiceName: voiceInfo(old.voice).name }, after: null })
  // 素材轨和人声音量：整条一行
  before.units.forEach((u, i) => {
    const v = after.units[i]
    if (!v) return
    const tb = JSON.stringify([u.project.tracks ?? [], u.project.voiceGainDb ?? 0])
    const ta = JSON.stringify([v.project.tracks ?? [], v.project.voiceGainDb ?? 0])
    if (tb === ta) return
    const say = (p) => [p.voiceGainDb ? `人声 ${p.voiceGainDb > 0 ? '+' : ''}${p.voiceGainDb}dB` : '', describeTracks(p)].filter(Boolean).join('；') || '没有素材'
    changes.push({ id: u.key ? `${u.key}/混音` : '混音', what: ['mix'], chapter: u.title, before: { role: '混音', text: say(u.project) }, after: { role: '混音', text: say(v.project) } })
  })
  return { changes, paidChars, resynth }
}

/** 在副本上把一组操作走一遍，看会改什么（不写文件） */
async function simulate(work, ops) {
  if (!Array.isArray(ops) || !ops.length) throw paramError('没有操作', 'ops 至少一项')
  const before = await loadState(work)
  const after = clone(before)
  let touched = 0
  for (const op of ops) touched += applyOp(after, op)
  return { before, after, touched, ...compare(before, after) }
}

// —— studio.json ——

const studioFile = (work) => join(work.dir, 'studio.json')
async function loadStudio(work) {
  try {
    const s = await readJson(studioFile(work))
    if (!s || ![s.proposals ?? [], s.history ?? [], s.marks ?? []].every(Array.isArray)) throw paramError('历史记录格式无效')
    return { rev: s.rev ?? 0, proposals: s.proposals ?? [], history: s.history ?? [], marks: s.marks ?? [] }
  } catch (error) {
    if (error.code !== 'ENOENT') throw paramError('历史记录无法读取，已保留原文件', studioFile(work))
    return { rev: 0, proposals: [], history: [], marks: [] }
  }
}
async function saveStudio(work, studio) {
  studio.rev += 1
  await mkdir(work.dir, { recursive: true })
  await writeJson(studioFile(work), studio)
  return studio
}

const describeProposal = (p) => ({
  id: p.id, title: p.title, by: p.by, at: p.at, status: p.status, note: p.note ?? '',
  variants: p.variants.map((v, i) => ({ index: i, label: v.label, changed: v.changed, resynth: v.resynth, paidChars: v.paidChars, changes: v.changes, more: v.more, global: v.global })),
})
const describeHistory = (h) => ({ id: h.id, label: h.label, by: h.by, at: h.at, changed: h.changed, undone: Boolean(h.undone) })

export async function studioState(id) {
  const work = workOf(id)
  const studio = await loadStudio(work)
  return { rev: studio.rev, proposals: studio.proposals.filter((p) => p.status === 'pending').map(describeProposal), history: studio.history.slice(-MAX_HISTORY).reverse().map(describeHistory), marks: openMarks(studio) }
}

/** 界面轮询用：便宜 */
export async function studioRev(id) {
  const work = getWork(id)
  if (!work) return { rev: -1 }
  return { rev: (await loadStudio(work)).rev, at: work.at }
}

const GLOBAL_OPS = new Set(['replaceVoice', 'cast', 'mergeRole', 'speed', 'clipAdd', 'clipSet', 'clipDelete', 'trackSet', 'trackDelete', 'voiceGain', 'pinAll'])

/**
 * 交一份改动单。variants：[{ label, ops }]，只有一个方案时可以直接给 ops。
 * 返回每个方案改几句、要重新合成几句、收费字数、前后对比（最多 300 句）。
 */
export async function propose(id, { title, ops, variants, note, by = 'ai' }) {
  const work = workOf(id)
  return withLock(work.dir, async () => {
    const list = Array.isArray(variants) && variants.length ? variants : [{ label: title, ops }]
    if (list.length > 5) throw paramError('方案太多了，最多 5 个')
    const built = []
    let baseRevision
    for (const v of list) {
      const sim = await simulate(work, v.ops)
      const revision = revisionOf(sim.before)
      if (baseRevision && revision !== baseRevision) throw paramError('作品已修改，请重新比较方案')
      baseRevision = revision
      built.push({
        label: String(v.label ?? title ?? '').slice(0, 60) || `方案 ${built.length + 1}`,
        ops: v.ops,
        changed: sim.changes.length,
        resynth: sim.resynth,
        paidChars: sim.paidChars,
        changes: sim.changes.slice(0, MAX_CHANGES_SHOWN),
        more: Math.max(0, sim.changes.length - MAX_CHANGES_SHOWN),
        global: v.ops.some((o) => GLOBAL_OPS.has(o.op)),
      })
    }
    if (built.every((v) => !v.changed)) throw paramError('这些操作什么都没改', '看看挑的句子对不对：用 action=lines 先查一下')
    const studio = await loadStudio(work)
    const proposal = { baseRevision, base: studio.history.filter(h => !h.undone).at(-1)?.id ?? null, id: newId('p'), title: String(title ?? built[0].label).slice(0, 80), note: note ? String(note).slice(0, 300) : '', by, at: new Date().toISOString(), status: 'pending', variants: built }
    studio.proposals = [...studio.proposals.filter((p) => p.status === 'pending'), proposal].slice(-MAX_PROPOSALS)
    await saveStudio(work, studio)
    return describeProposal(proposal)
  })
}

export async function dismiss(id, proposalId) {
  const work = workOf(id)
  return withLock(work.dir, async () => {
    const studio = await loadStudio(work)
    const p = studio.proposals.find((x) => x.id === proposalId)
    if (p) p.status = 'dismissed'
    await saveStudio(work, studio)
    return { dismissed: Boolean(p) }
  })
}

/** 只收某几句：每句的操作上再加一个「编号在这几句里」的条件；整体的操作（换角色声音、语速）没法只收一部分 */
function limitOps(ops, only) {
  if (only == null) return ops
  if (!Array.isArray(only) || !only.length) throw paramError('一句都没选')
  if (ops.some(o => GLOBAL_OPS.has(o.op))) throw paramError('整体改动不能只应用到部分句子')
  return ops.map((o) => {
    if (GLOBAL_OPS.has(o.op)) return o
    if (o.op === 'text' || o.op === 'insert') return only.includes(o.id ?? o.after) ? o : null
    return { ...o, select: { ...(o.select ?? {}), ids: [...new Set((o.select?.ids ?? only).filter((x) => only.includes(x)))] } }
  }).filter((o) => o && !(o.select && Array.isArray(o.select.ids) && !o.select.ids.length))
}

// 工作台状态、章节和修改历史必须一起生效。写入全部准备完毕才更新用户文件。
async function saveEdits(work, studio, updates) {
  const stage = await mkdtemp(join(work.dir, '.edit-'))
  const files = []
  try {
    studio.rev += 1
    updates.set(studioFile(work), studio)
    for (const [target, value] of updates) {
      const tmp = join(stage, String(files.length) + '.json')
      await writeJson(tmp, value)
      files.push([tmp, target])
    }
  } catch (error) {
    await rm(stage, { recursive: true, force: true })
    throw error
  }
  await publishFiles(stage, files)
}

const historyIdValid = id => typeof id === 'string' && /^h[a-f0-9]{8}$/.test(id)

/** 写进去：先备份要动的文件，记一步历史 */
async function commit(work, studio, { ops, label, by, baseRevision }) {
  const sim = await simulate(work, ops)
  if (baseRevision && baseRevision !== revisionOf(sim.before)) throw paramError('作品已修改，请重新比较方案')
  if (!sim.changes.length) throw paramError('没有要改的', '')
  const hid = newId('h')
  const backup = join(work.dir, '.studio-history', hid)
  await workDirectory(dirname(backup))
  await mkdir(backup, { mode: 0o700 })
  const files = []
  const updates = new Map()
  const changedUnits = new Set(sim.changes.map((c) => sim.after.units.find((u) => u.title === c.chapter)?.key ?? ''))
  for (let i = 0; i < sim.after.units.length; i += 1) {
    const unit = sim.after.units[i]
    const before = sim.before.units[i]
    if (JSON.stringify(unit.project) === JSON.stringify(before.project)) continue
    const copy = join(backup, `${i}.json`)
    await copyFile(unit.file, copy, constants.COPYFILE_EXCL)
    updates.set(unit.file, { ...unit.project, updatedAt: new Date().toISOString() })
    files.push({ path: unit.file, backup: copy, unit: unit.key })
  }
  if (sim.after.book && JSON.stringify(sim.after.book) !== JSON.stringify(sim.before.book)) {
    const copy = join(backup, 'book.json')
    await copyFile(sim.after.bookPath, copy, constants.COPYFILE_EXCL)
    updates.set(sim.after.bookPath, { ...sim.after.book, updatedAt: new Date().toISOString() })
    files.push({ path: sim.after.bookPath, backup: copy, unit: null })
  }
  const entry = { id: hid, label: String(label ?? '修改').slice(0, 80), by, at: new Date().toISOString(), changed: sim.changes.length, files, units: [...changedUnits] }
  // 改到了的句子上的标记算处理过了
  const touched = new Set(sim.changes.map((c) => c.id))
  for (const m of studio.marks) if (!m.resolved && touched.has(m.line)) m.resolved = hid
  studio.history.push(entry)
  const expired = studio.history.splice(0, Math.max(0, studio.history.length - MAX_HISTORY))
  await saveEdits(work, studio, updates)
  for (const old of expired) {
    if (historyIdValid(old.id)) await rm(join(work.dir, '.studio-history', old.id), { recursive: true, force: true }).catch(() => {})
  }
  return { entry, sim }
}

/**
 * 收下改动单的一个方案（only：只收这几句）。免费的马上重新合成改过的句子；收费的超过阈值留给用户点导出。
 * 返回 { history, export: { built, needConfirm, paidChars } }
 */
export async function accept(id, { proposal: proposalId, variant = 0, only, by = 'user' }, deps = {}) {
  const work = workOf(id)
  const done = await withLock(work.dir, async () => {
    const studio = await loadStudio(work)
    const p = studio.proposals.find((x) => x.id === proposalId && x.status === 'pending')
    if (!p) throw paramError('这份改动单已经处理过了，或者不存在', '刷新一下')
    if (p.base !== undefined && p.base !== (studio.history.filter(h => !h.undone).at(-1)?.id ?? null)) throw paramError('作品已修改，请重新比较方案')
    const v = p.variants[Number(variant) || 0]
    if (!v) throw paramError('没有这个方案')
    const ops = limitOps(v.ops, only)
    if (!ops.length) throw paramError('一句都没选')
    p.status = 'accepted'
    const { entry } = await commit(work, studio, { ops, baseRevision: p.baseRevision, label: p.variants.length > 1 ? `${p.title}：${v.label}` : p.title, by: p.by })
    return entry
  })
  return { history: describeHistory(done), export: await autoBuild(work, deps) }
}

/** 人在界面上直接改：不经过改动单，直接一步历史 */
export async function applyNow(id, { ops, label, by = 'user' }, deps = {}) {
  const work = workOf(id)
  const entry = await withLock(work.dir, async () => {
    const studio = await loadStudio(work)
    const { entry: e } = await commit(work, studio, { ops, label, by })
    return e
  })
  return { history: describeHistory(entry), export: await autoBuild(work, deps) }
}

/** 撤销最近一步（或指定的那一步之后的全部） */
export async function undo(id, { history: historyId } = {}, deps = {}) {
  const work = workOf(id)
  const undone = await withLock(work.dir, async () => {
    const studio = await loadStudio(work)
    const live = studio.history.filter((h) => !h.undone)
    if (!live.length) throw paramError('没有可以撤销的')
    const from = historyId ? live.findIndex((h) => h.id === historyId) : live.length - 1
    if (from < 0) throw paramError('没有这一步，或者已经撤销了')
    const steps = live.slice(from).reverse()
    const state = await loadState(work)
    const byKey = new Map(state.units.map((unit, index) => [unit.key, { unit, index }]))
    const updates = new Map()
    // 先核对每个目标和备份。旧历史中的绝对路径不能直接用来读写文件。
    for (const step of steps) {
      if (!historyIdValid(step.id) || !Array.isArray(step.files) || !step.files.length) throw paramError('历史记录无效')
      for (const f of step.files) {
        const isBook = f.unit === null
        const ref = byKey.get(f.unit)
        const target = isBook ? state.bookPath : ref?.unit.file
        const backup = join(work.dir, '.studio-history', step.id, isBook ? 'book.json' : ref?.index + '.json')
        if (!target || target !== f.path || backup !== f.backup || !await localFile(work.dir, backup)) throw paramError('撤销备份缺失或路径无效')
        const prior = await readJson(backup)
        if (isBook) {
          if (prior?.name !== work.name || !Array.isArray(prior.chapters) || prior.chapters.length !== state.units.length ||
            !prior.chapters.every((ch, i) => ch.id === state.units[i].key)) throw paramError('书稿备份无效')
          prior.chapters.forEach((c, i) => { c.built = state.book.chapters[i].built })
          prior.playlist = state.book.playlist
          updates.set(target, prior)
          continue
        }
        const current = ref.unit.project
        if (prior?.name !== current.name || !Array.isArray(prior.sentences)) throw paramError('章节备份无效')
        // 成品版本号不能倒退。按缓存重拼，保留所有已完成版本。
        for (const line of prior.sentences) if (line.build) line.build.key = 'stale:' + line.build.key
        updates.set(target, { ...prior, versions: current.versions, builds: current.builds, lastBuild: current.lastBuild, spentChars: current.spentChars })
      }
      step.undone = true
      for (const mark of studio.marks) if (mark.resolved === step.id) delete mark.resolved
    }
    await saveEdits(work, studio, updates)
    return steps.map(describeHistory)
  })
  return { undone, export: await autoBuild(work, deps) }
}

// —— 导出 ——

/** 要重新合成的部分全免费（或都在缓存里）就马上做；有收费的就报出来等用户确认 */
async function autoBuild(work, deps) {
  const plan = await exportPlan(work.id, deps)
  if (!plan.pending) return { built: false, pending: 0 }
  if (plan.paidChars > (deps.confirmEdits ? 0 : settingsCached().confirmChars)) return { built: false, pending: plan.pending, paidChars: plan.paidChars, revision: plan.revision, needConfirm: true }
  try {
    const result = await exportWork(work.id, { limit: plan.paidChars, revision: plan.revision }, deps)
    return { built: !!result.exported, ...result }
  } catch (error) {
    return { built: false, pending: plan.pending, error: error.message }
  }
}

/** 还有几章（工程算一章）要重新导出，要花多少收费字数 */
export async function exportPlan(id, deps = {}) {
  const work = workOf(id)
  const state = await loadState(work)
  const env = deps.env ?? process.env
  let paidChars = 0
  const pending = []
  const bookChapters = new Map(state.book?.chapters.map(ch => [ch.id, ch]))
  const paid = new Map()
  const isBillable = code => {
    if (!paid.has(code)) paid.set(code, isPaid(parseVoice(code).provider))
    return paid.get(code)
  }
  for (const unit of state.units) {
    deps.signal?.throwIfAborted()
    if (!unit.project.lastBuild && !unit.project.sentences.some(s => isBillable(voiceOf(unit.project, s)))) {
      pending.push(unit.key)
      continue
    }
    const ref = { name: unit.name, cwd: work.cwd ?? undefined }
    const diff = await diffProject(ref, { env })
    const files = unit.project.lastBuild?.files
    const chapter = bookChapters.get(unit.key)
    const never = (chapter && (!chapter.built || chapter.built.audio !== files?.audio)) ||
      !files?.audio || !(await Promise.all(Object.values(files).map(file => localFile(dirname(unit.file), file)))).every(Boolean)
    const mixStale = (unit.project.mixRev ?? 0) !== (unit.project.lastBuild?.mixRev ?? 0)
    if (never || mixStale || diff.changed.length || diff.removed.length || diff.reordered) {
      pending.push(unit.key)
      paidChars += diff.charsToSynth
    }
  }
  if (!pending.length && state.book && !await localFile(work.dir, state.book.playlist)) {
    // 音频完整但播放列表被移走，执行一次只重建列表的导出。
    pending.push(...bookChapters.keys())
  }
  const revision = revisionOf(state, deps.revisions)
  let chars = 0, sentences = 0
  for (const { project } of state.units) {
    sentences += project.sentences.length
    for (const line of project.sentences) chars += countChars(line.text)
  }
  return { pending: pending.length, units: pending, paidChars, revision, chars, sentences }
}

/** 导出改过的部分。工程：重新拼整条；有声书：只做改过的章节 */
export async function exportWork(id, { confirmed = false, limit = settingsCached().confirmChars, units, signal, revision, background = false } = {}, deps = {}) {
  const work = workOf(id)
  return withLock(work.dir, async workLock => {
    const revisions = new Map()
    const plan = await exportPlan(id, { ...deps, signal, revisions })
    if (revision && revision !== plan.revision) throw paramError('文稿或音色已更新，请重新提交制作')
    if (!plan.pending) return { exported: 0, paidChars: 0 }
    if (plan.paidChars > limit && !confirmed) return { needConfirm: true, paidChars: plan.paidChars, pending: plan.pending, revision: plan.revision }
    signal?.throwIfAborted()
    const renderDeps = quotedBuild({ ...deps, workLock }, { revisions, newChars: plan.paidChars })
    if (work.kind === 'project') {
      const r = await buildProject({ name: work.name, cwd: work.cwd ?? undefined, formats: ['srt', 'vtt'], signal }, renderDeps)
      if (!r.ok) throw new SpeakError({ kind: r.kind, summary: r.error, hint: r.hint ?? '' })
      return { exported: 1, resynthesized: r.resynthesized.length, chars: r.chars, totalMs: r.totalMs }
    }
    const chapters = units?.length ? units : background ? undefined : plan.units
    const r = await buildBook({ name: work.name, cwd: work.cwd ?? undefined, chapters, formats: ['srt', 'vtt'], signal, budgetMs: background ? Infinity : 10 * 60_000 }, renderDeps)
    if (!r.ok && !r.done.length) throw new SpeakError({ kind: r.kind ?? 'engine', summary: r.failed?.[0] ? `${r.failed[0].title}：${r.failed[0].error}` : r.error, hint: r.hint ?? '' })
    return { exported: r.done.length, chars: r.chars, failed: r.failed, finished: r.finished }
  })
}

// —— 看 ——

/** 一章（或整个工程）的每句：谁说、用什么声音、在成品里的位置、读音、改过没导出 */
async function unitLines(work, state, unit, env) {
  const diff = await diffProject({ name: unit.name, cwd: work.cwd ?? undefined }, { env })
  const stale = new Set(diff.changed.map((c) => c.id))
  const p = unit.project
  const audio = work.kind === 'project' ? p.lastBuild?.files?.audio ?? null : state.book.chapters.find((c) => c.id === unit.key)?.built?.audio ?? null
  return {
    audio,
    files: p.lastBuild?.files ?? {},
    versions: p.versions ?? [],
    timed: Boolean(p.timing),
    tracks: p.tracks ?? [],
    materials: (p.materials ?? []).map((m) => ({ id: m.id, name: m.name, durationMs: m.durationMs, file: m.file })),
    voiceGainDb: p.voiceGainDb ?? 0,
    builtAt: p.lastBuild?.at ?? null,
    totalMs: p.lastBuild?.totalMs ?? null,
    lines: p.sentences.map((s) => {
      const voice = voiceOf(p, s)
      const info = voiceInfo(voice)
      return {
        id: lineId(unit, s), sid: s.id, role: roleOf(s), text: s.text, voice, voiceName: info.name, paid: info.paid,
        ...(s.build && !String(s.build.key).startsWith('stale:') ? { startMs: s.build.startMs, endMs: s.build.endMs, durationMs: s.build.durationMs } : {}),
        ...(s.build?.readings?.includes('[') ? { readings: s.build.readings } : {}),
        ...(s.slot ? { slot: s.slot } : {}),
        ...(s.delivery && supportsNotes(voice) ? { delivery: s.delivery } : {}),
        ...(emotionOf(p, s) ? { emotion: emotionOf(p, s) } : {}),
        ...(s.speedBoost ? { speedBoost: s.speedBoost } : {}),
        ...(s.build?.overflowMs && !String(s.build.key).startsWith('stale:') ? { overflowMs: s.build.overflowMs } : {}),
        ...(s.build?.lateMs && !String(s.build.key).startsWith('stale:') ? { lateMs: s.build.lateMs } : {}),
        stale: stale.has(s.id) || !s.build || String(s.build.key).startsWith('stale:'),
      }
    }),
  }
}

/** 界面的剧本：一章（或整个工程），加上章节列表和这一章的标记 */
export async function scriptOf(id, { chapter } = {}, deps = {}) {
  const work = workOf(id)
  const state = await loadState(work, chapter || '')
  const unit = chapter ? state.units.find((u) => u.key === chapter || u.title === chapter) : state.units[0]
  if (!unit) throw paramError(`没有这一章：${chapter}`)
  const got = await unitLines(work, state, unit, deps.env ?? process.env)
  return {
    chapter: unit.key,
    title: unit.title,
    chapters: state.book
      ? state.book.chapters.map(ch => ({ id: ch.id, title: ch.title, lines: ch.sentences, built: Boolean(ch.built) }))
      : state.units.map((u) => ({ id: u.key, title: u.title, lines: u.project.sentences.length, built: Boolean(u.project.lastBuild) })),
    ...got,
  }
}

/** 体检整部作品（有声书每章都查） */
export async function checkWork(id, deps = {}) {
  const env = deps.env ?? process.env
  const work = workOf(id)
  const state = await loadState(work)
  const units = []
  for (const unit of state.units) units.push({ key: unit.key, title: unit.title, ...(await unitLines(work, state, unit, env)) })
  const plan = await exportPlan(id, deps)
  const issues = await runChecks(units, { pendingExport: plan.pending, env })
  const studio = await loadStudio(work)
  return { issues, marks: openMarks(studio), checkedAt: new Date().toISOString() }
}

// —— 「这里不好」标记 ——

const openMarks = (studio) => studio.marks.filter((m) => !m.resolved)

/** 听的时候觉得哪句不对就标一下，理由可以不写 */
export async function addMark(id, { line, atMs, note, by = 'user' }) {
  const work = workOf(id)
  return withLock(work.dir, async () => {
    const state = await loadState(work)
    const { unit, s } = findLine(state, String(line))
    const studio = await loadStudio(work)
    const existing = openMarks(studio).find((m) => m.line === lineId(unit, s))
    if (existing) {
      if (note) existing.note = String(note).slice(0, 200)
      await saveStudio(work, studio)
      return existing
    }
    const mark = { id: newId('m'), line: lineId(unit, s), chapter: unit.key, text: s.text.slice(0, 80), atMs: Number.isFinite(atMs) ? Math.round(atMs) : null, note: note ? String(note).slice(0, 200) : '', by, at: new Date().toISOString() }
    studio.marks.push(mark)
    studio.marks = studio.marks.slice(-MAX_MARKS)
    await saveStudio(work, studio)
    return mark
  })
}

export async function updateMark(id, markId, { note, remove = false }) {
  const work = workOf(id)
  return withLock(work.dir, async () => {
    const studio = await loadStudio(work)
    const mark = studio.marks.find((m) => m.id === markId)
    if (!mark) throw paramError('没有这个标记')
    if (remove) studio.marks = studio.marks.filter((m) => m.id !== markId)
    else mark.note = String(note ?? '').slice(0, 200)
    await saveStudio(work, studio)
    return { marks: openMarks(studio) }
  })
}

/** 按条件找句子（AI 先看看会挑中哪些） */
export async function findLines(id, select, { limit = 200 } = {}) {
  const work = workOf(id)
  const state = await loadState(work)
  const out = []
  let total = 0
  eachSelected(state, select, (unit, s) => {
    total += 1
    if (out.length < limit) {
      const voice = voiceOf(unit.project, s)
      out.push({ id: lineId(unit, s), chapter: unit.title, role: roleOf(s), voice, voiceName: voiceInfo(voice).name, startMs: (s.build ?? s.slot)?.startMs, endMs: (s.build ?? s.slot)?.endMs, text: s.text })
    }
  })
  return { total, lines: out }
}

/** 给 AI 的摘要：再大的作品也只有几十行 */
export async function summarize(id, deps = {}) {
  const work = workOf(id)
  const state = await loadState(work)
  const roles = new Map()
  const voices = new Map()
  let lines = 0
  let chars = 0
  for (const unit of state.units) {
    for (const s of unit.project.sentences) {
      lines += 1
      chars += countChars(s.text)
      const v = voiceOf(unit.project, s)
      const r = roles.get(roleOf(s)) ?? { role: roleOf(s), lines: 0, voices: new Map() }
      r.lines += 1
      r.voices.set(v, (r.voices.get(v) ?? 0) + 1)
      roles.set(r.role, r)
      voices.set(v, (voices.get(v) ?? 0) + 1)
    }
  }
  const studio = await loadStudio(work)
  const plan = await exportPlan(id, deps)
  return {
    id: work.id,
    kind: work.kind,
    title: work.title,
    dir: work.dir,
    lines,
    chars,
    speed: state.units[0]?.project.defaults.speed ?? 50,
    timed: state.units.some((u) => u.project.timing) ? { overflow: state.units.flatMap((u) => u.project.sentences.filter((x) => x.build?.overflowMs > 120).map((x) => ({ id: lineId(u, x), overflowMs: x.build.overflowMs, speedBoost: x.speedBoost ?? 1, slot: x.slot }))).slice(0, 60) } : undefined,
    chapters: state.units.length > 1 || work.kind === 'book' ? state.units.map((u) => ({ id: u.key, title: u.title, lines: u.project.sentences.length, built: Boolean(u.project.lastBuild) })) : undefined,
    roles: [...roles.values()].sort((a, b) => b.lines - a.lines).slice(0, 60).map((r) => ({ role: r.role, lines: r.lines, voices: [...r.voices].map(([code, n]) => ({ code, name: voiceInfo(code).name, lines: n })) })),
    voices: [...voices].map(([code, n]) => ({ code, name: voiceInfo(code).name, paid: voiceInfo(code).paid, lines: n })),
    pendingExport: plan,
    proposals: studio.proposals.filter((p) => p.status === 'pending').map((p) => ({ id: p.id, title: p.title, variants: p.variants.map((v) => v.label) })),
    history: studio.history.filter((h) => !h.undone).slice(-5).map(describeHistory),
    marks: openMarks(studio).map((m) => ({ line: m.line, text: m.text, note: m.note })),
    mix: state.units.filter((u) => u.project.tracks?.length || u.project.materials?.length).map((u) => ({ chapter: u.key || undefined, tracks: (u.project.tracks ?? []).map((t) => ({ id: t.id, name: t.name, kind: t.kind, gainDb: t.gainDb, muted: t.muted, duck: t.duck, clips: t.clips })), materials: (u.project.materials ?? []).map((m) => ({ id: m.id, name: m.name, durationMs: m.durationMs })), voiceGainDb: u.project.voiceGainDb ?? 0 })),
  }
}

// —— 素材 ——

const AUDIO_EXT = /\.(mp3|wav|m4a|aac|flac|ogg|opus)$/i

/**
 * 导入一段素材（音乐、音效、录音）：复制到作品目录的 materials/，量好时长，登记到工程里。
 * 这一步不改成品；要放到时间轴上用 clipAdd（改动单或直接改）
 */
export async function importMaterial(id, { file, name, chapter }, deps = {}) {
  const env = deps.env ?? process.env
  const work = workOf(id)
  if (!AUDIO_EXT.test(String(file))) throw paramError('素材要是音频文件：mp3、wav、m4a、aac、flac、ogg', '')
  return withLock(work.dir, async () => {
    const state = await loadState(work)
    const unit = unitFor(state, { chapter })
    const dir = join(dirname(unit.file), 'materials')
    await workDirectory(dir)
    const source = resolve(String(file))
    const inside = await localFile(dir, source)
    const p = unit.project
    p.materials ??= []
    const mid = `m${(p.materialSeq ?? 0) + 1}`
    const target = inside ? source : join(dir, `${mid}-${basename(source).replace(/[^\p{L}\p{N}._-]+/gu, '-').slice(-60)}`)
    if (!inside) await copyFile(source, target, constants.COPYFILE_EXCL).catch(() => { throw paramError(`读不到这个文件：${file}`) })
    const durationMs = await probeMaterial(target, env)
    if (!durationMs) {
      if (!inside) await rm(target, { force: true })
      throw paramError('读不了这个音频', /\.wav$/i.test(target) ? '换成 16 位 wav 或 mp3' : '读 mp3、m4a 要 ffmpeg（brew install ffmpeg），或者先转成 wav')
    }
    const material = { id: mid, file: target, name: String(name || basename(source, extname(source))).replace(/^\d{8}-\d{6}-/, '').slice(0, 40), durationMs }
    p.materialSeq = (p.materialSeq ?? 0) + 1
    p.materials.push(material)
    await writeJson(unit.file, p)
    const studio = await loadStudio(work)
    await saveStudio(work, studio) // 让界面知道有新素材
    return { material, chapter: unit.key || undefined }
  })
}

/** 单句上下文试听。只接受作品编号和文字，合成参数始终继承被选中的原句。 */
export async function previewLine(id, { line, before, text, confirmed }, deps) {
  const work = workOf(id)
  return withLock(work.dir, async workLock => {
    const state = await loadState(work)
    const { unit, s } = findLine(state, line)
    if (s.text !== before || !String(text ?? '').trim() || text.length > 3000) throw paramError('请检查原文和修改后的内容')
    applyOp(state, { op: 'text', id: line, before, text, lockTiming: true })
    const r = await buildProject({ name: unit.name, cwd: work.cwd ?? undefined }, {
      ...deps, workLock, previewLine: { id: s.id, before, text: s.text, key: s.build.key, lockMs: s.lockMs, lockSamples: s.lockSamples, lockRate: s.lockRate, confirmed: confirmed === true },
    })
    if (!r.ok) throw paramError(r.error, r.hint)
    return r
  })
}
