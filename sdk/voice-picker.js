// 浏览器端原生选声器，只消费插件传入的公开音色表。不访问工作台、麦克风或合成接口。
export function mountVoicePicker(container, { voices = [], value = '', locale = 'zh', onChange } = {}) {
  const doc = container.ownerDocument
  const label = doc.createElement('label')
  const title = doc.createElement('span')
  const select = doc.createElement('select')
  label.style.cssText = 'display:flex;align-items:center;gap:8px;max-width:100%;color:inherit;font:inherit'
  select.style.cssText = 'font:inherit;color:inherit;background:transparent;min-width:0;max-width:100%;padding:6px 8px;border-radius:8px;border:1px solid var(--dsw-alias-border-l3,#8886)'
  label.append(title, select)
  container.append(label)
  const available = new Map()
  let destroyed = false
  const t = (zh, en) => String(locale).toLowerCase().startsWith('zh') ? zh : en
  function option(parent, id, text, disabled = false) {
    const item = doc.createElement('option')
    item.value = id
    item.textContent = text
    item.disabled = disabled
    parent.append(item)
  }
  function update(next = {}) {
    if (destroyed) return
    if ('voices' in next) voices = next.voices
    if ('value' in next) value = next.value
    if ('locale' in next) locale = next.locale
    value = String(value ?? '')
    title.textContent = t('声音', 'Voice')
    select.replaceChildren()
    available.clear()
    const groups = new Map()
    const list = Array.isArray(voices) ? voices : voices?.voices
    for (const voice of Array.isArray(list) ? list : []) {
      const id = voice?.id
      if (typeof id !== 'string' || !id.trim() || available.has(id) || voice.ready === false || voice.open === false || ['unavailable', 'denied'].includes(voice.status)) continue
      available.set(id, voice)
      const provider = voice.provider || id.split(':')[0]
      if (!groups.has(provider)) {
        const group = doc.createElement('optgroup')
        group.label = String(provider)
        groups.set(provider, group)
      }
      const location = voice.network === false ? t('本机', 'Local') : voice.network ? t('联网', 'Online') : ''
      const fee = voice.tier === 'paid' || voice.paid === true || voice.cost === 'paid' ? t('收费', 'Paid')
        : voice.tier === 'limited' ? t('限免', 'Limited free use')
          : voice.free === true || voice.tier === 'free' ? t('免费', 'Free') : t('费用未知', 'Cost unknown')
      option(groups.get(provider), id, [voice.name || id, voice.lang, location, fee, voice.clone && t('克隆', 'Clone')].filter(Boolean).join(' · '))
    }
    // 刷新列表时保留已存的选择，不因下线而把调用方的固定声音悄悄改成默认声音。
    if (value && !available.has(value)) option(select, value, t('原声音不可用，请重新选择', 'Saved voice unavailable. Choose another.'), true)
    option(select, '', available.size ? t('跟随默认', 'Follow default') : t('暂无可用声音', 'No voices available'))
    for (const group of groups.values()) select.append(group)
    select.value = value
    select.disabled = !available.size
  }
  select.onchange = () => {
    const id = select.value
    if (destroyed || select.disabled || id === value || (id && !available.has(id))) return
    value = id
    onChange?.(id, available.get(id) ?? null)
  }
  update()
  return {
    get value() { return value },
    update,
    destroy() {
      destroyed = true
      select.onchange = null
      label.remove()
      available.clear()
    },
  }
}
