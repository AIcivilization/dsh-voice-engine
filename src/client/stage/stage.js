import * as T from 'three'
import { maxPathStops } from '../../../lib/stage-plan.js'
import { clamp, position, duration, pathControls, onPath } from './mix'
const vec = (x, y, z) => new T.Vector3(x, y, z)
const deck = -0.95
const flat = (color, opacity = 1) =>
  new T.MeshBasicMaterial({
    color,
    opacity,
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
  })
function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geometry, material)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
function lines(parent, points, color, opacity, segments = false, dash = false) {
  const material = dash ? new T.LineDashedMaterial({ dashSize: 0.073, gapSize: 0.07 }) : new T.LineBasicMaterial()
  material.color.set(color)
  material.transparent = true
  material.depthWrite = false
  material.opacity = opacity
  const Type = segments ? T.LineSegments : T.Line
  const obj = new Type(new T.BufferGeometry().setFromPoints(points), material)
  if (dash) obj.computeLineDistances()
  parent.add(obj)
  return obj
}
function ring(parent, r, width, color, opacity, y = 0) {
  const m = mesh(parent, new T.RingGeometry(r - width, r, 180), flat(color, opacity), 0, y)
  m.rotation.x = -Math.PI / 2
  return m
}
function radial() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [offset, color] of [
    [0, '#fff'],
    [0.26, '#ffffffae'],
    [0.56, '#ffffff35'],
    [1, '#ffffff00'],
  ])
    g.addColorStop(offset, color)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(c)
}
const glowMap = radial()
function shine(parent, color, size, opacity, ground = false) {
  const material = flat(color, opacity)
  material.map = glowMap
  material.blending = T.AdditiveBlending
  const m = mesh(parent, new T.PlaneGeometry(size, size), material)
  if (ground) m.rotation.x = -Math.PI / 2
  return m
}
function buildTable(scene) {
  const floor = new T.Group()
  scene.add(floor)
  floor.position.y = deck
  const grid = mesh(
    floor,
    new T.PlaneGeometry(50, 50),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `varying vec2 xy;
    void main(){xy=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 xy;
    void main(){
      float r=length(xy);
      vec2 d=abs(fract(xy+.5)-.5)/max(fwidth(xy),vec2(.0001));
      float line=1.-smoothstep(.15,.86,min(d.x,d.y));
      float dotA=1.-smoothstep(.4,1.55,length(d));
      float fade=1.-smoothstep(4.,10.5,r);
      gl_FragColor=vec4(.32,.45,.6,(line*.125 + dotA*.26)*fade);
    }`,
    }),
  )
  grid.rotation.x = -Math.PI / 2
  ring(floor, 5, 5, 0x4274a2, 0.067)
  ring(floor, 5, 0.018, 0x7493b6, 0.65)
  ring(floor, 4.77, 0.012, 0x8fa9ca, 0.27)
  ring(floor, 5.01, 0.016, 0x44617d, 0.35, -0.1)
  for (let r = 1; r <= 4; r++) ring(floor, r, 0.014, 0x79a3cb, r === 1 ? 0.51 : 0.36)
  const ticks = [],
    major = [],
    axes = []
  for (let i = 0; i < 144; i++) {
    const a = (i * Math.PI) / 72
    const p = (r) => vec(r * Math.sin(a), 0.01, r * Math.cos(a))
    const big = !(i % 6)
    ;(big ? major : ticks).push(p(big ? 4.76 : 4.88), p(4.99))
    if (i % 36 === 0) axes.push(p(0.82), p(5.08))
  }
  lines(floor, ticks, 0x85aacd, 0.5, true)
  lines(floor, major, 0xe3edff, 0.87, true)
  lines(floor, axes, 0x8fb6dc, 0.52, true)
  const cone = mesh(
    floor,
    new T.RingGeometry(0.74, 3.2, 80, 1, Math.PI * 0.38, Math.PI * 0.24),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `varying float a;void main(){a=length(position.xy);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying float a;void main(){gl_FragColor=vec4(.58,.84,1.,.22*pow(1.-smoothstep(.65,3.2,a),1.8));}`,
    }),
  )
  cone.rotation.x = -Math.PI / 2
  const arrow = mesh(floor, new T.ConeGeometry(0.135, 0.32, 3), flat(0xe5f5ff), 0, 0.025, -1.13)
  arrow.rotation.x = -Math.PI / 2
  ring(floor, 0.81, 0.027, 0xd7eaff, 0.84)
  ring(floor, 0.71, 0.71, 0xaccbe9, 0.095)
  shine(floor, 0x72cafe, 2.9, 0.21, true)
  const shadow = mesh(floor, new T.PlaneGeometry(1.7, 1.4), flat(0x000715, 0.85), 0, 0.04, 0.08)
  shadow.material.map = glowMap
  shadow.rotation.x = -Math.PI / 2
  const ears = new T.Group()
  scene.add(ears)
  ears.position.y = -0.04
  const ivory = new T.MeshStandardMaterial({ color: 0xe9f2ff, metalness: 0.17, roughness: 0.34 })
  const navy = new T.MeshStandardMaterial({ color: 0x24354a, metalness: 0.28, roughness: 0.48 })
  const metal = new T.MeshStandardMaterial({ color: 0x9db2c6, metalness: 0.55, roughness: 0.36 })
  const band = mesh(ears, new T.TorusGeometry(0.45, 0.068, 24, 80, Math.PI), ivory)
  band.scale.z = 1.75
  const pad = mesh(ears, new T.TorusGeometry(0.397, 0.05, 24, 80, Math.PI), navy)
  pad.scale.z = 1.9
  for (const side of [-1, 1]) {
    const unit = new T.Group()
    unit.position.set(side * 0.425, -0.17, 0)
    unit.rotation.z = -side * 0.11
    ears.add(unit)
    for (const [x, r, w, mat] of [
      [-0.092, 0.248, 0.099, navy],
      [0.008, 0.254, 0.074, metal],
      [0.077, 0.24, 0.102, ivory],
      [0.155, 0.176, 0.039, ivory],
    ]) {
      const m = mesh(unit, new T.SphereGeometry(1, 40, 26), mat, x * side)
      m.scale.set(w, r, r * 0.82)
    }
    mesh(unit, new T.CapsuleGeometry(0.047, 0.22, 8, 20), ivory, side * 0.05, 0.156)
  }
  scene.add(new T.HemisphereLight(0xe6f4ff, 0x486182, 1.72))
  const key = new T.DirectionalLight(0xfff8ef, 2.3)
  key.position.set(-4, 7, 3)
  const back = new T.DirectionalLight(0xa2ceff, 2.4)
  back.position.set(5, 5, -5)
  scene.add(key, back)
}
function orb(color) {
  const group = new T.Group()
  const glow = shine(group, color, 2.42, 0.33)
  const shell = new T.ShaderMaterial({
    uniforms: { paint: { value: new T.Color(color) } },
    vertexShader: `varying vec3 n;void main(){n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 n;uniform vec3 paint;
      void main(){
        vec3 v=normalize(n);
        float edge=pow(1.-max(0.,v.z),1.8);
        float light=pow(max(0.,dot(v,normalize(vec3(-.44,.78,.45)))),17.);
        float inner=1.-smoothstep(0.,.86,length(v.xy));
        vec3 col=paint*(.44+.29*v.y+.55*edge-.25*inner)+.012;
        col+=light*(paint*.55+.35)+edge*.36;
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
  const sphere = mesh(group, new T.SphereGeometry(0.4, 48, 30), shell)
  const halo = mesh(group, new T.RingGeometry(0.475, 0.491, 100), flat(color, 0.96))
  const pulse = mesh(group, new T.RingGeometry(0.5, 0.52, 100), flat(color, 0.7))
  group.userData = { halo, glow, pulse, sphere }
  return group
}
function free(group) {
  group.removeFromParent()
  group.traverse((m) => {
    m.geometry?.dispose()
    m.material?.dispose()
  })
}
function dom(parent, cls, text = '') {
  const node = document.createElement('div')
  node.className = cls
  node.textContent = text
  parent.append(node)
  return node
}
function place(node, x, y) {
  node.style.left = x + 'px'
  node.style.top = y + 'px'
}
function linePoints(line, a, b) {
  line.geometry.setFromPoints([a, b])
  line.geometry.computeBoundingSphere()
  line.computeLineDistances()
}

export function createStage(root, api) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.domElement.className = 'webgl'
  root.append(renderer.domElement)
  const scene = new T.Scene()
  buildTable(scene)
  const nodes = new Map()
  const directions = [
    ['前', 0, -5.41],
    ['右', 5.41, 0],
    ['后', 0, 5.38],
    ['左', -5.41, 0],
  ].map(([text, x, z]) => ({ label: dom(root, 'marker' + (text === '前' ? ' front' : ''), text), p: vec(x, deck, z) }))
  const listener = dom(root, 'marker ear', '听众')
  const elevation = new T.Group()
  scene.add(elevation)
  const guides = []
  for (let y = -3; y <= 3; y++) {
    lines(elevation, [vec(-5, y, 0), vec(5, y, 0)], 0x85aacd, y === 0 ? 0.65 : 0.24, false, true)
    const label = dom(root, 'marker', y === 0 ? '耳高' : (y > 0 ? '+' : '') + y + ' m')
    guides.push({ label, p: vec(-5.54, y, 0) })
  }
  for (let x = -5; x <= 5; x++) {
    lines(elevation, [vec(x, -3, 0), vec(x, 3, 0)], 0x85aacd, 0.16)
  }
  const targets = Array.from({ length: maxPathStops + 2 }, (_, index) => {
    const target = dom(root, 'node target')
    const label = dom(target, 'tag')
    target.hidden = true
    target.onpointerdown = (e) => {
      api.pickEndpoint(index)
      begin(e, api.state().active, 'move')
    }
    return { target, label }
  })
  const points = Array.from({ length: 97 }, () => new T.Vector3())
  const path = lines(scene, points, 0xffffff, 0.97, false, true)
  const pointer = mesh(scene, new T.ConeGeometry(0.075, 0.21, 12), flat(0xffffff))
  const perspective = new T.PerspectiveCamera(30, 1, 0.1, 110)
  const ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 110)
  const angles = [
    [0.07, 0.57],
    [0, Math.PI / 2],
    [0, 0],
  ]
  let [yaw, pitch] = angles[0]
  let camera = perspective,
    zoom = 1,
    unit,
    width,
    height,
    drag,
    mode = 0
  function updateCamera() {
    width = root.clientWidth
    height = root.clientHeight
    const mobile = width < 650
    const overhead = mode === 1
    camera = mode === 0 ? perspective : ortho
    const usable = height - (mobile ? 88 : 93)
    const floorHeight = 11.2 * Math.sin(pitch)
    unit = Math.min((width - (mobile ? 25 : 70)) / 11.6, usable / Math.max(7.7, floorHeight + 1.1 * Math.cos(pitch))) * zoom
    const radius = 23
    const center = vec(0, overhead ? 0 : mode === 2 ? 0 : deck + 0.32, 0)
    if (camera === ortho) {
      camera.right = width / (2 * unit)
      camera.left = -camera.right
      camera.top = height / (2 * unit)
      camera.bottom = -camera.top
    } else {
      camera.aspect = width / height
      camera.fov = (2 * Math.atan(height / (2 * unit * radius)) * 180) / Math.PI
    }
    // 给小品字幕和练习按钮留出舞台底部的空间。
    if (document.getElementById('skit').hidden) camera.clearViewOffset()
    else camera.setViewOffset(width, height, 0, 14, width, height)
    camera.position.setFromSphericalCoords(radius, Math.PI / 2 - pitch, yaw).add(center)
    camera.up.set(-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch))
    camera.lookAt(center)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    document.getElementById('moveHint').textContent = pitch < 0.16 ? '拖动声源左右升降' : '拖动声源移位'
  }
  function screen(p) {
    const v = p.clone().project(camera)
    return { x: ((v.x + 1) * width) / 2, y: ((1 - v.y) * height) / 2 }
  }
  function createNode(a) {
    const group = new T.Group()
    scene.add(group)
    const ball = orb(a.color)
    const floor = new T.Group()
    group.add(ball, floor)
    ring(floor, 0.394, 0.022, a.color, 0.87)
    ring(floor, 0.384, 0.38, a.color, 0.19)
    ring(floor, 0.075, 0.075, a.color, 1)
    shine(floor, a.color, 1.87, 0.29, true)
    const pole = lines(group, [vec(0, 0, 0), vec(0, 1, 0)], a.color, 0.85, false, true)
    const node = dom(root, 'node')
    node.style.setProperty('--c', a.color)
    const symbol = dom(node, 'symbol')
    symbol.append(api.icon(a.icon))
    const tag = dom(node, 'tag')
    const handle = dom(node, 'handle')
    handle.append(api.icon('move-vertical'))
    handle.title = '上下拖动调整高度'
    node.onpointerdown = (e) => begin(e, a.id, e.target.closest('.handle') ? 'height' : 'move')
    return { group, ball, floor, pole, node, tag, symbol, handle }
  }
  function rebuild() {
    for (const item of nodes.values()) {
      item.node.remove()
      free(item.group)
    }
    nodes.clear()
    for (const a of api.state().tracks) nodes.set(a.id, createNode(a))
    if (width) updateCamera()
    draw()
  }
  function draw() {
    if (!width) return
    const { tracks, active, playing, time, endpoint, solo } = api.state()
    const small = width < 650 || height < 395
    for (const { p, label } of directions) {
      const here = screen(p)
      label.hidden = mode === 2 || (pitch < 0.14 && Math.abs(p.x * Math.cos(yaw) - p.z * Math.sin(yaw)) < 1)
      place(label, here.x, here.y)
    }
    elevation.visible = mode === 2
    for (const guide of guides) {
      guide.label.hidden = !elevation.visible
      if (elevation.visible) {
        const s = screen(guide.p)
        place(guide.label, s.x, s.y)
      }
    }
    const origin = screen(vec(0, deck, 0.5))
    place(listener, origin.x, origin.y + 13)
    for (const { target } of targets) target.hidden = true
    path.visible = pointer.visible = false
    for (const a of tracks) {
      const item = nodes.get(a.id)
      if (!item) continue
      const { ball, node, group, floor, pole, tag, symbol, handle } = item
      const chosen = a.id === active
      const other = chosen && a.to
      const muted = a.mute || (solo && solo !== a.id)
      const progress = time - a.start
      const sounding = playing && !muted && progress >= 0 && progress < duration(a)
      const intensity = sounding ? a.audio.peaks[Math.floor((progress / duration(a)) * a.audio.peaks.length)] || 0 : 0
      const p = vec(...position(a, time))
      const here = screen(p)
      const scalePx = mode === 0 ? (unit * 23) / -p.clone().applyMatrix4(camera.matrixWorldInverse).z : unit
      const size = clamp(0.4 * scalePx, small ? 16 : 20, 44)
      ball.position.copy(p)
      ball.quaternion.copy(camera.quaternion)
      ball.scale.setScalar(size / (0.4 * scalePx))
      const { halo, pulse, glow, sphere } = ball.userData
      halo.visible = chosen
      pulse.visible = intensity > 0.01
      pulse.scale.setScalar(1.09 + intensity * 0.48)
      pulse.material.opacity = 0.25 + intensity * 0.47
      glow.material.opacity = muted ? 0.08 : 0.32 + intensity * 0.56
      sphere.material.uniforms.paint.value.set(a.color).multiplyScalar(muted ? 0.24 : 1)
      floor.position.set(p.x, deck + 0.008, p.z)
      linePoints(pole, floor.position, p)
      node.classList.toggle('selected', chosen)
      node.classList.toggle('silent', !!muted)
      node.classList.toggle('sounding', intensity > 0.02)
      node.style.zIndex = chosen ? 4 : 2
      node.style.width = node.style.height = 2 * size + 'px'
      symbol.style.width = symbol.style.height = size * 1.05 + 'px'
      if (tag.textContent !== a.name) tag.textContent = a.name
      handle.hidden = !chosen
      place(node, here.x, here.y)
      place(handle, here.x > width - 65 ? -19 : 2 * size + 20, size)
      const tagAbove = here.y + size + 42 > height - 18 || (p.y > 1 && !a.to && here.y > size + 36 && scalePx < 58)
      const side = here.x < width / 2 ? -1 : 1
      if (height < 410 && width > 470 && !a.to && !chosen && Math.abs(here.x - width / 2) + size + 82 < width / 2) {
        place(tag, size + side * (size + 35), size)
      } else place(tag, size, tagAbove ? -19 : 2 * size + 19)
      if (other) {
        points.forEach((v, i) => v.fromArray(onPath(a, i / (points.length - 1))))
        path.material.color.set(a.color)
        path.geometry.setFromPoints(points)
        path.geometry.computeBoundingSphere()
        path.computeLineDistances()
        path.visible = true
        const arrow = (points.length - 1) / 4
        const direction = points[arrow + 1].clone().sub(points[arrow - 1])
        pointer.visible = direction.length() > 0.015
        pointer.position.copy(points[arrow])
        pointer.quaternion.setFromUnitVectors(vec(0, 1, 0), direction.normalize())
        pointer.material.color.set(a.color)
        pointer.scale.setScalar(Math.max(1, 55 / unit))
        if (!playing) {
          pathControls(a).forEach(({ index, point, label: caption }) => {
            if (endpoint === index) return
            const { target, label } = targets[index]
            const tip = screen(vec(...point))
            if (Math.hypot(here.x - tip.x, here.y - tip.y) < size + 14) return
            const numbered = !!a.stops && index > 1
            target.classList.toggle('numbered', numbered)
            label.textContent = small && a.stops ? caption[0] : caption
            target.title = '拖动' + (numbered ? '途经点 ' : '') + caption
            target.style.setProperty('--c', a.color)
            target.hidden = false
            place(target, tip.x, tip.y)
            if (a.stops && index <= 1) place(label, tip.x < width / 2 ? -15 : 37, 11)
            else place(label, 11, numbered ? 11 : tip.y > height - 65 ? -13 : 37)
            target.style.zIndex = 3
          })
        }
      }
    }
    renderer.render(scene, camera)
  }
  const ray = new T.Raycaster()
  function intersect(e, plane) {
    const bounds = root.getBoundingClientRect()
    ray.setFromCamera(
      new T.Vector2((2 * (e.clientX - bounds.left)) / width - 1, 1 - (2 * (e.clientY - bounds.top)) / height),
      camera,
    )
    return ray.ray.intersectPlane(plane, new T.Vector3())
  }
  function begin(e, id, type) {
    if (e.button !== 0 || drag) return
    e.preventDefault()
    root.setPointerCapture(e.pointerId)
    if (id) api.select(id)
    if (e.shiftKey && id) type = 'height'
    drag = { type, id, pointer: e.pointerId, x: e.clientX, y: e.clientY, yaw, pitch }
    if (id) {
      const { tracks, time } = api.state()
      const a = tracks.find((t) => t.id === id)
      const center = vec(...position(a, time))
      const vertical = type === 'height' || pitch < 0.16
      const normal = vertical ? vec(Math.sin(yaw), 0, Math.cos(yaw)) : vec(0, 1, 0)
      const plane = new T.Plane().setFromNormalAndCoplanarPoint(normal, center)
      Object.assign(drag, { center, plane, grab: intersect(e, plane), vertical })
    }
  }
  renderer.domElement.onpointerdown = (e) => begin(e, null, 'orbit')
  root.onpointermove = (e) => {
    if (!drag || e.pointerId !== drag.pointer) return
    const { x, y, plane, center, grab, type, vertical } = drag
    const dx = e.clientX - x,
      dy = e.clientY - y
    if (!drag.moved && Math.hypot(dx, dy) < 3) return
    if (type === 'orbit') {
      yaw = drag.yaw - dx * 0.008
      pitch = clamp(drag.pitch + dy * 0.007, 0.03, Math.PI / 2)
      mode = 0
      redrawCamera()
      return
    }
    if (!drag.moved) {
      api.beginMove()
      drag.moved = true
    }
    const hit = intersect(e, plane)
    const p = center.clone()
    if (type === 'height') {
      const cameraZ = -center.clone().applyMatrix4(camera.matrixWorldInverse).z
      p.y -= (dy / (unit * Math.max(0.55, Math.cos(pitch)))) * (mode === 0 ? cameraZ / 23 : 1)
    } else if (hit && grab) {
      p.add(hit.sub(grab))
      if (!vertical) p.y = center.y
    }
    api.move(p.toArray())
  }
  function release(e) {
    if (drag?.pointer !== e.pointerId) return
    if (drag.moved) api.endMove()
    drag = null
  }
  root.onlostpointercapture = release
  root.onpointercancel = release
  function redrawCamera() {
    document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', +b.dataset.view === mode))
    updateCamera()
    draw()
  }
  function changeView(i) {
    mode = i
    zoom = 1
    ;[yaw, pitch] = angles[i]
    redrawCamera()
  }
  function changeZoom(factor) {
    zoom = clamp(zoom * factor, 0.57, 2.1)
    redrawCamera()
  }
  document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => changeView(+b.dataset.view)))
  document.getElementById('fit').onclick = () => changeView(0)
  document.getElementById('plus').onclick = () => changeZoom(1.14)
  document.getElementById('minus').onclick = () => changeZoom(1 / 1.14)
  root.addEventListener(
    'wheel',
    (e) => {
      if (window !== window.top && !document.fullscreenElement && !e.ctrlKey) return
      e.preventDefault()
      changeZoom(Math.exp(-e.deltaY * 0.001))
    },
    { passive: false },
  )
  const observer = new ResizeObserver(() => {
    renderer.setSize(root.clientWidth, root.clientHeight)
    redrawCamera()
  })
  observer.observe(root)
  function dispose() {
    observer.disconnect()
    free(scene)
    glowMap.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return { rebuild, draw, dispose }
}
