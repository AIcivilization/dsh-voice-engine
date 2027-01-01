import { clamp } from './mix.js'

const storageKey = 'dsh-voice-engine.stage.layout.v1'
const panes = ['stage', 'timeline', 'inspector']
const labels = { stage: '舞台', inspector: '属性栏', timeline: '时间轴' }
const $ = (id) => document.getElementById(id)

export function readLayout(data) {
  const order = data?.order
  return {
    left: data?.left === true,
    top: data?.top === true,
    width: Number.isFinite(data?.width) ? data.width : null,
    height: Number.isFinite(data?.height) ? data.height : null,
    order: Array.isArray(order) && order.length === panes.length && panes.every((p) => order.includes(p)) ? order : panes,
  }
}

function loadLayout() {
  try {
    return readLayout(JSON.parse(localStorage.getItem(storageKey)))
  } catch {
    return readLayout()
  }
}

// 桌面上时间轴始终占满一行。窄屏的三块面板独立排序，切换全屏时互不覆盖。
export function dock(layout, pane, target, stacked) {
  if (!target || target === pane) return layout
  if (stacked) {
    const order = layout.order.map((p) => (p === pane ? target : p === target ? pane : p))
    return { ...layout, order }
  }
  if (pane === 'timeline' || (pane === 'stage' && target === 'timeline')) return { ...layout, top: !layout.top }
  return { ...layout, left: !layout.left }
}

