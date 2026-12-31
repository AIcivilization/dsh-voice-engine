import { NOTE_LIMIT, SOLO_STRENGTHS } from '../../../lib/solo-controls.js'
import { h, L, S } from '../core.js'
import { button } from './ui.js'

export function Strength({ value, disabled, change }) {
  return h('div', { className: 've-row ve-tight', role: 'group', 'aria-label': L('润色强度', 'Intensity') },
    h('strong', null, L('润色强度', 'Intensity')),
    SOLO_STRENGTHS.map(s => button(() => change(s.id), L(s.zh, s.en), 've-filter ve-outline',
      { key: s.id, disabled, 'aria-pressed': value === s.id, 'data-strength': s.id })))
}

export function NoteInput({ value, change, disabled, id }) {
  const label = L('情绪注释', 'Delivery note')
  return h('label', { style: { display: 'block', margin: '8px 0 10px' } },
    h('span', { className: 've-row ve-dim' }, label,
      h('span', { className: 've-edge' }, value.length + '/' + NOTE_LIMIT)),
    h('textarea', { value, disabled, maxLength: NOTE_LIMIT, rows: 2, 'aria-label': label + ' ' + id,
      placeholder: L('例如，压住惊喜，最后几个字带一点笑意。留空使用原声。', 'Describe the delivery. Leave empty for the original voice.'),
      style: { ...S.input, height: 'auto', padding: '7px 10px', marginTop: 4, resize: 'vertical', lineHeight: 1.5 },
      onChange: e => change(e.target.value) }))
}
