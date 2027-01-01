// 单人配音模板。克隆与作品沿用工作台现有的授权、播放器和后台任务。
import { fishBytes, fishCost, fishScript } from '../../../lib/director.js'
import { confirmUsage } from '../confirm.js'
import { instructionFor, manualSettings, SOLO_PACES, SOLO_PRESETS, SOLO_STRENGTHS, soloDirection, suggestionKey, supportsNotes } from '../../../lib/solo-controls.js'
import { L, S, api, h, useEffect, useRef } from '../core.js'
import { play, stopPlayer, usePlayer } from '../player.js'
import { MyVoicesCard } from '../settings/clone.js'
import { EmotionPicker } from '../settings/design.js'
import { DirectorInput, Strength } from './delivery.js'
import { creationRequest } from './composition.js'
import { analyzeDraft, newSolo, replaceScript } from './solo-draft.js'
import { button, icon } from './ui.js'

const templates = () => [
  ['story', L('故事旁白', 'Story'), L(
    '00:00 - 00:04 还记得小时候放过的那只风筝吗？\n00:04 - 00:08 你看，它又飞起来了！\n00:08 - 00:12 那一瞬间，我好像又回到了童年。',
    '00:00 - 00:04 Remember the kite we flew as kids?\n00:04 - 00:08 Look, it’s flying again!\n00:08 - 00:12 For a moment, I felt like a kid again.')],
  ['explain', L('教程解说', 'Tutorial'), L(
    '00:00 - 00:03 拍夜景，画面太暗怎么办？\n00:03 - 00:07 先点一下屏幕，选中想拍的那张脸。\n00:07 - 00:11 再把旁边的小太阳轻轻往上拉。\n00:11 - 00:14 看，眼睛里的光出来了。',
    '00:00 - 00:03 Too dark for a portrait?\n00:03 - 00:07 First, tap the face on your screen.\n00:07 - 00:11 Now slide the little sun icon up.\n00:11 - 00:14 See that light in their eyes?')],
  ['promo', L('产品口播', 'Product pitch'), L(
    '00:00 - 00:03 出门骑车，钥匙放哪儿？\n00:03 - 00:07 看这里，腰包背面藏了一个小口袋。\n00:07 - 00:10 扣好钥匙，拉上拉链。\n00:10 - 00:12 走，出发！',
    '00:00 - 00:03 Going for a ride? Where do your keys go?\n00:03 - 00:07 This belt bag has a pocket hidden in the back.\n00:07 - 00:10 Clip your keys in and zip it up.\n00:10 - 00:12 Let’s ride!')],
]
const steps = () => [L('克隆声音', 'Clone'), L('输入台词', 'Script'), L('AI 配音导演', 'AI Director'), L('生成配音', 'Generate')]
const pageSize = 10
const clock = ms => {
  const pad = n => String(n).padStart(2, '0')
  return [ms >= 3600000 ? pad(Math.floor(ms / 3600000)) : '', pad(Math.floor(ms / 60000) % 60), pad(Math.floor(ms / 1000) % 60)]
    .filter(Boolean).join(':') + (ms % 1000 ? '.' + String(ms % 1000).padStart(3, '0').replace(/0+$/, '') : '')
}
const summary = lines => L(`${lines.length} 句`, `${lines.length} lines`) + ' · ' + clock(Math.max(...lines.map(l => l.endMs)))
const presetName = p => L(p.zh, p.en)
const pageStyle = { padding: 'var(--ve-pad)' }
const fishEstimate = scripts => {
  const bytes = scripts.reduce((total, script) => total + fishBytes(script), 0)
  const usd = fishCost(bytes).toFixed(4)
  return L('约 ' + bytes + ' 字节 · $' + usd, 'About ' + bytes + ' bytes · $' + usd)
}
const directed = (voice, line, setting) => fishScript(line.text, instructionFor(voice, setting.delivery, line.text))
const dim = text => h('div', { className: 've-dim' }, text)

