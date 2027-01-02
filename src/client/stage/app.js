import home from './samples/home.wav'
import steps from './samples/steps.wav'
import rain from './samples/rain.wav'
import lin from './samples/lin.wav'
import zhe from './samples/zhe.wav'
import yu from './samples/yu.wav'
import xiaoya from './samples/xiaoya.mp3'
import laowang from './samples/laowang.mp3'
import three from './samples/three.mp3'
import {
  createElement,
  createIcons,
  Headphones,
  CloudRain,
  Footprints,
  Mic,
  AudioLines,
  Play,
  Pause,
  Undo2,
  Redo2,
  Plus,
  Minus,
  X,
  Download,
  Volume1,
  Volume2,
  VolumeX,
  Scan,
  FilePlus2,
  Replace,
  Orbit,
  Repeat,
  FolderOpen,
  Trash2,
  Users,
  ChevronDown,
  Pencil,
  Box,
  Save,
  Move,
  MoveVertical,
  Waves,
  SkipBack,
  Maximize2,
  Minimize2,
  GripVertical,
  PanelsTopLeft,
  Sparkles,
  BugPlay,
  Hand,
  RotateCcw,
} from 'lucide'
import { createStage } from './stage'
import { setupLayout } from './layout.js'
import { setupDirector } from './director.js'
import { gainRanges, pathStops, stageCursor, stagePlan, stageSamples, stageTransport } from '../../../lib/stage-plan.js'
import { clamp, mix, renderWav, pcmWav, position, pathControls, duration, lengthOf, rooms } from './mix'
import { parts, flight, lineAt, previewSpan, title, clapAudio, mosquitoAudio } from './mosquito.js'
const icons = {
  Headphones,
  CloudRain,
  Footprints,
  Mic,
  AudioLines,
  Play,
  Pause,
  Undo2,
  Redo2,
  Plus,
  Minus,
  X,
  Download,
  Volume1,
  Volume2,
  VolumeX,
  Scan,
  FilePlus2,
  Replace,
  Orbit,
  Repeat,
  FolderOpen,
  Trash2,
  Users,
  ChevronDown,
  Pencil,
  Box,
  Save,
  Move,
  MoveVertical,
  Waves,
  SkipBack,
  Maximize2,
  Minimize2,
  GripVertical,
  PanelsTopLeft,
  Sparkles,
  BugPlay,
  Hand,
  RotateCcw,
  Mosquito: [
    ['path', { d: 'M4 20 15 9l6-6M13 10C12 -3 -1 5 13 10ZM14 11C27 12 19 25 14 11Z' }],
    ['path', { d: 'M11 13 5 11 2 14M11 13l2 6-3 3M9 15l-5 1M9 15l-1 5' }],
    ['circle', { cx: 16, cy: 8, r: 1.6 }],
  ],
}
const $ = (id) => document.getElementById(id)
const icon = (name) =>
  createElement(
    icons[
      name
        .split('-')
        .map((s) => s[0].toUpperCase() + s.slice(1))
        .join('')
    ],
  )
createIcons({ icons })
function el(tag, parent, cls, text = '') {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  parent.append(node)
  return node
}
function btn(parent, cls, title, symbol, action) {
  const b = el('button', parent, cls)
  b.title = title
  b.ariaLabel = title
  b.append(icon(symbol))
  b.onclick = (e) => {
    e.stopPropagation()
    action()
  }
  return b
}
let noticeTimer
function notice(msg) {
  $('notice').textContent = msg
  $('notice').hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => ($('notice').hidden = true), 3100)
}
const palette = ['#b7a0ff', '#ffb565', '#59e7cf', '#70b9ff', '#ff859b', '#e9d471']
const files = Object.fromEntries(Object.entries(stageSamples).map(([id, [name]]) => [id, name]))
const samples = {}
let serial = 0
let project = { name: title, tracks: [], room: 'room' }
let practicing = false
let preview = null, previewTimer
let active = null,
  solo = null,
  spatial = true,
  loop = true
let clock = 0,
  playing = false,
  live,
  beginTime,
  anchor,
  frame,
  context
// 指定只听某一轨时，独听仅在本次预览有效，不更改工程或导出选项。
const listening = () => preview?.solo !== undefined ? preview.solo : solo
const current = () => project.tracks.find((a) => a.id === active)
const total = () => lengthOf(project)
const timeNow = () => (playing ? clamp(anchor + context.currentTime - beginTime, anchor, total()) : clock)
const endpoint = () => {
  const a = current()
  if (!a?.to || clock <= a.start + 0.005) return 0
  if (clock >= a.start + duration(a) - 0.005) return 1
  if (a.stops) {
    const index = a.stops.findIndex((s) => Math.abs(clock - a.start - duration(a) * s.at) < 0.005)
    return index < 0 ? -1 : index + 2
  }
  if (Math.abs(clock - a.start - duration(a) / 2) < 0.005) return 2
  return -1
}
function bounded([x, y, z]) {
  const factor = Math.min(1, 4.55 / Math.hypot(x, z))
  return [x * factor, clamp(y, -3, 3), z * factor]
}
function addSource(name, audio, from, start = 0, to = null, db = 0) {
  const style = audio === samples.steps ? 'footprints' : audio === samples.rain ? 'cloud-rain' : 'mic'
  const id = ++serial
  const color = palette.find((c) => !project.tracks.some((t) => t.color === c)) || palette[(id - 1) % palette.length]
  project.tracks.push({ id, name, audio, from, start, to, db, color, icon: style, mute: false })
  active = id
}
function loadDemo(type) {
  project = { name: '未命名舞台', tracks: [], room: 'dry' }
  active = solo = null
  clock = 0
  if (type === 'mosquito') {
    project.name = title
    project.room = 'room'
    for (const [id, part] of Object.entries(parts)) {
      addSource(part.name, samples[id], [...part.point], part.start, null, part.db)
      current().part = id
      current().icon = part.icon || 'mic'
      if (id === 'mosquito') Object.assign(current(), flight())
    }
    active = project.tracks.find((a) => a.part === 'mosquito').id
  } else if (type === 'rain') {
    project.name = '雨夜重逢'
    project.room = 'porch'
    addSource('小柔', samples.home, [-3.12, 0.15, -1.27], 5.18)
    addSource('脚步声', samples.steps, [3.04, -0.83, 1.55], 0.24, [-1.78, -0.83, -1.97], 1)
    current().via = [-0.08, -0.83, 2.22]
    addSource('屋檐雨声', samples.rain, [1.99, 1.23, -1.75], 0, null, 1.5)
    active = project.tracks[1].id
  } else if (type === 'people') {
    project.name = '三人试音'
    addSource('小林', samples.lin, [-2.95, 0.1, -1.26])
    addSource('阿哲', samples.zhe, [2.6, -0.12, 1.87], 3.25)
    addSource('小雨', samples.yu, [1.8, 1.6, -1.87], 5.65)
    active = project.tracks[0].id
  }
  spatial = true
  loop = type !== 'mosquito'
  refresh()
}

