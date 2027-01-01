const $ = (id) => document.getElementById(id)

export function setupDirector({ arrange, read, apply }) {
  const dialog = $('director')
  const text = $('direction')
  const single = $('oneTrack')
  const all = $('allTracks')
  const submit = $('direct')
  let source, scope, request
  const prompts = new Map()
  const key = () => scope === 'selected' ? source.view.selected : 'all'

  function choose(next) {
    if (scope) prompts.set(key(), text.value)
    scope = next
    const one = scope === 'selected'
    const empty = !source.view.tracks.length
    single.setAttribute('aria-pressed', one)
    all.setAttribute('aria-pressed', !one)
    $('directorError').hidden = true
    const ideas = one ? [
      ['从背后绕过', '从右后方靠近，经过听众背后，再停在左前方。'],
      ['正前方半米', '固定在听众正前方半米，与耳朵齐平，音量降低 3 dB。'],
      ['向上远去', '从正前方平视高度开始，向右上方逐渐远去。'],
    ] : empty ? [
      ['雨夜重逢', '屋檐雨声在上方，脚步从右后方绕到左前方，快停下时传来一句“你终于回来了”。'],
      ['三人对谈', '用三段试音做一场小房间里的三人对谈，左、中、右轮流说话。'],
    ] : [
      ['围坐交谈', '让人声在前方围成半圈，彼此留出距离，环境声放在身后，小房间混响。'],
      ['突出人声', '让人声靠近听众，其他声音拉远并降低 4 dB，保留原来的走位和时间。'],
      ['空旷大厅', '让各个声音在前后左右错开，拉开距离，加入大厅混响。'],
    ]
    text.value = prompts.get(key()) || ''
    text.placeholder = ideas[0][1]
    $('suggestions').replaceChildren(...ideas.map(([label, prompt]) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = label
      button.title = prompt
      button.onclick = () => {
        text.value = prompt
        text.focus()
      }
      return button
    }))
    text.focus()
  }

  function busy(value) {
    single.disabled = value || !source.view.selected
    all.disabled = text.disabled = submit.disabled = value
    for (const b of $('suggestions').children) b.disabled = value
    submit.querySelector('span').textContent = value ? '正在编排…' : '应用编排'
    $('directorClose').title = value ? '放弃这次编排' : '关闭'
  }

  $('arrange').hidden = false
  $('arrange').onclick = () => {
    source = read()
    const selected = source.view.tracks.find((t) => t.id === source.view.selected)
    single.textContent = selected ? '单轨 · ' + selected.name : '单轨'
    all.textContent = '整个舞台 · ' + source.view.tracks.length + ' 轨'
    scope = null
    busy(false)
    dialog.showModal()
    choose('all')
  }
  single.onclick = () => choose('selected')
  all.onclick = () => choose('all')
  $('directorClose').onclick = () => dialog.close()
  dialog.onclose = () => {
    request = null
    prompts.set(key(), text.value)
  }
  text.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      $('directorForm').requestSubmit()
    }
  }
  $('directorForm').onsubmit = async (e) => {
    e.preventDefault()
    if (request || !text.value.trim()) return
    const token = request = {}
    $('directorError').hidden = true
    busy(true)
    try {
      const { plan } = await arrange({ instruction: text.value.trim(), scope, view: source.view })
      if (request !== token || !dialog.open) return
      apply({ plan, scope, revision: source.revision })
      text.value = ''
      dialog.close()
    } catch (error) {
      if (request !== token || !dialog.open) return
      $('directorError').textContent = error.message || '编排失败，请重试'
      $('directorError').hidden = false
    } finally {
      if (request === token) {
        request = null
        busy(false)
      }
    }
  }
  return () => {
    request = null
    dialog.close()
  }
}