async function analyze(draft, token, session, edit) {
  const updated = await analyzeDraft(draft, body => api('studioSoloAnalyze', body, 165000), count => {
    if (session.read().solo?.token !== token) return false
    edit({ count })
    return true
  })
  if (updated && session.read().solo?.token === token) edit({ suggestions: updated })
}

function Script({ draft, edit, run, next, session }) {
  const notes = supportsNotes(draft.voice)
  const input = useRef(null)
  const { text, file, busy } = draft
  const take = f => {
    if (!f || busy) return
    if (!/\.(txt|srt|vtt)$/i.test(f.name)) return edit({ error: L('请选择 TXT、SRT 或 VTT。', 'Choose TXT, SRT or VTT.') })
    if (text.trim() && !window.confirm(L('替换模板里的配音稿和逐句设置？', 'Replace this script and its line settings?'))) return
    run('file', async () => edit(replaceScript(await f.text(), f.name)))
  }
  const prepare = auto => run('parse', async token => {
    const { lines, revision, model } = await api('studioSoloScript', { text })
    const title = draft.title || (file.replace(/\.[^.]+$/, '') || lines[0].text.split(/[。！？!?]/)[0]).slice(0, 23)
    const startAI = auto && !draft.suggestions[suggestionKey(draft)]
    next({ lines, revision, model, ...(startAI ? { busy: 'ai' } : {}), title: title.replace(/[\\/]/g, '-') || L('单人配音', 'Solo') })
    if (startAI) await analyze({ ...draft, lines, model }, token, session, edit)
  })
  return h('div', { onDragOver: e => e.preventDefault(), onDrop: e => { e.preventDefault(); take(e.dataTransfer.files?.[0]) } },
    h('div', { className: 've-row' },
      h('strong', null, L('输入带起止时间的台词', 'Enter lines with start and end times')),
      button(() => input.current?.click(), [icon('attach'), L('导入配音稿', 'Import script')], 've-outline ve-edge', { disabled: !!busy }),
      h('input', { ref: input, type: 'file', hidden: true, accept: '.srt,.vtt,.txt', onChange: e => { take(e.target.files?.[0]); e.target.value = '' } })),
    dim(L('可粘贴或拖入 SRT、VTT，也可按示例每行写一句。每条字幕单独调语气。', 'Paste or drop SRT or VTT, or use one timed line per row. Each cue gets its own delivery.')),
    h('textarea', { value: text, rows: 9, readOnly: !!busy, placeholder: templates()[0][2], 'aria-label': L('配音稿', 'Timed script'),
      style: { ...S.input, height: 'auto', padding: 12, fontSize: 15, lineHeight: 1.8, margin: '14px 0 10px', resize: 'vertical' },
      onChange: e => edit(replaceScript(e.target.value, e.target.value ? file : '')) }),
    notes ? dim(L('继续后由 DSH 默认模型根据台词和时长逐句写情绪注释，可能消耗模型额度。可跳过并手动填写。', 'Continue to send lines and timing to your default DSH model for delivery notes. Model charges may apply. You can skip this and edit manually.')) : null,
    h('div', { className: 've-row ve-gap' },
      !text.trim() ? h('div', { className: 've-row ve-tight' }, dim(L('从示例起稿', 'Start with')),
        templates().map(([preset, label, sample]) => button(() => edit({ ...replaceScript(sample), preset }), label, 've-outline', { key: preset, disabled: !!busy })))
        : h('span', { className: 've-clip ve-dim ve-grow' }, file || L('时间码不会被朗读', 'Time codes are silent')),
      notes && text.trim() && !draft.suggestions[suggestionKey(draft)] ? button(() => prepare(false), L('跳过 AI', 'Skip AI'), 've-lite', { disabled: !!busy }) : null,
      button(() => prepare(notes), [notes && !draft.suggestions[suggestionKey(draft)] ? L('AI 配音导演', 'AI Voice Director') : L('核对台词与演绎', 'Review direction'), icon('arrow')], 've-primary ve-edge', { disabled: !!busy || !text.trim() })))
}