export function setupLayout(notice, revealTrack) {
  const body = document.body
  const narrow = matchMedia('(max-width: 800px)')
  const preview = $('dockPreview')
  const grips = document.querySelectorAll('[data-pane]')
  const sizeFor = { width: $('inspector'), height: $('timeline') }
  const bars = { width: $('resizeInspector'), height: $('resizeTimeline') }
  let layout = loadLayout()
  let cancelDrag

  function limits(key) {
    if (key === 'width') return [248, Math.floor(body.clientWidth / 2)]
    const css = getComputedStyle(body)
    const px = (name) => parseFloat(css.getPropertyValue(name))
    const min = px('--bar') + px('--rule') + px('--row') + px('--tail')
    return [min, Math.max(min, body.clientHeight - px('--head') - 300)]
  }

  function applySize(key, value) {
    const variable = key === 'width' ? '--side' : '--end'
    if (narrow.matches || value == null) body.style.removeProperty(variable)
    else body.style.setProperty(variable, clamp(Math.round(value), ...limits(key)) + 'px')
  }

  function render() {
    body.toggleAttribute('data-left', layout.left)
    body.toggleAttribute('data-top', layout.top)
    layout.order.forEach((pane, i) => $(pane).style.setProperty('--order', i + 1))
    applySize('width', layout.width)
    applySize('height', layout.height)
    for (const grip of grips) {
      const pane = grip.dataset.pane
      const hint = narrow.matches ? '拖到其他面板换位，点击相邻换位'
        : pane === 'stage' ? '拖到属性栏或时间轴换位，点击左右换位'
        : pane === 'inspector' ? '拖动或点击切换左右位置' : '拖动或点击切换上下位置'
      grip.title = labels[pane] + ' · ' + hint
      grip.setAttribute('aria-label', grip.title)
    }
  }

  function save(next) {
    layout = next
    render()
    try {
      localStorage.setItem(storageKey, JSON.stringify(layout))
    } catch {
      // 禁用本地存储时仍可在当前窗口调整布局。
    }
  }

  $('resetLayout').onclick = $('menuResetLayout').onclick = () => {
    save(readLayout())
    notice('已恢复默认布局')
  }

  // 只在松手后保存。取消拖动、丢失指针或切换全屏时都回到原布局。
  function drag(event, move, finish) {
    if (event.button !== 0 || !event.isPrimary || cancelDrag) return
    event.preventDefault()
    const node = event.currentTarget
    const id = event.pointerId
    const controller = new AbortController()
    const options = { signal: controller.signal }
    const cursor = node.dataset.pane ? 'grabbing' : getComputedStyle(node).cursor
    let moved = false
    const update = (e) => {
      if (e.pointerId !== id) return
      const dx = e.clientX - event.clientX
      const dy = e.clientY - event.clientY
      if (!moved && Math.hypot(dx, dy) < 4) return
      moved = true
      move(e, dx, dy)
    }
    const end = (commit) => {
      controller.abort()
      cancelDrag = null
      if (node.hasPointerCapture(id)) node.releasePointerCapture(id)
      body.removeAttribute('data-dragging')
      body.style.removeProperty('--drag-cursor')
      preview.hidden = true
      if (commit) finish(moved)
      else render()
    }
    cancelDrag = () => end(false)
    body.setAttribute('data-dragging', '')
    body.style.setProperty('--drag-cursor', cursor)
    node.setPointerCapture(id)
    node.addEventListener('pointermove', update, options)
    node.addEventListener('pointerup', (e) => {
      if (e.pointerId !== id) return
      update(e)
      end(true)
    }, options)
    node.addEventListener('lostpointercapture', cancelDrag, options)
    window.addEventListener('blur', cancelDrag, options)
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        cancelDrag()
      }
    }, options)
  }

  function swap(pane) {
    const index = layout.order.indexOf(pane)
    const neighbor = layout.order[index + 1] || layout.order[index - 1]
    const target = narrow.matches ? neighbor : pane === 'stage' ? 'inspector' : 'stage'
    save(dock(layout, pane, target, narrow.matches))
  }

  function showPreview(rect, hint, ready) {
    const { x, y, width, height } = rect
    Object.assign(preview.style, {
      left: x + 4 + 'px', top: y + 4 + 'px', width: width - 8 + 'px', height: height - 8 + 'px',
    })
    preview.firstElementChild.textContent = hint
    preview.classList.toggle('ready', ready)
    preview.hidden = false
  }

  for (const grip of grips) {
    const pane = grip.dataset.pane
    grip.onclick = (e) => {
      if (e.detail === 0) swap(pane) // 键盘或辅助技术触发的点击
    }
    grip.onpointerdown = (event) => {
      const stacked = narrow.matches
      let next = layout
      drag(event, (e) => {
        const rect = $(pane).getBoundingClientRect()
        const x = e.clientX, y = e.clientY
        const header = document.querySelector('header').getBoundingClientRect().bottom
        const target = panes.find((p) => {
          const box = $(p).getBoundingClientRect()
          return x >= box.left && x < box.right && y >= box.top && y < box.bottom
        }) || (!stacked && y >= 0 && y < header ? (layout.top ? 'timeline' : 'stage') : null)
        next = layout
        if (!target) {
          preview.hidden = true
          return
        }
        if (stacked) {
          next = dock(layout, pane, target, true)
          const hint = target === pane ? '拖到其他面板换位' : '松开与' + labels[target] + '换位'
          showPreview($(target).getBoundingClientRect(), hint, next !== layout)
          return
        }
        const horizontal = pane === 'inspector' || (pane === 'stage' && target !== 'timeline')
        const w = body.clientWidth, h = body.getBoundingClientRect().bottom - header
        const atStart = horizontal ? rect.left === 0 : rect.top === header
        const overStart = horizontal ? x < w / 2 : y < header + h / 2
        const ready = target !== pane && (pane === 'stage' || atStart !== overStart)
        if (ready) next = dock(layout, pane, target, false)
        const dest = { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
        if (horizontal) dest.x = atStart ? w - rect.width : 0
        else dest.y = header + (atStart ? h - rect.height : 0)
        const edge = horizontal ? (atStart ? '右侧' : '左侧') : (atStart ? '下方' : '上方')
        const hint = ready ? '松开将' + labels[pane] + '移到' + edge
          : pane === 'stage' ? '拖到属性栏或时间轴换位' : '拖到' + edge + '换位'
        showPreview(dest, hint, ready)
      }, (moved) => {
        if (!moved) swap(pane)
        else if (next !== layout) save(next)
      })
    }
  }

  for (const [key, bar] of Object.entries(bars)) {
    const horizontal = key === 'width'
    const pane = sizeFor[key]
    const sign = () => (horizontal ? layout.left : layout.top) ? 1 : -1
    const size = () => pane.getBoundingClientRect()[key]
    const resize = (value) => save({ ...layout, [key]: value === null ? null : clamp(value, ...limits(key)) })
    bar.ondblclick = () => resize(null)
    bar.onpointerdown = (e) => {
      const start = size()
      let value
      drag(e, (_, dx, dy) => {
        value = start + sign() * (horizontal ? dx : dy)
        applySize(key, value)
      }, (moved) => { if (moved) resize(value) })
    }
    bar.onkeydown = (e) => {
      const keys = horizontal ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
      if (e.key === 'Enter') resize(null)
      else if (keys.includes(e.key)) resize(size() + (e.key === keys[0] ? -1 : 1) * sign() * (e.shiftKey ? 32 : 8))
      else return
      e.preventDefault()
    }
  }

  const observer = new ResizeObserver(() => {
    if (!narrow.matches) {
      for (const [key, bar] of Object.entries(bars)) {
        const [min, max] = limits(key)
        bar.setAttribute('aria-valuemin', min)
        bar.setAttribute('aria-valuemax', max)
        bar.setAttribute('aria-valuenow', Math.round(sizeFor[key].getBoundingClientRect()[key]))
      }
    }
    revealTrack()
  })
  observer.observe($('timeline'))
  observer.observe($('inspector'))
  window.addEventListener('resize', () => {
    cancelDrag?.()
    render()
  })
  render()
}