// Snapshot the small editable state. The decoded audio data stays shared.
const history = [],
  future = []
function snapshot() {
  return {
    project: {
      ...project,
      tracks: project.tracks.map((a) => ({ ...a, from: [...a.from], to: a.to && [...a.to], via: a.via && [...a.via] })),
    },
    clock: timeNow(),
    active,
    solo,
    spatial,
    loop,
  }
}
function remember(source = 'manual') {
  changed()
  history.push({ ...snapshot(), source })
  if (history.length > 40) history.shift()
  future.length = 0
  historyButtons()
}
function historyButtons() {
  $('menuUndo').disabled = $('undo').disabled = !history.length
  $('menuRedo').disabled = $('redo').disabled = !future.length
}
function restore(from, to) {
  if (!from.length) return
  changed()
  to.push({ ...snapshot(), source: from.at(-1).source })
  pause()
  ;({ project, active, solo, clock, spatial, loop } = from.pop())
  refresh()
}
$('menuUndo').onclick = $('undo').onclick = () => restore(history, future)
$('menuRedo').onclick = $('redo').onclick = () => restore(future, history)

let stage
function select(id) {
  if (active !== id) {
    practicing = false
    changed()
  }
  active = id
  updateInspector()
  updateTracks()
  revealTrack()
  updateSkit()
  stage.draw()
}
function revealTrack() {
  const row = rows.get(active)?.row
  if (!row) return
  const tracks = $('tracks')
  const box = tracks.getBoundingClientRect()
  const selected = row.getBoundingClientRect()
  if (selected.top < box.top) tracks.scrollTop += selected.top - box.top
  else if (selected.bottom > box.bottom) tracks.scrollTop += selected.bottom - box.bottom
}
function drawClock() {
  $('elapsed').textContent = stamp(clock)
  const ticks = $('ticks')
  $('cursor').style.left = ticks.offsetLeft + ticks.clientWidth * (clock / scaleLength()) + 'px'
  $('cursor').hidden = !project.tracks.length
  readPosition()
  updateSkit()
  stage.draw()
}
function updateSkit() {
  if ($('skit').hidden) return
  const line = lineAt(project.tracks, clock, listening())
  const captions = $('captions')
  $('practice').hidden = playing
  captions.hidden = !playing || !line
  if (playing && line) {
    const speaker = captions.firstElementChild
    if (speaker.textContent !== line.name) speaker.textContent = line.name
    speaker.style.color = line.color
    if (captions.lastElementChild.textContent !== line.text) captions.lastElementChild.textContent = line.text
  }
  if (!playing) {
    $('watch').querySelector('span').textContent = practicing ? '试听这段' : clock >= total() ? '再听一次' : clock ? '从头播放' : '播放小品'
    $('tryFlight').querySelector('span').textContent = practicing ? '退出练习' : '改飞行路线'
    $('flightHint').hidden = !practicing
    $('tryFlight').disabled = !project.tracks.some((a) => a.part === 'mosquito' && a.stops)
  } else $('flightHint').hidden = true
}
$('watch').onclick = () => {
  const a = current()
  solo = null
  updateInspector()
  updateTracks()
  redrawMode()
  if (practicing && a?.stops) {
    const focus = clamp(clock, a.start, a.start + duration(a))
    const span = previewSpan(project.tracks, focus, total())
    seek(span.start)
    preview = span
  } else seek(0)
  toggle()
}
$('tryFlight').onclick = () => {
  if (practicing) {
    practicing = false
    return updateSkit()
  }
  const a = project.tracks.find((t) => t.part === 'mosquito' && t.stops)
  if (!a) return
  select(a.id)
  practicing = true
  pickEndpoint(a.stops.length > 1 ? 3 : 2)
}
function redrawMode() {
  document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', +b.dataset.mode === +spatial))
  $('room').disabled = !spatial
  if (!exporting) $('export').replaceChildren(icon('download'), solo ? '导出独听' : '导出 WAV')
  $('export').title = '导出当前试听效果 · ' + (spatial ? '空间声' : '居中') + (solo ? ' · 仅独听角色' : '')
}
function refresh() {
  practicing = false
  preview = null
  $('flightHint').hidden = true
  $('skit').hidden = !project.tracks.some((a) => a.part)
  document.querySelector('.guide').hidden = !$('skit').hidden
  $('loop').setAttribute('aria-pressed', loop)
  clock = clamp(clock, 0, total())
  if (!current()) active = project.tracks[0]?.id || null
  $('projectTitle').textContent = project.name
  $('room').value = project.room
  $('count').textContent = project.tracks.length
  document.documentElement.style.setProperty('--track-count', Math.max(3, project.tracks.length))
  $('play').disabled = $('export').disabled = !project.tracks.length
  $('duration').textContent = stamp(total())
  stage.rebuild()
  updateInspector()
  buildTracks()
  revealTrack()
  redrawMode()
  historyButtons()
  drawClock()
  if (playing) reschedule()
}
function reschedule() {
  if (!playing) return
  live?.stop()
  clearTimeout(previewTimer)
  if (!total()) return pause()
  const isolated = project.tracks.find((a) => a.id === solo)
  if (!preview && isolated && (clock < isolated.start || clock >= isolated.start + duration(isolated))) clock = isolated.start
  if (clock >= total()) clock = 0
  anchor = clock
  beginTime = context.currentTime + 0.023
  live = mix(context, project, clock, spatial, listening(), beginTime, preview?.end)
  if (preview) finishPreview()
}
function finishPreview() {
  if (!playing || !preview) return
  const remaining = beginTime + preview.end - anchor - context.currentTime
  if (remaining > 0) {
    previewTimer = setTimeout(finishPreview, Math.max(8, remaining * 1000))
    return
  }
  const { focus } = preview
  pause()
  seek(focus)
}
function pause() {
  if (playing) changed()
  clock = timeNow()
  preview = null
  playing = false
  cancelAnimationFrame(frame)
  clearTimeout(previewTimer)
  live?.stop()
  live = null
  $('play').replaceChildren(icon('play'))
  $('play').ariaLabel = '播放'
  if (stage) drawClock()
}
function tick() {
  clock = timeNow()
  const isolated = project.tracks.find((a) => a.id === solo)
  if (!preview && clock >= (isolated ? isolated.start + duration(isolated) : total())) {
    if (!loop) return pause()
    clock = isolated?.start ?? 0
    reschedule()
  }
  drawClock()
  frame = requestAnimationFrame(tick)
}
let starting = false
async function toggle() {
  if (playing) return pause()
  if (starting || !project.tracks.length) return
  starting = true
  try {
    context ??= new AudioContext({ sampleRate: 48000 })
    await context.resume()
    if (!project.tracks.length) return
    playing = true
    host?.changed()
    reschedule()
    $('play').replaceChildren(icon('pause'))
    $('play').ariaLabel = '暂停'
    tick()
  } catch (e) {
    pause()
    notice('无法开始播放，请检查浏览器的音频设置')
    console.error(e)
  } finally {
    starting = false
  }
}
function seek(seconds) {
  changed()
  preview = null
  clock = clamp(seconds, 0, total())
  if (playing) reschedule()
  drawClock()
}
$('home').onclick = () => seek(0)
$('play').onclick = toggle
$('loop').onclick = () => {
  loop = !loop
  $('loop').setAttribute('aria-pressed', loop)
}
for (const b of document.querySelectorAll('[data-mode]'))
  b.onclick = () => {
    changed()
    spatial = !!+b.dataset.mode
    live?.mode(spatial)
    redrawMode()
  }
