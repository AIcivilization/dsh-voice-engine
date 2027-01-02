import { MING_EMOTIONS } from './engine/ming-controls.js'
import { createJobManager } from './jobs.js'
// lib/tools.js — 给模型的工具
//
// 工具描述保持短，工作流写在 skill 和场景手册里。
// 返回值要让模型能接着行动：失败不抛异常，而是给出 kind、hint 和可替代的音色。
// 这是 M3 的 6 个工具；voice_capability 到对应阶段再加。

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { credentialStatus, getState, hasCredentialsCached, loadCredentials, settingsCached } from './config.js'
import { formatDoctor, runDoctor, scanVoices } from './doctor.js'
import { DOMAINS, compareToScript, planTranscribe, transcribe } from './listen.js'
import { presentVoices, requestLibrary } from './picker.js'
import { SUBTITLE_FORMATS, buildProject, createProject, diffProject, editProject, listProjects, planBuild, quotedBuild, showProject } from './project.js'
import { getScene, listScenes, planBatch, runScene } from './scenes.js'
import { SpeakError, xfyunChars, speak } from './speak.js'
import { speakAnyToFile } from './engine/index.js'
import { KINDS, assertOn, chargeChars, cloneCodes, cloneProviders, getProvider, isPaid, listedProviders, parseVoice, searchProvider } from './engine/registry.js'
import { CONSENT_TEXT, createProfile, describeProfile, listProfiles, loadAudioFile } from './clone.js'
import { assignBook, buildBook, castBook, createBook, listBooks, planBook, showBook } from './book.js'
import { accept as acceptProposal, checkWork, exportPlan, exportWork, findLines, importMaterial, propose, summarize, undo as undoStep } from './studio.js'
import { getWork, listWorks } from './works.js'
import { activityOf, focusOf, restoreActivity, setActivity, workingText } from './activity.js'
import { describeStage, stageOf, stageTool } from './stage-ai.js'
import { startTranslate } from './translate.js'
import { createTimedProject, cuesFromFile, cuesFromTranscript } from './timed.js'
import { isAbsolute, resolve } from 'node:path'
import { HYPER_QUOTA_PAGE, SERVICE_PAGE } from './xf/errors.js'
import { CATALOG, defaultVoiceAny, defaultVoiceInfo, searchVoices, setDefaultVoice } from './voices.js'

const OUTPUT_SCHEMA = { type: 'object' }
// DSH 的参数校验不接受 type 写成数组，可空要用 oneOf
const nullable = (type, description) => ({ oneOf: [{ type }, { type: 'null' }], ...(description ? { description } : {}) })
const SPEND_MULTIPLE = 3 // 工程累计合成超过文稿字数的这个倍数，就请用户确认
const CONFIRM_LISTEN_MS = 30 * 60 * 1000 // 转写超过这么长先问，时长不明时看文件大小
const CONFIRM_LISTEN_BYTES = 200 * 1024 * 1024

async function loadDefineTool() {
  try {
    const mod = await import('@deepseek-ai/dsh-tools')
    return mod.defineTool ?? null
  } catch {
    return null // 插件从自己的目录加载时可能取不到，退回原始格式
  }
}

// 参数用 DSH 的写法：必填写在属性自己身上（required: true），不能写 required 数组（DSH 会拒绝整批工具）。
// 取不到 DSH 的 defineTool 时（测试里），按这个写法转成普通 JSON Schema
function toJsonSchema(node) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return node
  const { required: _flag, ...rest } = node
  const out = { ...rest }
  if (rest.properties) {
    out.properties = {}
    const required = []
    for (const [key, value] of Object.entries(rest.properties)) {
      out.properties[key] = toJsonSchema(value)
      if (value?.required === true) required.push(key)
    }
    if (required.length) out.required = required
  }
  if (rest.items) out.items = toJsonSchema(rest.items)
  if (Array.isArray(rest.oneOf)) out.oneOf = rest.oneOf.map(toJsonSchema)
  return out
}

function parametersSchema(spec) {
  return { ...toJsonSchema({ type: 'object', properties: spec }), additionalProperties: false }
}

/** DSH 只接受能无损转成 JSON 的返回值 */
export const toPlainJson = (value) => JSON.parse(JSON.stringify(value ?? null))

const failure = (error) => {
  if (error instanceof SpeakError) {
    return { ok: false, kind: error.kind, error: error.message, hint: error.hint, ...(error.code ? { code: error.code } : {}), ...(error.alternatives?.length ? { alternatives: error.alternatives } : {}) }
  }
  return { ok: false, kind: 'unknown', error: error?.message ?? String(error), hint: '可以请用户发 /voice-doctor 检查' }
}

const cwdOf = (exec) => exec?.agent?.session?.header?.cwd ?? exec?.agent?.session?.meta?.cwd

const seconds = (ms) => `${(ms / 1000).toFixed(1)} 秒`

function renderSpeak(v) {
  if (!v.ok) return renderFailure(v)
  const lines = [`已生成：${v.file}`, `音色：${v.voiceName}（${v.vcn}，${v.engine}）· 音频 ${seconds(v.durationMs)} · ${v.chars} 字${v.cached ? ' · 缓存，未扣量' : ''}`]
  if (v.speech) lines.push(`说话时段：${seconds(v.speech.startMs)}–${seconds(v.speech.endMs)}`)
  if (v.readings) lines.push(`实际读音（多音字标了拼音，请检查）：${v.readings}`)
  if (v.readingsFile) lines.push(`完整读音：${v.readingsFile}`)
  for (const w of v.warnings ?? []) lines.push(`注意：${w}`)
  return lines.join('\n')
}

function renderFailure(v) {
  return [
    `失败（${v.kind}）：${v.error}`,
    v.hint ? `处理：${v.hint}` : '',
    v.alternatives?.length ? `当前账号可用的音色：${v.alternatives.join('、')}` : '',
  ].filter(Boolean).join('\n')
}

function renderVoices(v) {
  if (!v.ok) return renderFailure(v)
  if (!v.voices?.length) return '没有匹配的音色。放宽条件再查一次。'
  const lines = v.voices.map((x) => [x.code, x.name, x.engine, x.gender, x.lang, x.dialect, x.scene, x.style, x.status, x.hasSample ? '有样音' : ''].filter(Boolean).join(' | '))
  return [`共 ${v.total} 个，显示 ${v.voices.length} 个（编码 | 名字 | 引擎 | 性别 | 语种 | …… | 状态）：`, ...lines].join('\n')
}

function renderClone(v) {
  if (!v.ok) return renderFailure(v)
  if (v.created) {
    return [`已新建「克隆声音」${v.created.name}，音色编号：${v.created.codes.join('、') || '（现在没有能克隆的来源）'}`, ...(v.warnings ?? []).map((w) => `注意：${w}`), '用 voice_speak 传这个编号就能用它读；先合成一句短的请用户听听像不像。'].join('\n')
  }
  if (!v.profiles.length) return `还没有「克隆声音」。${v.providers.length ? '请用户到「声音工作台 → 设置 → 克隆声音」录一段，或者给一个录音文件用 action=create。' : '请先启用支持克隆的来源，如 Ming、MOSS Nano 或 VoxCPM2。'}`
  return [`「克隆声音」${v.profiles.length} 个（名字 | 音色编号 | 录音时长）：`, ...v.profiles.map((p) => `${p.name} | ${p.codes.join('、') || '没有能用的来源'} | ${(p.durationMs / 1000).toFixed(1)} 秒`)].join('\n')
}

function renderBook(v) {
  if (!v.ok && !v.book) return renderFailure(v)
  if (v.books) return v.books.length ? v.books.map((b) => `《${b.name}》${b.chapters} 章，已导出 ${b.built} 章，${b.chars} 字`).join('\n') : '当前目录还没有有声书。'
  if (v.book) {
    const lines = [
      `《${v.name}》这次导出 ${v.done.length} 章${v.skipped ? `，没改过跳过 ${v.skipped} 章` : ''}，扣 ${v.chars} 字，用时 ${seconds(v.elapsedMs)}；全书已导出 ${seconds(v.totalMs)}`,
      ...v.done.map((d) => `${d.id} ${d.title}：${seconds(d.totalMs)}，重新合成 ${d.resynthesized} 句`),
      ...v.failed.map((f) => `${f.id} ${f.title} 失败（${f.kind}）：${f.error}。${f.hint ?? ''}${(f.failed ?? []).map((x) => `\n  ${x.id} ${x.text}：${x.error}`).join('')}`),
      v.finished ? `全部导出完成。播放列表：${v.playlist}` : (v.hint ?? `还有 ${v.remaining} 章`),
    ]
    for (const w of [...new Set(v.done.flatMap((d) => d.warnings ?? []))].slice(0, 5)) lines.push(`注意：${w}`)
    return lines.join('\n')
  }
  if (v.chapter && v.changed !== undefined) return `${v.chapter} 改了 ${v.changed} 句，下次导出要重新合成（约扣 ${v.charsToSynth} 字）`
  const lines = [
    `《${v.name}》${v.created ? '已创建：' : ''}${v.chapters.length} 章，${v.chars} 字。旁白：${v.narratorName}`,
    `角色表：${Object.entries(v.cast).map(([r, n]) => `${r} → ${n}`).join('；') || '（空，全部用旁白的声音）'}`,
  ]
  if (v.roles) {
    lines.push(`书里的角色（句数，猜的，要核对）：${Object.entries(v.roles).map(([r, n]) => `${r} ${n}`).join('、')}`)
    if (v.unknownLines) lines.push(`有 ${v.unknownLines} 句对白猜不出是谁说的（角色「未知」），用 action=show 带 chapter 看，再用 assign 改`)
    if (v.uncast?.length) lines.push(`还没配音色的角色（会用旁白的声音）：${v.uncast.join('、')}`)
  }
  lines.push(`章节：${v.chapters.slice(0, 30).map((c) => `${c.id} ${c.title}（${c.sentences} 句${c.built ? `，已导出 ${seconds(c.built.totalMs)}` : ''}）`).join('；')}${v.chapters.length > 30 ? ' ……' : ''}`)
  if (v.chapter) lines.push(`${v.chapter.id} ${v.chapter.title}（句子编号 | 角色 | 文字）：`, ...v.chapter.sentences.map((s) => `${s.id} | ${s.role} | ${s.text}`))
  if (v.playlist) lines.push(`播放列表：${v.playlist}`)
  return lines.join('\n')
}

