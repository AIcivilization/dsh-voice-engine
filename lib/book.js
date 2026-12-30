// lib/book.js — 有声书：一本书 = 几个章节工程 + 一张角色表
//
// 放在 <工作目录>/voice-output/<书名>/：
//   book.json          书名、旁白音色、角色表、章节列表
//   c01/ c02/ …        每章一个配音工程（lib/project.js），改一句只重配一句
//   <书名>.m3u         按章节顺序的播放列表，全部导出后生成
//
// 分工：切章、切对白、猜「谁说的」、按章合成导出由代码做；核对角色、给角色挑音色由模型做，
// 模型拿不准的问用户。哪家声音都能用：讯飞、Edge、Ming、克隆声音。
// 一本书很长，导出按章进行，每次调用有时间预算，到点就停，下次接着做；合成过的句子不重复花钱。

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { localFile, workDirectory, withWorkLock } from './work-files.js'
import { atomicWrite, paths } from './config.js'
import { buildProject, createProject, diffProject, editProject, planBuild, showProject, splitSentences } from './project.js'
import { SpeakError, countChars } from './speak.js'
import { parseVoice } from './engine/index.js'
import { isPaid } from './engine/registry.js'
import { defaultVoiceAny } from './voices.js'
import { addWork } from './works.js'

export const NARRATOR = '旁白'
export const UNKNOWN = '未知'
const MAX_CHAPTERS = 5000
const MAX_CHARS = 2_000_000
export const PART_CHARS = 5000 // 没有章节标题的长文，按这个长度在段落处切
const BUILD_BUDGET_MS = 4 * 60 * 1000

const paramError = (summary, hint) => new SpeakError({ kind: 'param', summary, hint })
const rootOf = (cwd, env) => (cwd ? join(cwd, 'voice-output') : paths(env).output)
const cleanName = (s) => String(s ?? '').trim().replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40)
const chapterId = (i) => `c${String(i + 1).padStart(2, '0')}`

// —— 切章 ——