$('room').onchange = () => {
  remember()
  project.room = $('room').value
  refresh()
}
function pickEndpoint(index) {
  const a = current()
  if (!a?.to) return
  pause()
  seek(a.start + duration(a) * pathControls(a).find((item) => item.index === index).at)
}
$('motion').onclick = () => {
  const a = current()
  remember()
  practicing = false
  if (a.to) {
    a.from = position(a, clock)
    a.to = null
    a.via = null
    a.stops = null
  } else {
    a.to = bounded([a.from[0] > 0 ? a.from[0] - 2.6 : a.from[0] + 2.6, a.from[1], a.from[2] - 0.6])
    pickEndpoint(0)
  }
  updateInspector()
  updateSkit()
  live?.adjust(a)
  stage.draw()
}
let edit
function beginMove() {
  remember()
  const a = current()
  edit = { from: a.from, to: a.to, via: a.via, stops: a.stops, base: position(a, clock), end: playing ? -1 : endpoint() }
}
function move(point) {
  const a = current()
  if (!edit || !a) return
  if (!edit.to || edit.end === 0) a.from = bounded(point)
  else if (edit.end === 1) a.to = bounded(point)
  else if (edit.stops && edit.end >= 2) {
    a.stops = edit.stops.map((s, i) => (i === edit.end - 2 ? { ...s, point: bounded(point) } : s))
  } else if (edit.end === 2) a.via = bounded(point)
  else {
    const shift = (p) => bounded(p.map((v, i) => v + point[i] - edit.base[i]))
    a.from = shift(edit.from)
    a.to = shift(edit.to)
    if (edit.via) a.via = shift(edit.via)
    if (edit.stops) a.stops = edit.stops.map((s) => ({ ...s, point: shift(s.point) }))
  }
  live?.adjust(a)
  readPosition()
  stage.draw()
}
function endMove() {
  edit = null
  changed()
}
const axes = [
  ['x', '左右', '左', '右', 4.55],
  ['z', '前后', '前', '后', 4.55],
  ['y', '高度', '下', '上', 3],
]
function sliderEvents(node, start, input, finish) {
  let open = false
  const init = () => {
    if (!open) start()
    open = true
  }
  node.oninput = () => {
    init()
    input(+node.value)
  }
  node.onchange = node.onblur = () => {
    if (open) finish()
    open = false
  }
}
for (const [key, title, low, high, limit] of axes) {
  const block = el('div', $('axes'), '')
  block.innerHTML =
    '<div class="line"><label for="' +
    key +
    '">' +
    title +
    '</label><output id="' +
    key +
    'Read"></output></div><div class="axis"><span>' +
    low +
    '</span><input type="range" id="' +
    key +
    '" min="' +
    -limit +
    '" max="' +
    limit +
    '" step=".05"><span>' +
    high +
    '</span></div>'
  sliderEvents(
    $(key),
    beginMove,
    (value) => {
      const p = [...edit.base]
      p['xyz'.indexOf(key)] = value
      move(p)
    },
    endMove,
  )
}
function bar(id, value, center) {
  const input = $(id)
  input.value = value
  const percent = (x) => ((x - input.min) / (input.max - input.min)) * 100 + '%'
  input.style.setProperty('--a', percent(Math.min(center, value)))
  input.style.setProperty('--b', percent(Math.max(center, value)))
}
function readPosition() {
  const a = current()
  if (!a) return
  const range = activeRange(a)
  $('rangeRead').hidden = !range
  if (range) {
    const label = $('rangeRead').lastElementChild
    const text = rangeText(a, range)
    if (label.textContent !== text) label.textContent = text
  }
  const p = position(a, clock)
  const distance = Math.hypot(...p)
  const compass = ['前方', '右前方', '右侧', '右后方', '后方', '左后方', '左侧', '左前方']
  const direction =
    Math.hypot(p[0], p[2]) < 0.1
      ? p[1] > 0.1
        ? '正上方'
        : p[1] < -0.1
          ? '正下方'
          : '听众位置'
      : compass[(Math.round((Math.atan2(p[0], -p[2]) * 4) / Math.PI) + 8) % 8]
  $('location').textContent = direction + ' · 距听众 ' + distance.toFixed(1) + ' 米'
  for (const [key, , low, high] of axes) {
    const v = p['xyz'.indexOf(key)]
    bar(key, v, 0)
    $(key + 'Read').textContent =
      Math.abs(v) < 0.05 ? (key === 'y' ? '与耳齐平' : '居中') : (v < 0 ? low : high) + ' ' + Math.abs(v).toFixed(1) + ' m'
  }
  for (const b of document.querySelectorAll('[data-end]')) b.classList.toggle('active', +b.dataset.end === endpoint())
}
const activeRange = a => a.ranges?.find(r => clock >= a.start + r.start && clock < a.start + r.end)
function rangeText(a, range) {
  const seconds = time => +time.toFixed(2)
  return seconds(a.start + range.start) + '–' + seconds(a.start + range.end) + ' s · 局部 ' +
    (range.db > 0 ? '+' : '') + range.db + ' dB'
}
$('rangeRead').onclick = () => {
  const a = current()
  const range = activeRange(a)
  if (range) controlStage({ type: 'preview', solo: null, start: a.start + range.start, end: a.start + range.end })
}
function showVolume(a) {
  bar('gain', a.db, -36)
  $('gainRead').textContent = (a.ranges?.length ? '整轨 ' : '') + (a.db > 0 ? '+' : '') + a.db + ' dB'
}
function updateInspector() {
  const a = current()
  $('editor').hidden = !a
  $('empty').hidden = !!a
  if (!a) return
  $('editor').style.setProperty('--c', a.color)
  $('portrait').replaceChildren(icon(a.icon))
  $('name').value = a.name
  $('fileName').textContent = a.audio.filename
  $('replace').title = '更换音频 · ' + a.audio.filename
  $('listen').setAttribute('aria-pressed', solo === a.id)
  $('listen').title = solo === a.id ? '退出独听' : '从开头独听这段声音'
  $('motion').setAttribute('aria-checked', !!a.to)
  $('ends').hidden = !a.to
  $('ends').classList.toggle('multi', !!a.stops)
  $('ends').replaceChildren()
  for (const item of pathControls(a)) {
    const b = el('button', $('ends'), '', item.label)
    b.dataset.end = item.index
    b.onclick = () => pickEndpoint(item.index)
    if (a.stops) {
      const moment = Math.round((a.start + duration(a) * item.at) * 100) / 100 + 's'
      b.title = '定位到' + (item.index > 1 ? '途经点 ' : '') + item.label + ' · ' + moment
      el('small', b, '', moment)
    }
  }
  $('start').value = a.start.toFixed(2)
  showVolume(a)
  readPosition()
}
sliderEvents(
  $('gain'),
  remember,
  (db) => {
    current().db = db
    live?.levels(listening())
    showVolume(current())
  },
  changed,
)
$('name').onchange = () => {
  const name = $('name').value.trim()
  if (!name) {
    $('name').value = current().name
    return
  }
  remember()
  current().name = name
  stage.draw()
  updateTracks()
}
$('start').onchange = () => {
  remember()
  const a = current()
  a.start = clamp(+$('start').value, 0, 600 - duration(a))
  refresh()
}
$('delete').onclick = () => {
  remember()
  const index = project.tracks.indexOf(current())
  if (solo === active) solo = null
  project.tracks.splice(index, 1)
  active = (project.tracks[index] || project.tracks.at(-1))?.id
  refresh()
  notice('已移除音轨，可撤销')
}

