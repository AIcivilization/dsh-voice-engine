import { L, React, api, h, useEffect, useRef, useState } from '../core.js'
import { button } from './ui.js'

// 只共享随包的编辑器。各会话的工程独立保存在当前窗口，切页时释放音频和 WebGL。
let editor
const drafts = new WeakMap()

function loadEditor() {
  editor ??= api('soundStage').then(({ html }) => html).catch(error => {
    editor = null
    throw error
  })
  return editor
}

// 对话只接收当前会话的舞台摘要。编辑时立即更新，空闲时只用版本号查询新编排。
function connect(app, session, sessionId, panel) {
  let timer, synced, last, applied, stopped = false, syncing = false
  function detach() {
    if (!sessionId) return
    // 新宿主的折叠不卸载舞台。旧宿主切回对话时仍需保留最后一次选区。
    if (!panel.current && session.read().nav === 'stage') {
      if (last?.revision && last.revision !== synced) api('stageSync', { sessionId, ...last }).catch(() => {})
    } else if (synced) api('stageSync', { sessionId, revision: synced, close: true }).catch(() => {})
  }
  function schedule(delay = 120) {
    if (!sessionId || stopped) return
    clearTimeout(timer)
    timer = setTimeout(sync, delay)
  }
  async function sync() {
    if (stopped || syncing) return
    syncing = true
    const { revision, view } = app.read()
    const { cursor } = view
    let delay = 850
    if (revision !== synced || cursor.playing) {
      panel.current?.setFocus({ sessionId, cursor, selected: view.tracks.find(t => t.id === view.selected), preview: app.preview })
    }
    try {
      const result = await api('stageSync', {
        sessionId, revision, applied, live: true,
        ...(revision === synced ? { cursor } : { view }),
      }, 8000)
      applied = undefined
      synced = result.missing ? null : revision
      if (result.missing) delay = 120
      if (stopped) return
      if (result.pending && app.receive(result.pending)) applied = revision
    } catch {
      // 重连后重新登记，舞台内的编辑和试听不依赖轮询。
      synced = null
      delay = 3000
    } finally {
      syncing = false
      if (stopped) detach()
      else schedule(revision !== app.read().revision ? 80 : delay)
    }
  }
  return {
    changed: () => schedule(55),
    chat: panel.current ? () => panel.current.chat() : undefined,
    arrange: body => api('stageArrange', body, 160000),
    stop() {
      panel.current?.setFocus(null)
      last = app.read()
      stopped = true
      clearTimeout(timer)
      if (!syncing) detach()
    },
  }
}

export function SoundStage({ session, sessionId, panel }) {
  const latest = useRef(panel)
  latest.current = panel
  const [html, setHtml] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const stage = useRef(null)
  useEffect(() => {
    let mounted = true
    loadEditor().then(page => {
      if (mounted) setHtml(page)
    }).catch(e => { if (mounted) setError(e.message) })
    return () => { mounted = false }
  }, [attempt])

  React.useLayoutEffect(() => () => {
    stage.current?.bridge.stop()
    const draft = stage.current?.app.close()
    if (draft) drafts.set(session, draft)
    stage.current = null
  }, [session])

  function start(event) {
    const app = event.currentTarget.contentWindow.voiceStage
    if (!app) {
      setError(L('无法启动声音舞台，请检查浏览器是否支持 WebGL 2 和 Web Audio。', 'Sound Stage requires WebGL 2 and Web Audio.'))
      return
    }
    const bridge = connect(app, session, sessionId, latest)
    stage.current = { app, bridge }
    app.start(drafts.get(session), bridge).then(() => {
      if (stage.current?.app === app) bridge.changed()
      else app.close()
    }).catch(e => {
      bridge.stop()
      if (stage.current?.app === app) setError(e.message)
    })
  }

  if (error) return h('div', { className: 've-note ve-warn', role: 'alert' }, error,
    button(() => {
      stage.current = null
      setError('')
      setHtml('')
      setAttempt(value => value + 1)
    }, L('重试', 'Retry')))
  if (!html) return h('div', { role: 'status', className: 've-dim' }, L('正在加载声音舞台…', 'Loading Sound Stage…'))
  return h('iframe', { title: L('声音舞台', 'Sound Stage'), srcDoc: html, allowFullScreen: true, onLoad: start })
}