const HEADING = /^\s*(?:(?:第\s*[0-9零〇一二三四五六七八九十百千两]+\s*[章回节卷集部篇])|(?:chapter|part)\s+[0-9ivxlc]+|#{1,3}\s+\S|(?:序章|序言|楔子|引子|尾声|后记|番外)(?:\s|$|[：:]))[^\n]{0,40}$/i

/** 按章节标题切；没有标题的长文按段落切成几部分 */
export function splitChapters(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n')
  const chapters = []
  let current = null
  for (const line of lines) {
    if (HEADING.test(line)) {
      current = { title: line.replace(/^#+\s*/, '').trim(), lines: [] }
      chapters.push(current)
    } else {
      if (!current) {
        current = { title: '', lines: [] }
        chapters.push(current)
      }
      current.lines.push(line)
    }
  }
  const withText = chapters.map((c) => ({ title: c.title, text: c.lines.join('\n').trim() })).filter((c) => c.text)
  return divideChapters(withText)
}

// 优先沿用章节名。单段没有任何标点时也要能分批，并且不能切断代理对。
function divideChapters(chapters) {
  return chapters.flatMap(({ title, text }, i) => {
    const base = title || (chapters.length === 1 ? '正文' : `第 ${i + 1} 部分`)
    if (text.length <= PART_CHARS) return [{ title: base, text }]
    const parts = []
    let start = 0
    while (start < text.length) {
      let end = Math.min(start + PART_CHARS, text.length)
      if (end < text.length) {
        const tail = text.slice(end - 1400, end)
        const paragraph = tail.lastIndexOf('\n')
        const stop = paragraph >= 0 ? paragraph : tail.search(/[。！？!?.；;][^。！？!?.；;]*$/u)
        if (stop >= 0) end -= tail.length - stop - 1
        if (/[\uD800-\uDBFF]/.test(text[end - 1])) end -= 1
      }
      const chunk = text.slice(start, end).trim()
      if (chunk) parts.push({ title: `${base} · ${parts.length + 1}`, text: chunk })
      start = end
    }
    return parts
  })
}

// —— 切对白、猜说话人 ——

const QUOTE = /(“[^”]*”|「[^」]*」|『[^』]*』|"[^"\n]*")/
const SAY = '(?:说|道|问|喊|叫|答|笑|骂|叹|嚷|吼|低声|轻声|大声|小声|冷冷|淡淡|喃喃|回答|说道|问道|笑道|骂道|叹道|喊道|叫道|答道)'
// 「张三说：」「张三笑着问道，」：名字是引号前最近的两到四个汉字，后面跟着说话的动词
const BEFORE = new RegExp(`([\\p{Script=Han}]{2,4}?)(?:[\\p{Script=Han}]{0,6}?)${SAY}[^，。！？“”「」]{0,4}[：:，,]?\\s*$`, 'u')
// 「……」张三说。
const AFTER = new RegExp(`^\\s*([\\p{Script=Han}]{2,4}?)(?:[\\p{Script=Han}]{0,4}?)${SAY}`, 'u')
// 这些不是名字
const NOT_NAME = /^(他们|她们|我们|你们|大家|有人|众人|对方|那人|这人|他|她|我|你|它|于是|然后|接着|突然|只是|又|便|就|却|也|还)/u

const guessName = (s) => (s && !NOT_NAME.test(s) ? s : null)

/**
 * 一段正文 → 句子，每句标上角色：叙述是「旁白」，引号里的是对白，猜得出说话人就填名字，猜不出是「未知」。
 * 猜的只是参考：模型要核对。
 */
export function splitScript(text) {
  // 先拆成一段段：叙述和引号里的对白分开
  const pieces = []
  for (const sentence of splitSentences(text)) {
    for (const piece of sentence.split(QUOTE)) {
      const clean = piece.trim()
      if (!/[\p{L}\p{N}]/u.test(clean)) continue
      pieces.push(QUOTE.test(clean) ? { text: clean.replace(/^[“「『"]|[”」』"]$/g, ''), dialogue: true } : { text: clean, dialogue: false })
    }
  }
  // 再猜说话人：看紧挨着的叙述（可以跨句）——前面的「张三说：」，或后面的「张三回答。」
  return pieces.map((piece, i) => {
    if (!piece.dialogue) return { text: piece.text, role: NARRATOR }
    const before = pieces[i - 1] && !pieces[i - 1].dialogue ? pieces[i - 1].text : ''
    const after = pieces[i + 1] && !pieces[i + 1].dialogue ? pieces[i + 1].text : ''
    const who = guessName(before.match(BEFORE)?.[1]) ?? guessName(after.match(AFTER)?.[1])
    return { text: piece.text, role: who ?? UNKNOWN }
  })
}

// —— 存取 ——

const bookDir = (name, cwd, env) => {
  const clean = cleanName(name)
  if (!clean) throw paramError('书名不能为空', '给这本书起个名字')
  return { dir: join(rootOf(cwd, env), clean), clean }
}
const bookFile = (dir) => join(dir, 'book.json')

async function loadBook(name, cwd, env) {
  const { dir, clean } = bookDir(name, cwd, env)
  try {
    if (!await localFile(dir, bookFile(dir))) throw Object.assign(new Error('找不到书稿'), { code: 'ENOENT' })
    const book = JSON.parse(await readFile(bookFile(dir), 'utf8'))
    if (book?.name !== clean || !Array.isArray(book.chapters) || !book.chapters.every(ch => /^c\d+$/.test(ch?.id))) throw new Error('章节信息无效')
    return { dir, book }
  } catch (error) {
    if (error.code === 'ENOENT') throw paramError(`没有这本书：${name}`, '用 voice_book 的 action=list 看有哪些，或 action=create 新建')
    throw paramError(`book.json 损坏：${error.message}`, '请用户检查这个文件')
  }
}

async function saveBook(dir, book) {
  book.updatedAt = new Date().toISOString()
  await atomicWrite(bookFile(dir), JSON.stringify(book, null, 2) + '\n')
}

export const projectName = (book, ch) => `${book.name}/${ch.id}`

/** 一章里各角色的句数；全书汇总时把几章加起来 */
function countRoles(sentences, into = {}) {
  for (const s of sentences) into[s.role ?? NARRATOR] = (into[s.role ?? NARRATOR] ?? 0) + 1
  return into
}

function voiceLabel(code) {
  try {
    const p = parseVoice(code)
    return `${p.name}（${code}${isPaid(p.provider) ? '，收费' : ''}）`
  } catch {
    return code
  }
}

// —— 操作 ——

/**
 * 新建。text 是整本书（或给 file，读本机的 txt）；也可以直接给 chapters: [{ title, text }]。
 * narrator 旁白音色，cast 角色表 { 角色: 音色 }，都可以之后再定。
 */
export async function createBook({ name, text, file, chapters, narrator, cast, speed, emotion, cwd }, deps = {}) {
  const env = deps.env ?? process.env
  const { dir, clean } = bookDir(name, cwd, env)
  let source = text
  if (!source && file) {
    const path = isAbsolute(file) ? file : resolve(cwd ?? process.cwd(), file)
    source = await readFile(path, 'utf8').catch(() => {
      throw paramError(`读不到文件：${file}`, '只支持 txt、md 这类纯文本，路径相对当前工作目录')
    })
  }
  const list = Array.isArray(chapters) && chapters.length
    ? divideChapters(chapters.map((c, i) => ({ title: String(c.title ?? '').trim() || `第 ${i + 1} 部分`, text: String(c.text ?? '').trim() })).filter((c) => c.text))
    : splitChapters(source)
  if (!list.length) throw paramError('这本书没有内容', '传 text（整本书）、file（本机 txt）或 chapters')
  if (list.length > MAX_CHAPTERS) throw paramError(`章节太多（${list.length}），最多 ${MAX_CHAPTERS} 章`, '分成几本书做')
  const total = list.reduce((n, c) => n + countChars(c.text), 0)
  if (total > MAX_CHARS) throw paramError(`太长了（${total} 字），一本最多 ${MAX_CHARS} 字`, '分成几本书做')

  const book = {
    schema: 1,
    name: clean,
    createdAt: new Date().toISOString(),
    narrator: narrator ? normalize(narrator) : normalize(defaultVoiceAny(env)),
    cast: {},
    chapters: [],
  }
  for (const [role, voice] of Object.entries(cast ?? {})) if (voice) book.cast[role] = normalize(voice)
  const roles = {}
  await workDirectory(rootOf(cwd, env))
  try {
    await mkdir(dir, { mode: 0o700 })
  } catch (error) {
    if (error.code === 'EEXIST') throw paramError('《' + clean + '》或同名目录已经存在', '请换个书名')
    throw error
  }
  for (let i = 0; i < list.length; i += 1) {
    const ch = { id: chapterId(i), title: list[i].title }
    const sentences = splitScript(list[i].text)
    countRoles(sentences, roles)
    await createProject({ name: `${clean}/${ch.id}`, sentences, vcn: book.narrator, speed, emotion, cast: book.cast, cwd }, { env })
    ch.sentences = sentences.length
    ch.chars = countChars(list[i].text)
    book.chapters.push(ch)
  }
  const original = join(dir, 'source.txt')
  await writeFile(original, Array.isArray(chapters) && chapters.length ? chapters.map(c => [c.title, c.text].join('\n')).join('\n\n') : source, { flag: 'wx', mode: 0o600 })
  await saveBook(dir, book)
  await addWork({ source: original, chars: total, voice: book.narrator, kind: 'book', key: `book:${dir}`, title: book.name, name: book.name, cwd: cwd ?? null, dir, chapters: book.chapters.length, built: 0 }, env)
  return { ok: true, created: true, dir, ...summarizeBook(book, roles) }
}

const normalize = (voice) => {
  const p = parseVoice(voice)
  return p.provider === 'xfyun' ? p.id : `${p.provider}:${p.id}`
}

function summarizeBook(book, roles) {
  const ordered = Object.entries(roles ?? {}).sort((a, b) => b[1] - a[1])
  return {
    name: book.name,
    narrator: book.narrator,
    narratorName: voiceLabel(book.narrator),
    cast: Object.fromEntries(Object.entries(book.cast).map(([r, v]) => [r, voiceLabel(v)])),
    chapters: book.chapters.map((c) => ({ id: c.id, title: c.title, sentences: c.sentences, chars: c.chars, ...(c.built ? { built: c.built } : {}) })),
    chars: book.chapters.reduce((n, c) => n + (c.chars ?? 0), 0),
    ...(roles ? {
      roles: Object.fromEntries(ordered.slice(0, 40)),
      unknownLines: roles[UNKNOWN] ?? 0,
      // 角色表里没有的角色用旁白的声音读
      uncast: ordered.map(([r]) => r).filter((r) => r !== NARRATOR && !book.cast[r]).slice(0, 40),
    } : {}),
    ...(book.playlist ? { playlist: book.playlist } : {}),
  }
}

/** 全书：章节、角色统计、角色表。给 chapter 就列出那一章的句子（onlyDialogue 只看对白） */
export async function showBook({ name, chapter, onlyDialogue, cwd }, deps = {}) {
  const env = deps.env ?? process.env
  const { dir, book } = await loadBook(name, cwd, env)
  const roles = {}
  for (const ch of book.chapters) countRoles((await showProject({ name: projectName(book, ch), cwd }, { env })).sentences, roles)
  const out = { ok: true, dir, ...summarizeBook(book, roles) }
  if (chapter) {
    const ch = book.chapters.find((c) => c.id === chapter || c.title === chapter)
    if (!ch) throw paramError(`没有这一章：${chapter}`, `章节编号是 ${book.chapters.map((c) => c.id).slice(0, 5).join('、')}…`)
    const shown = await showProject({ name: projectName(book, ch), cwd }, { env })
    out.chapter = { id: ch.id, title: ch.title, sentences: shown.sentences.filter((s) => !onlyDialogue || (s.role ?? NARRATOR) !== NARRATOR).map((s) => ({ id: s.id, role: s.role ?? NARRATOR, text: s.text, ...(s.vcn ? { vcn: s.vcn } : {}) })) }
  }
  return out
}

/**
 * 角色表。cast { 角色: 音色 }（null 去掉）；narrator 旁白音色；
 * merge { 旧角色: 新角色 } 把猜错、写法不同的角色并到一起（如 {"老张": "张三"}），全书生效。
 */
export async function castBook(input, deps = {}) {
  const { dir } = bookDir(input.name, input.cwd, deps.env ?? process.env)
  return withWorkLock(dir, workLock => castBookLocked(input, { ...deps, workLock }), deps.workLock)
}

async function castBookLocked({ name, cast, narrator, merge, cwd }, deps = {}) {
  const env = deps.env ?? process.env
  const { dir, book } = await loadBook(name, cwd, env)
  for (const [role, voice] of Object.entries(cast ?? {})) {
    if (voice === null || voice === '') delete book.cast[role]
    else book.cast[String(role).trim().slice(0, 20)] = normalize(voice)
  }
  if (narrator) book.narrator = normalize(narrator)
  const merges = Object.entries(merge ?? {}).filter(([from, to]) => from && to && from !== to)
  for (const ch of book.chapters) {
    const edits = []
    if (merges.length) {
      const shown = await showProject({ name: projectName(book, ch), cwd }, { env })
      for (const s of shown.sentences) {
        const to = merges.find(([from]) => from === (s.role ?? NARRATOR))?.[1]
        if (to) edits.push({ id: s.id, role: to })
      }
    }
    // 角色表整张同步过去：章节工程里的是副本
    const full = Object.fromEntries(Object.keys((await showProject({ name: projectName(book, ch), cwd }, { env })).cast).map((r) => [r, null]))
    await editProject({ name: projectName(book, ch), cwd, vcn: book.narrator, cast: { ...full, ...book.cast }, edits }, { env, workLock: deps.workLock })
  }
  for (const [from] of merges) delete book.cast[from]
  await saveBook(dir, book)
  return showBook({ name, cwd }, deps)
}

/** 一章里逐句改角色：roles { 句子编号: 角色 }。也可以改字（text） */
export async function assignBook({ name, chapter, roles, edits, cwd }, deps = {}) {
  const env = deps.env ?? process.env
  const { book } = await loadBook(name, cwd, env)
  const ch = book.chapters.find((c) => c.id === chapter || c.title === chapter)
  if (!ch) throw paramError(`没有这一章：${chapter}`, '用 action=show 看章节编号')
  const all = [...Object.entries(roles ?? {}).map(([id, role]) => ({ id, role })), ...(edits ?? [])]
  if (!all.length) throw paramError('没有要改的', '传 roles，如 {"s3": "张三"}')
  const r = await editProject({ name: projectName(book, ch), cwd, edits: all }, { env })
  return { ok: true, chapter: ch.id, changed: r.changed.length, charsToSynth: r.charsToSynth }
}

/** 导出前算要花多少（只算收费来源、没合成过的） */
export async function planBook({ name, chapters, cwd }, deps = {}) {
  const env = deps.env ?? process.env
  const { book } = await loadBook(name, cwd, env)
  const wanted = pickChapters(book, chapters)
  let newChars = 0
  const revisions = new Map()
  for (const ch of wanted) {
    const key = projectName(book, ch)
    const plan = await planBuild({ name: key, cwd }, { env })
    newChars += plan.newChars
    revisions.set(key, plan.revisions.get(key))
  }
  return { newChars, chapters: wanted.length, revisions }
}

function pickChapters(book, chapters) {
  if (!chapters?.length) return book.chapters
  const list = book.chapters.filter((c) => chapters.includes(c.id) || chapters.includes(c.title))
  if (!list.length) throw paramError('没有这些章节', '用 action=show 看章节编号')
  return list
}

/**
 * 按章导出：没导出过、或改过的章节才合成。到了时间预算就停，返回还剩几章，再调一次接着做。
 * 全部导出完生成播放列表 <书名>.m3u。
 */
export async function buildBook(input, deps = {}) {
  const { dir } = bookDir(input.name, input.cwd, deps.env ?? process.env)
  return withWorkLock(dir, workLock => buildBookLocked(input, { ...deps, workLock }), deps.workLock)
}

async function buildBookLocked({ name, chapters, formats, audioFormat = 'mp3', budgetMs = BUILD_BUDGET_MS, cwd, signal }, deps = {}) {
  const env = deps.env ?? process.env
  const { dir, book } = await loadBook(name, cwd, env)
  const started = Date.now()
  const wanted = pickChapters(book, chapters)
  const done = []
  const failed = []
  let skipped = 0
  for (const ch of wanted) {
    if (signal?.aborted || Date.now() - started > budgetMs) break
    // 导出过、之后也没改过（句子、角色、音色都没变）的章节跳过
    const diff = ch.built && await diffProject({ name: projectName(book, ch), cwd }, { env })
    const ready = ch.built && (await Promise.all([ch.built.audio, ...Object.values(ch.built.files ?? {})].map(file => localFile(join(dir, ch.id), file)))).every(Boolean)
    if (ready && !diff.mixStale && !diff.changed.length && !diff.removed.length && !diff.reordered) {
      skipped += 1
      await deps.onChapter?.({ ch, skipped: true })
      continue
    }
    const r = await buildProject({ name: projectName(book, ch), formats, audioFormat, cwd, signal }, deps)
    if (!r.ok) {
      failed.push({ id: ch.id, title: ch.title, kind: r.kind, error: r.error, hint: r.hint, failed: r.failed?.slice(0, 3) })
      if (deps.stopOnFailure) break
      if (['credentials', 'service', 'network', 'quota', 'engine', 'source-off', 'volc-trial'].includes(r.kind)) break
      continue
    }
    ch.built = { at: new Date().toISOString(), totalMs: r.totalMs, audio: r.files.audio, files: r.files, chars: r.chars }
    done.push({ id: ch.id, title: ch.title, totalMs: r.totalMs, chars: r.chars, resynthesized: r.resynthesized.length, warnings: r.warnings })
    await saveBook(dir, book)
    await deps.onChapter?.({ ch, skipped: false })
  }
  const notBuilt = book.chapters.filter((c) => !c.built)
  if (!notBuilt.length) {
    const lines = ['#EXTM3U', ...book.chapters.flatMap((c) => [`#EXTINF:${Math.round(c.built.totalMs / 1000)},${c.title}`, relative(dir, c.built.audio)])]
    book.playlist = join(dir, `${book.name}.m3u`)
    await atomicWrite(book.playlist, `${lines.join('\n')}\n`)
    await saveBook(dir, book)
  }
  await addWork({ kind: 'book', key: `book:${dir}`, title: book.name, name: book.name, cwd: cwd ?? null, dir, chapters: book.chapters.length, built: book.chapters.length - notBuilt.length, durationMs: book.chapters.reduce((n, c) => n + (c.built?.totalMs ?? 0), 0), ...(book.playlist ? { file: book.playlist } : {}) }, env)
  return {
    ok: failed.length === 0,
    ...(failed.length ? { kind: failed[0].kind, error: `${failed.length} 章没导出`, hint: failed[0].hint } : {}),
    book: true,
    name: book.name,
    dir,
    done,
    failed,
    skipped,
    remaining: notBuilt.length,
    finished: !notBuilt.length,
    ...(book.playlist && !notBuilt.length ? { playlist: book.playlist } : {}),
    totalMs: book.chapters.reduce((n, c) => n + (c.built?.totalMs ?? 0), 0),
    chars: done.reduce((n, d) => n + d.chars, 0),
    elapsedMs: Date.now() - started,
    ...(!failed.length && notBuilt.length ? { hint: `还有 ${notBuilt.length} 章没导出：再调用一次 build 接着做，已合成的句子不重复花钱` } : {}),
  }
}

/** 当前目录有哪些书 */
export async function listBooks({ cwd }, deps = {}) {
  const env = deps.env ?? process.env
  const { readdir } = await import('node:fs/promises')
  const root = rootOf(cwd, env)
  const books = []
  for (const entry of await readdir(root).catch(() => [])) {
    try {
      const b = JSON.parse(await readFile(join(root, entry, 'book.json'), 'utf8'))
      books.push({ name: b.name, chapters: b.chapters.length, built: b.chapters.filter((c) => c.built).length, chars: b.chapters.reduce((n, c) => n + (c.chars ?? 0), 0) })
    } catch {
      // 不是书
    }
  }
  return { ok: true, books }
}