function stamp(seconds) {
  const v = Math.floor(seconds * 10 + 0.0001)
  const pad = (x) => String(x).padStart(2, '0')
  return pad(Math.floor(v / 600)) + ':' + pad(Math.floor(v / 10) % 60) + '.' + (v % 10)
}
let heldDuration = null
const scaleLength = () => heldDuration || total() || 10
function drawRuler() {
  const ticks = $('ticks')
  const length = scaleLength()
  const min = length / Math.max(2, Math.floor(ticks.clientWidth / 62))
  const step = [0.1, 0.2, 0.5, 1, 2, 2.5, 5, 10, 15, 20, 30, 60, 120, 300, 600].find((v) => v >= min) || 600
  $('tracks').style.setProperty('--tick', (100 * step) / length + '%')
  ticks.replaceChildren()
  const format = (v) => (v >= 60 ? stamp(v).slice(0, 5) : Number(v.toFixed(1)) + 's')
  for (let t = 0; t < length - min * 0.83; t += step) {
    const label = el('span', ticks, '', format(t))
    label.style.left = (t / length) * 100 + '%'
  }
  el('span', ticks, '', format(length)).style.left = '100%'
}
function waveform(canvas, a) {
  const bounds = canvas.getBoundingClientRect()
  const width = Math.round(bounds.width)
  const height = Math.round(bounds.height)
  if (!width || !height || (canvas.width === width * 2 && canvas.height === height * 2)) return
  canvas.width = width * 2
  canvas.height = height * 2
  const g = canvas.getContext('2d')
  g.scale(2, 2)
  g.fillStyle = a.color
  const peaks = a.audio.peaks
  for (let x = 1; x < width; x += 3) {
    let level = 0
    for (let j = Math.floor((x / width) * peaks.length); j < Math.min(peaks.length, ((x + 3) / width) * peaks.length); j++)
      level = Math.max(level, peaks[j])
    const h = Math.max(1.5, Math.pow(level, 0.64) * (height - 4))
    g.fillRect(x, (height - h) / 2, 1.7, h)
  }
}
const rows = new Map()
function updateTracks() {
  for (const a of project.tracks) {
    const r = rows.get(a.id)
    if (!r) continue
    r.name.textContent = a.name
    r.row.classList.toggle('sel', a.id === active)
    r.row.classList.toggle('off', a.mute || (!!solo && solo !== a.id))
    r.mute.setAttribute('aria-pressed', a.mute)
    r.mute.replaceChildren(icon(a.mute ? 'volume-x' : 'volume-2'))
    r.solo.setAttribute('aria-pressed', solo === a.id)
    r.clip.style.left = (100 * a.start) / scaleLength() + '%'
    r.clip.style.width = (100 * duration(a)) / scaleLength() + '%'
  }
}
function audition(a) {
  changed()
  solo = solo === a.id ? null : a.id
  if (solo && a.mute) {
    remember()
    a.mute = false
  }
  select(a.id)
  redrawMode()
  if (solo) {
    seek(a.start)
    if (!playing) toggle()
  } else {
    live?.levels(null)
  }
}
$('listen').onclick = () => audition(current())
function buildTracks() {
  rows.clear()
  $('tracks').replaceChildren()
  for (const a of project.tracks) {
    const row = el('div', $('tracks'), 'track')
    row.style.setProperty('--c', a.color)
    const head = el('div', row, 'trackName')
    head.onclick = () => select(a.id)
    el('span', head, 'avatar').append(icon(a.icon))
    const name = el('strong', head, '', a.name)
    const isolate = btn(head, 'solo', '独听', 'headphones', () => audition(a))
    const mute = btn(head, 'mute', '静音', 'volume-2', () => {
      remember()
      if (solo === a.id) solo = null
      a.mute = !a.mute
      live?.levels(listening())
      updateInspector()
      updateTracks()
      stage.draw()
      redrawMode()
    })
    const lane = el('div', row, 'lane')
    lane.onpointerdown = beginScrub
    const clip = el('div', lane, 'clip')
    clip.title = '拖动调整起始时间'
    for (const range of a.ranges || []) {
      const region = el('div', clip, 'gain-region')
      region.style.left = 100 * range.start / duration(a) + '%'
      region.style.width = 100 * (range.end - range.start) / duration(a) + '%'
      region.title = rangeText(a, range)
    }
    clip.onpointerdown = (e) => beginSlide(e, a)
    const canvas = el('canvas', clip, '')
    canvas.width = 0
    rows.set(a.id, { row, name, clip, canvas, mute, solo: isolate })
  }
  drawRuler()
  updateTracks()
  for (const a of project.tracks) waveform(rows.get(a.id).canvas, a)
}
function watchDrag(e, move, finish) {
  const node = e.currentTarget
  e.stopPropagation()
  e.preventDefault()
  node.setPointerCapture(e.pointerId)
  node.onpointermove = move
  node.onlostpointercapture = () => {
    node.onpointermove = node.onlostpointercapture = null
    finish()
  }
}
function beginScrub(e) {
  const box = $('ticks').getBoundingClientRect()
  const toTime = (event) => seek(((event.clientX - box.left) / box.width) * scaleLength())
  const wasPlaying = playing
  pause()
  toTime(e)
  watchDrag(e, toTime, () => {
    if (wasPlaying) toggle()
  })
}
$('ticks').onpointerdown = beginScrub
function beginSlide(e, a) {
  const start = a.start,
    startX = e.clientX
  const box = $('ticks').getBoundingClientRect()
  let sliding = false
  const wasPlaying = playing
  select(a.id)
  watchDrag(
    e,
    (event) => {
      const dx = event.clientX - startX
      if (!sliding && Math.abs(dx) < 3) return
      if (!sliding) {
        pause()
        remember()
        heldDuration = total()
        sliding = true
      }
      a.start = clamp(Math.round((start + (dx / box.width) * heldDuration) * 100) / 100, 0, 600 - duration(a))
      $('start').value = a.start.toFixed(2)
      updateTracks()
      readPosition()
      stage.draw()
    },
    () => {
      if (!sliding) {
        seek(((e.clientX - box.left) / box.width) * scaleLength())
        return
      }
      heldDuration = null
      changed()
      refresh()
      if (wasPlaying) toggle()
    },
  )
}
const timelineObserver = new ResizeObserver(() => {
  drawRuler()
  if (!stage) return
  for (const a of project.tracks) waveform(rows.get(a.id).canvas, a)
  drawClock()
})
timelineObserver.observe($('ticks'))
timelineObserver.observe($('tracks'))