function Director({ draft, edit, run, next, cancel, session }) {
  const player = usePlayer()
  const { lines, voice, preset, page, suggestions, strength, showNotes } = draft
  const busy = !!draft.busy
  const ming = voice.startsWith('ming:')
  const fish = voice.startsWith('fish:')
  const notes = supportsNotes(voice)
  const edits = manualSettings(draft)
  const key = suggestionKey(draft)
  const analyzed = suggestions[key]
  const intensity = SOLO_STRENGTHS.find(s => s.id === strength)
  const start = page * pageSize
  const analyzeNow = (scene = preset) => run('ai', token => analyze({ ...draft, preset: scene }, token, session, edit))
  const choosePreset = id => {
    if (id === preset) return
    edit({ preset: id })
    if (notes && analyzed && !suggestions[suggestionKey({ ...draft, preset: id })]) analyzeNow(id)
  }
  const row = line => {
    const { id } = line
    const setting = soloDirection(draft, id)
    const change = patch => {
      const copy = { ...edits }
      if (patch) copy[id] = { ...(notes ? edits[id] : setting), ...patch }
      else delete copy[id]
      edit(notes ? { annotations: copy } : { edits: copy })
    }
    const revise = async feedback => {
      let applied = false
      await run('revise', async token => {
        const result = await api('studioSoloAnalyze', {
          notes: true, preset, model: draft.model, lines: [line], feedback, previous: setting.delivery,
          before: lines.slice(Math.max(0, id - 3), id - 1).map(l => l.text.slice(-300)),
          after: lines.slice(id, id + 2).map(l => l.text.slice(0, 300)),
        }, 165000)
        if (session.read().solo?.token !== token) return
        const revised = result.directions[0]
        change({ note: revised.note, cues: revised.cues ?? [] })
        applied = true
      })
      return applied
    }
    const hasChange = setting.delivery?.note.trim() || setting.delivery?.cues?.length || setting.pace !== 1
    const trial = mode => {
      const original = mode === 'original'
      const compare = mode === 'compare'
      const direction = original ? { id, pace: 1, emotion: '', ...(notes ? { delivery: { note: '', strength } } : {}) } : setting
      const playKey = JSON.stringify(['solo', draft.revision, voice, mode, direction])
      const playing = player.key === playKey
      const label = compare ? L('对比试听', 'Compare') : original ? L('原声', 'Original') : L('导演版', 'Directed')
      const listen = () => {
        if (fish && !playing) {
          const scripts = [directed(voice, line, direction)]
          if (compare) scripts.unshift(fishScript(line.text))
          if (!confirmUsage('Fish Audio · Drama 3', scripts.reduce((n, s) => n + [...s].length, 0), true, fishEstimate(scripts))) return
        }
        play(playKey, { solo: { voice, line, direction, compare, confirmed: fish, nextStartMs: lines[id]?.startMs } })
          .catch(e => edit({ error: e.message }))
      }
      return button(listen, [icon(playing ? 'stop' : 'play', 14), playing ? player.loading ? L('加载中', 'Loading') : L('停止', 'Stop') : label],
        compare ? 've-primary' : original ? 've-lite' : 've-outline', { disabled: busy || (notes && !original && !hasChange),
          title: compare ? L('先听原声，再听导演版', 'Original followed by directed') : label, 'data-try': mode })
    }
    return h('div', { key: id, className: 've-solo-line', 'data-solo-line': id },
      h('div', { className: 've-row' },
        h('span', { className: 've-dim' }, id, '　', clock(line.startMs), ' – ', clock(line.endMs)),
        h('span', { className: 've-dim ve-edge' }, edits[id] ? L('已手调', 'Manual') : analyzed ? L('AI 建议', 'AI suggestion') : notes ? L('无注释', 'No note') : L('跟随全篇', 'Preset'))),
      notes && showNotes ? h(DirectorInput, { id, text: line.text, delivery: setting.delivery, change, revise, disabled: busy })
        : h('div', { style: { fontSize: 15, margin: '4px 0 9px', overflowWrap: 'anywhere' } }, line.text),
      h('div', { className: 've-row' },
        ming ? h(EmotionPicker, { value: setting.emotion, disabled: busy, onChange: emotion => change({ emotion }) }) : null,
        h('label', { className: 've-row ve-tight' }, L('节奏', 'Pace'),
          h('select', { style: { ...S.input, width: 'auto', height: 29 }, disabled: busy, value: setting.pace,
            onChange: e => change({ pace: Number(e.target.value) }) }, SOLO_PACES.map(n => h('option', { key: n, value: n }, n + '×')))),
        edits[id] ? button(() => change(null), L('还原', 'Revert'), 've-lite', { disabled: busy }) : null,
        h('div', { className: 've-row ve-edge ve-tight' }, trial('original'), trial('polished'), notes ? trial('compare') : null)))
  }
  return h('div', null,
    h('div', { className: 've-row' }, h('strong', null, L('全篇风格', 'Overall delivery')), dim(summary(lines))),
    h('div', { className: 've-row ve-tight', style: { margin: '10px 0' } },
      SOLO_PRESETS.map(p => button(() => choosePreset(p.id), presetName(p), 've-filter ve-outline',
        { key: p.id, 'aria-pressed': preset === p.id, disabled: busy, 'data-preset': p.id }))),
    notes ? h('div', null,
      h('div', { className: 've-row', style: { marginBottom: 8 } },
        h(Strength, { value: strength, disabled: busy, change: strength => edit({ strength }) }),
        button(() => edit({ showNotes: !showNotes }), showNotes ? L('隐藏导演指导', 'Hide direction') : L('查看和修改情绪注释', 'Show and edit direction'), 've-outline ve-edge',
          { 'aria-expanded': showNotes, 'data-toggle-notes': '' })),
      dim(L('指导只用于合成，台词和字幕保持原样。对比时先听原声，再听导演版。', 'Directions stay separate from the script and subtitles. Compare plays the original, then the directed take.')),
      showNotes ? dim(fish ? L('Drama 3 使用原生片段标记。选词后添加读法，点标记可移除。', 'Drama 3 uses native scoped tags. Select words to direct them, click a tag to remove it.')
        : L('局部标记会转为自然语言提示。具体生效的位置和强度取决于模型。', 'Local cues become natural-language notes. Timing and intensity depend on the model.')) : null,
      showNotes && strength !== 'moderate' ? dim(L('强度附加指令「' + intensity.guide + '」', 'Extra direction for intensity: ' + intensity.guide)) : null,
      fish ? dim(L('Fish Audio 按输入字节收费，试听将发送录音、原话、台词和标记。对比试听最多合成两次，缓存命中不收费。', 'Fish Audio bills by byte and receives the clip, transcript, script and tags. Compare generates up to two takes. Cached audio is free.'))
      : voice.startsWith('mimo:') ? dim(L('试听和生成会将参考录音、台词及所用注释发给小米 MiMo。', 'Preview and synthesis send your reference, text and notes to Xiaomi MiMo.')) : null)
      : dim(ming ? L('情绪只控制读法，不会写入台词和字幕。手调过的句子会保留。', 'Emotion controls speech only. Your manual choices take priority.')
      : L('当前模型仅支持节奏。使用 AI 情绪注释请在第一步选 VoxCPM2、MiMo 或 Drama 3。', 'Pace only. Choose VoxCPM2, MiMo or Drama 3 in step 1 for delivery notes.')),
    h('div', { className: 've-row ve-note', style: { marginBottom: 12 } },
      h('div', { className: 've-grow', style: { flexBasis: 230 } },
        h('strong', null, notes ? analyzed ? L('已按上下文逐句编排', 'Delivery notes ready') : L('根据上下文设计逐句演绎', 'Write delivery notes from context') : ming ? L('按上下文逐句判断情绪和节奏', 'Suggest emotion and pace from context') : L('按上下文逐句调整节奏', 'Suggest pace from context')),
        dim(notes ? L('分析使用台词和时长，切换新风格会重新分析。手调的句子保留。', 'Analysis uses lines and timing. Switching to a new style reanalyzes the script and preserves manual edits.') : L('点击后把台词和时长发给 ', 'Sends lines and durations to ') + (draft.model || L('DSH 默认模型', 'your default DSH model')) +
          L('，可能消耗模型额度。录音留在本机，也可跳过分析。', '. Model charges may apply. Audio stays local. Analysis is optional.'))),
      draft.busy === 'ai' ? button(cancel, L(`停止分析 · ${draft.count || 0}/${lines.length}`, `Stop · ${draft.count || 0}/${lines.length}`), 've-outline')
        : button(() => analyzeNow(), [icon('spark'), analyzed ? L('重新分析', 'Analyze again') : L('AI 分析', 'Analyze with AI')], 've-outline', { 'data-solo-ai': '', disabled: busy })),
    lines.slice(start, start + pageSize).map(row),
    lines.length > pageSize ? h('div', { className: 've-row ve-gap' },
      button(() => edit({ page: page - 1 }), L('上一页', 'Previous'), 've-outline', { disabled: busy || !page }),
      dim(`${page + 1} / ${Math.ceil(lines.length / pageSize)}`),
      button(() => edit({ page: page + 1 }), L('下一页', 'Next'), 've-outline', { disabled: busy || start + pageSize >= lines.length })) : null,
    h('div', { className: 've-row ve-gap' },
      analyzed ? button(() => edit({ suggestions: { ...suggestions, [key]: null } }), L('撤下 AI 建议', 'Remove AI suggestions'), 've-lite', { disabled: busy }) : null,
      button(() => next(), [L('确认配音设置', 'Review settings'), icon('arrow')], 've-primary ve-edge', { disabled: busy })))
}