function renderScene(v) {
  if (!v.ok) return renderFailure(v)
  if (v.scenes) return v.scenes.map((s) => `${s.id} ${s.name}（${s.mode}，${s.status === 'available' ? '可用' : `计划 ${s.milestone}`}）：${s.say}`).join('\n')
  if (v.scene) return [`${v.scene.id} ${v.scene.name}（${v.scene.status === 'available' ? '可用' : `计划 ${v.scene.milestone}，还不能用`}）`, v.scene.playbookText ?? '这个场景还没有手册。'].join('\n\n')
  if (v.results) return v.results.map(renderSpeak).join('\n\n')
  if (v.done) {
    const lines = [`输出目录：${v.outputDir}`, `共 ${v.total} 条，${v.chars} 字：成功 ${v.done.length}，失败 ${v.failed.length}${v.stopped ? `，因 ${v.stopped} 问题提前停止，跳过 ${v.skipped} 条` : ''}`]
    for (const d of v.done) if (d.readings) lines.push(`第 ${d.line} 行 ${d.name}：${d.readings}`)
    for (const f of v.failed) lines.push(`第 ${f.line} 行 ${f.name} 失败（${f.kind}）：${f.error}。${f.hint ?? ''}`)
    return lines.join('\n')
  }
  if (v.voices) return renderVoices(v)
  if (v.status) return renderListen(v)
  return renderSpeak(v)
}

function renderDiff(v) {
  const lines = [`工程「${v.name}」：要重新合成 ${v.changed.length} 句，不变 ${v.unchanged} 句，预计扣 ${v.charsToSynth} 字${v.reordered ? '，句子顺序变了' : ''}`]
  const LABEL = { text: '改文字', reading: '改读音' }
  for (const c of v.changed) lines.push(LABEL[c.change] ? `${c.id} ${LABEL[c.change]}：${c.before} → ${c.after}` : c.change === 'params' ? `${c.id} 改音色或参数：${c.after}` : `${c.id} 新句：${c.after}`)
  for (const r of v.removed) lines.push(`${r.id} 删除：${r.text}`)
  return lines.join('\n')
}

function renderBuild(v) {
  const lines = [
    `已导出工程「${v.name}」：总长 ${seconds(v.totalMs)}，${v.sentences} 句，${v.cues} 条字幕`,
    ...Object.entries(v.files).map(([k, f]) => `${k}：${f}`),
    `重新合成 ${v.resynthesized.length} 句${v.resynthesized.length ? `（${v.resynthesized.join('、')}）` : ''}，复用 ${v.reused} 句，这次扣 ${v.chars} 字，工程累计 ${v.spentChars} 字`,
    `时间轴来源：音素 ${v.timing.phoneme} 句，音频字节 ${v.timing.bytes} 句（句内估算），估算 ${v.timing.estimate} 句`,
  ]
  const d = v.checks.duration
  if (!d.skipped) lines.push(`时长检查：${d.ok ? '通过' : '不通过'}，目标 ${seconds(d.targetMs)}，实际 ${seconds(d.actualMs)}，差 ${(d.deltaMs / 1000).toFixed(1)} 秒，允许 ±${seconds(d.toleranceMs)}`)
  lines.push(v.checks.coverage.ok ? '覆盖检查：通过' : `覆盖检查：不通过\n${v.checks.coverage.problems.map((p) => `  - ${p}`).join('\n')}`)
  if (v.pronunciation.length) lines.push('实际读音（多音字标了拼音，请检查）：', ...v.pronunciation.map((p) => `  ${p.id} ${p.readings}`))
  for (const w of v.warnings) lines.push(`注意：${w}`)
  return lines.join('\n')
}

function renderListen(v) {
  if (!v.ok) return renderFailure(v)
  if (v.status === 'running') return `${v.hint}${v.durationMs ? `（音频 ${seconds(v.durationMs)}）` : ''}`
  if (v.empty) return v.hint
  const lines = [
    `转写完成（${v.engine === 'local' ? '本机，免费，音频没出这台电脑' : '讯飞'}）：音频 ${seconds(v.durationMs)}，${v.chars} 字，${v.segments} 段，${v.cues} 条字幕${v.cached ? (v.engine === 'local' ? ' · 转写过，直接出结果' : ' · 已有结果，未扣费') : v.resumed ? ' · 接上已提交的任务，未重复扣费' : ''}`,
    ...(v.speakers?.length ? [`说话人：${v.speakers.join('、')}（讯飞只分得出是不是同一个人，不知道是谁）`] : []),
    ...Object.entries(v.files).map(([k, f]) => `${k}：${f}`),
    v.truncated ? `开头部分（完整文稿读 ${v.files.txt}）：` : '全文：',
    v.text,
  ]
  return lines.join('\n')
}

function renderRelisten(v) {
  if (v.status === 'running') return renderListen(v)
  if (!v.differences.length) return `回听通过：${v.checked} 句听到的文字和原稿一致。注意：回听查不出同字异音，读音看 pronunciation。`
  return [
    `回听发现 ${v.differences.length} 句和原稿不同（共 ${v.checked} 句）。转写本身也会出错，请你判断是真的读错，还是写法不同：`,
    ...v.differences.map((d) => `${d.id} 原稿：${d.expected}\n  听到：${d.heard}\n  原稿有而没听到：${d.missing.join('、') || '无'}；多听到：${d.extra.join('、') || '无'}${d.hasNumbers ? '（含数字，写法不同很常见）' : ''}`),
  ].join('\n')
}

function renderProject(v) {
  if (!v.ok) {
    const failed = (v.failed ?? []).map((f) => `  ${f.id} ${f.text}：${f.error}`)
    return [renderFailure(v), ...(v.totalSentences ? [`已合成 ${v.doneSentences}/${v.totalSentences} 句`] : []), ...failed].join('\n')
  }
  if (v.built) return renderBuild(v)
  if (v.relisten) return renderRelisten(v)
  if (v.projects) return v.projects.length ? v.projects.map((p) => `${p.name}：${p.sentences} 句，${p.chars} 字${p.totalMs ? `，${seconds(p.totalMs)}` : '，未导出'}`).join('\n') : '当前目录还没有工程。'
  if (v.changed) return renderDiff(v)
  const glossary = Object.entries(v.glossary)
  return [
    `工程「${v.name}」${v.created ? '已创建' : ''}：${v.sentences.length} 句，${v.chars} 字，音色 ${v.voiceName}（${v.vcn}），语速 ${v.speed}${v.targetMs ? `，目标 ${seconds(v.targetMs)}` : ''}${v.lastBuild ? `，上次导出 ${seconds(v.lastBuild.totalMs)}` : '，未导出'}`,
    ...(glossary.length ? [`词表：${glossary.map(([w, m]) => `${w} → ${m}`).join('，')}`] : []),
    ...(Object.keys(v.cast ?? {}).length ? [`角色表：${Object.entries(v.cast).map(([r, c]) => `${r} → ${c}`).join('，')}`] : []),
    ...v.sentences.map((s) => `${s.id}${s.durationMs ? ` [${seconds(s.startMs)}–${seconds(s.endMs)}]` : ''}${s.role ? ` 〈${s.role}〉` : ''}${s.vcn ? ` (${s.vcn})` : ''} ${s.text}`),
    ...(v.lastBuild ? Object.entries(v.lastBuild.files).map(([k, f]) => `${k}：${f}`) : []),
  ].join('\n')
}