// Project audio is embedded once per asset, including user imports.
const decoder = new OfflineAudioContext(1, 1, 48000)
async function decode(filename, data) {
  const raw = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
  const audio = await decoder.decodeAudioData(raw.buffer)
  if (audio.duration > 600) throw new Error('单条音频最长支持 10 分钟')
  const buffer = decoder.createBuffer(1, audio.length, audio.sampleRate)
  const mono = buffer.getChannelData(0)
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c)
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / audio.numberOfChannels
  }
  const peaks = new Float32Array(Math.min(3200, mono.length))
  let max = 0.0001
  for (let i = 0; i < mono.length; i++) {
    const index = Math.floor((i / mono.length) * peaks.length)
    peaks[index] = Math.max(peaks[index], Math.abs(mono[i]))
    max = Math.max(max, peaks[index])
  }
  for (let i = 0; i < peaks.length; i++) peaks[i] /= max
  return { buffer, filename, data, peaks }
}
async function monoAsset(name, samples, rate) {
  const bytes = new Uint8Array(pcmWav([samples], rate))
  let data = ''
  // 按 3 的倍数分段，只有末段会出现 Base64 补位。
  for (let i = 0; i < bytes.length; i += 0x6000) {
    data += btoa(String.fromCharCode(...bytes.subarray(i, i + 0x6000)))
  }
  return decode(name, data)
}
async function loadFile(file) {
  if (file.size > 80 * 1024 * 1024) throw new Error('单个文件最大支持 80 MB')
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
  return decode(file.name, data)
}
function newPos() {
  const locations = project.tracks.map((a) => position(a, clock))
  let best = [-2.3, 0, -2.3],
    score = 0
  for (let i = 0; i < 18; i++) {
    const angle = i * 2.4
    const radius = i % 2 ? 3.5 : 2.6
    const x = radius * Math.cos(angle),
      z = radius * Math.sin(angle)
    const separation = Math.min(...locations.map((p) => Math.hypot(x - p[0], z - p[2])))
    if (separation > score) {
      score = separation
      best = [x, 0, z]
    }
  }
  return best
}
let dialogMode
function dialog(mode) {
  dialogMode = mode
  $('menu').hidden = true
  $('dialogTitle').textContent = mode === 'add' ? '添加角色或音效' : '重命名舞台'
  $('promptLabel').textContent = mode === 'add' ? '音轨名称' : '舞台名称'
  $('newName').value = mode === 'add' ? '角色 ' + (project.tracks.length + 1) : project.name
  $('newName').maxLength = mode === 'add' ? 24 : 32
  $('sourceChoice').hidden = mode !== 'add'
  $('confirm').textContent = mode === 'add' ? '添加到舞台' : '确定'
  $('dialog').showModal()
  $('newName').select()
}
$('add').onclick = $('emptyAdd').onclick = () => dialog('add')
$('rename').onclick = () => dialog('rename')
$('cancel').onclick = () => $('dialog').close()
$('form').onsubmit = (e) => {
  e.preventDefault()
  const name = $('newName').value.trim()
  if (!name) return $('newName').focus()
  remember()
  if (dialogMode === 'add') {
    const audio = samples[$('clipType').value]
    solo = null
    addSource(name, audio, newPos(), Math.min(clock, 600 - audio.buffer.duration))
  } else project.name = name
  $('dialog').close()
  refresh()
  $('tracks').scrollTop = $('tracks').scrollHeight
}
let replaceId = null
function pickFile(replace) {
  replaceId = replace ? active : null
  $('audioFile').multiple = !replace
  $('audioFile').click()
}
$('import').onclick = () => pickFile(false)
$('replace').onclick = () => pickFile(true)
async function importFiles(list, id = null) {
  if (!list.length) return
  const original = project
  const typed = $('dialog').open ? $('newName').value.trim() : ''
  $('dialog').close()
  try {
    const sounds = []
    for (const f of list) sounds.push(await loadFile(f))
    if (project !== original) return notice('舞台已切换，请在当前舞台重新导入')
    if (id) {
      const a = project.tracks.find((a) => a.id === id)
      if (!a) return
      remember()
      a.audio = sounds[0]
      delete a.part
      delete a.ranges
      a.start = Math.min(a.start, 600 - duration(a))
      a.icon = 'audio-lines'
      if (solo) solo = id
    } else {
      remember()
      solo = null
      for (const audio of sounds) {
        const base = audio.filename.replace(/\.[^.]+$/, '')
        const name = sounds.length === 1 && typed && !/^角色 \d+$/.test(typed) ? typed : base
        addSource(name.slice(0, 24) || '音频', audio, newPos())
        current().icon = 'audio-lines'
      }
    }
    refresh()
    if (!id) $('tracks').scrollTop = $('tracks').scrollHeight
  } catch (err) {
    notice(err.name === 'Error' ? err.message : '音频读取失败，请尝试 WAV 或 MP3')
  }
}
$('audioFile').onchange = (e) => {
  importFiles([...e.target.files], replaceId)
  e.target.value = ''
}
window.ondragover = (e) => {
  e.preventDefault()
  if (e.dataTransfer.types.includes('Files')) $('drop').hidden = false
}
window.ondragleave = (e) => {
  if (!e.relatedTarget) $('drop').hidden = true
}
window.ondrop = (e) => {
  e.preventDefault()
  $('drop').hidden = true
  const files = [...e.dataTransfer.files]
  if (files.length === 1 && files[0].name.endsWith('.stage')) loadProject(files[0])
  else importFiles(files)
}

