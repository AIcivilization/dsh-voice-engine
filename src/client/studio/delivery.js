import { CUES, CUE_LIMIT, cueType, validCues } from '../../../lib/director.js'
import { NOTE_LIMIT, SOLO_STRENGTHS } from '../../../lib/solo-controls.js'
import { h, L, S, useState } from '../core.js'
import { button, icon } from './ui.js'

export function Strength({ value, disabled, change }) {
  return h('div', { className: 've-row ve-tight', role: 'group', 'aria-label': L('演绎强度', 'Intensity') },
    h('strong', null, L('演绎强度', 'Intensity')),
    SOLO_STRENGTHS.map(s => button(() => change(s.id), L(s.zh, s.en), 've-filter ve-outline',
      { key: s.id, disabled, 'aria-pressed': value === s.id, 'data-strength': s.id })))
}

const cueName = c => L(c.zh, c.en)

// 选区直接取自只读台词，精确定位重复词。修改指导不会动台词和时间轴。
export function DirectorInput({ id, text, delivery, change, disabled, revise }) {
  const { note, cues = [] } = delivery
  const [selection, select] = useState(null)
  const [feedback, setFeedback] = useState('')
  const [previous, setPrevious] = useState(null)
  const [asking, ask] = useState(false)
  const [error, setError] = useState('')
  const pick = e => {
    const { selectionStart: start, selectionEnd: end } = e.currentTarget
    const words = text.slice(start, end)
    select(words.trim() ? { start, words } : null)
    setError('')
  }
  const place = kind => {
    if (!selection) return
    const added = { ...selection, kind }
    const next = cues.filter(c => c.start !== added.start || cueType(c.kind).point !== cueType(kind).point)
    next.push(added)
    if (!validCues(next, text)) return setError(L('请选择不重叠的短语，每处最多 80 个字符，每句最多 ' + CUE_LIMIT + ' 处。', 'Choose non-overlapping phrases, up to 80 characters each and ' + CUE_LIMIT + ' per line.'))
    setError('')
    change({ cues: next.sort((a, b) => a.start - b.start) })
  }
  const label = L('情绪注释', 'Delivery note')
  const kinds = point => CUES.filter(c => c.point === point).map(c => button(() => place(c.kind), cueName(c), 've-filter ve-outline', {
    key: c.kind, disabled, 'data-cue': c.kind,
    'aria-pressed': cues.some(item => item.kind === c.kind && item.start === selection?.start && item.words === selection?.words),
  }))
  const request = async () => {
    if (await revise(feedback.trim())) {
      setPrevious({ note, cues })
      setFeedback('')
    }
  }
  return h('div', { className: 've-director', 'data-director': id },
    h('textarea', { readOnly: true, rows: Math.min(5, 1 + Math.floor(text.length / 26)), value: text, onSelect: pick, onMouseUp: pick,
      'aria-label': L('选择台词片段 ', 'Select words in line ') + id, className: 've-director-words', spellCheck: false }),
    h('div', { className: 've-row ve-tight' },
      h('span', { className: 've-dim' }, L('选中上方词语，设置读法或在词前插入声音', 'Select words above to direct them or add a sound before them')),
      h('span', { className: 've-dim ve-edge' }, cues.length + '/' + CUE_LIMIT)),
    selection ? h('div', { className: 've-note', style: { margin: '5px 0' } },
      h('div', { className: 've-row ve-tight' }, h('strong', null, '「' + selection.words + '」'), ...kinds(false)),
      h('div', { className: 've-row ve-tight', style: { marginTop: 6 } }, h('span', null, L('词前', 'Before')), ...kinds(true),
        button(() => { select(null); setError('') }, L('完成', 'Done'), 've-lite ve-edge'))) : null,
    error ? h('div', { role: 'alert', className: 've-warn' }, error) : null,
    cues.length ? h('div', { className: 've-row ve-tight', style: { marginTop: 6 } },
      cues.map((c, i) => {
        const type = cueType(c.kind)
        const name = '「' + c.words + '」' + (type.point ? L('前', ' before') : '') + ' · ' + cueName(type)
        return button(() => change({ cues: cues.filter((_, n) => i !== n) }), name + ' ×', 've-cue',
          { key: i, disabled, 'aria-label': L('移除 ', 'Remove ') + name, 'data-remove-cue': i })
      })) : null,
    h('label', { style: { display: 'block', margin: '8px 0' } },
      h('span', { className: 've-row ve-dim' }, label, h('span', { className: 've-edge' }, note.length + '/' + NOTE_LIMIT)),
      h('textarea', { value: note, disabled, maxLength: NOTE_LIMIT, rows: 2, 'aria-label': label + ' ' + id,
        placeholder: L('例如，压住惊喜，最后几个字带一点笑意。', 'Describe how the line should sound.'),
        style: { ...S.input, height: 'auto', padding: '7px 10px', marginTop: 3, resize: 'vertical', lineHeight: 1.5 },
        onChange: e => change({ note: e.target.value }) })),
    revise ? h('div', { className: 've-row ve-tight', style: { marginBottom: 8 } },
      button(() => ask(!asking), [icon('spark', 14), L('给 AI 导演提要求', 'Guide the director')], 've-lite', { disabled, 'aria-expanded': asking, 'data-revise': '' }),
      previous ? button(() => { change(previous); setPrevious(null) }, L('恢复上一版', 'Restore last version'), 've-lite', { disabled }) : null,
      note || cues.length ? button(() => change({ note: '', cues: [] }), L('清空指导', 'Clear direction'), 've-lite ve-edge', { disabled }) : null,
      asking ? h('div', { className: 've-row', style: { width: '100%' } },
        h('input', { value: feedback, disabled, maxLength: NOTE_LIMIT, className: 've-grow', 'aria-label': L('导演要求', 'Feedback'),
          placeholder: L('再克制一些，到最后三个字才流露悲伤', 'More restrained, with sadness only at the end'),
          onChange: e => setFeedback(e.target.value), style: S.input }),
        button(request, L('调整这句', 'Revise line'), 've-outline', { disabled: disabled || !feedback.trim(), 'data-request': '' }),
        h('span', { className: 've-dim' }, L('将上下文、现有指导和要求发给 DSH 模型，可能消耗额度。', 'Sends context, notes and feedback to DSH. Model charges may apply.'))) : null) : null)
}