function renderAccount(v) {
  if (!v.ok) return renderFailure(v)
  if (v.doctorText) return v.doctorText
  if (v.scan) return `试了 ${v.scan.total} 个超拟人音色：可用 ${v.scan.ok.length} 个，未授权 ${v.scan.denied} 个，其他失败 ${v.scan.failed} 个。\n可用：${v.scan.ok.join('、')}`
  return [
    `凭据：${v.credentials.configured ? `已配置（AppID 尾号 ${v.credentials.appIdTail}）` : `未配置${v.credentials.problem ? `：${v.credentials.problem}` : ''}`}`,
    `音色：目录 ${v.catalog} 个，已确认可用 ${v.voicesOk} 个，已确认未授权 ${v.voicesDenied} 个，其余未试过`,
    `今天本机合成：${v.today.chars} 字，${v.today.calls} 次；转写 ${Math.round((v.today.listenMs ?? 0) / 60000)} 分钟（只统计本插件，不是讯飞账户余额）`,
    `超过 ${v.confirmChars} 字先请用户确认；优先路由${v.guard ? '已开启' : '已关闭'}`,
    `超拟人服务页：${v.pages.hyper}`,
    `领取超拟人字符量：${v.pages.hyperQuota}`,
  ].join('\n')
}

// —— 声音作品（voice_studio） ——
const clockOf = (ms) => (ms >= 60000 ? `${Math.floor(ms / 60000)}:${String(Math.round((ms % 60000) / 1000)).padStart(2, '0')}` : `${Math.round((ms ?? 0) / 100) / 10}s`)
function renderStudio(v) {
  if (!v.ok) return renderFailure(v)
  if (v.stage || v.stageQueued) return describeStage(v)
  if (v.job) {
    const j = v.job
    return `《${j.title}》任务 ${j.id} · ${j.state} · ${j.done}/${j.total} · ${j.etaMs == null ? '耗时估算中' : '预计剩余 ' + clockOf(j.etaMs)}${j.error ? ' · ' + j.error : ''}`
  }
  if (v.focusEmpty) return '用户现在没在声音工作台里打开作品。问用户是哪件，或者用 action=list 看最近的作品。'
  if (v.focus) {
    const f = v.focus
    return [
      `用户正在看《${f.title}》（编号 ${f.work}${f.chapter ? `，${f.chapter}` : ''}）。`,
      f.selected.length ? `选中了 ${f.selected.length} 句${f.total > (f.lines?.length ?? 0) ? `，下面是前 ${f.lines.length} 句` : ''}：` : '没有选句子：用户说的是整部作品，或者说的话里自己点明了哪些句子。',
      ...(f.lines ?? []).map((l) => `${l.id} 〈${l.role}〉(${l.voiceName})${l.startMs != null ? ` [${l.startMs}–${l.endMs} ms]` : ''} ${l.text}`),
    ].join('\n')
  }
  if (v.works) return v.works.length ? v.works.map((w) => `${w.id} [${w.kind}] ${w.title}${w.durationMs ? ` ${clockOf(w.durationMs)}` : ''}`).join('\n') : '还没有作品。'
  if (v.translated && v.summary) {
    const t = v.translated
    return [
      `翻译配音做好了：《${v.summary.title}》，编号 ${v.summary.id}，${v.summary.lines} 句。${t.kept ? `有 ${t.kept} 句没翻译出来，保留了原文，请用户在工作台里看看。` : ''}`,
      t.needConfirm ? `还没合成：要花约 ${t.needConfirm.paidChars} 字收费额度，超过了确认阈值。用户同意后用 action=export。` : '已经合成好，用户可以在声音工作台里逐句听、改译文、换声音。',
      renderStudio({ ok: true, summary: v.summary }),
    ].join('\n')
  }
  if (v.summary) {
    const s = v.summary
    return [
      `《${s.title}》${s.kind === 'book' ? '有声书' : s.timed ? '按字幕时间做的配音' : '配音工程'}，编号 ${s.id}：${s.lines} 句，${s.chars} 字，语速 ${s.speed}`,
      ...(s.timed?.overflow?.length ? [`超出字幕时间的句子：${s.timed.overflow.map((o) => `${o.id} 超 ${(o.overflowMs / 1000).toFixed(1)} 秒（${o.speedBoost} 倍）`).join('；')}`] : []),
      ...(s.chapters ? [`章节：${s.chapters.map((c) => `${c.id} ${c.title}（${c.lines} 句${c.built ? '' : '，未导出'}）`).join('；')}`] : []),
      '角色（台词数 · 用的声音）：',
      ...s.roles.map((r) => `  ${r.role} ${r.lines} 句 · ${r.voices.map((x) => `${x.name}（${x.code}）${r.voices.length > 1 ? ` ${x.lines} 句` : ''}`).join('、')}`),
      `声音：${s.voices.map((x) => `${x.name}（${x.code}${x.paid ? '，收费' : ''}）${x.lines} 句`).join('；')}`,
      s.pendingExport.pending ? `还有 ${s.pendingExport.pending} 处改动没导出${s.pendingExport.paidChars ? `，约 ${s.pendingExport.paidChars} 字收费` : ''}` : '已导出的就是最新的',
      ...(s.proposals.length ? [`待用户处理的改动单：${s.proposals.map((p) => `${p.id} ${p.title}`).join('；')}`] : []),
      ...(s.history.length ? [`最近的修改：${s.history.map((h) => h.label).join('；')}`] : []),
      ...(s.mix?.length ? s.mix.map((x) => `素材${x.chapter ? `（${x.chapter}）` : ''}：${x.materials.map((m) => `${m.id} ${m.name} ${(m.durationMs / 1000).toFixed(1)}s`).join('、') || '无'}；轨：${x.tracks.map((t) => `${t.id} ${t.name}${t.gainDb ? ` ${t.gainDb}dB` : ''}${t.duck ? ' 人声时压低' : ''}${t.muted ? ' 静音' : ''} [${t.clips.map((c) => `${c.id} ${c.material} @${c.startMs}ms${c.gainDb ? ` ${c.gainDb}dB` : ''}${c.fadeInMs ? ` 淡入${c.fadeInMs}` : ''}${c.fadeOutMs ? ` 淡出${c.fadeOutMs}` : ''}`).join('，')}]`).join('；') || '无'}${x.voiceGainDb ? `；人声 ${x.voiceGainDb}dB` : ''}`) : []),
      ...(s.marks?.length ? [`用户标了「这里不好」的句子：${s.marks.map((m) => `${m.line}${m.note ? `（${m.note}）` : ''}`).join('；')}`] : []),
    ].join('\n')
  }
  if (v.imported) {
    const m = v.imported.material
    return `已导入素材「${m.name}」，编号 ${m.id}，${(m.durationMs / 1000).toFixed(1)} 秒。还没放到时间轴上：用 propose 交 clipAdd {material: "${m.id}", kind, startMs, …}，用户收下后才混进去。`
  }
  if (v.check) {
    const c = v.check
    return [
      c.issues.length ? `体检发现 ${c.issues.length} 个问题：` : '体检没发现问题。',
      ...c.issues.map((i) => `  [${i.level === 'warn' ? '要处理' : '看一下'}] ${i.title}：${i.detail}${i.lines?.length ? `（句子：${i.lines.slice(0, 40).join('、')}${i.lines.length > 40 ? ' …' : ''}）` : ''}`),
      ...(c.marks.length ? ['用户标的「这里不好」：', ...c.marks.map((m) => `  ${m.line} 「${m.text}」${m.note ? ` 理由：${m.note}` : ' 没写理由'}`)] : []),
    ].join('\n')
  }
  if (v.lines) return [`挑中 ${v.total} 句${v.total > v.lines.length ? `，显示前 ${v.lines.length} 句` : ''}：`, ...v.lines.map((l) => `${l.id} 〈${l.role}〉(${l.voiceName})${l.startMs != null ? ` [${l.startMs}–${l.endMs} ms]` : ''} ${l.text}`)].join('\n')
  if (v.proposal) {
    const p = v.proposal
    return [
      `改动单「${p.title}」已交给用户（编号 ${p.id}）。用户在声音工作台里试听、选方案、收下；收下之前什么都没改，也没花钱。`,
      ...p.variants.map((x) => `  ${p.variants.length > 1 ? `方案 ${x.index + 1}「${x.label}」：` : ''}改 ${x.changed} 句，要重新合成 ${x.resynth} 句${x.paidChars ? `，约 ${x.paidChars} 字收费` : '，免费'}`),
      ...p.variants[0].changes.slice(0, 8).map((c) => `  ${c.id} ${c.before ? `${c.before.voiceName}${c.before.text !== c.after?.text ? ` 「${c.before.text}」` : ''}` : '（新）'} → ${c.after ? `${c.after.voiceName}${c.before?.text !== c.after.text ? ` 「${c.after.text}」` : ''}` : '（删掉）'}`),
      '告诉用户去工作台看改动单，不要再重复提交同样的改动。',
    ].join('\n')
  }
  if (v.accepted || v.undone) {
    const e = v.export ?? {}
    return [
      v.accepted ? `已改：${v.history.label}（${v.history.changed} 句），可以撤销` : `已撤销：${v.undone.map((h) => h.label).join('；')}`,
      e.built ? `已重新导出${e.resynthesized !== undefined ? `，重新合成 ${e.resynthesized} 句` : ''}` : e.needConfirm ? `还没导出：要花约 ${e.paidChars} 字收费，用户确认后用 action=export` : e.error ? `导出失败：${e.error}` : '',
    ].filter(Boolean).join('\n')
  }
  if (v.exported !== undefined) return v.exported ? `已导出 ${v.exported} 处${v.chars ? `，花了 ${v.chars} 字` : ''}` : '没有要导出的'
  return '完成'
}