function Generate({ draft, edit, run, onOpen, session }) {
  const { title, lines, voice, voiceName, preset, suggestions, work, busy } = draft
  const generate = () => run('create', async () => {
    const [, { name }] = creationRequest({ name: title.trim() + '.srt', content: draft.text, format: 'timed' }, voice)
    const { work } = await api('studioSoloCreate', {
      name, voice, text: draft.text, revision: draft.revision, directions: lines.map(l => soloDirection(draft, l.id)),
    }, 180000)
    if (!work?.id) throw new Error(L('请在作品页查看刚保存的配音稿。', 'Check Works for the saved draft.'))
    edit({ work })
    let result = await api('studioJobStart', { workId: work.id }, 180000)
    if (result.needConfirm) {
      if (!confirmUsage(voiceName, result.paidChars, false, estimate)) return
      result = await api('studioJobStart', { workId: work.id, confirmed: true, revision: result.revision, paidChars: result.paidChars }, 180000)
    }
    if (!result.job?.id) throw new Error(L('文稿已保存。请打开作品查看任务状态。', 'Draft saved. Open the project to check progress.'))
    if (session.read().nav === 'solo') onOpen(work)
  })
  const manual = Object.keys(manualSettings(draft)).length
  const notes = supportsNotes(voice)
  const cloud = voice.startsWith('mimo:')
  const fish = voice.startsWith('fish:')
  const estimate = fish ? fishEstimate(lines.map(line => directed(voice, line, soloDirection(draft, line.id)))) : ''
  const annotated = notes ? lines.filter(l => { const d = soloDirection(draft, l.id).delivery; return d.note.trim() || d.cues?.length }).length : 0
  return h('div', null,
    h('label', null, h('strong', null, L('作品名', 'Project name')),
      h('input', { value: title, maxLength: 23, style: { ...S.input, marginTop: 8, height: 38 }, disabled: !!busy || !!work, onChange: e => edit({ title: e.target.value }) })),
    h('div', { className: 've-note' },
      h('strong', null, voiceName, '　', presetName(SOLO_PRESETS.find(p => p.id === preset))),
      h('div', null, summary(lines), notes ? ' · ' + L(`${annotated} 句有注释`, `${annotated} annotated`) + ' · ' + presetName(SOLO_STRENGTHS.find(s => s.id === draft.strength)) : ' · ' + (suggestions[preset] ? L('已分析', 'AI analyzed') : L('全篇预设', 'Preset')), ' · ', L(`手调 ${manual} 句`, `${manual} manual`))),
    h('p', null, L('按时间轴合成。放不下时会适当加快，仍超时的句子可在作品里修改。生成后点「保存成品」下载音频。', 'Tight lines may speed up to fit. Check overruns and save audio in Works.')),
    dim(fish ? L('Fish Audio 云端合成将发送参考录音、原话、台词与标记。未扣除缓存的估算为 ' + estimate + '，实际以 API 账单为准。请确认声音授权，发布时注明 AI 合成。', 'Fish Audio receives the reference recording and transcript, lines and tags. Estimate before cache savings: ' + estimate + '. Actual billing applies. Use authorized voices and disclose AI synthesis.')
      : cloud ? L('使用小米 MiMo 云端合成，会发送参考录音、台词和所用注释。费用以平台为准。发布时请标明是 AI 合成。', 'Xiaomi MiMo receives your recording, text and delivery notes. Provider charges may apply. Label published audio as AI-generated.') : L('合成免费。发布克隆配音时，请标明是 AI 合成。', 'Free synthesis. Label published cloned audio as AI-generated.')),
    h('div', { className: 've-row ve-gap' },
      work ? button(() => edit({ ...replaceScript(''), step: 2 }), L('用这个声音再配一篇', 'Start another script'), 've-outline', { disabled: !!busy }) : null,
      work ? button(() => onOpen(work), L('打开作品', 'Open work'), 've-primary ve-edge', { disabled: !!busy })
      : button(generate, busy ? L('正在创建…', 'Creating…') : fish ? L('付费生成配音', 'Generate paid audio') : L('生成配音文件', 'Generate audio'), 've-primary ve-edge',
        { disabled: !!busy || !/[\p{L}\p{N}]/u.test(title), 'data-solo-generate': '' })))
}

