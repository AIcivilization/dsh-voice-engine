// 日常创作只有一个主操作。文字、导入文件和当前选择都留在会话内。
import { L, S, api, h, pname, useEffect, useRef, useState, React } from '../core.js'
import { purposes } from '../settings/models.js'
import { Delivery } from '../settings/design.js'
import { useDraftCost } from '../billing.js'
import { confirmUsage } from '../confirm.js'
import { play, player, stopPlayer, usePlayer } from '../player.js'
import { ASK_NOTE, uploadFile, useAskAI } from './common.js'
import { countChars, creationRequest, draftPurpose, firstLine, inferFormat, mediaFile, textFile, currentVoice, startProduction } from './composition.js'
import { docxText } from './docx.js'
import { NewTranscript } from './listen.js'
import { VoicePicker, useVoices } from './voice-picker.js'
import { button, icon, orb, tile } from './ui.js'

const sample = () => L('天还没亮，巷口的面馆就开门了。\n一碗热汤，几片葱花。\n这座城市的早晨，就从这一口开始。', 'Before dawn, the noodle shop on the corner opens its doors.\nA bowl of hot broth, a few chopped scallions.\nThe city wakes up with the first bite.')
const duration = (ms) => {
  const minutes = Math.ceil(ms / 60000)
  if (minutes > 90) return L(`${(ms / 3600000).toFixed(1)} 小时`, `${(ms / 3600000).toFixed(1)} h`)
  if (ms >= 60000) return L(`${minutes} 分钟`, `${minutes} min`)
  return L(`${Math.ceil(ms / 1000)} 秒`, `${Math.ceil(ms / 1000)} s`)
}

function Estimate({ voice, chars, paid, limited, hasCost }) {
  const [estimate, setEstimate] = useState(null)
  useEffect(() => {
    let active = true
    setEstimate(null)
    const timer = setTimeout(() => api('studioEstimate', { voice, chars }).then((r) => {
      if (active) setEstimate(r)
    }).catch(() => {}), 350)
    return () => { active = false; clearTimeout(timer) }
  }, [voice, chars])
  const time = estimate?.etaMs ? duration(estimate.etaMs) : L('正在估算', 'estimating')
  const audio = duration(estimate?.durationMs || chars * 240)
  const cost = hasCost ? '' : paid ? L(`约 ${chars} 字付费额度`, `about ${chars} paid characters`) : limited ? L('限时免费', 'Limited free use') : L('免费', 'free')
  return h('div', { className: 've-dim', style: { padding: '6px 0' } }, L(`制作耗时 ${time} · 成品约 ${audio}`, `Production ${time} · Audio about ${audio}`), cost ? ' · ' + cost : '')
}

const formats = () => [
  ['project', L('普通配音', 'Dubbing')],
  ['book', L('分章有声书', 'Audiobook')],
  ['timed', L('按字幕时间配音', 'Subtitle timing')],
]