function download(blob, filename) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
function projectData() {
  const assets = [...new Set(project.tracks.map((a) => a.audio))]
  const tracks = project.tracks.map(({ audio, ...a }) => ({ ...a, audio: assets.indexOf(audio) }))
  return {
    format: 'voice-stage-1',
    name: project.name,
    spatial,
    loop,
    room: project.room,
    tracks,
    assets: assets.map(({ filename, data }) => ({ filename, data })),
  }
}
$('save').onclick = () => {
  download(new Blob([JSON.stringify(projectData())], { type: 'application/json' }), project.name + '.stage')
}
async function readProject(data, draft = false) {
  if (data.format !== 'voice-stage-1' || !Object.hasOwn(rooms, data.room) || typeof data.name !== 'string') throw Error()
  const assets = []
  for (const asset of data.assets) assets.push(await decode(String(asset.filename), asset.data))
  const coords = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)
  const tracks = data.tracks.map((a) => {
    if (
      !Number.isInteger(a.audio) ||
      !assets[a.audio] ||
      !coords(a.from) ||
      (a.to && !coords(a.to)) ||
      (a.via && !coords(a.via)) ||
      !Number.isFinite(a.start) ||
      !Number.isFinite(a.db) ||
      !palette.includes(a.color) ||
      !['mic', 'footprints', 'cloud-rain', 'audio-lines', 'mosquito', 'hand'].includes(a.icon) ||
      (a.stops != null && (!a.to || a.via)) ||
      typeof a.name !== 'string'
    )
      throw Error()
    const audio = assets[a.audio]
    const id = draft ? a.id : ++serial
    serial = Math.max(serial, id)
    return {
      audio,
      id,
      name: a.name.slice(0, 24),
      from: bounded(a.from),
      to: a.to ? bounded(a.to) : null,
      via: a.to && a.via ? bounded(a.via) : null,
      ...(a.stops != null ? { stops: pathStops(a.stops) } : {}),
      ...(a.ranges?.length ? { ranges: gainRanges(a.ranges, audio.buffer.duration) } : {}),
      ...(typeof a.part === 'string' && Object.hasOwn(parts, a.part) ? { part: a.part } : {}),
      start: clamp(a.start, 0, 600 - audio.buffer.duration),
      db: clamp(a.db, -36, 12),
      icon: a.icon,
      color: a.color,
      mute: !!a.mute,
    }
  })
  return { name: data.name.slice(0, 32), tracks, room: data.room }
}
async function loadProject(file) {
  if (!file) return
  try {
    const data = JSON.parse(await file.text())
    const next = await readProject(data)
    remember()
    pause()
    project = next
    clock = 0
    spatial = data.spatial !== false
    loop = data.loop !== false
    solo = null
    active = project.tracks[0]?.id
    refresh()
  } catch {
    notice('工程读取失败，请选择声音舞台保存的 .stage 文件')
  }
}
$('projectFile').onchange = (e) => {
  loadProject(e.target.files[0])
  e.target.value = ''
}
$('open').onclick = () => $('projectFile').click()
$('projects').onclick = (e) => {
  e.stopPropagation()
  $('menu').hidden = !$('menu').hidden
  $('projects').setAttribute('aria-expanded', !$('menu').hidden)
}
function closeMenu() {
  $('menu').hidden = true
  $('projects').setAttribute('aria-expanded', false)
}
document.addEventListener('click', closeMenu)
for (const btn of [$('blank'), ...document.querySelectorAll('[data-demo]')])
  btn.onclick = () => {
    remember()
    pause()
    loadDemo(btn.dataset.demo)
  }