/** 走一次审批。没有审批界面时按拒绝处理，并把原因告诉模型 */
async function confirmSpend(ctx, exec, toolName, reason) {
  let approval
  try {
    approval = ctx?.get?.('approval')
  } catch {
    approval = undefined
  }
  if (!approval || typeof approval.request !== 'function') return { allowed: false, hint: '当前环境弹不出确认框，这么大的任务请用户在有界面的对话里发起，或分段处理' }
  try {
    const outcome = await approval.request({ agent: exec.agent, toolName, ...(exec.callId !== undefined ? { callId: exec.callId } : {}), reason, signal: exec.signal })
    if (outcome === 'allowed-once') return { allowed: true }
    return { allowed: false, hint: outcome === 'rejected' ? '用户拒绝了这次合成' : '没有得到用户确认' }
  } catch (error) {
    return { allowed: false, hint: `确认失败：${error.message}` }
  }
}

export async function buildToolDefinitions(ctx, deps = {}) {
  const defineTool = await loadDefineTool()
  const env = deps.env ?? process.env
  const synthDeps = { env, confirmEdits: true, ...(deps.synth ? { synth: deps.synth } : {}), ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}), ...(deps.findFfmpeg ? { findFfmpeg: deps.findFfmpeg } : {}), ...(deps.sleep ? { sleep: deps.sleep } : {}), ...(deps.edgeRun ? { edgeRun: deps.edgeRun } : {}), mingWorker: deps.mingWorker, mossWorker: deps.mossWorker, kokoroWorker: deps.kokoroWorker, voxcpm2Worker: deps.voxcpm2Worker }

  const tool = (def) => (defineTool
    ? defineTool({ ...def, output: { schema: { type: 'json' }, render: (_a, value) => [{ type: 'text', text: def.render(value) }] } })
    : {
        name: def.name,
        description: def.description,
        parameters: parametersSchema(def.parameters),
        output: { schema: OUTPUT_SCHEMA, render: (_a, value) => [{ type: 'text', text: def.render(value) }] },
        execute: def.execute,
      })

  const guarded = (fn) => async (args, exec) => {
    try {
      return toPlainJson(await fn(args ?? {}, exec))
    } catch (error) {
      return toPlainJson(failure(error))
    }
  }

  const needConfirm = async (chars, exec, toolName, limit = settingsCached().confirmChars) => {
    if (chars <= limit) return null
    const res = await confirmSpend(ctx, exec, toolName, `这次要合成 ${chars} 字（超过确认阈值 ${limit} 字），会消耗收费来源的字符额度。已合成过的内容走缓存，不重复扣量。`)
    return res.allowed ? null : { ok: false, kind: 'rejected', error: '没有执行合成', hint: res.hint }
  }

  const runStage = guarded((args, sessionId) => stageTool(sessionId, args))

  /** voice_studio 的具体动作。work 没给时用用户正在工作台里看的作品 */
  const studioRun = guarded(async (args, exec) => {
    const sessionId = exec?.agent?.session?.id ?? exec?.agent?.sessionId
    const focused = focusOf(sessionId)
    const jobs = () => createJobManager(deps)
    const need = () => {
      if (!args.work && focused?.work) return focused.work
      if (!args.work) throw new SpeakError({ kind: 'param', summary: '要给 work（作品编号）', hint: '用户没在工作台里打开作品；用 action=list 看，或者问用户是哪件' })
      return args.work
    }
    switch (args.action) {
      case 'start_job': {
        const plan = await exportPlan(need(), synthDeps)
        const refused = await needConfirm(plan.paidChars, exec, 'voice_studio', 0)
        if (refused) return refused
        const job = await jobs().submit({ workId: need(), confirmed: true, revision: plan.revision, limit: plan.paidChars })
        if (job.needConfirm) throw new SpeakError({ kind: 'confirm', summary: '文稿或用量已变化，请重新确认制作' })
        return { ok: true, job }
      }
      case 'job': {
        const job = jobs().get(args.job)
        if (!job || job.workId !== need() || job.scope !== 'studio') throw new SpeakError({ kind: 'param', summary: '请核对任务编号和作品编号' })
        if (args.control === 'resume') {
          const plan = await exportPlan(job.workId, synthDeps)
          const refused = await needConfirm(plan.paidChars, exec, 'voice_studio', 0)
          if (refused) return refused
          const resumed = await jobs().resume(job.id, { confirmed: true, limit: plan.paidChars })
          if (resumed.needConfirm) throw new SpeakError({ kind: 'confirm', summary: '用量已变化，请重新确认制作' })
          return { ok: true, job: resumed }
        }
        if (['pause', 'cancel'].includes(args.control)) return { ok: true, job: await jobs()[args.control](job.id) }
        return { ok: true, job }
      }
      case 'focus': return { ok: true, focus: focused ? { ...focused, ...(focused.selected.length ? await findLines(focused.work, { ids: focused.selected }, { limit: 60 }) : {}) } : null, focusEmpty: !focused }
      case 'list': return { ok: true, works: listWorks({ limit: 30 }).filter((w) => w.kind === 'project' || w.kind === 'book').map((w) => ({ id: w.id, kind: w.kind, title: w.title, durationMs: w.durationMs })) }
      case 'read': return { ok: true, summary: await summarize(need(), synthDeps) }
      case 'lines': return { ok: true, ...(await findLines(need(), args.select, { limit: Math.min(Number(args.limit) || 100, 300) })) }
      case 'check': return { ok: true, check: await checkWork(need(), synthDeps) }
      case 'import_audio': {
        if (!args.file) throw new SpeakError({ kind: 'param', summary: 'import_audio 要 file（本机的音频文件）', hint: '' })
        const file = isAbsolute(args.file) ? args.file : resolve(cwdOf(exec) ?? process.cwd(), args.file)
        return { ok: true, imported: await importMaterial(need(), { file, name: args.name, chapter: args.chapter }, synthDeps) }
      }
      case 'create_timed': {
        let cues
        let durationMs
        if (args.transcript) {
          const t = getWork(args.transcript)
          if (!t || t.kind !== 'transcript') throw new SpeakError({ kind: 'param', summary: '没有这份转写', hint: '用 voice_listen 先转写，作品编号在最近作品里' })
          ;({ cues, durationMs } = await cuesFromTranscript(t.files.json))
        } else if (args.file) {
          cues = await cuesFromFile(args.file, cwdOf(exec))
        } else {
          throw new SpeakError({ kind: 'param', summary: 'create_timed 要 file（字幕文件）或 transcript（转写作品编号）', hint: '' })
        }
        const name = String(args.name ?? '').trim() || `按字幕配音-${new Date().toISOString().slice(5, 16).replace(/[-T:]/g, '')}`
        const created = await createTimedProject({ name, cues, vcn: args.voice || undefined, cast: args.cast, durationMs, cwd: cwdOf(exec) }, synthDeps)
        const work = listWorks({ kind: 'project', limit: 300 }).find((w) => w.dir === created.dir)
        if (!work) throw new SpeakError({ kind: 'param', summary: '作品名不能带「/」', hint: '' })
        return { ok: true, summary: await summarize(work.id, synthDeps) }
      }
      case 'translate': {
        if (!args.file && !args.text) throw new SpeakError({ kind: 'param', summary: 'translate 要 file（音频、视频）或 text（文字）', hint: '' })
        const file = args.file ? (isAbsolute(args.file) ? args.file : resolve(cwdOf(exec) ?? process.cwd(), args.file)) : undefined
        let approvedKey = null
        let asrEngine = args.asrEngine || 'auto'
        if (file) {
          const plan = await planTranscribe({ file, engine: asrEngine, language: args.from || 'auto' }, synthDeps)
          asrEngine = plan.engine
          if (!plan.free && !plan.paid) {
            const res = await confirmSpend(ctx, exec, 'voice_studio', '翻译前需要将录音上传至讯飞，按时长消耗转写额度。是否继续？')
            if (!res.allowed) return { ok: false, kind: 'rejected', error: '没有上传或转写录音', hint: res.hint }
            approvedKey = plan.key
          }
        }
        const job = startTranslate({ file, text: args.text, from: args.from || 'auto', to: args.to, voice: args.voice, name: args.name, asrEngine, cwd: cwdOf(exec) }, { ...synthDeps, approvedKey })
        exec?.signal?.addEventListener?.('abort', () => job.abort.abort(), { once: true })
        await job.promise
        if (job.state === 'error') throw new SpeakError({ kind: 'engine', summary: job.error, hint: job.hint })
        return { ok: true, translated: { failed: job.failed, kept: job.kept, needConfirm: job.needConfirm }, summary: await summarize(job.work.id, synthDeps) }
      }
      case 'propose': return { ok: true, proposal: await propose(need(), { title: args.title, note: args.note, ops: args.ops, variants: args.variants, by: 'ai' }) }
      case 'accept': {
        const r = await acceptProposal(need(), { proposal: args.proposal, variant: args.variant ?? 0, by: 'ai' }, synthDeps)
        return { ok: true, accepted: true, ...r }
      }
      case 'undo': return { ok: true, ...(await undoStep(need(), {}, synthDeps)) }
      case 'export': {
        const plan = await exportPlan(need(), synthDeps)
        const refused = await needConfirm(plan.paidChars, exec, 'voice_studio')
        if (refused) return refused
        return { ok: true, ...(await exportWork(need(), { limit: plan.paidChars, revision: plan.revision }, synthDeps)) }
      }
      default:
        throw new SpeakError({ kind: 'param', summary: `不认识的操作：${args.action}`, hint: 'action 是 focus、list、read、lines、check、propose、accept、undo、export、create_timed、import_audio' })
    }
  })

  /** 转写：够长才请用户确认，已提交过的不用再确认 */
  const listen = async (args, exec) => {
    const input = { ...args, cwd: cwdOf(exec), signal: exec?.signal }
    const plan = await planTranscribe(input, synthDeps)
    const big = plan.durationMs ? plan.durationMs > CONFIRM_LISTEN_MS : plan.size > CONFIRM_LISTEN_BYTES
    if (!plan.free && !plan.paid && big) {
      const length = plan.durationMs ? `${Math.round(plan.durationMs / 60000)} 分钟` : `${Math.round(plan.size / 1048576)}M`
      const res = await confirmSpend(ctx, exec, 'voice_listen', `这次要转写 ${length}的音频，会消耗讯飞转写额度。同一个文件不重复扣费。`)
      if (!res.allowed) return { ok: false, kind: 'rejected', error: '没有执行转写', hint: res.hint }
    }
    const result = await transcribe({ ...input, engine: plan.engine }, { ...synthDeps, approvedKey: plan.paid ? null : plan.key })
    if (result.needConfirm) throw new SpeakError({ kind: 'confirm', summary: '转写文件或任务状态已变化，请重新确认' })
    return result
  }

  // 讯飞以外的来源：参数说明跟着注册表走，加了新来源这里不用改
  const otherIds = listedProviders(env, { includeDetected: true }).filter((p) => p.id !== 'xfyun').map((p) => p.id)
  const otherHelp = otherIds.map((id) => `${id} ${getProvider(id).name}（${KINDS[getProvider(id).kind].name}）`).join('，')

  return [
    tool({
      name: 'voice_listen',
      description: '转写：把本机的音频或视频变成文稿和字幕（txt、srt、vtt、json）。两种方式：本机（engine=local，免费，音频不出这台电脑，认普通话、英语、粤语、日语、韩语，不分说话人）；讯飞（engine=xfyun，按时长扣讯飞额度，能分说话人、加热词、选领域）。默认 auto：要分说话人、热词、领域时用讯飞，否则本机能用就用本机。返回摘要和文件路径，长文稿要读文件。讯飞 status=running 时用同样参数再调一次，不重复扣费。同一个文件不重复转写。',
      parameters: {
        file: { type: 'string', required: true, description: '音频或视频路径，相对当前工作目录' },
        engine: { type: 'string', enum: ['auto', 'local', 'xfyun'], description: '转写方式，默认 auto' },
        language: { type: 'string', enum: ['auto', 'zh', 'en', 'yue', 'ja', 'ko'], description: '本机转写的语种，默认 auto 自动判断' },
        speakers: { type: 'boolean', description: '区分说话人。默认关' },
        speakerCount: { type: 'integer', description: '说话人数，不知道就不传' },
        hotwords: { type: 'array', items: { type: 'string' }, description: '容易听错的专有名词，提高识别率' },
        domain: { type: 'string', enum: DOMAINS, description: '内容领域：court 法律、edu 教育、finance 金融、medical 医疗、tech 科技、sport 体育、gov 政务、game 游戏、ecom 电商、car 汽车' },
        outputDir: { type: 'string', description: '输出目录。不传就放进 voice-output/' },
        maxWidth: { type: 'integer', description: '每条字幕最多多少个汉字宽，默认 18' },
      },
      render: renderListen,
      execute: guarded(listen),
    }),

    tool({
      name: 'voice_account',
      description: '查讯飞账号状态。action：status 看凭据和用量；doctor 逐项诊断为什么用不了；scan 试遍超拟人音色，找出当前账号能用哪些（约一分钟）。',
      parameters: {
        action: { type: 'string', enum: ['status', 'doctor', 'scan'], description: '默认 status' },
      },
      render: renderAccount,
      execute: guarded(async (args, exec) => {
        if (args.action === 'doctor') {
          const report = await runDoctor(synthDeps)
          return { ok: true, doctor: report, doctorText: formatDoctor(report) }
        }
        if (args.action === 'scan') return { ok: true, scan: await scanVoices({ ...synthDeps, signal: exec?.signal }) }
        const state = getState()
        const statuses = Object.values(state.voices).map((v) => v.status)
        const today = state.usage[new Date().toISOString().slice(0, 10)] ?? { chars: 0, calls: 0 }
        const settings = settingsCached()
        return {
          ok: true,
          credentials: credentialStatus(await loadCredentials(env)),
          catalog: CATALOG.filter((v) => v.engine).length,
          voicesOk: statuses.filter((s) => s === 'ok').length,
          voicesDenied: statuses.filter((s) => s === 'denied').length,
          today,
          guard: settings.guard && hasCredentialsCached(),
          confirmChars: settings.confirmChars,
          pages: { hyper: SERVICE_PAGE.hyper, hyperQuota: HYPER_QUOTA_PAGE },
        }
      }),
    }),

    tool({
      name: 'voice_voices',
      description: '查声音引擎，或交给用户试听选择。action=search（默认）按条件查；present 传 codes 发到输入框上方让用户试听对比后点选；open 打开声音工作台的「音色」页，用户想自己逛时用；default 传 code 设默认音色，用户说以后都用某个音色时用，不传 code 查看。status：ok 可用，denied 未授权，unknown 未试过。',
      parameters: {
        action: { type: 'string', enum: ['search', 'present', 'open', 'default'], description: '默认 search' },
        query: { type: 'string', description: '名字、拼音、编码、场景或风格关键词' },
        gender: { type: 'string', enum: ['male', 'female', 'child', 'unknown'] },
        lang: { type: 'string', description: '语种码：zh、en、ja、ko、fr、yue……' },
        dialect: { type: 'string', description: '方言地区：四川、东北、台湾……' },
        scene: { type: 'string', description: '场景关键词：旁白、新闻、客服、宣传……' },
        engine: { type: 'string', enum: ['hyper', 'v2', ...otherIds], description: `hyper 讯飞超拟人（有读音反馈），v2 讯飞传统合成；${otherHelp}` },
        status: { type: 'string', enum: ['ok', 'denied', 'unknown'] },
        sample: { type: 'boolean', description: '只看有免费样音的' },
        code: { type: 'string', description: 'default 用：音色编码或名字' },
        limit: { type: 'integer', description: '最多返回几个，默认 12' },
        codes: { type: 'array', items: { type: 'string' }, description: 'present 用：候选音色编码，建议 3 个' },
        question: { type: 'string', description: 'present 用：告诉用户在选什么' },
        sampleText: { type: 'string', description: 'present 用：试听时合成的文字，取用户文案里的一句' },
      },
      render: (v) => {
        if (v.presented) return `已把 ${v.presented} 个候选发到界面，等用户试听、对比后点选。用户选好后，选择会作为一条消息发回对话。现在结束这一轮，不要继续往下做。`
        if (v.opened !== undefined) return v.opened ? '已打开声音工作台的「音色」页，用户可以自己搜索、试听、对比、选用。' : '打不开音色库。请用户点左侧栏底部的「声音工作台」，再点「音色」。'
        if (v.default) return `默认音色：${v.default.name}（${v.default.code}）${v.default.chosen ? '，不指定音色时都用它' : '，自动选择'}`
        return renderVoices(v)
      },
      execute: guarded(async (args, exec) => {
        if (args.action === 'present') {
          const entry = presentVoices(exec?.agent?.session?.id, { codes: args.codes, question: args.question, sampleText: args.sampleText, env })
          return { ok: true, presented: entry.voices.length }
        }
        if (args.action === 'open') return { ok: true, opened: requestLibrary(exec?.agent?.session?.id, args.query) }
        if (args.action === 'default') {
          if (!args.code) return { ok: true, default: defaultVoiceInfo(env) }
          try {
            return { ok: true, default: await setDefaultVoice(args.code, env) }
          } catch (error) {
            throw new SpeakError({ kind: 'param', summary: error.message, hint: '用 voice_voices 查编码' })
          }
        }
        if (otherIds.includes(args.engine)) {
          const found = searchProvider(args.engine, { ...args }, env)
          return { ok: true, total: found.total, voices: found.voices.slice(0, args.limit ?? 12) }
        }
        return { ok: true, ...searchVoices({ ...args, limit: args.limit ?? 12 }) }
      }),
    }),

    tool({
      name: 'voice_speak',
      description: '语音合成，生成音频文件。默认用讯飞：返回实际读音，多音字标了拼音，要检查；读错就在字后加 [=拼音] 重新调用，如 调[=diao4]用。超拟人音色才有读音反馈和标注。已合成过的不重复扣量。免费声音可用 Edge（联网）以及本机 Ming、MOSS Nano、Kokoro ONNX、VoxCPM2 和 Qwen3-TTS。MOSS Pro 云端按输入字符收费。先用 voice_voices 查已启用音色，沿用完整编号。',
      parameters: {
        text: { type: 'string', required: true, description: '要合成的文字，可带 字[=拼音] 标注' },
        vcn: { type: 'string', description: '音色编码或名字。讯飞用原编码；Edge 如 edge:zh-CN-XiaoxiaoNeural，Ming 如 ming:灵小雅。不传用默认音色' },
        speed: { type: 'integer', description: '语速 0–100，默认 50。Ming 按慢、正常、快三档处理' },
        emotion: { type: 'string', enum: MING_EMOTIONS, description: '仅 Ming，可选朗读情绪' },
        pitch: { type: 'integer', description: '音调 0–100，默认 50' },
        volume: { type: 'integer', description: '音量 0–100，默认 50' },
        output: { type: 'string', description: '输出路径，相对当前工作目录。不传就放进 voice-output/' },
        format: { type: 'string', enum: ['mp3', 'wav'], description: '默认 mp3' },
      },
      render: renderSpeak,
      execute: guarded(async (args, exec) => {
        const voice = args.vcn || defaultVoiceAny(env)
        const { provider } = parseVoice(voice)
        if (args.emotion && provider === 'xfyun') throw new SpeakError({ kind: 'param', summary: '情绪控制仅适用于 Ming 音色' })
        if (provider !== 'xfyun') {
          if (isPaid(provider)) {
            const refused = await needConfirm(chargeChars(provider, args.text ?? ''), exec, 'voice_speak')
            if (refused) return refused
          }
          const speed = args.speed === undefined ? 1 : Math.min(2, Math.max(0.5, 1 + (args.speed - 50) / 50))
          return speakAnyToFile({ voice, text: args.text, speed, emotion: args.emotion, output: args.output, format: args.format, cwd: cwdOf(exec), signal: exec?.signal }, synthDeps)
        }
        assertOn('xfyun') // 没启用讯飞就不用先问用户花不花字
        const refused = await needConfirm(xfyunChars(args.text ?? ''), exec, 'voice_speak')
        if (refused) return refused
        return speak({ ...args, cwd: cwdOf(exec), signal: exec?.signal }, synthDeps)
      }),
    }),

    tool({
      name: 'voice_clone',
      description: '克隆声音。action=list 看用户已有的「克隆声音」和它们的音色编号，用 voice_speak 传编号就能用；action=create 用本机的一个录音文件新建，要录音里说的原话（不知道就先用 voice_listen 转写），会弹框请用户本人确认同意，你不能替用户同意。录音最好 10–30 秒、安静、一个人说话。',
      parameters: {
        action: { type: 'string', enum: ['list', 'create'], description: '默认 list' },
        file: { type: 'string', description: 'create：录音文件，相对当前工作目录。wav 直接用，别的格式要 ffmpeg' },
        text: { type: 'string', description: 'create：录音里说的原话，一字不差' },
        name: { type: 'string', description: 'create：给这个声音起的名字' },
        gender: { type: 'string', enum: ['male', 'female', 'child', 'unknown'] },
      },
      render: renderClone,
      execute: guarded(async (args, exec) => {
        const list = () => ({ ok: true, profiles: listProfiles().map((p) => describeProfile(p, cloneCodes(p.id, env))), providers: cloneProviders(env).map((p) => p.id) })
        if (args.action !== 'create') return list()
        if (!cloneProviders(env).length) throw new SpeakError({ kind: 'engine', summary: '现在没有能克隆的来源', hint: '请安装并启用 Ming、MOSS Nano 或 VoxCPM2' })
        if (!args.file || !args.text || !args.name) throw new SpeakError({ kind: 'param', summary: 'create 要 file、text、name 三项', hint: '不知道录音说了什么，先用 voice_listen 转写' })
        const file = isAbsolute(args.file) ? args.file : resolve(cwdOf(exec) ?? process.cwd(), args.file)
        const wav = await loadAudioFile(file, env)
        // 同意只能由用户本人在审批框里给
        const res = await confirmSpend(ctx, exec, 'voice_clone', `用录音「${args.file}」新建「克隆声音」：${args.name}。\n${CONSENT_TEXT}\n只有你本人能确认这一条。`)
        if (!res.allowed) return { ok: false, kind: 'rejected', error: '用户没有同意，没有新建', hint: res.hint }
        const { profile, warnings } = await createProfile({ name: args.name, gender: args.gender, wav, text: args.text, consent: true }, env)
        return { ok: true, created: describeProfile(profile, cloneCodes(profile.id, env)), warnings }
      }),
    }),

    tool({
      name: 'voice_project',
      description: '配音工程，用来做带字幕的成片。action：create 建工程；show 看文稿；edit 按句修改；diff 看哪些句子要重配；build 合成并导出音频和字幕（只重配变了的句子）；list 列出工程；relisten 把成品转写回来和原稿比较，查漏读多读，要消耗转写额度，用户同意才用。先读 S01 或 S03 的手册。',
      parameters: {
        action: { type: 'string', enum: ['create', 'show', 'edit', 'diff', 'build', 'list', 'relisten'], required: true },
        name: { type: 'string', description: '工程名' },
        sentences: { type: 'array', items: { oneOf: [{ type: 'string' }, { type: 'object', properties: { text: { type: 'string', required: true }, role: { type: 'string' } }, additionalProperties: false }] }, description: 'create：断好的句子。按语义断句，推荐传这个。分角色时每句传 {text, role}' },
        text: { type: 'string', description: 'create：整段文稿，没传 sentences 时按标点切句' },
        vcn: { type: 'string', description: 'create、edit：工程默认音色' },
        speed: { type: 'integer', description: 'create、edit：整个工程的语速 0–100' },
        pitch: { type: 'integer', description: 'create、edit：整个工程的音调 0–100' },
        volume: { type: 'integer', description: 'create、edit：整个工程的音量 0–100' },
        gapMs: nullable('integer', 'create、edit：句间停顿毫秒数。不设就保留合成自带的停顿；设了会裁掉静音换成固定间隔，口播可以设 150 左右'),
        targetSeconds: { type: 'number', description: 'create、edit：目标时长，build 时检查' },
        cast: { type: 'object', additionalProperties: true, description: 'create、edit：角色表 {角色: 音色}，句子带 role 时用对应的音色，值传 null 去掉。分角色对白用' },
        glossary: { type: 'object', additionalProperties: true, description: 'create、edit：工程词表，确认过的读音，如 {"调用":"调[=diao4]用"}，自动用于所有句子；值传 null 删除' },
        edits: {
          type: 'array',
          description: 'edit：逐句修改。语速、音调、音量不能单独调一句，要改语气就改文字',
          items: {
            type: 'object',
            properties: {
              op: { type: 'string', enum: ['set', 'delete', 'insert'], description: '默认 set；insert 插到 id 这句后面，不传 id 插到开头' },
              id: { type: 'string', description: '句子编号，如 s3' },
              text: { type: 'string' },
              vcn: nullable('string', '这句换一个角色的音色，null 恢复默认。不要用来调语气'),
              role: nullable('string', '这句是哪个角色说的，音色按 cast 找；null 去掉'),
              gapAfterMs: nullable('integer', '这句之后的停顿毫秒数'),
            },
            additionalProperties: false,
          },
        },
        formats: { type: 'array', items: { type: 'string', enum: SUBTITLE_FORMATS }, description: 'build：字幕格式，默认 srt' },
        audioFormat: { type: 'string', enum: ['mp3', 'wav'], description: 'build：默认 mp3' },
        karaoke: { type: 'boolean', description: 'build：ASS 逐字变色的卡点字幕' },
        portrait: { type: 'boolean', description: 'build：ASS 按竖屏 1080×1920 排版' },
        maxWidth: { type: 'integer', description: 'build：每条字幕最多多少个汉字宽，默认 18' },
      },
      render: renderProject,
      execute: guarded(async (args, exec) => {
        const cwd = cwdOf(exec)
        const input = { ...args, cwd }
        switch (args.action) {
          case 'list': return listProjects(input, synthDeps)
          case 'create': return createProject(input, synthDeps)
          case 'show': return showProject(input, synthDeps)
          case 'edit': return editProject(input, synthDeps)
          case 'diff': return diffProject(input, synthDeps)
          case 'relisten': {
            const shown = await showProject(input, synthDeps)
            if (!shown.lastBuild?.files?.audio) throw new SpeakError({ kind: 'param', summary: '这个工程还没有导出过', hint: '先用 action=build 导出' })
            const heard = await listen({ file: shown.lastBuild.files.audio, outputDir: join(shown.dir, 'relisten') }, exec)
            if (!heard.ok || heard.status === 'running') return { ...heard, relisten: true }
            const parsed = heard.empty ? { segments: [] } : JSON.parse(await readFile(heard.files.json, 'utf8'))
            return { ok: true, relisten: true, status: 'done', checked: shown.sentences.length, differences: compareToScript(shown.sentences, parsed.segments), cached: heard.cached }
          }
          case 'build': {
            const plan = await planBuild(input, synthDeps)
            const { newChars, spentChars, scriptChars } = plan
            const refused = await needConfirm(newChars, exec, 'voice_project')
            if (refused) return refused
            // 单次不超阈值，但反复修改累计花了很多：停下来问一次，防止循环扣费
            const budget = Math.max(settingsCached().confirmChars, scriptChars * SPEND_MULTIPLE)
            if (newChars && newChars <= settingsCached().confirmChars && spentChars + newChars > budget) {
              const res = await confirmSpend(ctx, exec, 'voice_project', `这个工程已累计合成 ${spentChars} 字（文稿只有 ${scriptChars} 字），这次还要 ${newChars} 字。确认继续吗？`)
              if (!res.allowed) return { ok: false, kind: 'rejected', error: '工程累计花费过多，没有继续合成', hint: res.hint }
            }
            return buildProject({ ...input, signal: exec?.signal }, quotedBuild(synthDeps, plan))
          }
          default:
            throw new SpeakError({ kind: 'param', summary: `不认识的操作：${args.action}`, hint: 'action 只能是 create、show、edit、diff、build、list、relisten' })
        }
      }),
    }),

    tool({
      name: 'voice_book',
      description: '有声书：整本书分章、分角色配音。先读 S09 的手册。action：create 建书（text 整本书或 file 本机 txt），自动分章、拆出对白并猜说话人；show 看章节、角色统计、角色表，带 chapter 列出那一章的句子；cast 给角色配音色（cast {角色: 音色}、narrator 旁白音色、merge {旧角色: 新角色} 合并写法不同的同一角色）；assign 逐句改角色（chapter + roles {句子编号: 角色}）；build 按章导出，到时间就停，再调接着做；list 列出书。哪家声音都能用，包括「克隆声音」。',
      parameters: {
        action: { type: 'string', enum: ['create', 'show', 'cast', 'assign', 'build', 'list'], required: true },
        name: { type: 'string', description: '书名' },
        text: { type: 'string', description: 'create：整本书的文字' },
        file: { type: 'string', description: 'create：本机的 txt/md 文件，相对当前工作目录' },
        narrator: { type: 'string', description: 'create、cast：旁白音色' },
        cast: { type: 'object', additionalProperties: true, description: 'create、cast：角色表 {角色: 音色编号}，值传 null 去掉' },
        merge: { type: 'object', additionalProperties: true, description: 'cast：把角色并到另一个角色 {旧: 新}' },
        chapter: { type: 'string', description: 'show、assign：章节编号（c01）或标题' },
        onlyDialogue: { type: 'boolean', description: 'show：只列对白' },
        roles: { type: 'object', additionalProperties: true, description: 'assign：{句子编号: 角色}' },
        chapters: { type: 'array', items: { type: 'string' }, description: 'build：只导出这几章' },
        formats: { type: 'array', items: { type: 'string', enum: SUBTITLE_FORMATS }, description: 'build：字幕格式，默认 srt' },
      },
      render: renderBook,
      execute: guarded(async (args, exec) => {
        const cwd = cwdOf(exec)
        const input = { ...args, cwd }
        switch (args.action) {
          case 'list': return listBooks(input, synthDeps)
          case 'create': return createBook(input, synthDeps)
          case 'show': return showBook(input, synthDeps)
          case 'cast': return castBook(input, synthDeps)
          case 'assign': return assignBook(input, synthDeps)
          case 'build': {
            // 整本书花的字多：只要有收费的部分超过阈值就先问
            const plan = await planBook(input, synthDeps)
            const { newChars } = plan
            const refused = await needConfirm(newChars, exec, 'voice_book')
            if (refused) return refused
            return buildBook({ ...input, signal: exec?.signal }, quotedBuild(synthDeps, plan))
          }
          default:
            throw new SpeakError({ kind: 'param', summary: `不认识的操作：${args.action}`, hint: 'action 只能是 create、show、cast、assign、build、list' })
        }
      }),
    }),

    tool({
      name: 'voice_studio',
      description: [
        '声音舞台、配音工程和有声书的 AI 编辑。声音舞台的单轨调整、空间位置、走位或整场编排，先 stage_read 读轨道及规则，再 stage_edit 带原 revision、scope、ops 和可选 room，局部走位用 cue、局部音量用 range，定位、试听和撤销用 stage_control。不要用剧本的 propose。',
        '以下针对配音工程和有声书。用户在「声音工作台」页签里看剧本、选句子，在对话输入框里跟你说要怎么改，你用这个工具改。',
        '用户说「这个作品」「这几句」「选中的」「这里」而没给编号时，先 focus：返回用户此刻在工作台里打开的作品、章节和选中的句子（带原文）。其他动作没给 work 时，也默认用用户正在看的作品。',
        '流程：read 看摘要（角色、声音、章节）→ 需要时 lines 按条件找句子 → propose 交一份改动单。改动单交给用户试听、选方案、收下，收下之前什么都不改、不花钱。',
        '只有用户明确说「直接改、不用看」时才用 accept 自己收下；撤销用 undo；导出改过的部分用 export。',
        'ops 是一组操作，每个是 {op, ...}：',
        'voice {select, voice} 选中的句子单独用这个声音（voice: null 恢复跟角色）；',
        'replaceVoice {from, to} 把作品里用到 from 的地方（默认、角色表、单句）全换成 to——「把全部 xx 声音换成 ss」用它；',
        'cast {role, voice} 换一个角色的声音（role: "旁白" 是旁白/默认）；',
        'role {select, role} 改句子是谁说的；mergeRole {from, to} 把一个角色并到另一个；',
        'text {id, text} 改一句的字；delete {select}；insert {after, text, role}；speed {value: 0–100，50 正常}。',
        'Ming 音色可用 emotion {select, value} 调情绪，可选 ' + MING_EMOTIONS.join('、') + '，空字符串恢复自然语气。',
        '按字幕时间做的作品还有：slot {id, startMs, endMs} 改一句的时间；shift {select, ms} 把几句往后（正数）或往前挪；speedLine {select, ratio: 0.7–1.6} 单独调几句的快慢（null 交回自动）。读不完的句子导出时会自动加快（最多 1.3 倍），还超的 check 会列出来；能改写短的优先改写，意思不能变。',
        '素材轨（音乐、音效、录音，混在人声下面）：先 import_audio 把本机的音频文件导入作品（file，返回素材编号 m1…），再用操作放上去：clipAdd {material, kind: music|sfx|recording, track?, startMs, inMs?, outMs?, gainDb?, fadeInMs?, fadeOutMs?}；clipSet {clip, 同上的字段, track?}；clipDelete {clip}；trackSet {track, name?, gainDb?, muted?, duck?（人声时自动压低）, duckDb?}；trackDelete {track}；voiceGain {gainDb} 整体人声音量；pinAll 把普通作品的排法钉成时间（之后句子能在时间轴上拖、能用 slot/shift）。有声书的素材操作要带 chapter。时间都是毫秒，音量是 dB（-40 到 12）。句子在成品里的位置看 lines（startMs/endMs）。',
        'translate 翻译配音：把 file（本机的音频、视频）或 text 翻成 to（语种代码 zh/en/yue/ja/ko/fr/de/es/ru/pt/it/vi/th/id/ar/hi/tr，或语种名），用 voice（不给就挑一个说这种语言的免费声音）配音。声音是按原句时间排的，读不完的自动加快一点；会建一件作品并导出，用户在工作台里逐句听、改译文。花的时间是转写+翻译+合成，长视频要几分钟。',
        'create_timed 按字幕时间表新建作品：file 是本机的 .srt/.vtt，或 transcript 是一份转写作品的编号（说话人会变成角色，可以各配声音）；voice 默认声音，cast 角色表。建好后 export 导出，再 check。',
        'start_job 将作品放入后台制作，返回任务编号。之后 job 加作品编号 work 和任务编号 job 查看进度，control 选 pause/resume/cancel。长篇优先使用后台制作。',
        '按时间修改先用 lines 查与时间窗相交的整句，时间按章计，单位毫秒。例如 select={startMs:190000,endMs:210000,text:"12345678"}。有多处匹配请用户选择，说明实际重配的整句范围。用 propose 提交 {op:"replace",select:{ids:["s3"],startMs:190000,endMs:210000},from:"12345678",to:"12344321"}，默认锁定原句时长和后续位置。用户确认后再采用。',
        'select 是 {ids, chapters, roles, voices, text, startMs, endMs, all}，几项是「并且」；ids 用句子编号（工程 s3，有声书 c01/s3）；roles 里「旁白」指没有角色的句子；voices 写编号或名字。',
        '想让用户比较几种做法时给 variants: [{label, ops}]（最多 5 个），比如给一个角色试三个声音。',
        '用户在工作台发来的指令会带「作品编号」和「选中」的句子编号，按它们改，不要动没提到的。',
        'check 是体检（不花钱）：多音字的实际读音、读得太快太慢（漏读多读）、几乎没声音或音量差得多的句子、太长的句子、几个角色撞了同一个声音、没导出的改动，还有用户标的「这里不好」。导出后或用户让你处理标记时先 check。你听不到声音：标记没写理由的，从读音、时长、上下文判断，拿不准就给 2 个方案让用户听。',
      ].join(''),
      parameters: {
        action: { type: 'string', enum: ['stage_read', 'stage_edit', 'stage_control', 'start_job', 'job', 'translate', 'focus', 'list', 'read', 'lines', 'check', 'propose', 'accept', 'undo', 'export', 'create_timed', 'import_audio'], required: true },
        revision: { type: 'string', description: 'stage_edit 和 stage_control 必须原样带回 stage_read 的舞台版本' },
        transport: { type: 'object', additionalProperties: true, description: 'stage_control 的 {type,start?,end?,solo?}，按 stage_read 规则。stage_edit 可附加定位或试听' },
        scope: { type: 'string', enum: ['selected', 'all'], description: 'stage_edit 单独改选中音轨用 selected，整场编排用 all' },
        room: { type: 'string', enum: ['dry', 'room', 'porch', 'hall'], description: 'stage_edit 全场混响' },
        work: { type: 'string', description: '作品编号（list 里的 id）。不给就用用户正在工作台里看的作品' },
        job: { type: 'string', description: '任务编号' },
        control: { type: 'string', enum: ['pause', 'resume', 'cancel'] },
        select: { type: 'object', additionalProperties: true, description: 'lines 挑句子的条件 {ids, chapters, roles, voices, text, startMs, endMs, all}' },
        limit: { type: 'integer', description: 'lines：最多列几句，默认 100' },
        title: { type: 'string', description: 'propose：一句话说这份改动单做什么，比如「阿明换成低一点的男声」' },
        note: { type: 'string', description: 'propose：给用户的简短说明（可选）' },
        ops: { type: 'array', items: { type: 'object', additionalProperties: true }, description: 'stage_edit 交一批音轨变化，按 stage_read 给出的格式。propose 交剧本操作。' },
        variants: { type: 'array', items: { type: 'object', additionalProperties: true }, description: 'propose：几个方案 [{label, ops}]，让用户试听后挑一个' },
        proposal: { type: 'string', description: 'accept：改动单编号' },
        variant: { type: 'integer', description: 'accept：第几个方案，从 0 开始' },
        file: { type: 'string', description: 'create_timed：字幕文件 .srt/.vtt（本机路径，相对当前工作目录）' },
        transcript: { type: 'string', description: 'create_timed：转写作品的编号（用它的时间和说话人）' },
        name: { type: 'string', description: 'create_timed：作品名' },
        voice: { type: 'string', description: 'create_timed：默认声音' },
        cast: { type: 'object', additionalProperties: true, description: 'create_timed：角色表 {角色或说话人: 声音}' },
        chapter: { type: 'string', description: 'import_audio：有声书导入到哪一章' },
        text: { type: 'string', description: 'translate：要翻译配音的文字' },
        to: { type: 'string', description: 'translate：翻成哪种语言（代码或语种名）' },
        from: { type: 'string', description: 'translate：原来是什么语言，默认 auto' },
        asrEngine: { type: 'string', enum: ['auto', 'local', 'xfyun'], description: 'translate：听原声用哪种转写，默认 auto' },
      },
      render: renderStudio,
      execute: async (args, exec) => {
        // 记下 AI 在干什么：输入框上方的状态条轮询它，用户切到哪个页签都看得到
        const sessionId = exec?.agent?.session?.id ?? exec?.agent?.sessionId
        if (['stage_read', 'stage_edit', 'stage_control'].includes(args?.action) || (args?.action === 'focus' && stageOf(sessionId))) {
          return runStage(args, sessionId)
        }
        const focused = focusOf(sessionId)
        const workId = args?.work || focused?.work || ''
        const title = (workId && getWork(workId)?.title) || ''
        const before = sessionId ? activityOf(sessionId) : null
        if (sessionId) setActivity(sessionId, { state: 'working', action: args?.action, work: workId || null, title, text: workingText(args?.action, title) })
        const result = await studioRun({ ...args, work: workId || undefined }, exec)
        if (sessionId) {
          const at = { work: result.summary?.id ?? workId ?? null, title: result.summary?.title ?? title, action: args?.action }
          if (!result.ok) setActivity(sessionId, { ...at, state: 'error', text: result.error ?? '出错了' })
          else if (result.proposal) setActivity(sessionId, { ...at, state: 'proposed', proposal: result.proposal.id, text: `交了一张改动单「${result.proposal.title}」`, variants: result.proposal.variants?.length ?? 1 })
          else if (result.accepted) setActivity(sessionId, { ...at, state: 'done', text: `改好了：${result.history?.label ?? ''}` })
          else if (result.undone) setActivity(sessionId, { ...at, state: 'done', text: `撤销了：${result.undone.map((x) => x.label).join('、')}` })
          else if (args?.action === 'export') setActivity(sessionId, { ...at, state: 'done', text: result.exported === false ? '没有要导出的' : '导出好了' })
          else if (args?.action === 'create_timed' && result.summary) setActivity(sessionId, { ...at, state: 'done', text: `新建了《${result.summary.title}》` })
          else if (args?.action === 'check' && result.check) setActivity(sessionId, { ...at, state: 'done', text: result.check.issues.length ? `体检发现 ${result.check.issues.length} 个问题` : '体检没发现问题' })
          else if (args?.action === 'import_audio' && result.imported) setActivity(sessionId, { ...at, state: 'done', text: `导入了素材「${result.imported.material.name}」` })
          // 只是看了看：放回之前那条（比如「交了改动单」继续显示）
          else restoreActivity(sessionId, before?.state === 'working' ? null : before)
        }
        return result
      },
    }),

    tool({
      name: 'voice_scene',
      description: '产品的 24 个固定场景。action=list 看清单；action=get 传 id 读手册，进入场景前先读；action=run 传 id 运行代码类场景（S08 朗读、S13 批量语音包、S14 音频转文字、S15 视频转字幕、S21 查音色、S22 多音色试音）。',
      parameters: {
        action: { type: 'string', enum: ['list', 'get', 'run'], required: true },
        id: { type: 'string', description: '场景编号，如 S13' },
        status: { type: 'string', enum: ['available', 'planned'], description: 'list 用：只看可用或计划中的' },
        text: { type: 'string', description: 'S08、S22：要合成的文字' },
        vcn: { type: 'string', description: 'S08、S13：音色' },
        voices: { type: 'array', items: { type: 'string' }, description: 'S22：要比较的音色，最多 5 个' },
        file: { type: 'string', description: 'S13：清单文件路径；S14、S15：音频或视频' },
        outputDir: { type: 'string', description: 'S13：输出目录' },
        output: { type: 'string', description: 'S08：输出路径' },
        format: { type: 'string', enum: ['mp3', 'wav'] },
        query: { type: 'string', description: 'S21：搜索词' },
        gender: { type: 'string', enum: ['male', 'female', 'child', 'unknown'] },
        lang: { type: 'string' },
      },
      render: renderScene,
      execute: guarded(async (args, exec) => {
        if (args.action === 'list') return { ok: true, scenes: listScenes({ status: args.status }) }
        if (args.action === 'get') {
          const scene = await getScene(args.id)
          if (!scene) throw new SpeakError({ kind: 'param', summary: `没有这个场景：${args.id}`, hint: '用 action=list 查看清单' })
          return { ok: true, scene }
        }
        const { action: _action, id, ...rest } = args
        const cwd = cwdOf(exec)
        const sceneId = String(id ?? '').toUpperCase()
        let chars = 0
        if (sceneId === 'S08') chars = xfyunChars(rest.text ?? '')
        if (sceneId === 'S13') chars = (await planBatch({ file: rest.file, cwd, env })).chars
        const refused = await needConfirm(chars, exec, 'voice_scene')
        if (refused) return refused
        if (sceneId === 'S14' || sceneId === 'S15') return listen(rest, exec)
        return runScene(sceneId, { ...rest, cwd, signal: exec?.signal }, synthDeps)
      }),
    }),
  ]
}

export async function registerTools(ctx, deps = {}) {
  const defs = await buildToolDefinitions(ctx, deps)
  return defs.map((def) => ctx.tools.register(def))
}