function Writer({ session, state, go, onOpen, chars, format }) {
  usePlayer()
  const { content, name, busy } = state
  const update = session.update
  const input = useRef(null)
  const active = useRef(false)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  const [drag, setDrag] = useState(false)
  const [picking, setPicking] = useState(false)
  const { data, error } = useVoices()
  const auto = draftPurpose(format, content)
  const purpose = state.purpose || auto
  const { provider, voice, ready, network, paid, limited } = currentVoice(data, state.voice, purpose)
  const guide = data?.guide
  const recommended = guide?.models.find(m => m.id === guide.ranks[purpose]?.[0])
  const models = task => {
    update({ modelChoice: { purpose: task } })
    go('sources')
  }
  const billing = useDraftCost({ provider, voice, content, format })
  const preview = firstLine(content, format)
  const engine = voice?.code.split(':')[0]
  const controlled = ['ming', 'kokoro-onnx'].includes(engine)
  const delivery = controlled && state.delivery?.engine === engine ? state.delivery.options : {}
  const trialKey = `preview:${voice?.code}:${preview}:${JSON.stringify(delivery)}`
  const playing = player.key === trialKey
  const reset = { error: '', notice: '', unfinished: null }
  const edit = (patch) => {
    if (player.key.startsWith('preview:')) stopPlayer()
    update({ ...reset, ...patch })
  }
  const take = async (f) => {
    if (!f || session.read().busy) return
    const text = textFile.test(f.name)
    if (/\.doc$/i.test(f.name)) return update({ error: L('请把旧版 Word 文件另存为 .docx 后导入。', 'Save the old Word file as .docx before importing.') })
    if (!text && !mediaFile.test(f.name)) return update({ error: L('请选择文字、字幕、音频或视频文件。', 'Choose text, subtitles, audio or video.') })
    if (text && content.trim() && !window.confirm(L('用文件内容替换当前文稿？', 'Replace your current draft with this file?'))) return
    update({ busy: 'upload', error: '', notice: '' })
    try {
      if (text) {
        // 文字只在本地读取。不要把编辑前的旧路径交给 AI、字幕工程或有声书。
        const word = /\.docx$/i.test(f.name)
        const value = word ? await docxText(f).catch(() => {
          throw new Error(L('无法读取 Word 正文。请使用未加密的 .docx，或另存为 TXT。', 'Could not read Word text. Use an unencrypted .docx or export to TXT.'))
        }) : await f.text()
        if (!value.trim()) throw new Error(L('文件里没有文字。', 'The file is empty.'))
        edit({ content: value, name: f.name, format: '' })
      } else {
        const file = await uploadFile(f)
        update({ file, mode: 'listen' })
      }
    } catch (e) {
      update({ error: e.message })
    } finally {
      update({ busy: '' })
    }
  }
  const listen = async () => {
    if (playing) return stopPlayer()
    if (!ready || !preview || busy) return
    const trial = ['xfyun', 'moss-pro'].includes(provider.id) ? [...preview].length : countChars(preview)
    if (paid && !confirmUsage(`${pname(provider)} · ${voice.name}`, trial, true, billing.conversion?.(trial))) return
    update({ error: '', notice: '' })
    try {
      await play(trialKey, { code: voice.code, text: preview, ...delivery })
      if (active.current) billing.afterPreview?.()
    } catch (e) {
      if (active.current && preview === firstLine(session.read().content, format)) update({ error: e.message })
    }
  }
  const generate = async () => {
    if (!ready || !chars || session.read().busy) return
    // 预估尚未返回或无法解析时只建草稿，由服务端核定实际用量后再确认。
    const amount = ['xfyun', 'moss-pro'].includes(provider.id) ? billing.billable ?? 0 : chars
    const confirm = value => confirmUsage(pname(provider) + ' · ' + voice.name, value, false, billing.conversion?.(value))
    if (paid && amount > 0 && !confirm(amount)) return
    stopPlayer()
    setPicking(false)
    update({ ...reset, busy: 'create' })
    let work
    try {
      const [action, body] = creationRequest({ content, name, format }, voice.code)
      work = (await api(action, { ...body, ...delivery, draftOnly: true }, 600000)).work
      if (!work?.id) throw new Error(L('未能找到刚创建的作品，请检查作品列表。', 'Check the works list for the new draft.'))
      // 创建和提交分开。后者出错也要让用户能回到同一件作品，避免重复提交。
      const result = await startProduction(work.id, paid && amount > 0, amount,
        (request) => api('studioJobStart', request, 180000),
        (value) => active.current && confirm(value))
      if (result.needConfirm) {
        const amount = result.paidChars ?? result.chars
        return update({ unfinished: work, notice: L(`已保存文稿。还需确认 ${amount} 字付费额度。请打开作品继续。`, `Draft saved. Open the work to confirm ${amount} paid characters.`) })
      }
      if (!result.job?.id) throw new Error(L('未收到任务编号，请打开作品确认进度。', 'No task ID received. Open the work to check progress.'))
      if (active.current && session.read().nav === 'create' && session.read().mode === 'text') onOpen(work)
    } catch (e) {
      update({ error: e.message, unfinished: work ?? null })
    } finally {
      update({ busy: '', version: session.read().version + 1 })
    }
  }
  const voiceName = voice?.name || (data || error ? L('选择声音', 'Choose voice') : L('读取声音…', 'Loading…'))
  const voiceLabel = voice ? [network ? L('联网', 'Online') : L('本机', 'Local'), paid ? L('收费', 'paid') : limited ? L('限时免费', 'Limited free use') : L('免费', 'free')].join(' · ') : ''
  const long = format === 'book' || chars >= 10000
  const prompt = format === 'timed' ? L('粘贴 SRT 或 VTT 字幕…', 'Paste SRT or VTT subtitles…') : L('粘贴文稿，或拖入 Word、文本、字幕、音频或视频…', 'Paste a script or drop Word, text, subtitles, audio or video…')
  return h('div', { className: 've-card' + (drag ? ' ve-drag' : ''),
    onDragOver: (e) => { e.preventDefault(); setDrag(true) },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false) },
    onDrop: (e) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files?.[0]) } },
    h('div', { className: 've-write' },
      h('textarea', {
        'data-home-content': '', 'aria-label': L('配音文稿', 'Script'), rows: chars > 300 ? 7 : 3, placeholder: prompt,
        value: content, readOnly: Boolean(busy), onChange: (e) => edit({ content: e.target.value, ...(!e.target.value ? { name: '', format: '' } : {}) }),
      }),
      h('div', { className: 've-row ve-tight' },
        button(() => input.current?.click(), [icon('attach'), busy === 'upload' ? L('读取中…', 'Reading…') : L('导入文件', 'Import file')], 've-lite', { disabled: Boolean(busy) }),
        h('input', { ref: input, hidden: true, type: 'file', accept: '.txt,.md,.docx,.srt,.vtt,audio/*,video/*', onChange: (e) => { take(e.target.files?.[0]); e.target.value = '' } }),
        name ? h('span', { className: 've-dim ve-clip ve-grow', title: name }, name) : null,
        h('div', { className: 've-row ve-edge ve-tight' },
          h('span', { className: 've-dim' }, L(`${chars} 字`, `${chars} chars`), chars && !long && format !== 'timed' ? L(` · 约 ${duration(chars * 240)}`, ` · about ${duration(chars * 240)}`) : ''),
          button(() => edit({ name: '', content: content ? '' : sample(), format: '' }), content ? L('清空', 'Clear') : L('试用示例', 'Try sample'), 've-lite', { disabled: Boolean(busy) }))),
      long && voice && chars ? h(Estimate, { voice: voice.code, chars, paid, limited, hasCost: !!billing.display }) : null,
      billing.display),
    guide?.models.length ? h('div', { className: 've-row ve-make', 'data-draft-guide': purpose, style: { flexWrap: 'wrap' } },
      h('label', { className: 've-dim' }, L('用途　', 'Use  '),
        h('select', { style: { ...S.input, width: 'auto' }, value: state.purpose || '', disabled: !!busy,
          onChange: e => edit({ purpose: e.target.value }) },
        h('option', { value: '' }, L('自动 · ', 'Auto · ') + purposes()[auto]),
        ['read', 'video', 'book', 'dialogue'].map(id => h('option', { key: id, value: id }, purposes()[id])))),
      recommended ? h('span', { className: 've-dim' }, L('本机推荐 ', 'Recommended · '), recommended.name,
        !recommended.ready ? L(' · 未安装', ' · Not installed') : !recommended.on ? L(' · 未启用', ' · Off') : '') : null,
      button(() => models(purpose), L('选择本机模型', 'Choose local model'), 've-lite ve-edge', { disabled: !!busy })) : null,
    h('div', { className: 've-row ve-make', 'data-home-direct': '' },
      h('div', { className: 've-row ve-tight' },
        button(() => setPicking(!picking), [orb(), h('span', null, h('strong', null, voiceName),
          voice ? h('span', { className: 've-dim ve-xs' }, '　', pname(provider)) : null), icon('down')], 've-voice',
        { disabled: Boolean(busy), 'aria-expanded': picking, title: L('更换本次配音的声音', 'Change voice for this script') }),
        button(listen, [icon(playing ? 'stop' : 'play'), playing ? L('停止', 'Stop') : L('试听首句', 'Preview')], 've-outline',
          { 'data-home-preview': '', title: preview, disabled: !ready || !preview || Boolean(busy) })),
      h('div', { className: 've-row ve-edge' },
        h('span', { className: 've-dim' }, voiceLabel),
        button(generate, busy === 'create' ? L('正在创建…', 'Creating…') : format === 'book' ? L('生成有声书', 'Create audiobook') : format === 'timed' ? L('按字幕配音', 'Dub subtitles') : L('生成配音', 'Generate'),
          've-primary', { 'data-home-create': format, disabled: !ready || !chars || Boolean(busy) || Boolean(state.unfinished) }))),
    controlled ? h('div', { className: 've-row', style: { flexWrap: 'wrap' } },
      h(Delivery, { emotion: '', speed: 1, ...delivery, stepped: engine === 'ming', disabled: Boolean(busy),
        onChange: patch => edit({ delivery: { engine, options: { ...delivery, ...patch } } }) }),
      engine === 'ming' ? button(() => go('design'), L('声音设计', 'Voice design'), 've-lite ve-edge', { disabled: Boolean(busy) }) : null) : null,
    picking ? h('div', { className: 've-make' },
      h(VoicePicker, { compact: true, hidePreview: true, value: voice?.code || state.voice, onChange: (code) => edit({ voice: code }) }),
      h('div', { className: 've-row ve-gap' },
        button(() => edit({ voice: '' }), L('跟随默认', 'Follow default'), 've-lite', { disabled: !state.voice }),
        button(() => go('voices'), L('管理默认声音', 'Manage default voice'), 've-lite'),
        guide?.canDesign ? button(() => go('design'), L('声音设计', 'Voice design'), 've-lite') : null,
        guide?.canClone ? button(() => go('clone'), L('克隆声音', 'Clone voice'), 've-lite') : null,
        button(() => setPicking(false), L('完成', 'Done'), 've-outline ve-edge'))) : null,
    (data && !ready) || error ? h('div', { className: 've-row ve-make' },
      h('span', { className: 've-dim ve-grow' }, error || provider?.reason || L('当前声音不可用，请换声音或检查服务。', 'This voice is unavailable. Choose another or check your services.')),
      button(() => go('sources'), L('设置声音来源', 'Set up voices'), 've-outline')) : null)
}