let exporting = false
$('export').onclick = async () => {
  if (exporting || !project.tracks.length) return
  const saved = snapshot()
  const button = $('export')
  exporting = true
  button.textContent = '正在渲染…'
  button.disabled = true
  try {
    if (saved.solo) {
      const part = saved.project.tracks.find((a) => a.id === saved.solo)
      saved.project.tracks = [{ ...part, start: 0 }]
    }
    const blob = await renderWav(saved.project, saved.spatial, saved.solo)
    const name = saved.project.name + (saved.spatial ? ' · 空间声' : ' · 居中') + (saved.solo ? ' · 独听' : '')
    download(blob, name + '.wav')
    notice('已生成双声道 WAV · 48 kHz')
  } catch (e) {
    console.error(e)
    notice('渲染失败，请缩短音频或减少音轨后再试')
  } finally {
    exporting = false
    redrawMode()
    button.disabled = !project.tracks.length
  }
}
document.onkeydown = (e) => {
  if ($('dialog').open || $('director').open || e.target.matches('input,select,textarea')) return
  if (e.key === 'Escape') closeMenu()
  if (e.target.closest('.grip, .splitter') && e.code === 'Space') return
  if (e.code === 'Space') {
    e.preventDefault()
    if (!e.repeat) toggle()
  }
  if (e.metaKey || e.ctrlKey) {
    if (e.code === 'KeyZ') {
      e.preventDefault()
      $(e.shiftKey ? 'redo' : 'undo').click()
    } else if (e.code === 'KeyS') {
      e.preventDefault()
      $('save').click()
    }
  }
}
// 只有工作台能提供模型和对话通道。独立打开的离线页面不发送网络请求。
let host, revision, disposeDirector
function changed() {
  if (!host) return
  revision = crypto.getRandomValues(new Uint32Array(4)).join('-')
  host.changed()
}
function readStage() {
  const view = {
    name: project.name, selected: active ?? null, room: project.room,
    history: { undo: history.at(-1)?.source ?? null, redo: future.at(-1)?.source ?? null },
    tracks: project.tracks.map((a) => ({
      id: a.id, name: a.name, from: a.from, to: a.to, via: a.via ?? null,
      ...(a.stops ? { stops: a.stops } : {}),
      ...(a.ranges?.length ? { ranges: a.ranges } : {}),
      db: a.db, start: a.start, mute: a.mute, duration: duration(a),
    })),
  }
  const time = timeNow()
  view.cursor = stageCursor({ time, playing, spatial, solo: listening(), position: current() && position(current(), time) }, view)
  return { revision, view }
}
function applyPlan(message) {
  if (!ready || message.revision !== revision) throw new Error('舞台已变化，已保留手动编辑，请重新编排')
  const view = readStage().view
  const transport = message.transport && stageTransport(view, message.transport, !!message.plan)
  if (message.plan) {
    const { ops, room } = stagePlan(view, message.scope, message.plan)
    const selected = active
    const practice = practicing
    const handle = view.cursor.handle
    remember('ai')
    for (const { id, sample, name, ...patch } of ops) {
      if (sample) addSource(name, samples[sample], patch.from)
      const track = sample ? current() : project.tracks.find((t) => t.id === id)
      Object.assign(track, patch)
    }
    if (room) project.room = room
    if (selected) active = selected
    spatial = true
    // 改了当前点的时间也跟着这个点，方便连续说“再近一点”。
    const stop = current()?.stops?.[handle - 1]
    if (!playing && stop) clock = current().start + stop.at * duration(current())
    refresh()
    if (practice && current()?.stops) {
      practicing = true
      updateSkit()
    }
    const summary = message.scope === 'selected' ? current().name
      : [ops.length && ops.length + ' 条音轨', room && '场景混响'].filter(Boolean).join('和')
    notice('AI 已调整' + summary + '，可试听、拖动微调或撤销')
  }
  if (transport) controlStage(transport)
}
function controlStage({ type, start, end, solo: only }) {
  if (type === 'undo') return restore(history, future)
  if (type === 'redo') return restore(future, history)
  pause()
  changed()
  if (type === 'pause') return
  if (type === 'preview') {
    const focus = clock
    const id = only === undefined ? solo : only
    const track = project.tracks.find(t => t.id === id)
    const center = track ? clamp(clock, track.start, track.start + duration(track)) : clock
    const span = start === undefined ? previewSpan(track ? [track] : project.tracks, center, total()) : { start, end }
    if (track) {
      span.start = Math.max(track.start, span.start)
      span.end = Math.min(track.start + duration(track), span.end)
    }
    span.end = Math.min(total(), span.end)
    if (span.start >= span.end) return notice('试听范围超出当前舞台')
    seek(span.start)
    preview = { ...span, focus, solo: id }
    if (only) notice('正在独听' + track.name + '，结束后恢复原来的试听设置')
  } else if (start !== undefined) seek(start)
  if (type !== 'seek') toggle()
}
function receivePlan(message) {
  if (!ready || $('dialog').open || $('director').open || edit || heldDuration ||
    document.querySelector(':active:is(.node, input, .clip), #name:focus, #start:focus')) return
  try {
    applyPlan(message)
    return true
  } catch (error) {
    notice(error.message)
    if (message.revision === revision) changed()
    return false
  }
}
async function init(draft, bridge) {
  setupLayout(notice, revealTrack)
  $('play').disabled = true
  const bytes = { home, steps, rain, lin, zhe, yu }
  for (const key of Object.keys(files)) {
    samples[key] = await decode(files[key] + '.wav', bytes[key])
    $('clipType').add(new Option(files[key], key))
  }
  $('clipType').value = 'lin'
  const spoken = await decode('三.mp3', three)
  const rate = spoken.buffer.sampleRate
  ;[samples.xiaoya, samples.laowang, samples.mosquito, samples.slap] = await Promise.all([
    decode('小雅对白.mp3', xiaoya),
    decode('老王对白.mp3', laowang),
    monoAsset('蚊子飞行.wav', mosquitoAudio(rate, spoken.buffer.getChannelData(0)), rate),
    monoAsset('拍手声.wav', clapAudio(rate), rate),
  ])
  stage = createStage($('scene'), {
    state: () => ({ tracks: project.tracks, active, playing, time: clock, endpoint: endpoint(), solo: listening() }),
    select,
    icon,
    pickEndpoint,
    beginMove,
    move,
    endMove,
  })
  if (draft) {
    const data = JSON.parse(draft)
    project = await readProject(data, true)
    revision = data.revision
    active = project.tracks[data.selected]?.id
    clock = data.time
    spatial = data.spatial
    loop = data.loop !== false
    refresh()
  } else loadDemo('mosquito')
  ready = true
  if (bridge) {
    host = bridge
    if (!revision) changed()
    if (host.chat) {
      $('arrange').hidden = false
      $('arrange').title = '在 DSH 对话中编排声音舞台'
      $('arrange').onclick = async () => {
        if (document.fullscreenElement) await document.exitFullscreen()
        host?.chat()
      }
    } else disposeDirector = setupDirector({ arrange: host.arrange, read: readStage, apply: applyPlan })
  }
}

let ready = false
function closeStage() {
  disposeDirector?.()
  host = null
  if (!ready) return
  const data = projectData()
  data.revision = revision
  data.selected = project.tracks.indexOf(current())
  data.time = timeNow()
  pause()
  context?.close()
  stage.dispose()
  ready = false
  return JSON.stringify(data)
}

const expand = $('expand')
expand.hidden = !document.fullscreenEnabled
expand.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    notice('当前窗口无法进入全屏')
  }
}
document.onfullscreenchange = () => {
  const full = !!document.fullscreenElement
  expand.replaceChildren(icon(full ? 'minimize-2' : 'maximize-2'))
  expand.title = full ? '退出舞台全屏' : '仅舞台全屏'
}
if (window === window.top) {
  init().catch((error) => {
    console.error(error)
    $('notice').textContent = '舞台初始化失败，请在支持 WebGL 2 和 Web Audio 的浏览器打开'
    $('notice').hidden = false
  })
} else {
  window.voiceStage = { start: init, close: closeStage, read: readStage, receive: receivePlan,
    preview: () => controlStage({ type: playing ? 'pause' : 'preview' }) }
}