export function SoloPage({ state, session, go, onOpen }) {
  const draft = state.solo ?? newSolo(state)
  const { step, busy, error } = draft
  const top = useRef(null)
  const update = patch => session.update({ solo: { ...(session.read().solo ?? draft), ...patch } })
  const edit = patch => {
    if (session.read().nav === 'solo') stopPlayer()
    update({ error: '', ...patch })
  }
  const move = (step, patch = {}) => edit({ step, work: null, ...patch })
  const next = patch => move(step + 1, patch)
  const cancel = () => update({ token: null, busy: '' })
  const run = async (busy, task) => {
    if (session.read().solo?.busy) return
    const token = {}
    edit({ busy, token, count: 0 })
    try { await task(token) }
    catch (e) { if (session.read().solo?.token === token) update({ error: e.message }) }
    finally { if (session.read().solo?.token === token) cancel() }
  }
  useEffect(() => { top.current?.scrollIntoView({ block: 'nearest' }) }, [step, draft.page, error])
  return h('div', { 'data-solo-step': step },
    h('div', { className: 've-row', ref: top },
      button(() => go('create'), [icon('back'), L('创作', 'Create')], 've-lite'),
      h('strong', { className: 've-title' }, L('单人配音', 'Solo dubbing')),
      step > 1 ? h('span', { className: 've-dim ve-edge' }, draft.voiceName) : null),
    h('div', { className: 've-solo-steps' }, steps().map((name, i) =>
      button(() => move(i + 1), [h('span', null, i + 1), name], '', {
        key: i, 'aria-current': step === i + 1 ? 'step' : undefined, disabled: !!busy || i + 1 >= step,
      }))),
    h('div', { className: 've-card', style: pageStyle },
      error ? h('div', { role: 'alert', className: 've-note ve-warn', style: { margin: '0 0 12px' } }, error) : null,
      step === 1 ? h(MyVoicesCard, { open: true, solo: true, initial: draft.engine,
        choose: () => { update({}); session.update({ modelChoice: { purpose: 'clone', id: 'voxcpm2' } }); go('sources') },
        onUse: (voice, voiceName) => next({ voice, voiceName, engine: voice.split(':')[0] }) })
        : h({ 2: Script, 3: Director, 4: Generate }[step], { draft, edit, run, next, cancel, session, onOpen })),
    step > 1 ? button(() => move(step - 1), [icon('back'), steps()[step - 2]], 've-lite ve-gap', { disabled: !!busy }) : null)
}