export function HomePage(props) {
  const { state, session, go, onOpen } = props
  const { mode, busy, error, notice, content, name, file } = state
  const update = session.update
  const ask = useRef(null)
  ask.current = useAskAI(props)
  const active = useRef(false)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  const attach = async () => {
    const text = content.trim()
    update({ busy: 'ai', error: '', notice: '' })
    try {
      const parts = [L('请用声音引擎处理这份素材。先给出方案，等我确认后再制作。', 'Use the voice engine for this material. Propose a plan and wait for my approval.')]
      if (mode === 'listen') parts.push(L(`文件：${file}`, `File: ${file}`))
      else if (text.length > 3000) {
        const path = await uploadFile(new File([text], /\.(srt|vtt)$/i.test(name) ? name : format === 'timed' ? 'script.srt' : 'script.txt', { type: 'text/plain' }))
        parts.push(L(`文稿：${path}`, `Script: ${path}`))
      } else parts.push(text)
      if (!active.current) return
      const result = await ask.current(parts.join('\n'))
      update({ notice: ASK_NOTE[result]() })
    } catch (e) {
      update({ error: e.message })
    } finally {
      update({ busy: '' })
    }
  }
  const modes = [['text', L('文字配音', 'Dubbing')], ['listen', L('文件转写', 'Transcribe')], ['record', L('实时录音', 'Record')]]
  const chars = React.useMemo(() => countChars(content), [content])
  const format = React.useMemo(() => state.format || inferFormat(content, name, chars), [state.format, content, name, chars])
  const pending = mode === 'text' && state.unfinished
  return h('div', { 'data-studio-home': '' },
    h('div', { className: 've-row ve-modes', role: 'group', 'aria-label': L('创作方式', 'Create with') },
      modes.map(([id, label]) => button(() => go(id), label, '', { key: id, 'data-mode': id, 'aria-pressed': mode === id, disabled: Boolean(busy) }))),
    mode === 'record' ? null
      : mode === 'listen' ? h(NewTranscript, { file, onFileChange: (path) => update({ file: path, error: '', notice: '' }), onDone: (id) => { if (active.current && session.read().mode === 'listen') onOpen({ id, kind: 'transcript' }) } })
        : h(Writer, { ...props, chars, format }),
    error || notice || pending ? h('div', { role: error ? 'alert' : 'status', className: 've-note' + (error ? ' ve-warn' : '') },
      error || notice || L('文稿已保存。', 'Draft saved.'), pending ? button(() => onOpen(pending), L('打开作品', 'Open work'), 've-outline') : null) : null,
    mode !== 'record' ? h('div', { className: 've-row ve-tight', style: { marginTop: 6 } },
      mode === 'text' ? h('select', {
        'aria-label': L('配音方式', 'Production format'), value: format, disabled: Boolean(busy),
        onChange: (e) => update({ format: e.target.value, unfinished: null, error: '', notice: '' }),
        style: { ...S.input, fontSize: 12.5, width: 'auto', border: 0, padding: '0 4px', cursor: 'pointer' },
      }, formats().map(([id, label]) => h('option', { key: id, value: id }, label))) : null,
      button(() => go('translate'), L('翻译配音', 'Translate'), 've-lite', { disabled: Boolean(busy) }),
      (mode === 'text' ? content.trim() : file) ? button(attach, [icon('spark'), L('添加到对话', 'Add to chat')], 've-lite ve-edge', { 'data-home-ask': '', disabled: Boolean(busy) }) : null) : null,
    mode === 'text' ? h('div', { className: 've-gap' },
      h('strong', null, L('常用模板', 'Templates')),
      button(() => go('solo'), [
        tile('mic'), h('span', { className: 've-grow' },
          h('strong', null, L('单人配音', 'Solo dubbing')),
          h('span', { className: 've-dim' }, L('AI 配音导演 · 克隆声音，按时间轴逐句编排语气、节奏与重音', 'AI Voice Director · Clone your voice and direct timing, tone and emphasis'))),
        state.solo?.step > 1 ? h('span', { className: 've-dim' }, L('继续', 'Continue')) : null, icon('arrow'),
      ], 've-item', { 'data-template': 'solo', disabled: !!busy })) : null)
}
