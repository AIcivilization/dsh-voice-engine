/* global window, document, fetch, navigator, setTimeout, clearTimeout, setInterval, clearInterval, Audio, URL, AbortSignal, console */
// lib/client.js — 界面
//
// 手写单文件 bundle，没有构建链：供 DSH web 客户端的 ModuleLoader 注入（写法照 dsh-vps-manager）。
// 界面只做模型替代不了的事，一共三处：
//   settings.section           选对外开放的来源、填凭据、检测、设置（密钥不能经过对话）
//   sidebar.right.pane.tab     音色库：找音色、听、对比、设默认（模型听不到，这些只能人做）
//   conversation.composer.dock 模型推荐的候选，用户试听、对比后点选，选择发回对话
//
// 硬约束：界面崩了不能影响命令和 AI 工具，注册一律包在 try/catch 里。

window.__ModuleLoader__.load({
  id: 'dsh-voice-engine',
  factory: (require) => {
    const module = { exports: {} }
    const React = require('react')
    const { useCallback, useEffect, useRef, useState } = React
    const h = React.createElement

    // —— 界面语言：跟着 DSH ——
    let localeSvc = null
    function lang() {
      try {
        const active = localeSvc?.getLocale?.()?.active
        if (active) return String(active).toLowerCase().startsWith('zh') ? 'zh' : 'en'
      } catch {
        // 语言服务出错就看网页
      }
      const page = typeof document !== 'undefined' ? document.documentElement.lang : ''
      return !page || page.toLowerCase().startsWith('zh') ? 'zh' : 'en'
    }
    const L = (zh, en) => (lang() === 'zh' ? zh : en)

    // 跟随 DSH 主题，写死颜色会在浅色主题下变成黑块
    const T = {
      border: 'var(--dsw-alias-border-l3, rgba(127,127,127,0.24))',
      field: 'var(--dsw-alias-border-l4, rgba(127,127,127,0.32))',
      text: 'var(--dsw-alias-label-primary, inherit)',
      secondary: 'var(--dsw-alias-label-secondary, inherit)',
      tertiary: 'var(--dsw-alias-label-tertiary, #81858c)',
      layer: 'var(--dsw-alias-bg-layer-1, rgba(127,127,127,0.10))',
      danger: 'var(--dsw-alias-state-error-primary, #e5534b)',
      ok: 'var(--dsw-alias-state-success-primary, #2ea043)',
      accent: 'var(--primary, #3b82f6)',
    }
    const S = {
      card: { border: `0.5px solid ${T.border}`, borderRadius: 10, padding: 14, marginBottom: 12, color: T.text },
      title: { fontSize: 13, fontWeight: 600, marginBottom: 8 },
      muted: { fontSize: 12, color: T.secondary, lineHeight: 1.6 },
      input: { width: '100%', boxSizing: 'border-box', height: 30, padding: '0 8px', borderRadius: 7, border: `0.5px solid ${T.field}`, background: 'transparent', color: T.text, fontSize: 13 },
      button: { height: 28, padding: '0 11px', borderRadius: 7, border: `0.5px solid ${T.field}`, background: 'transparent', color: T.text, fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap' },
      primary: { height: 28, padding: '0 12px', borderRadius: 7, border: 'none', background: T.accent, color: '#fff', fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap' },
    }

    // —— 接口 ——
    const API = '/api/dsh-voice-engine'
    const AUDIO_API = '/api/dsh-voice-engine.audio'

    async function post(path, body, timeoutMs) {
      let res
      try {
        res = await fetch(path, {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'content-type': 'application/json', 'x-dsh-voice-engine-lang': lang() },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        })
      } catch (error) {
        if (error?.name === 'TimeoutError') throw new Error(L('等了太久没有回应，再试一次', 'No response for too long. Try again'))
        throw new Error(L('连不上 DSH，看看 DSH 还开着吗', 'Cannot reach DSH. Check that it is still running'))
      }
      return res
    }

    async function api(action, body = {}, timeoutMs = 30000) {
      const res = await post(API, { action, ...body }, timeoutMs)
      let data = null
      try {
        data = await res.json()
      } catch {
        throw new Error(res.status === 404 ? L('接口不存在：DSH 运行期间装的新版本要重启才生效', 'Not found. A version installed while DSH is running needs a restart') : `HTTP ${res.status}`)
      }
      if (!data?.ok) throw new Error([data?.error, data?.hint].filter(Boolean).join('。') || `HTTP ${res.status}`)
      return data
    }

    // —— 播放器：同时只响一个 ——
    const player = { audio: null, key: '', url: '', loading: false, listeners: new Set(), ended: [] }
    const notify = () => player.listeners.forEach((fn) => fn())

    function stopPlayer() {
      try {
        player.audio?.pause()
      } catch {
        // 没开始播放
      }
      if (player.url) URL.revokeObjectURL(player.url)
      player.audio = null
      player.url = ''
      player.key = ''
      player.loading = false
      for (const done of player.ended.splice(0)) done()
      notify()
    }

    /** 开始播放。返回这次实际扣了多少字、音频多长 */
    async function play(key, body) {
      if (player.key === key) {
        stopPlayer()
        return null
      }
      stopPlayer()
      player.key = key
      player.loading = true
      notify()
      try {
        const res = await post(AUDIO_API, body, 180000) // 本机 Ming 第一次要加载模型
        const type = res.headers.get('content-type') ?? ''
        if (!type.startsWith('audio/')) {
          const data = await res.json().catch(() => ({}))
          throw new Error([data.error, data.hint].filter(Boolean).join('。') || `HTTP ${res.status}`)
        }
        if (player.key !== key) return null // 等待期间用户点了别的
        player.url = URL.createObjectURL(await res.blob())
        player.audio = new Audio(player.url)
        player.audio.onended = stopPlayer
        await player.audio.play()
        player.loading = false
        notify()
        return { charged: Number(res.headers.get('x-xfyun-charged') ?? 0), durationMs: Number(res.headers.get('x-xfyun-duration-ms') ?? 0) || null }
      } catch (error) {
        if (player.key === key) stopPlayer()
        throw error
      }
    }

    /** 等当前这一段放完，连续试听用 */
    const untilStopped = () => new Promise((done) => {
      if (!player.key) done()
      else player.ended.push(done)
    })

    function usePlayer() {
      const [, force] = useState(0)
      useEffect(() => {
        const fn = () => force((n) => n + 1)
        player.listeners.add(fn)
        return () => player.listeners.delete(fn)
      }, [])
      return player
    }

    // —— 发回对话：同 dsh-vps-manager 的「让 AI 看看这个文件」——
    let composerOf = null
    function composerFor(sessionId) {
      try {
        return (sessionId && composerOf?.(sessionId)) || null
      } catch {
        return null
      }
    }
    const draftOf = (input) => {
      try {
        return String(input.snapshot?.draft ?? input.state?.get?.()?.draft ?? '').trim()
      } catch {
        return ''
      }
    }
    /** @returns 'sent' 发出去了；'draft' 输入框里有没发的话；'none' 拿不到输入框 */
    async function sendToChat(sessionId, text) {
      const input = composerFor(sessionId)
      if (!input) return 'none'
      if (draftOf(input)) return 'draft'
      input.setDraft(text)
      for (let i = 0; i < 20 && !draftOf(input); i += 1) await new Promise((r) => setTimeout(r, 25))
      if (!draftOf(input)) return 'none'
      await input.submit('queue')
      return 'sent'
    }

    const STATUS = {
      ok: () => ({ label: L('可用', 'Ready'), color: T.ok }),
      denied: () => ({ label: L('未授权', 'Not licensed'), color: T.danger }),
      unknown: () => ({ label: L('未试过', 'Untested'), color: T.tertiary }),
      unavailable: () => ({ label: L('用不了', 'Unavailable'), color: T.tertiary }),
    }
    const MAX_COMPARE = 5
    const TRY_TEXT = () => L('你好，这是我的声音。', 'Hello, this is my voice.')
    const LANGS = { zh: ['中文', 'Chinese'], en: ['英语', 'English'], yue: ['粤语', 'Cantonese'], ja: ['日语', 'Japanese'], ko: ['韩语', 'Korean'], fr: ['法语', 'French'], de: ['德语', 'German'], ru: ['俄语', 'Russian'], es: ['西班牙语', 'Spanish'], pt: ['葡萄牙语', 'Portuguese'], it: ['意大利语', 'Italian'], vi: ['越南语', 'Vietnamese'], th: ['泰语', 'Thai'], id: ['印尼语', 'Indonesian'], ms: ['马来语', 'Malay'], ar: ['阿拉伯语', 'Arabic'], hi: ['印地语', 'Hindi'], ug: ['维吾尔语', 'Uyghur'], bo: ['藏语', 'Tibetan'], ur: ['乌尔都语', 'Urdu'], el: ['希腊语', 'Greek'], nl: ['荷兰语', 'Dutch'], fa: ['波斯语', 'Persian'], pl: ['波兰语', 'Polish'] }
    const USE_CHIPS = () => [L('旁白', 'Narration'), L('新闻', 'News'), L('广告', 'Ads'), L('客服', 'Support'), L('角色', 'Character'), L('童声', 'Child')]
    const voiceMeta = (voice) => [voice.gender === 'male' ? L('男', 'M') : voice.gender === 'female' ? L('女', 'F') : voice.gender === 'child' ? L('童', 'Kid') : '', voice.dialect, voice.scene, voice.style].filter(Boolean).join(' · ')

    /** 听之前就说清楚花不花钱 */
    function costLabel({ voice, text, cost, heard }) {
      if (voice.free) return { text: heard ? L('听过，不扣钱', 'Free, cached') : voice.kind === 'local' ? L('免费 · 本机合成', 'Free · on this computer') : L('免费 · 联网合成', 'Free · online'), color: T.ok }
      if (!text && voice.hasSample) return { text: L('免费样音', 'Free sample'), color: T.ok }
      if (heard || cost?.cached) return { text: L('听过，不扣字', 'Cached, free'), color: T.ok }
      if (cost?.chars) return { text: L(`试听约扣 ${cost.chars} 字`, `About ${cost.chars} characters`), color: T.secondary }
      return { text: L('试听要合成，会扣字', 'Trial uses characters'), color: T.secondary }
    }

    /** 一行音色。text 是试听文字；没有文字时，有样音就放样音，没有就合成一句默认的 */
    function VoiceRow({ voice, text, cost, isDefault, onPick, pickLabel, compared, onCompare, onChanged, compact }) {
      const p = usePlayer()
      const [error, setError] = useState('')
      const [heard, setHeard] = useState(false)
      const [used, setUsed] = useState(null)
      const trial = text || (voice.hasSample ? '' : voice.trialText || TRY_TEXT())
      const key = `${voice.code}:${trial}`
      useEffect(() => {
        setHeard(false)
        setUsed(null)
      }, [trial])
      const onPlay = () => {
        setError('')
        play(key, trial ? { code: voice.code, text: trial } : { code: voice.code })
          .then((r) => {
            if (!r) return
            setUsed(r)
            if (trial) setHeard(true)
          })
          .catch((e) => {
            setError(e.message)
            onChanged?.()
          })
      }
      const playing = p.key === key
      const status = (STATUS[voice.status] ?? STATUS.unknown)()
      const price = costLabel({ voice, text: trial, cost: cost ?? voice.trial, heard })
      return h('div', { 'data-voice-voice': voice.code, style: { padding: '8px 0', borderBottom: `0.5px solid ${T.border}` } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
          h('button', { type: 'button', onClick: onPlay, disabled: voice.status === 'unavailable', 'aria-label': playing ? L('停止', 'Stop') : L('试听', 'Listen'), title: voice.status === 'unavailable' ? L('这个引擎现在用不了，看上面的说明', 'This engine is unavailable; see the note above') : price.text, style: { ...S.button, width: 30, padding: 0, flex: '0 0 auto', ...(voice.status === 'unavailable' ? { opacity: 0.4, cursor: 'default' } : {}) } }, playing ? (p.loading ? '…' : '■') : '▶'),
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('div', { style: { fontSize: 13, fontWeight: 500, color: T.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
              voice.name,
              isDefault ? h('span', { style: { marginLeft: 6, fontSize: 11, fontWeight: 400, color: T.accent } }, L('默认', 'Default')) : null,
              h('span', { style: { marginLeft: 6, fontSize: 11, fontWeight: 400, color: status.color } }, status.label)),
            compact ? null : h('div', { style: { fontSize: 11.5, color: T.secondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, voiceMeta(voice) || voice.code),
            h('div', { style: { fontSize: 11, color: price.color } },
              used ? [used.durationMs ? L(`${(used.durationMs / 1000).toFixed(1)} 秒 · `, `${(used.durationMs / 1000).toFixed(1)}s · `) : '', used.charged ? L(`刚扣 ${used.charged} 字`, `Used ${used.charged} characters`) : L('未扣字', 'Free')].join('') : price.text)),
          onCompare ? h('button', { type: 'button', onClick: () => onCompare(voice), 'aria-pressed': Boolean(compared), style: { ...S.button, flex: '0 0 auto', padding: '0 8px', ...(compared ? { borderColor: T.accent, color: T.accent } : {}) } }, compared ? L('已加入', 'Added') : L('对比', 'Compare')) : null,
          onPick ? h('button', { type: 'button', onClick: () => onPick(voice), style: { ...S.button, flex: '0 0 auto', padding: '0 8px' } }, pickLabel ?? L('选用', 'Use')) : null),
        error ? h('div', { style: { fontSize: 12, color: T.danger, marginTop: 4, lineHeight: 1.5 } }, error) : null)
    }

    /** 同一句话听几个音色。文字可改，花多少字先算好写在按钮上，点了才花 */
    function CompareList({ voices, initialText, isDefault, onPick, pickLabel, onRemove, onChanged }) {
      usePlayer()
      const [text, setText] = useState(initialText ?? '')
      const [plan, setPlan] = useState(null)
      const [error, setError] = useState('')
      const [running, setRunning] = useState(false)
      const cancel = useRef(false)
      const clean = text.trim()
      const codes = voices.map((v) => v.code).join()
      const refresh = useCallback(() => {
        if (!clean) {
          setPlan(null)
          setError('')
          return undefined
        }
        return api('trialPlan', { codes: voices.map((v) => v.code), text: clean }).then((r) => {
          setPlan(r)
          setError('')
        }).catch((e) => setError(e.message))
      }, [clean, codes])
      useEffect(() => {
        const timer = setTimeout(refresh, 300)
        return () => clearTimeout(timer)
      }, [refresh])
      const costOf = (code) => plan?.voices?.find((v) => v.code === code)
      const needText = !clean && voices.some((v) => !v.hasSample)
      const playable = voices.filter((v) => clean || v.hasSample)
      const playAll = async () => {
        setError('')
        setRunning(true)
        cancel.current = false
        try {
          for (const voice of playable) {
            if (cancel.current) break
            const r = await play(`${voice.code}:${clean}`, clean ? { code: voice.code, text: clean } : { code: voice.code })
            if (r === null) break
            await untilStopped()
          }
        } catch (e) {
          setError(`${e.message}`)
          onChanged?.()
        } finally {
          setRunning(false)
          refresh()
        }
      }
      const stopAll = () => {
        cancel.current = true
        stopPlayer()
      }
      const charge = plan?.charge ?? 0
      return h('div', { 'data-voice-compare': '' },
        h('textarea', { value: text, rows: 2, onChange: (e) => setText(e.target.value), placeholder: L('写一句你的文案，用它来对比。不写就放免费样音', 'Type a line to compare with. Leave empty to play free samples'), style: { ...S.input, height: 'auto', padding: '6px 8px', resize: 'vertical', lineHeight: 1.5 } }),
        voices.map((voice) => h('div', { key: voice.code, style: { display: 'flex', alignItems: 'center', gap: 6 } },
          h('div', { style: { flex: 1, minWidth: 0 } }, h(VoiceRow, { voice, text: clean, cost: costOf(voice.code), isDefault: isDefault?.(voice), onPick, pickLabel, onChanged, compact: Boolean(onRemove) })),
          onRemove ? h('button', { type: 'button', 'aria-label': L('移出对比', 'Remove'), onClick: () => onRemove(voice), style: { ...S.button, flex: '0 0 auto', width: 26, padding: 0 } }, '×') : null)),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' } },
          running
            ? h('button', { type: 'button', onClick: stopAll, style: S.button }, L('停止', 'Stop'))
            : h('button', { type: 'button', onClick: playAll, disabled: !playable.length || Boolean(error), style: { ...S.primary, ...(!playable.length || error ? { opacity: 0.45, cursor: 'default' } : {}) } },
                clean ? (charge ? L(`连续试听（约扣 ${charge} 字）`, `Play all (about ${charge} characters)`) : L('连续试听（不扣字）', 'Play all (free)')) : L('连续放样音（免费）', 'Play samples (free)')),
          needText ? h('span', { style: S.muted }, L('没有样音的音色要写一句才能听', 'Voices without a sample need text')) : null,
          null),
        error ? h('div', { style: { fontSize: 12, color: T.danger, marginTop: 6, lineHeight: 1.5 } }, error) : null)
    }

    const pickText = (voice) => L(`我选 ${voice.name}（${voice.code}）`, `I choose ${voice.name} (${voice.code})`)
    const SEND_ERROR = {
      draft: () => L('输入框里有没发的话，先发出去或清空，再点一次', 'The input box has unsent text. Send or clear it, then try again'),
      none: () => L('没能写入对话，请手动告诉 AI 你的选择', 'Could not write to the conversation. Tell the AI your choice directly'),
    }

    // —— 打开音色库：/voice-list 和模型都能触发，界面轮询时取走 ——
    let openSidebar = null
    const library = { query: null, listeners: new Set() }
    function openLibrary(request) {
      try {
        openSidebar?.()
      } catch (error) {
        console.warn('[dsh-voice-engine] 打不开右侧栏', error)
      }
      if (request?.query !== undefined) {
        library.query = request.query
        library.listeners.forEach((fn) => fn())
      }
    }

    // —— 输入框下方：模型请用户选音色时才出现 ——
    function PickerDock(props) {
      const sessionId = props?.sessionId ? String(props.sessionId) : ''
      const [pending, setPending] = useState(null)
      const [error, setError] = useState('')
      useEffect(() => {
        if (!sessionId) return undefined
        let alive = true
        const poll = () => {
          if (document.hidden) return
          api('picker', { sessionId }, 8000).then((r) => {
            if (!alive) return
            setPending((old) => (old?.id === r.pending?.id ? old : r.pending))
            if (r.openLibrary) openLibrary(r.openLibrary)
          }).catch(() => {})
        }
        poll()
        const timer = setInterval(poll, 2500)
        return () => {
          alive = false
          clearInterval(timer)
        }
      }, [sessionId])
      if (!pending) return null
      const close = () => {
        stopPlayer()
        setPending(null)
        setError('')
        api('pickerClear', { sessionId }).catch(() => {})
      }
      const onPick = async (voice) => {
        const outcome = await sendToChat(sessionId, pickText(voice))
        if (outcome === 'sent') return close()
        return setError((SEND_ERROR[outcome] ?? SEND_ERROR.none)())
      }
      return h('div', { 'data-voice-picker': '', style: { width: '100%', boxSizing: 'border-box', border: `0.5px solid ${T.border}`, borderRadius: 10, padding: '10px 12px', margin: '6px 0', background: T.layer, order: 1 } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 } },
          h('div', { style: { flex: 1, fontSize: 13, fontWeight: 600, color: T.text } }, pending.question || L('选一个音色，可以先听听', 'Choose a voice. You can listen first')),
          h('button', { type: 'button', onClick: close, style: { ...S.button, height: 24 } }, L('关闭', 'Close'))),
        h(CompareList, { key: pending.id, voices: pending.voices, initialText: pending.sampleText, onPick, pickLabel: L('选这个', 'Choose') }),
        error ? h('div', { style: { fontSize: 12, color: T.danger, marginTop: 6 } }, error) : null)
    }

    // —— 声音来源：有哪几家、各家是什么，由插件的注册表决定（lib/engine/registry.js），这里不写死 ——
    const pname = (p) => (p ? L(p.name, p.nameEn ?? p.name) : '')
    const KIND = {
      'cloud-paid': () => ({ text: L('云端收费', 'Cloud · paid'), short: L('扣你的额度', 'uses your quota'), color: T.secondary }),
      'cloud-free': () => ({ text: L('云端免费', 'Cloud · free'), short: L('免费 · 联网', 'free · online'), color: T.ok }),
      local: () => ({ text: L('本机', 'On this computer'), short: L('免费 · 本机', 'free · local'), color: T.ok }),
    }
    const kindOf = (p) => (KIND[p?.kind] ?? KIND['cloud-free'])()

    /** 来源分两组：免费的（本机、云端免费）在前，收费的（扣用户自己账号的额度）在后 */
    const GROUPS = [
      { id: 'free', title: () => L('免费', 'Free'), note: () => L('不花钱', 'no cost'), test: (p) => p.cost !== 'paid' },
      { id: 'paid', title: () => L('收费', 'Paid'), note: () => L('扣你自己账号的额度', 'uses your own account quota'), test: (p) => p.cost === 'paid' },
    ]

    /** 来源的小标签：分组已经说了花不花钱，这里说它的特点 */
    const tagsOf = (p) => [
      p.network === false ? L('本机', 'local') : L('联网', 'online'),
      p.costNote ? L(p.costNote, 'limited-time free') : '',
      p.setup?.type === 'ambient' ? L('免配置', 'no setup') : '',
      p.capabilities?.readings ? L('能查读音', 'reports pronunciation') : '',
      p.capabilities?.clone ? L('能克隆', 'can clone') : '',
    ].filter(Boolean).join(' · ')

    // —— 右侧栏：音色库。每家一栏；收费的那栏很长，默认收起 ——
    const PAGE = 60
    const SECTIONS_KEY = 'dsh-voice-engine.sections'
    const loadOpen = () => {
      try {
        return JSON.parse(window.localStorage.getItem(SECTIONS_KEY) ?? '{}') ?? {}
      } catch {
        return {}
      }
    }

    function Section({ provider, count, open, onToggle, children }) {
      const kind = kindOf(provider)
      const tag = [kind.text, provider.cost === 'paid' ? L('扣你的额度', 'uses your quota') : '', provider.capabilities?.readings ? L('能查读音', 'reports pronunciation') : ''].filter(Boolean).join(' · ')
      return h('div', { 'data-voice-section': provider.id, style: { borderTop: `0.5px solid ${T.border}`, marginTop: 10 } },
        h('button', { type: 'button', onClick: () => onToggle(provider.id), 'aria-expanded': open, style: { display: 'flex', alignItems: 'center', gap: 6, width: '100%', padding: '9px 0', border: 'none', background: 'transparent', color: T.text, cursor: 'pointer', textAlign: 'left' } },
          h('span', { style: { width: 12, color: T.secondary } }, open ? '▾' : '▸'),
          h('span', { style: { fontSize: 13.5, fontWeight: 600 } }, pname(provider)),
          h('span', { style: { fontSize: 12, color: T.secondary } }, count === null ? '' : L(`${count} 个`, `${count}`)),
          h('span', { style: { marginLeft: 'auto', fontSize: 11, color: kind.color } }, tag)),
        open ? h('div', null, children) : null)
    }

    /** 来源用不了时说明原因；能一键装的（setup.type 是 install）给个安装按钮 */
    function EngineNote({ provider, onInstalled }) {
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      if (!provider || provider.ready) return null
      const install = async () => {
        setBusy(true)
        setError('')
        try {
          await api('install', { provider: provider.id }, 600000)
          onInstalled()
        } catch (e) {
          setError(e.message)
        } finally {
          setBusy(false)
        }
      }
      return h('div', { style: { ...S.muted, padding: '6px 8px', borderRadius: 7, background: T.layer, marginBottom: 6 } },
        provider.reason, provider.fix ? `。${provider.fix}` : '',
        provider.setup?.type === 'install' ? h('button', { type: 'button', onClick: install, disabled: busy, style: { ...S.button, height: 22, padding: '0 7px', fontSize: 11.5, marginLeft: 4 } }, busy ? L('安装中…', 'Installing…') : L('安装', 'Install')) : null,
        error ? h('div', { style: { color: T.danger } }, error) : null)
    }

    /** 日常用：输入文字，用默认音色读出来，可以存成文件 */
    function ReadAloud({ voice, paid }) {
      usePlayer()
      const [text, setText] = useState('')
      const [error, setError] = useState('')
      const [done, setDone] = useState(null)
      const clean = text.trim()
      const key = `read:${voice?.code}:${clean}`
      const chars = [...clean].filter((c) => !/\s/.test(c)).length
      useEffect(() => setDone(null), [clean, voice?.code])
      const speak = () => {
        setError('')
        play(key, { code: voice.code, text: clean }).then((r) => { if (r) setDone(r) }).catch((e) => setError(e.message))
      }
      const save = async () => {
        setError('')
        try {
          // 刚读过，服务端有缓存，再取一次不重复扣字
          const res = await post(AUDIO_API, { code: voice.code, text: clean }, 180000)
          if (!String(res.headers.get('content-type') ?? '').startsWith('audio/')) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`)
          const blob = await res.blob()
          const link = document.createElement('a')
          link.href = URL.createObjectURL(blob)
          link.download = `${[...clean.replace(/[^\p{L}\p{N}]+/gu, '')].slice(0, 12).join('') || 'voice'}.${blob.type.includes('wav') ? 'wav' : 'mp3'}`
          link.click()
          setTimeout(() => URL.revokeObjectURL(link.href), 5000)
        } catch (e) {
          setError(e.message)
        }
      }
      if (!voice) return null
      const playing = player.key === key
      return h('div', { 'data-voice-read': '', style: { ...S.card, padding: 10, margin: '0 0 8px' } },
        h('textarea', { value: text, rows: 2, onChange: (e) => setText(e.target.value), placeholder: L(`输入文字，用默认音色（${voice.name}）读出来`, `Type text to read with the default voice (${voice.name})`), style: { ...S.input, height: 'auto', padding: '6px 8px', resize: 'vertical', lineHeight: 1.5 } }),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' } },
          h('button', { type: 'button', onClick: speak, disabled: !clean, style: { ...S.primary, ...(!clean ? { opacity: 0.45, cursor: 'default' } : {}) } }, playing ? (player.loading ? L('合成中…', 'Working…') : L('停止', 'Stop')) : L('朗读', 'Read aloud')),
          h('button', { type: 'button', onClick: save, disabled: !done, title: done ? '' : L('先朗读一次', 'Read it first'), style: { ...S.button, ...(!done ? { opacity: 0.45, cursor: 'default' } : {}) } }, L('存成文件', 'Save as file')),
          h('span', { style: { fontSize: 11.5, color: paid ? T.secondary : T.ok } },
            done ? [done.durationMs ? L(`${(done.durationMs / 1000).toFixed(1)} 秒 · `, `${(done.durationMs / 1000).toFixed(1)}s · `) : '', done.charged ? L(`扣了 ${done.charged} 字`, `used ${done.charged} characters`) : L('没扣字', 'free')].join('')
              : clean ? (paid ? L(`收费，约扣 ${chars} 字`, `Paid, about ${chars} characters`) : L('免费', 'Free')) : '')),
        error ? h('div', { style: { fontSize: 12, color: T.danger, marginTop: 6 } }, error) : null)
    }

    function VoiceLibrary(props) {
      const sessionId = props?.sessionId ? String(props.sessionId) : ''
      const [query, setQuery] = useState('')
      const [gender, setGender] = useState('')
      const [status, setStatus] = useState('')
      const [place, setPlace] = useState('')
      const [freeOnly, setFreeOnly] = useState(false)
      const [limit, setLimit] = useState(PAGE)
      const [result, setResult] = useState(null)
      const [others, setOthers] = useState({})
      const [meta, setMeta] = useState(null)
      const [open, setOpen] = useState(loadOpen)
      const [compare, setCompare] = useState([])
      const [error, setError] = useState('')
      const [listError, setListError] = useState('')
      const [notice, setNotice] = useState(null)
      const [scanning, setScanning] = useState(false)
      const [version, setVersion] = useState(0)
      const seq = useRef(0)
      const refresh = useCallback(() => setVersion((n) => n + 1), [])

      useEffect(() => {
        const apply = () => {
          if (library.query !== null) {
            setQuery(library.query)
            library.query = null
          }
        }
        apply()
        library.listeners.add(apply)
        return () => library.listeners.delete(apply)
      }, [])
      useEffect(() => {
        sourceListeners.add(refresh)
        return () => sourceListeners.delete(refresh)
      }, [refresh])
      useEffect(() => {
        api('voiceMeta').then(setMeta).catch((e) => setError(e.message))
      }, [version])
      // 有自己音色目录的那家（讯飞：语种、授权、样音、试遍）单独一栏带筛选；其他各家一栏一个列表
      const list = meta?.providers ?? []
      const catalog = list.find((p) => p.capabilities?.licensing) ?? null
      const plain = list.filter((p) => p !== catalog)
      const plainKey = plain.map((p) => p.id).join()
      const plainIds = () => plainKey.split(',').filter(Boolean)
      useEffect(() => {
        const mine = ++seq.current
        const [kind, value] = place.split(':')
        const timer = setTimeout(() => {
          api('voices', { query, gender, status, sample: freeOnly, limit, trialText: TRY_TEXT(), ...(kind === 'lang' ? { lang: value } : kind === 'dialect' ? { dialect: value } : {}) }).then((r) => {
            if (seq.current !== mine) return
            setResult(r)
            setListError('') // 只清列表自己的错误，别的请求报的错不能被它清掉
          }).catch((e) => {
            if (seq.current === mine) setListError(e.message)
          })
          // 其他各家：只按名字和声线查
          const ids = plainIds()
          Promise.all(ids.map((provider) => api('voices', { provider, query, gender }).catch(() => null))).then((lists) => {
            if (seq.current === mine) setOthers(Object.fromEntries(ids.map((id, i) => [id, lists[i]])))
          })
        }, 200)
        return () => clearTimeout(timer)
      }, [query, gender, status, place, freeOnly, limit, version, plainKey])
      useEffect(() => setLimit(PAGE), [query, gender, status, place, freeOnly])

      const isOpenSection = (p) => open[p.id] ?? p.cost !== 'paid' // 收费的那栏很长，默认收起
      const toggle = (id) => setOpen((old) => {
        const p = list.find((x) => x.id === id)
        const next = { ...old, [id]: !(old[id] ?? p?.cost !== 'paid') }
        try {
          window.localStorage.setItem(SECTIONS_KEY, JSON.stringify(next))
        } catch {
          // 存不了就只在这次有效
        }
        return next
      })
      const isDefault = (voice) => meta?.default?.code === voice.code
      const onUse = async (voice) => {
        try {
          const r = await api('setDefault', { code: voice.code })
          setMeta((old) => ({ ...old, default: r.default }))
          setNotice({ voice })
        } catch (e) {
          setError(e.message)
        }
      }
      const tellAi = async (voice) => {
        const outcome = await sendToChat(sessionId, pickText(voice))
        setNotice(outcome === 'sent' ? { text: L(`已告诉 AI：选 ${voice.name}`, `Told the AI: ${voice.name}`) } : { error: (SEND_ERROR[outcome] ?? SEND_ERROR.none)() })
      }
      const toggleCompare = (voice) => {
        setCompare((old) => {
          if (old.some((v) => v.code === voice.code)) return old.filter((v) => v.code !== voice.code)
          if (old.length >= MAX_COMPARE) {
            setError(L(`最多对比 ${MAX_COMPARE} 个`, `Compare up to ${MAX_COMPARE}`))
            return old
          }
          setError('')
          return [...old, voice]
        })
      }
      const scan = async () => {
        setScanning(true)
        setError('')
        try {
          const r = await api('scan', {}, 300000)
          setNotice({ text: L(`找到 ${r.scan.ok.length} 个能用的音色`, `Found ${r.scan.ok.length} ready voices`) })
          setStatus('ok')
          refresh()
        } catch (e) {
          setError(e.message)
        } finally {
          setScanning(false)
        }
      }
      const shown = list.filter((p) => p.on) // 设置页没勾选的来源不显示
      const noSource = Boolean(meta) && !shown.length
      const defaultProvider = list.find((p) => p.id === meta?.default?.engine)
      const untested = meta ? meta.total - meta.readyCount - meta.deniedCount : 0
      const placeLabel = (code) => (LANGS[code] ? L(LANGS[code][0], LANGS[code][1]) : code)
      const row = (voice) => h(VoiceRow, { key: voice.code, voice, isDefault: isDefault(voice), onPick: onUse, compared: compare.some((v) => v.code === voice.code), onCompare: toggleCompare, onChanged: refresh })
      const small = { ...S.button, height: 22, padding: '0 7px', fontSize: 11.5 }

      // 讯飞（有自己目录的那家）一栏带筛选；其他各家一栏一个列表
      const catalogSection = () => h(Section, { key: catalog.id, provider: catalog, count: result?.total ?? null, open: isOpenSection(catalog), onToggle: toggle },
          h('div', { style: { display: 'flex', gap: 6 } },
            h('select', { 'aria-label': L('语种和方言', 'Language and dialect'), value: place, onChange: (e) => setPlace(e.target.value), style: { ...S.input, flex: 1, minWidth: 0 } },
              h('option', { value: '' }, L('全部语种', 'All languages')),
              (meta?.facets.langs ?? []).map((f) => h('option', { key: f.value, value: `lang:${f.value}` }, `${placeLabel(f.value)} ${f.count}`)),
              (meta?.facets.dialects ?? []).map((f) => h('option', { key: f.value, value: `dialect:${f.value}` }, `${f.value}${L('话', '')} ${f.count}`))),
            h('select', { 'aria-label': L('状态', 'Status'), value: status, onChange: (e) => setStatus(e.target.value), style: { ...S.input, flex: 1, minWidth: 0 } },
              h('option', { value: '' }, L('全部状态', 'Any status')),
              h('option', { value: 'ok' }, L('可用', 'Ready')),
              h('option', { value: 'unknown' }, L('未试过', 'Untested')),
              h('option', { value: 'denied' }, L('未授权', 'Not licensed')))),
          h('label', { style: { display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: 12, color: T.secondary, cursor: 'pointer' } },
            h('input', { type: 'checkbox', checked: freeOnly, onChange: (e) => setFreeOnly(e.target.checked) }),
            L('只看有免费样音的', 'Only voices with a free sample')),
          meta?.configured && untested > 0 ? h('div', { style: { ...S.muted, marginTop: 6, padding: '6px 8px', borderRadius: 7, background: T.layer } },
            L(`已确认能用 ${meta.readyCount} 个，还有 ${untested} 个没试过。`, `${meta.readyCount} confirmed ready, ${untested} untested. `),
            h('button', { type: 'button', onClick: scan, disabled: scanning, style: { ...small, marginLeft: 4 } }, scanning ? L('查找中，约一分钟…', 'Scanning…') : L('找出能用的', 'Find ready voices')),
            h('div', { style: { fontSize: 11 } }, L(`只查超拟人音色：未授权的不扣字，能用的每个扣 2 字，最多约 ${meta.hyperTotal * 2} 字。`, `Hyper voices only. Unlicensed are free, ready ones use 2 characters each, about ${meta.hyperTotal * 2} at most.`))) : null,
          !meta?.configured && meta ? h('div', { style: { ...S.muted, marginTop: 6 } }, L('免费样音可以直接听。要合成试听，先到「设置 → 声音引擎」填写凭据。', 'Free samples play right away. To synthesize, add credentials in Settings → Voice Engine.')) : null,
          result && !result.total ? h('div', { style: { ...S.muted, padding: '12px 0' } }, L('没有匹配的音色。放宽条件试试。', 'No matching voices. Try fewer filters.')) : null,
          (result?.voices ?? []).map(row),
          result && result.total > result.voices.length ? h('button', { type: 'button', onClick: () => setLimit((n) => n + PAGE), style: { ...S.button, width: '100%', marginTop: 8 } }, L(`再显示一些（还有 ${result.total - result.voices.length} 个）`, `Show more (${result.total - result.voices.length} left)`)) : null)
      const plainSection = (p) => h(Section, { key: p.id, provider: p, count: others[p.id]?.total ?? null, open: isOpenSection(p), onToggle: toggle },
          h(EngineNote, { provider: p, onInstalled: refresh }),
          others[p.id] && !others[p.id].total ? h('div', { style: { ...S.muted, padding: '8px 0' } }, L('没有匹配的音色。', 'No matching voices.')) : null,
          (others[p.id]?.voices ?? []).map(row))

      return h('div', { 'data-voice-library': '', style: { height: '100%', overflowY: 'auto', padding: '12px 14px', boxSizing: 'border-box', color: T.text, fontSize: 13 } },
        meta ? h('div', { style: { fontSize: 12.5, marginBottom: 8 } },
          L('默认音色：', 'Default voice: '),
          h('strong', null, meta.default.name),
          defaultProvider ? h('span', { style: { color: T.secondary } }, ` · ${pname(defaultProvider)}`) : null,
          meta.default.chosen ? null : h('span', { style: { color: T.secondary } }, L('（自动选择）', ' (automatic)'))) : null,
        noSource ? h('div', { style: { ...S.muted, padding: '6px 8px', borderRadius: 7, background: T.layer, marginBottom: 8 } }, L('一个来源都没勾选。到「设置 → 声音引擎 → 声音引擎接入口」勾选要用的。', 'No source is selected. Tick the ones you want in Settings → Voice Engine → Voice sources.')) : null,
        meta && !noSource ? h(ReadAloud, { voice: meta.default, paid: defaultProvider?.cost === 'paid' }) : null,
        h('input', { value: query, onChange: (e) => setQuery(e.target.value), placeholder: L('名字、拼音、用途…', 'Name, pinyin, use…'), style: S.input }),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6, alignItems: 'center' } },
          USE_CHIPS().map((chip) => h('button', { key: chip, type: 'button', onClick: () => setQuery(query === chip ? '' : chip), style: { ...small, ...(query === chip ? { borderColor: T.accent, color: T.accent } : {}) } }, chip)),
          h('select', { 'aria-label': L('声线', 'Voice type'), value: gender, onChange: (e) => setGender(e.target.value), style: { ...S.input, width: 'auto', height: 22, fontSize: 11.5, marginLeft: 'auto' } },
            h('option', { value: '' }, L('全部声线', 'All voices')),
            h('option', { value: 'female' }, L('女声', 'Female')),
            h('option', { value: 'male' }, L('男声', 'Male')),
            h('option', { value: 'child' }, L('童声', 'Child')))),
        notice?.voice ? h('div', { style: { ...S.muted, color: T.ok, marginTop: 6 } },
          L(`已设为默认音色：${notice.voice.name}，之后不指定音色时都用它。`, `${notice.voice.name} is now the default voice.`),
          sessionId ? h('button', { type: 'button', onClick: () => tellAi(notice.voice), style: { ...small, marginLeft: 4 } }, L('也告诉当前对话', 'Tell this conversation')) : null) : null,
        notice?.text ? h('div', { style: { ...S.muted, color: T.ok, marginTop: 6 } }, notice.text) : null,
        notice?.error ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 6 } }, notice.error) : null,
        error || listError ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 6 } }, error || listError) : null,
        compare.length ? h('div', { style: { ...S.card, padding: 10, margin: '8px 0 0' } },
          h('div', { style: { display: 'flex', alignItems: 'center', marginBottom: 6 } },
            h('div', { style: { ...S.title, flex: 1, marginBottom: 0 } }, L(`对比 ${compare.length} 个音色`, `Comparing ${compare.length}`)),
            h('button', { type: 'button', onClick: () => { stopPlayer(); setCompare([]) }, style: small }, L('清空', 'Clear'))),
          h(CompareList, { voices: compare, isDefault, onPick: onUse, onRemove: toggleCompare, onChanged: refresh })) : null,

        // 免费的一组在前、收费的一组在后；每组里一家一栏
        GROUPS.map((g) => {
          const members = shown.filter(g.test)
          if (!members.length) return null
          return h('div', { key: g.id, 'data-voice-group': g.id, style: { marginTop: 14 } },
            h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 6 } },
              h('span', { style: { fontSize: 12, fontWeight: 600, color: g.id === 'free' ? T.ok : T.secondary } }, g.title()),
              h('span', { style: { fontSize: 11, color: T.tertiary } }, g.note())),
            members.map((p) => (p === catalog ? catalogSection() : plainSection(p))))
        }))
    }

    // —— 设置页 ——
    function DoctorResult({ report }) {
      if (!report) return null
      return h('div', { style: { marginTop: 10 } },
        report.steps.map((step) => h('div', { key: step.id, style: { fontSize: 12.5, lineHeight: 1.6, marginBottom: 4 } },
          h('span', { style: { color: step.ok ? T.ok : T.danger, marginRight: 6 } }, step.ok ? '✓' : '✗'),
          `${step.title}：${step.detail}`,
          step.fix ? h('div', { style: { ...S.muted, marginLeft: 18 } }, step.fix) : null)))
    }

    // 设置页的卡片可以折叠，开合记在浏览器里
    const CARDS_KEY = 'dsh-voice-engine.settings-cards'
    function useCardOpen() {
      const [open, setOpen] = useState(() => {
        try {
          return JSON.parse(window.localStorage.getItem(CARDS_KEY) ?? '{}') ?? {}
        } catch {
          return {}
        }
      })
      const toggle = (id, fallback) => setOpen((old) => {
        const next = { ...old, [id]: !(old[id] ?? fallback) }
        try {
          window.localStorage.setItem(CARDS_KEY, JSON.stringify(next))
        } catch {
          // 存不了就只在这次有效
        }
        return next
      })
      return [open, toggle]
    }

    /** 卡片标题行：点一下展开或收起，右边是收起时也要看到的一句状态 */
    function CardHead({ title, open, onToggle, summary, summaryColor }) {
      return h('button', { type: 'button', onClick: onToggle, 'aria-expanded': open, title: open ? L('收起', 'Collapse') : L('展开详细', 'Show details'), style: { display: 'flex', alignItems: 'center', gap: 6, width: '100%', padding: 0, border: 'none', background: 'transparent', color: T.text, cursor: 'pointer', textAlign: 'left' } },
        h('span', { style: { width: 12, color: T.secondary, flex: '0 0 auto' } }, open ? '▾' : '▸'),
        h('span', { style: { fontSize: 13, fontWeight: 600, flex: '0 0 auto' } }, title),
        summary ? h('span', { style: { marginLeft: 'auto', fontSize: 12, color: summaryColor ?? T.secondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 } }, summary) : null)
    }

    // 来源勾选变了：音色库（在右侧栏，一直挂着）要跟着刷新
    const sourceListeners = new Set()

    /**
     * 加声音来源：这台电脑上发现的本机服务、目录里的几家（去拿 Key 的链接）、自己填任何 OpenAI 兼容的语音接口。
     * 加完马上合成一句试试，能出声才算加好。不会自动换来源：选定的音色一直用那一家。
     */
    function AddSourcePanel({ onAdded, onClose }) {
      const [catalog, setCatalog] = useState(null)
      const [keys, setKeys] = useState({})
      const [busy, setBusy] = useState('')
      const [result, setResult] = useState(null)
      const [error, setError] = useState('')
      const [custom, setCustom] = useState({ name: '', baseUrl: '', model: '', apiKey: '', voices: '', free: false })
      useEffect(() => {
        api('sourceCatalog', {}, 15000).then(setCatalog).catch((e) => setError(e.message))
      }, [])
      const add = async (what, body) => {
        setBusy(what)
        setError('')
        setResult(null)
        try {
          const r = await api('sourceAdd', body, 60000)
          setResult(r)
          onAdded(r)
          setCatalog(await api('sourceCatalog', {}, 15000))
        } catch (e) {
          setError(e.message)
        } finally {
          setBusy('')
        }
      }
      const small = { ...S.button, height: 26, padding: '0 9px', fontSize: 12 }
      const box = { padding: '8px 10px', borderRadius: 8, background: T.layer, margin: '6px 0' }
      const TIER = { free: () => [L('免费', 'Free'), T.ok], limited: () => [L('限时免费', 'Free for now'), T.ok], paid: () => [L('收费', 'Paid'), T.secondary] }
      const preset = (e) => {
        const [tier, color] = (TIER[e.tier] ?? TIER.paid)()
        return h('div', { key: e.id, 'data-voice-preset': e.id, style: box },
          h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8 } },
            h('span', { style: { fontSize: 13, fontWeight: 600 } }, e.name),
            h('span', { style: { fontSize: 11, color } }, tier),
            e.added.length ? h('span', { style: { fontSize: 11, color: T.ok } }, L(`已加 ${e.added.length} 个`, `${e.added.length} added`)) : null,
            h('span', { style: { fontSize: 11, color: T.tertiary, marginLeft: 'auto' } }, L(`${e.verifiedAt} 核实`, `checked ${e.verifiedAt}`))),
          h('div', { style: { ...S.muted, margin: '2px 0 6px' } }, e.pricing, e.voices ? L(`；${e.voices} 个音色`, `; ${e.voices} voices`) : ''),
          h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' } },
            e.noKey ? null : h('input', { type: 'password', autoComplete: 'off', spellCheck: false, value: keys[e.id] ?? '', onChange: (ev) => setKeys({ ...keys, [e.id]: ev.target.value }), placeholder: 'API Key', style: { ...S.input, flex: 1, minWidth: 160, height: 26 } }),
            h('button', { type: 'button', disabled: Boolean(busy) || (!e.noKey && !String(keys[e.id] ?? '').trim()), onClick: () => add(e.id, { preset: e.id, apiKey: keys[e.id] }), style: { ...S.primary, height: 26, fontSize: 12 } }, busy === e.id ? L('添加中…', 'Adding…') : L('添加并试一下', 'Add and test')),
            e.keyUrl ? h('a', { href: e.keyUrl, target: '_blank', rel: 'noopener noreferrer', style: { color: T.accent, fontSize: 12 } }, L('去拿 API Key ↗', 'Get an API key ↗')) : null,
            e.docsUrl ? h('a', { href: e.docsUrl, target: '_blank', rel: 'noopener noreferrer', style: { color: T.accent, fontSize: 12 } }, L('说明 ↗', 'Docs ↗')) : null))
      }
      const field = (key, label, placeholder, type = 'text') => h('label', { key, style: { display: 'block', marginBottom: 6 } },
        h('div', { style: { fontSize: 12, color: T.secondary, marginBottom: 2 } }, label),
        h('input', { type, autoComplete: 'off', spellCheck: false, value: custom[key], placeholder, onChange: (ev) => setCustom({ ...custom, [key]: ev.target.value }), style: { ...S.input, height: 28 } }))
      const customReady = custom.name.trim() && /^https?:\/\//.test(custom.baseUrl.trim()) && custom.model.trim()
      return h('div', { 'data-voice-add-source': '', style: { borderTop: `0.5px solid ${T.border}`, marginTop: 10, paddingTop: 10 } },
        h('div', { style: { display: 'flex', alignItems: 'center', marginBottom: 4 } },
          h('div', { style: { ...S.title, flex: 1, marginBottom: 0 } }, L('添加声音来源', 'Add a voice source')),
          h('button', { type: 'button', onClick: onClose, style: small }, L('收起', 'Close'))),
        h('div', { style: S.muted }, L('加进来的来源和内置的一样用：勾选、选音色、给别的软件用。选定的音色一直用那一家，不会自动换。', 'Added sources work like the built-in ones. A chosen voice always stays with its source; nothing switches automatically.')),
        !catalog ? h('div', { style: { ...S.muted, marginTop: 6 } }, error || L('读取中…', 'Loading…')) : h('div', null,
          catalog.discovered.length ? h('div', { style: { ...box, background: 'transparent', border: `0.5px solid ${T.ok}` } },
            h('div', { style: { fontSize: 12.5, fontWeight: 600, color: T.ok, marginBottom: 4 } }, L('在这台电脑上发现了语音服务', 'Found speech services on this computer')),
            catalog.discovered.map((d) => h('div', { key: d.preset, style: { display: 'flex', alignItems: 'center', gap: 8, margin: '3px 0' } },
              h('span', { style: { fontSize: 12.5, flex: 1 } }, `${d.name} · ${d.baseUrl} · `, L(`${d.voices} 个音色`, `${d.voices} voices`)),
              h('button', { type: 'button', disabled: Boolean(busy), onClick: () => add(d.preset, { preset: d.preset }), style: { ...S.primary, height: 26, fontSize: 12 } }, busy === d.preset ? L('添加中…', 'Adding…') : L('添加', 'Add'))))) : null,
          GROUPS.map((g) => {
            const list = catalog.presets.filter((e) => (g.id === 'paid' ? e.tier === 'paid' : e.tier !== 'paid'))
            return list.length ? h('div', { key: g.id, style: { marginTop: 8 } },
              h('div', { style: { fontSize: 12, fontWeight: 600, color: g.id === 'free' ? T.ok : T.text } }, g.title(), h('span', { style: { fontWeight: 400, color: T.secondary, marginLeft: 6 } }, g.note())),
              list.map(preset)) : null
          }),
          h('div', { style: { ...box, marginTop: 10 } },
            h('div', { style: { fontSize: 13, fontWeight: 600, marginBottom: 2 } }, L('自己填：任何 OpenAI 兼容的语音服务', 'Your own: any OpenAI-compatible speech service')),
            h('div', { style: { ...S.muted, marginBottom: 6 } }, L('只要它有 /audio/speech 接口。地址一般以 /v1 结尾；本机的服务可以不填 Key；音色不填会去问服务。', 'It needs an /audio/speech endpoint. The address usually ends with /v1; local services may need no key; leave voices empty to ask the service.')),
            field('name', L('名字', 'Name'), L('比如「我的 TTS」', 'e.g. My TTS')),
            field('baseUrl', L('地址', 'Address'), 'https://api.example.com/v1'),
            field('model', L('模型', 'Model'), 'tts-1'),
            field('apiKey', 'API Key', L('本机服务可以不填', 'Optional for local services'), 'password'),
            field('voices', L('音色（逗号隔开）', 'Voices (comma separated)'), L('不填就去问服务', 'Empty: ask the service')),
            h('label', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: T.secondary, margin: '2px 0 8px', cursor: 'pointer' } },
              h('input', { type: 'checkbox', checked: custom.free, onChange: (ev) => setCustom({ ...custom, free: ev.target.checked }) }),
              L('这个服务不收费（放进免费组）', 'This service is free (put it in the Free group)')),
            h('button', { type: 'button', disabled: Boolean(busy) || !customReady, onClick: () => add('custom', custom), style: { ...S.primary, ...(!customReady ? { opacity: 0.45, cursor: 'default' } : {}) } }, busy === 'custom' ? L('添加中…', 'Adding…') : L('添加并试一下', 'Add and test')))),
        result ? h('div', { style: { ...S.muted, marginTop: 8, color: result.check.ok ? T.ok : T.danger } },
          result.check.ok ? L(`已添加「${result.name}」（${result.voices} 个音色），试合成成功。在上面勾选、在音色库里挑音色就能用。`, `Added ${result.name} (${result.voices} voices); test synthesis worked.`)
            : L(`已添加「${result.name}」，但试合成没成功：${result.check.steps[0]?.detail}${result.check.steps[0]?.fix ? `。${result.check.steps[0].fix}` : ''}。可以在下面的凭据里改 Key，或者移除重加。`, `Added ${result.name}, but the test failed: ${result.check.steps[0]?.detail}`)) : null,
        error ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 8 } }, error) : null)
    }


    /**
     * 声音引擎接入口：声音从哪几家来。各家由注册表给出，这里不写死。
     * 勾选是全局的：没勾的那家，AI 工具、音色库、命令和出口都不用。
     * 收起时只有标题、来源勾选和一句说明；展开后是每家的状态和日常设置。给别的软件用的在「声音引擎出口」。
     */
    function EngineCard({ status, open, onToggle, settingsBusy, setSetting, onChanged }) {
      const [adding, setAdding] = useState(false)
      const [removing, setRemoving] = useState('')
      const [info, setInfo] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      useEffect(() => {
        api('engineInfo').then(setInfo).catch((e) => setError(e.message))
        // 凭据填好、声音训练好之后，各家「能不能用」会变：跟着刷新
        const fn = () => api('engineInfo').then(setInfo).catch(() => {})
        sourceListeners.add(fn)
        return () => sourceListeners.delete(fn)
      }, [])
      const change = async (patch) => {
        setBusy(true)
        setError('')
        try {
          setInfo(await api('engineSettings', patch))
          onChanged?.()
          sourceListeners.forEach((fn) => fn())
        } catch (e) {
          setError(e.message)
        } finally {
          setBusy(false)
        }
      }
      const list = info?.providers ?? []
      const picked = list.filter((p) => p.on)
      const why = (p) => `${p.reason ?? L('用不了', 'Unavailable')}${p.fix ? `。${p.fix}` : ''}`
      const remove = async (p) => {
        if (removing !== p.id) return setRemoving(p.id) // 点两次才移除
        setRemoving('')
        setBusy(true)
        try {
          await api('sourceRemove', { id: p.id })
          setInfo(await api('engineInfo'))
          onChanged?.()
          sourceListeners.forEach((fn) => fn())
        } catch (e) {
          setError(e.message)
        } finally {
          setBusy(false)
        }
        return undefined
      }
      // 用得怎么样：从插件启动算起
      const usage = (st) => (!st ? null : [
        st.ok ? L(`成功 ${st.ok} 次${st.avgMs ? `，平均 ${(st.avgMs / 1000).toFixed(1)} 秒` : ''}`, `${st.ok} ok${st.avgMs ? `, avg ${(st.avgMs / 1000).toFixed(1)}s` : ''}`) : '',
        st.failed ? L(`失败 ${st.failed} 次`, `${st.failed} failed`) : '',
        st.rate !== null && st.failed ? L(`成功率 ${st.rate}%`, `${st.rate}% success`) : '',
      ].filter(Boolean).join(' · '))
      const line = (p) => h('div', { key: p.id, 'data-voice-source-line': p.id, style: { fontSize: 12.5, lineHeight: 1.7 } },
        h('span', { style: { color: p.ready ? T.ok : T.tertiary, marginRight: 6 } }, p.ready ? '✓' : '·'),
        `${pname(p)}（${kindOf(p).text}）：`, p.ready ? p.note : why(p),
        p.on ? null : h('span', { style: { color: T.tertiary } }, L('（没勾选，不用）', ' (not in use)')),
        p.custom ? h('button', { type: 'button', disabled: busy, onClick: () => remove(p), style: { ...S.button, height: 20, padding: '0 6px', fontSize: 11, marginLeft: 6, ...(removing === p.id ? { color: T.danger, borderColor: T.danger } : {}) } }, removing === p.id ? L('确认移除', 'Confirm') : L('移除', 'Remove')) : null,
        usage(p.stats) ? h('div', { style: { fontSize: 11.5, color: T.secondary, marginLeft: 18 } }, usage(p.stats)) : null,
        p.stats?.failures?.[0] ? h('div', { style: { fontSize: 11.5, color: T.danger, marginLeft: 18 } }, L(`最近失败（${ago(p.stats.failures[0].at)}）：${p.stats.failures[0].message}`, `Last failure (${ago(p.stats.failures[0].at)}): ${p.stats.failures[0].message}`), p.stats.failures[0].hint ? h('span', { style: { color: T.secondary } }, `。${p.stats.failures[0].hint}`) : null) : null)
      const chip = (p) => h('label', { key: p.id, 'data-voice-source': p.id, title: p.ready ? p.note : why(p), style: { display: 'flex', alignItems: 'center', gap: 6, padding: '4px 9px', borderRadius: 7, border: `0.5px solid ${p.on ? T.accent : T.field}`, cursor: 'pointer', fontSize: 12.5 } },
        h('input', { type: 'checkbox', checked: p.on, disabled: busy, onChange: (ev) => change({ sources: { [p.id]: ev.target.checked } }), style: { margin: 0 } }),
        h('span', { style: { fontWeight: 500 } }, pname(p)),
        h('span', { style: { fontSize: 11, color: T.secondary } }, tagsOf(p)),
        p.ready ? null : h('span', { style: { fontSize: 11, color: T.danger } }, L('现在用不了', 'unavailable')))
      // 一组：标题、全勾 / 全不勾、这一组的来源
      const group = (g) => {
        const members = list.filter(g.test)
        if (!members.length) return null
        const all = members.every((p) => p.on)
        const small = { ...S.button, height: 20, padding: '0 6px', fontSize: 11 }
        return h('div', { key: g.id, 'data-voice-group': g.id, style: { margin: '10px 0 0' } },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 } },
            h('span', { style: { fontSize: 12.5, fontWeight: 600, color: g.id === 'free' ? T.ok : T.text } }, g.title()),
            h('span', { style: { fontSize: 11, color: T.secondary } }, g.note()),
            h('button', { type: 'button', disabled: busy, onClick: () => change({ sources: Object.fromEntries(members.map((p) => [p.id, !all])) }), style: { ...small, marginLeft: 'auto' } }, all ? L('全不勾', 'None') : L('全勾', 'All'))),
          h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 6 } }, members.map(chip)))
      }
      const ready = picked.filter((p) => p.ready)
      const how = !info ? ''
        : !picked.length ? L('一个来源都没勾选，声音引擎现在用不了。', 'No source is selected, so the voice engine cannot be used.')
        : L(`勾选了 ${picked.length} 家，${ready.length} 家现在能用。AI、音色库和「声音引擎出口」都只用勾选的。`, `${picked.length} selected, ${ready.length} ready. The AI, the voice library and the outlet use only these.`)
      return h('div', { 'data-voice-card': 'engine', style: S.card },
        h(CardHead, { title: L('声音引擎接入口', 'Voice sources'), open, onToggle, summary: open ? L('收起', 'Collapse') : L('详细', 'Details') }),
        info ? h('div', { style: { marginBottom: 8 } }, GROUPS.map(group)) : null,
        info && !adding ? h('button', { type: 'button', onClick: () => setAdding(true), 'data-voice-add': '', style: { ...S.button, height: 26, fontSize: 12, marginBottom: 6 } }, L('+ 添加声音来源', '+ Add a voice source')) : null,
        adding ? h(AddSourcePanel, { onClose: () => setAdding(false), onAdded: (r) => { setInfo((old) => ({ ...old, providers: r.providers })); onChanged?.(); sourceListeners.forEach((fn) => fn()) } }) : null,
        info ? h('div', { style: S.muted }, how) : null,
        error ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 8 } }, error) : null,
        open && info ? h('div', { style: { borderTop: `0.5px solid ${T.border}`, marginTop: 10, paddingTop: 10 } },
          h('div', { style: { ...S.muted, marginBottom: 6 } }, L('勾选哪几家就只用哪几家：只要免费的，就在「收费」那组点「全不勾」。没勾的那家，AI、音色库和别的软件都不用。', 'Only the sources you tick are used: for free only, press None on the Paid group. An unticked source is not used by the AI, the voice library, or other software.')),
          GROUPS.map((g) => list.filter(g.test).length ? h('div', { key: g.id, style: { marginTop: 6 } },
            h('div', { style: { fontSize: 12, fontWeight: 600, color: g.id === 'free' ? T.ok : T.text } }, g.title()),
            list.filter(g.test).map(line)) : null),
          h('div', { style: { ...S.muted, margin: '10px 0' } }, L(`默认音色：${status.default.name}${status.default.chosen ? '' : '（自动选择）'}。在对话页右侧栏的「声音引擎」里试听、对比、更换，或发 /voice-list 打开。`, `Default voice: ${status.default.name}${status.default.chosen ? '' : ' (automatic)'}. Listen, compare, and change it under Voice Engine in the right sidebar of a conversation, or send /voice-list.`)),
          h('label', { style: { display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 10, cursor: 'pointer' } },
            h('input', { type: 'checkbox', checked: status.settings.guard, disabled: settingsBusy, onChange: (e) => setSetting({ guard: e.target.checked }), style: { marginTop: 3 } }),
            h('span', null,
              h('div', null, L('语音需求优先用声音引擎', 'Use the voice engine first for speech')),
              h('div', { style: S.muted }, L('AI 不去网上找别的产品，也不自己运行 edge-tts 等语音工具，只用这里勾选的来源。其他插件自己的功能不受影响。单个对话要放行，发 /voice-allow <名字>。', 'The AI will not look for other products or run tools like edge-tts itself; it uses only the sources ticked here. Other plugins keep working. To allow one in a conversation, send /voice-allow <name>.')))),
          h('label', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
            h('span', null, L('一次合成超过多少字先问我（收费来源）', 'Ask before synthesizing more than (paid sources)')),
            h('input', {
              type: 'number',
              min: 100,
              defaultValue: status.settings.confirmChars,
              onBlur: (e) => {
                const value = Number(e.target.value)
                if (Number.isInteger(value) && value >= 100 && value !== status.settings.confirmChars) setSetting({ confirmChars: value })
              },
              style: { ...S.input, width: 90 },
            }))) : null)
    }

    /**
     * 一家来源的凭据卡片：要填哪几项、提示文字、能做的额外操作都来自注册表和接口，不写死某一家。
     * setup 是接口给的这一家的情况：{ configured, summary, detail, help, problem, canClear }
     */
    function CredentialsCard({ provider, setup, open, onToggle, onStatus }) {
      const fields = provider.setup?.fields ?? []
      const empty = () => Object.fromEntries(fields.map((f) => [f.key, '']))
      const [form, setForm] = useState(empty)
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [report, setReport] = useState(null)
      const run = async (name, fn) => {
        setBusy(name)
        setError('')
        setNotice('')
        try {
          await fn()
        } catch (e) {
          setError(e.message)
        } finally {
          setBusy('')
        }
      }
      const filled = fields.every((f) => String(form[f.key] ?? '').trim())
      const save = () => run('save', async () => {
        const r = await api('saveCredentials', { provider: provider.id, ...form }, 60000)
        setForm(empty())
        onStatus(r.status)
        setReport(r.doctor)
        if (r.notice) setNotice(r.notice)
      })
      const check = () => run('check', async () => {
        const r = await api('doctor', { provider: provider.id }, 60000)
        setReport(r.doctor)
        onStatus()
      })
      const scan = () => run('scan', async () => {
        const r = await api('scan', { provider: provider.id }, 300000)
        onStatus(r.status)
        setNotice(L(`试了 ${r.scan.total} 个音色，${r.scan.ok.length} 个可用`, `Tried ${r.scan.total} voices, ${r.scan.ok.length} ready`))
      })
      const clear = () => run('clear', async () => {
        const r = await api('clearCredentials', { provider: provider.id })
        onStatus(r.status)
        setReport(null)
      })
      const configured = Boolean(setup?.configured)
      const field = (f) => h('label', { key: f.key, style: { display: 'block', marginBottom: 8 } },
        h('div', { style: { fontSize: 12, color: T.secondary, marginBottom: 3 } }, f.label),
        h('input', { type: f.secret ? 'password' : 'text', autoComplete: 'off', spellCheck: false, value: form[f.key] ?? '', onChange: (e) => setForm({ ...form, [f.key]: e.target.value }), style: S.input }))
      return h('div', { 'data-voice-card': `creds-${provider.id}`, style: S.card },
        h(CardHead, { title: L(`${provider.name}凭据`, `${pname(provider)} credentials`), open, onToggle, summary: setup?.summary ?? '', summaryColor: configured ? T.ok : T.secondary }),
        open ? h('div', { style: { marginTop: 10 } },
          h('div', { style: { ...S.muted, marginBottom: 10 } },
            configured ? setup.detail : setup?.help,
            // 去哪里拿 Key：点了在浏览器里打开
            setup?.links?.length ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 4 } },
              setup.links.map((link) => h('a', { key: link.url, href: link.url, target: '_blank', rel: 'noopener noreferrer', 'data-voice-link': '', style: { color: T.accent, fontSize: 12.5, textDecoration: 'underline', cursor: 'pointer' } }, `${link.label} ↗`))) : null,
            setup?.problem ? h('div', { style: { color: T.danger } }, setup.problem) : null),
          fields.map(field),
          h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8 } },
            h('button', { type: 'button', onClick: save, disabled: Boolean(busy) || !filled, style: { ...S.primary, ...(!filled ? { opacity: 0.45, cursor: 'default' } : {}) } }, busy === 'save' ? L('检测中…', 'Checking…') : L('保存并检测', 'Save and check')),
            h('button', { type: 'button', onClick: check, disabled: Boolean(busy), style: S.button }, busy === 'check' ? L('检测中…', 'Checking…') : L('检测', 'Check')),
            configured && provider.setup?.actions?.includes('scan') ? h('button', { type: 'button', onClick: scan, disabled: Boolean(busy), style: S.button, title: L('未授权的音色不扣量，可用的每个合成两个字', 'Unlicensed voices are free to test. Ready ones use two characters each') }, busy === 'scan' ? L('扫描中，约一分钟…', 'Scanning, about a minute…') : L('找出能用的音色', 'Find ready voices')) : null,
            configured && setup.canClear ? h('button', { type: 'button', onClick: clear, disabled: Boolean(busy), style: S.button }, L('清除凭据', 'Clear credentials')) : null),
          h(DoctorResult, { report })) : null,
        // 提示和报错收起时也要看得到
        notice ? h('div', { style: { ...S.muted, color: T.ok, marginTop: 8 } }, notice) : null,
        error ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 8 } }, error) : null)
    }

    // —— 我的声音：录一段或传一个录音文件，勾选同意，存成能克隆的声音 ——

    /** 浏览器能解码的任何录音 → 16 kHz 单声道 16 位 wav。在浏览器里转，不用 ffmpeg */
    async function toWav16k(blob) {
      const Ctx = window.AudioContext || window.webkitAudioContext
      const ctx = new Ctx()
      let decoded
      try {
        decoded = await ctx.decodeAudioData(await blob.arrayBuffer())
      } finally {
        ctx.close?.()
      }
      const rate = 16000
      const offline = new window.OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate)
      const src = offline.createBufferSource()
      src.buffer = decoded
      src.connect(offline.destination)
      src.start()
      const pcm = (await offline.startRendering()).getChannelData(0)
      const buf = new ArrayBuffer(44 + pcm.length * 2)
      const v = new DataView(buf)
      const tag = (o, t) => { for (let i = 0; i < t.length; i += 1) v.setUint8(o + i, t.charCodeAt(i)) }
      tag(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); tag(8, 'WAVEfmt '); v.setUint32(16, 16, true)
      v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true)
      v.setUint16(32, 2, true); v.setUint16(34, 16, true); tag(36, 'data'); v.setUint32(40, pcm.length * 2, true)
      for (let i = 0; i < pcm.length; i += 1) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true)
      const bytes = new Uint8Array(buf)
      let bin = ''
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
      return { base64: window.btoa(bin), seconds: decoded.duration, url: URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })) }
    }

    /** 麦克风录音：到上限自动停 */
    function useRecorder(maxMs, onDone) {
      const [recording, setRecording] = useState(false)
      const [ms, setMs] = useState(0)
      const ref = useRef({})
      const stop = () => {
        try {
          ref.current.rec?.state === 'recording' && ref.current.rec.stop()
        } catch {
          // 已经停了
        }
      }
      const start = async () => {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
        const rec = new window.MediaRecorder(stream)
        const chunks = []
        const began = Date.now()
        rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data) }
        rec.onstop = () => {
          clearInterval(ref.current.timer)
          stream.getTracks().forEach((t) => t.stop())
          setRecording(false)
          onDone(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }))
        }
        ref.current = { rec, timer: setInterval(() => {
          const now = Date.now() - began
          setMs(now)
          if (now >= maxMs) stop()
        }, 200) }
        setMs(0)
        setRecording(true)
        rec.start()
      }
      useEffect(() => () => stop(), [])
      return { recording, ms, start, stop }
    }

    /** 复制到剪贴板；不行就选中让用户自己复制 */
    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        return false
      }
    }

    /** 一行可复制的值：地址、令牌、代码 */
    function CopyLine({ label, value, mask, onCopy }) {
      const [done, setDone] = useState(false)
      const [show, setShow] = useState(!mask)
      const copy = async () => {
        const text = typeof value === 'function' ? await value() : value
        if (!text) return
        if (await copyText(text)) {
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        }
        onCopy?.(text)
      }
      return h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, margin: '3px 0' } },
        label ? h('span', { style: { fontSize: 12, color: T.secondary, width: 72, flex: '0 0 auto' } }, label) : null,
        h('code', { style: { flex: 1, minWidth: 0, fontSize: 12, padding: '3px 7px', borderRadius: 6, background: T.layer, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, mask && !show ? '••••••••••••••••' : (typeof value === 'function' ? L('点「复制」取得', 'Press Copy') : value)),
        mask ? h('button', { type: 'button', onClick: async () => { if (!show && typeof value === 'function') onCopy?.(await value()); setShow(!show) }, style: { ...S.button, height: 24, padding: '0 8px', fontSize: 12 } }, show ? L('隐藏', 'Hide') : L('显示', 'Show')) : null,
        h('button', { type: 'button', onClick: copy, style: { ...S.button, height: 24, padding: '0 8px', fontSize: 12, ...(done ? { color: T.ok, borderColor: T.ok } : {}) } }, done ? L('已复制', 'Copied') : L('复制', 'Copy')))
    }

    const ago = (iso) => {
      if (!iso) return ''
      const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000))
      return s < 60 ? L('刚刚', 'just now') : s < 3600 ? L(`${Math.round(s / 60)} 分钟前`, `${Math.round(s / 60)} min ago`) : s < 86400 ? L(`${Math.round(s / 3600)} 小时前`, `${Math.round(s / 3600)} h ago`) : L(`${Math.round(s / 86400)} 天前`, `${Math.round(s / 86400)} d ago`)
    }

    /**
     * 声音引擎出口：给别的软件用。DSH 插件、dsh-her 自动接上；别的软件按它认得的格式接：
     * any-audio 用 MiMo 格式，多数软件用 OpenAI 格式，自己写程序用本机接口或 SDK。
     * 本机接口的开关、收费来源要不要对外，都在这里。
     */
    function OutletCard({ open, onToggle }) {
      const [info, setInfo] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const [token, setToken] = useState('')
      const load = () => api('engineInfo').then(setInfo).catch((e) => setError(e.message))
      useEffect(() => {
        load()
        sourceListeners.add(load)
        const timer = setInterval(() => { if (!document.hidden) load() }, 15000) // 「最近谁用了」跟着更新
        return () => {
          sourceListeners.delete(load)
          clearInterval(timer)
        }
      }, [])
      const change = async (patch) => {
        setBusy(true)
        setError('')
        try {
          setInfo(await api('engineSettings', patch))
          sourceListeners.forEach((fn) => fn())
        } catch (e) {
          setError(e.message)
        } finally {
          setBusy(false)
        }
      }
      const getToken = async () => {
        try {
          const r = await api('engineToken')
          setToken(r.token)
          return r.token
        } catch (e) {
          setError(e.message)
          return ''
        }
      }
      const list = info?.providers ?? []
      const paid = list.filter((p) => p.cost === 'paid')
      const usage = info?.outlets?.usage ?? {}
      const base = info?.url ? `${info.url}/v1` : ''
      const used = (kind) => (usage[kind] ? L(`最近 ${ago(usage[kind].at)}，共 ${usage[kind].calls} 次`, `last ${ago(usage[kind].at)}, ${usage[kind].calls} calls`) : L('还没用过', 'not used yet'))
      // 接上的：用过的出口和自动接上的
      const connected = [
        info?.outlets?.her ? 'dsh-her' : null,
        usage.mimo ? 'any-audio' : null,
        usage.openai ? L('OpenAI 格式的软件', 'OpenAI-style apps') : null,
        usage.http || usage.stream ? L('本机接口', 'local API') : null,
        usage.plugins ? L('DSH 插件', 'DSH plugins') : null,
      ].filter(Boolean)
      const summary = !info ? '' : !info.running ? L('本机接口关着', 'Local API off') : connected.length ? L(`已接上：${connected.join('、')}`, `Connected: ${connected.join(', ')}`) : L('运行中，还没有软件接上', 'Running, nothing connected yet')
      const box = { padding: '8px 10px', borderRadius: 8, background: T.layer, margin: '6px 0' }
      const way = (title, note, body) => h('div', { style: box },
        h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4 } },
          h('span', { style: { fontSize: 12.5, fontWeight: 600 } }, title),
          h('span', { style: { fontSize: 11, color: T.secondary, marginLeft: 'auto' } }, note)),
        body)
      const step = (text) => h('div', { style: { fontSize: 12, lineHeight: 1.6, color: T.secondary } }, text)
      // 收费的来源要用户另外允许才对外：免得别的程序花用户的钱
      const share = (p) => h('label', { key: p.id, style: { display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 8, cursor: p.on ? 'pointer' : 'default', opacity: p.on ? 1 : 0.5 } },
        h('input', { type: 'checkbox', checked: Boolean(p.share && p.on), disabled: busy || !p.on, onChange: (e) => change({ share: { [p.id]: e.target.checked } }), style: { marginTop: 3 } }),
        h('span', null,
          h('div', null, L(`允许别的软件用${p.name}`, `Let other software use ${pname(p)}`)),
          h('div', { style: S.muted }, L(`会扣你的${p.name}额度，一次最多按确认阈值那么多字。不打开时，别的软件只能用勾选了的免费来源。`, `Uses your ${pname(p)} quota, capped per request by the confirmation threshold. When off, other software can only use the free sources you ticked.`))))

      return h('div', { 'data-voice-card': 'outlet', style: S.card },
        h(CardHead, { title: L('声音引擎出口', 'Voice outlet'), open, onToggle, summary, summaryColor: connected.length ? T.ok : T.secondary }),
        h('div', { style: { ...S.muted, marginTop: 8 } }, L('给所有需要声音的软件用：DSH 里的插件自动能用；别的软件填上地址和令牌就能接上，用的是你在「接入口」勾选的声音，包括「我的声音」。', 'For any software that needs a voice: DSH plugins use it automatically; other software connects with the address and token. It uses the sources ticked under Voice sources, including My voices.')),
        error ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 6 } }, error) : null,
        open && info ? h('div', { style: { borderTop: `0.5px solid ${T.border}`, marginTop: 10, paddingTop: 10 } },
          h('label', { style: { display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 8, cursor: 'pointer' } },
            h('input', { type: 'checkbox', checked: info.enabled, disabled: busy, onChange: (e) => change({ engineApi: e.target.checked }), style: { marginTop: 3 } }),
            h('span', null,
              h('div', null, L('打开给别的软件用的本机接口', 'Enable the local API for other software')),
              h('div', { style: S.muted }, info.running ? L('只有这台电脑上的软件能连，要带令牌。', 'Only software on this computer can connect, with the token.') : L('没有运行。关着时 DSH 里的插件照样能用。', 'Not running. DSH plugins still work while it is off.')))),
          info.running ? h('div', { style: { marginBottom: 8 } },
            h(CopyLine, { label: L('地址', 'Address'), value: base }),
            h(CopyLine, { label: L('令牌', 'Token'), value: token || getToken, mask: true, onCopy: setToken })) : null,
          paid.map(share),

          h('div', { style: { ...S.title, margin: '10px 0 2px' } }, L('怎么接', 'How to connect')),
          way('AnyAudio', used('mimo'), h('div', null,
            step(L('在 AnyAudio 里借它的「MiMo」通道接进来：', 'Connect through AnyAudio\'s MiMo channel:')),
            step(L('1. 打开「设置 → AnyAudio」，配音引擎选 MiMo', '1. Open Settings → AnyAudio and choose MiMo as the narration engine')),
            info.running ? h('div', null,
              step(L('2. 「API 地址」填：', '2. API address:')),
              h(CopyLine, { value: base }),
              step(L('3. 「API Key」填声音引擎的令牌（上面「令牌」的复制）', '3. API key: the token above'))) : step(L('2. 先打开上面的本机接口', '2. Turn on the local API above first')),
            step(L('4. 音色写声音引擎的编号，比如 ming:灵小雅，或「我的声音」的编号；不写或写 MiMo 自带的名字就用你的默认音色', '4. Voice: a voice engine id such as ming:灵小雅 or one of My voices; empty or a MiMo name uses your default voice')))),
          way(L('OpenAI 格式（多数软件）', 'OpenAI format (most apps)'), used('openai'), h('div', null,
            step(L('软件里选「OpenAI 兼容」或「自定义 OpenAI」的语音，填：', 'In the app, pick OpenAI-compatible speech and fill in:')),
            info.running ? h('div', null,
              h(CopyLine, { label: 'Base URL', value: base }),
              step(L('API Key 填令牌；模型填 tts-1；音色填声音引擎的编号（alloy 这类名字会用你的默认音色）', 'API key: the token; model: tts-1; voice: a voice engine id (names like alloy use your default voice)'))) : step(L('先打开上面的本机接口', 'Turn on the local API above first')))),
          way('dsh-her', info.outlets?.her ? L('已自动接上', 'connected') : L('没检测到 dsh-her', 'dsh-her not found'), step(info.outlets?.her
            ? L('在 dsh-her 的声音设置里选「声音引擎」下的音色，她说话就用它，包括「我的声音」。', 'In the voice settings of dsh-her, pick a voice under Voice Engine; she will speak with it, including My voices.')
            : L('装了 dsh-her 后会自动接上，不用设置。', 'Connects automatically once dsh-her is installed.'))),
          way(L('DSH 插件', 'DSH plugins'), used('plugins'), h('div', null,
            step(L('别的插件注入 voiceEngine 服务就能用，不用地址和令牌：', 'Other plugins inject the voiceEngine service; no address or token needed:')),
            h(CopyLine, { value: "ctx.inject(['voiceEngine'], (c) => c.voiceEngine.speak('你好', { voice: 'ming:灵小雅' }))" }))),
          way(L('自己写程序', 'Your own code'), used('http'), h('div', null,
            step(L('本机接口（合成、查音色、实时发音）和 Node.js 的 SDK，说明在插件目录的 docs/声音引擎接口.md。地址和令牌也在：', 'The native local API (speech, voices, real-time) and the Node.js SDK are documented in docs/声音引擎接口.md. Address and token are also in:')),
            h(CopyLine, { value: info.file })))) : null)
    }

    /**
     * 一个「我的声音」在一家云端来源（火山引擎）的训练：选后付费或预付费 → 训练 → 听免费样音 → 用户亲手确认使用。
     * 后付费的第一次正式合成会收槽位费，所以确认之前插件拒绝用它合成。
     */
    function CloudClone({ profile, provider, onInfo, onError }) {
      const state = profile.cloud?.[provider.id] ?? null
      const [form, setForm] = useState(false)
      const [mode, setMode] = useState('postpaid')
      const [speakerId, setSpeakerId] = useState('')
      const [busy, setBusy] = useState('')
      const [sure, setSure] = useState(false)
      const fee = provider.slotFee ?? 0
      const name = pname(provider)
      const run = async (what, action, body, timeoutMs = 60000) => {
        setBusy(what)
        onError('')
        try {
          onInfo(await api(action, { id: profile.id, provider: provider.id, ...body }, timeoutMs))
          setForm(false)
        } catch (e) {
          onError(e.message)
        } finally {
          setBusy('')
        }
      }
      const small = { ...S.button, height: 24, padding: '0 8px', fontSize: 12 }
      const box = { fontSize: 12, lineHeight: 1.6, padding: '6px 8px', borderRadius: 7, background: T.layer, margin: '2px 0 6px 36px' }
      const demoFresh = state?.demoAudio && state?.demoAt && Date.now() - Date.parse(state.demoAt) < 55 * 60 * 1000 // 火山的样音一小时后失效
      if (!provider.ready) return h('div', { style: { ...box, color: T.secondary } }, L(`要训练到${provider.name}，先在下面的「${provider.name}凭据」里填 API Key。`, `To train on ${name}, add the API key under "${name} credentials" below.`))

      if (!state || state.status === 'failed') {
        if (!form) {
          return h('div', { style: { margin: '2px 0 6px 36px' } },
            state?.status === 'failed' ? h('span', { style: { fontSize: 12, color: T.danger, marginRight: 6 } }, L('上次训练失败', 'Last training failed')) : null,
            h('button', { type: 'button', onClick: () => setForm(true), style: small }, L(`训练到${provider.name}`, `Train on ${name}`)))
        }
        return h('div', { style: box },
          h('label', { style: { display: 'flex', gap: 6, alignItems: 'flex-start', cursor: 'pointer' } },
            h('input', { type: 'radio', checked: mode === 'postpaid', onChange: () => setMode('postpaid'), style: { marginTop: 3 } }),
            h('span', null, L(`后付费：不用先买。训练免费，先听样音再决定；确认使用后，第一次合成收 ${fee} 元音色槽位费。7 天不确认会被${provider.name}删掉。`, `Postpaid: nothing to buy first. Training is free; listen to a sample, then decide. After you confirm, the first synthesis charges a ${fee} yuan slot fee. Unconfirmed voices are deleted after 7 days.`))),
          h('label', { style: { display: 'flex', gap: 6, alignItems: 'flex-start', cursor: 'pointer', marginTop: 4 } },
            h('input', { type: 'radio', checked: mode === 'prepaid', onChange: () => setMode('prepaid'), style: { marginTop: 3 } }),
            h('span', null, L(`预付费：已经在${provider.name}控制台买了音色槽位（${fee} 元/个起），填一个 S_ 开头的编号。每个最多训练 15 次。`, `Prepaid: you already bought a voice slot in the ${name} console (from ${fee} yuan). Enter its S_ ID. Up to 15 trainings each.`))),
          mode === 'prepaid' ? h('input', { value: speakerId, onChange: (e) => setSpeakerId(e.target.value), placeholder: 'S_xxxxxxxx', spellCheck: false, style: { ...S.input, height: 26, margin: '6px 0 0' } }) : null,
          h('div', { style: { display: 'flex', gap: 6, marginTop: 6 } },
            h('button', { type: 'button', disabled: Boolean(busy) || (mode === 'prepaid' && !speakerId.trim()), onClick: () => run('train', 'cloneTrain', { mode, speakerId }, 180000), style: { ...S.primary, height: 24, fontSize: 12 } }, busy === 'train' ? L('训练中，约一分钟…', 'Training, about a minute…') : L('开始训练', 'Train')),
            h('button', { type: 'button', onClick: () => setForm(false), style: small }, L('取消', 'Cancel'))),
          h('div', { style: { color: T.secondary, marginTop: 4 } }, L(`录音和文字会上传到${provider.name}。`, `The recording and its text are uploaded to ${name}.`)))
      }
      if (state.status === 'training') {
        return h('div', { style: box }, L(`在${provider.name}训练中…`, `Training on ${name}…`),
          h('button', { type: 'button', disabled: Boolean(busy), onClick: () => run('refresh', 'cloneRefresh'), style: { ...small, marginLeft: 6 } }, L('刷新', 'Refresh')))
      }
      if (!state.activated) {
        return h('div', { style: box },
          h('div', null, L(`已在${provider.name}训练好，还是试用。先听听免费的样音：`, `Trained on ${name} (trial). Listen to the free sample first:`)),
          demoFresh
            ? h('audio', { controls: true, src: state.demoAudio, style: { width: '100%', height: 30, margin: '4px 0' } })
            : h('button', { type: 'button', disabled: Boolean(busy), onClick: () => run('refresh', 'cloneRefresh'), style: { ...small, margin: '4px 0' } }, busy === 'refresh' ? L('获取中…', 'Loading…') : L('获取样音（免费）', 'Get the sample (free)')),
          h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' } },
            sure
              ? h('button', { type: 'button', disabled: Boolean(busy), onClick: () => run('activate', 'cloneActivate'), style: { ...S.primary, height: 24, fontSize: 12, background: T.danger } }, L(`确定：下一次合成收 ${fee} 元`, `Yes: next synthesis charges ${fee} yuan`))
              : h('button', { type: 'button', onClick: () => setSure(true), style: small }, L('满意，确认使用', 'Happy with it, use it')),
            sure ? h('button', { type: 'button', onClick: () => setSure(false), style: small }, L('再想想', 'Not yet')) : null))
      }
      return h('div', { style: { ...box, color: T.ok } }, L(`可以用了：${provider.name}（${state.voiceId}），合成按字收费。`, `Ready on ${name} (${state.voiceId}); synthesis is billed per character.`))
    }

    function MyVoicesCard({ open, onToggle }) {
      usePlayer()
      const [info, setInfo] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState('')
      const [notice, setNotice] = useState(null)
      const [scriptAt, setScriptAt] = useState(0)
      const [draft, setDraft] = useState({ name: '', gender: 'unknown', text: '' })
      const [audio, setAudio] = useState(null)
      const [consent, setConsent] = useState(false)
      const [removing, setRemoving] = useState('')
      useEffect(() => {
        api('cloneInfo').then(setInfo).catch((e) => setError(e.message))
        const fn = () => api('cloneInfo').then(setInfo).catch(() => {})
        sourceListeners.add(fn)
        return () => sourceListeners.delete(fn)
      }, [])
      const script = info?.scripts?.[scriptAt % (info?.scripts?.length || 1)] ?? ''
      const text = draft.text || script
      const take = async (blob) => {
        setError('')
        try {
          const wav = await toWav16k(blob)
          if (audio?.url) URL.revokeObjectURL(audio.url)
          setAudio(wav)
        } catch {
          setError(L('这段录音解不开，换个格式试试（wav、mp3、m4a 都行）', 'Could not read this recording. Try wav, mp3 or m4a'))
        }
      }
      const max = info?.limits?.maxMs ?? 40000
      const recorder = useRecorder(max, take)
      const record = () => {
        setError('')
        recorder.start().catch(() => setError(L('打不开麦克风：检查系统设置里有没有允许 DSH 用麦克风，或者改成上传录音文件', 'Cannot open the microphone. Allow DSH to use it in system settings, or upload a recording')))
      }
      const save = async () => {
        setBusy('save')
        setError('')
        setNotice(null)
        try {
          const r = await api('cloneCreate', { name: draft.name, gender: draft.gender, wav: audio.base64, text, consent }, 60000)
          setInfo(r)
          setNotice({ name: r.profile.name, warnings: r.warnings })
          setDraft({ name: '', gender: 'unknown', text: '' })
          setAudio(null)
          setConsent(false)
          sourceListeners.forEach((fn) => fn())
        } catch (e) {
          setError(e.message)
        } finally {
          setBusy('')
        }
      }
      const remove = async (id) => {
        if (removing !== id) return setRemoving(id) // 点两次才删，免得手滑
        setRemoving('')
        try {
          setInfo(await api('cloneDelete', { id }))
          sourceListeners.forEach((fn) => fn())
        } catch (e) {
          setError(e.message)
        }
        return undefined
      }
      const profiles = info?.profiles ?? []
      const can = (info?.providers ?? []).length > 0
      const ready = Boolean(draft.name.trim() && audio && text.trim() && consent)
      const small = { ...S.button, height: 24, padding: '0 8px', fontSize: 12 }
      const asVoice = (p) => ({ code: p.codes.find((c) => c.startsWith('ming:')) ?? p.codes[0] ?? `clone:${p.id}`, name: p.name, free: true, kind: 'local', status: p.codes.length ? 'ok' : 'unavailable', hasSample: false, trialText: L('你好，这是用我自己的声音合成的。', 'Hello, this is my own voice.'), gender: p.gender })
      const summary = !info ? '' : profiles.length ? L(`${profiles.length} 个`, `${profiles.length}`) : can ? L('录十几秒，就能用自己的声音', 'Record a few seconds to use your own voice') : L('现在没有能克隆的来源', 'No source can clone right now')

      return h('div', { 'data-voice-card': 'clone', style: S.card },
        h(CardHead, { title: L('我的声音', 'My voices'), open, onToggle, summary }),
        open && info ? h('div', { style: { marginTop: 10 } },
          !can ? h('div', { style: { ...S.muted, marginBottom: 8 } }, L('克隆要一个能克隆的来源：本机 Ming（Apple 芯片的 Mac，免费）或火山引擎（收费），在「声音引擎接入口」里勾选。', 'Cloning needs a source that can clone: local Ming (Apple silicon Mac, free) or Volcengine (paid), ticked under Voice sources.')) : null,
          profiles.map((p) => h('div', { key: p.id, 'data-voice-profile': p.id },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
              h('div', { style: { flex: 1, minWidth: 0 } }, h(VoiceRow, { voice: asVoice(p), compact: true })),
              h('button', { type: 'button', onClick: () => play(`ref:${p.id}`, { cloneRef: p.id }).catch((e) => setError(e.message)), title: p.text, style: small }, player.key === `ref:${p.id}` ? L('停止', 'Stop') : L('原录音', 'Original')),
              h('button', { type: 'button', onClick: () => remove(p.id), style: { ...small, ...(removing === p.id ? { color: T.danger, borderColor: T.danger } : {}) } }, removing === p.id ? L('确认删除', 'Confirm') : L('删除', 'Delete'))),
            // 要训练的云端来源（火山引擎）：一家一块
            (info.providers ?? []).filter((x) => x.needsTraining).map((x) => h(CloudClone, { key: x.id, profile: p, provider: x, onInfo: (next) => { setInfo(next); sourceListeners.forEach((fn) => fn()) }, onError: setError })))),
          notice ? h('div', { style: { ...S.muted, color: T.ok, margin: '8px 0' } },
            L(`已新建「${notice.name}」，点上面的 ▶ 听听像不像。AI 里说「用${notice.name}的声音读」就行。`, `Created "${notice.name}". Press ▶ above to hear it. In a conversation, ask the AI to read with "${notice.name}".`),
            (notice.warnings ?? []).map((w) => h('div', { key: w, style: { color: T.secondary } }, w))) : null,

          can ? h('div', { style: { borderTop: profiles.length ? `0.5px solid ${T.border}` : 'none', marginTop: profiles.length ? 10 : 0, paddingTop: profiles.length ? 10 : 0 } },
            h('div', { style: { ...S.title, marginBottom: 6 } }, L('新建', 'New voice')),
            h('div', { style: { display: 'flex', gap: 6, marginBottom: 8 } },
              h('input', { value: draft.name, maxLength: 20, onChange: (e) => setDraft({ ...draft, name: e.target.value }), placeholder: L('起个名字，比如「我的声音」', 'Name, e.g. "My voice"'), style: { ...S.input, flex: 1 } }),
              h('select', { 'aria-label': L('声线', 'Voice type'), value: draft.gender, onChange: (e) => setDraft({ ...draft, gender: e.target.value }), style: { ...S.input, width: 'auto' } },
                h('option', { value: 'unknown' }, L('声线', 'Type')),
                h('option', { value: 'female' }, L('女声', 'Female')),
                h('option', { value: 'male' }, L('男声', 'Male')),
                h('option', { value: 'child' }, L('童声', 'Child')))),
            h('div', { style: { fontSize: 12, color: T.secondary, marginBottom: 4 } }, L('在安静的地方，用平常说话的音量，照着读这一段（十几秒）：', 'In a quiet place, at a normal volume, read this aloud:')),
            h('div', { style: { fontSize: 13.5, lineHeight: 1.7, padding: '8px 10px', borderRadius: 7, background: T.layer, marginBottom: 6 } }, script,
              h('button', { type: 'button', onClick: () => { setScriptAt((n) => n + 1); setDraft({ ...draft, text: '' }) }, style: { ...small, marginLeft: 6, height: 20, fontSize: 11 } }, L('换一段', 'Another'))),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 } },
              recorder.recording
                ? h('button', { type: 'button', onClick: recorder.stop, style: { ...S.primary, background: T.danger } }, L(`停止（${Math.floor(recorder.ms / 1000)} 秒）`, `Stop (${Math.floor(recorder.ms / 1000)}s)`))
                : h('button', { type: 'button', onClick: record, style: S.primary }, audio ? L('重录', 'Record again') : L('开始录音', 'Record')),
              h('label', { style: { ...S.button, display: 'inline-flex', alignItems: 'center' } }, L('或上传录音文件', 'Or upload a file'),
                h('input', { type: 'file', accept: 'audio/*', style: { display: 'none' }, onChange: (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) take(f) } })),
              audio ? h('span', { style: { fontSize: 12, color: audio.seconds * 1000 < (info.limits?.minMs ?? 4000) || audio.seconds * 1000 > max ? T.danger : T.secondary } }, L(`${audio.seconds.toFixed(1)} 秒`, `${audio.seconds.toFixed(1)}s`)) : null),
            audio ? h('audio', { controls: true, src: audio.url, style: { width: '100%', height: 32, marginBottom: 8 } }) : null,
            h('div', { style: { fontSize: 12, color: T.secondary, marginBottom: 3 } }, L('录音里说的话（上传的文件要改成文件里实际说的，一字不差）', 'What the recording says (for an uploaded file, type exactly what it says)')),
            h('textarea', { value: text, rows: 2, onChange: (e) => setDraft({ ...draft, text: e.target.value }), style: { ...S.input, height: 'auto', padding: '6px 8px', resize: 'vertical', lineHeight: 1.5, marginBottom: 8 } }),
            h('label', { style: { display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 10, cursor: 'pointer' } },
              h('input', { type: 'checkbox', checked: consent, onChange: (e) => setConsent(e.target.checked), style: { marginTop: 3 } }),
              h('span', { style: { fontSize: 12.5, lineHeight: 1.6 } }, info.consent)),
            h('button', { type: 'button', onClick: save, disabled: !ready || Boolean(busy), style: { ...S.primary, ...(!ready ? { opacity: 0.45, cursor: 'default' } : {}) } }, busy === 'save' ? L('保存中…', 'Saving…') : L('保存', 'Save')),
            h('div', { style: { ...S.muted, marginTop: 6 } }, L('录音存在这台电脑上；本机 Ming 克隆不联网、不花钱。要训练到云端时会单独问你。', 'The recording stays on this computer; local Ming cloning is offline and free. Training on a cloud source is a separate step.'))) : null) : null,
        error ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 8 } }, error) : null)
    }

    function SettingsSection() {
      const [status, setStatus] = useState(null)
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [cards, toggleCard] = useCardOpen()

      const refresh = useCallback(() => api('status').then(setStatus).catch((e) => setError(e.message)), [])
      useEffect(() => {
        refresh()
      }, [refresh])

      const setSetting = async (patch) => {
        setBusy('settings')
        setError('')
        try {
          await api('settings', patch)
          await refresh()
        } catch (e) {
          setError(e.message)
        } finally {
          setBusy('')
        }
      }
      const onStatus = (next) => {
        if (next) setStatus(next)
        else refresh()
        sourceListeners.forEach((fn) => fn())
      }
      const ready = (status?.scenes ?? []).filter((s) => s.status === 'available')
      // 要填凭据的来源，一家一张卡片；没勾选的不显示
      const needsCreds = (status?.providers ?? []).filter((p) => p.on && p.setup?.type === 'credentials')

      return h('div', { style: { color: T.text, fontSize: 13, maxWidth: 620 } },
        status ? h(EngineCard, { status, open: cards.engine ?? false, onToggle: () => toggleCard('engine', false), settingsBusy: Boolean(busy), setSetting, onChanged: refresh }) : null,
        status ? h(OutletCard, { open: cards.outlet ?? false, onToggle: () => toggleCard('outlet', false) }) : null,
        status ? h(MyVoicesCard, { open: cards.clone ?? false, onToggle: () => toggleCard('clone', false) }) : null,

        needsCreds.map((p) => {
          const setup = status.setups?.[p.id]
          const fallback = !setup?.configured // 没填过的时候默认展开
          // 讯飞沿用 0.7.0 的 creds，展开状态不丢
          const key = p.id === 'xfyun' ? 'creds' : `creds-${p.id}`
          return h(CredentialsCard, { key: p.id, provider: p, setup, open: cards[key] ?? fallback, onToggle: () => toggleCard(key, fallback), onStatus })
        }),
        error ? h('div', { style: { ...S.muted, color: T.danger, marginBottom: 8 } }, error) : null,

        status ? h('div', { style: S.card },
          h('div', { style: S.title }, L(`场景（${ready.length} / ${status.scenes.length} 可用）`, `Scenes (${ready.length} of ${status.scenes.length} ready)`)),
          h('div', { style: S.muted }, L('直接在对话里说需求就行，比如：', 'Just say what you need in a conversation, for example:')),
          ready.map((scene) => h('div', { key: scene.id, style: { fontSize: 12.5, lineHeight: 1.7 } }, `${scene.name}：「${scene.say}」`)),
          h('div', { style: { ...S.muted, marginTop: 8 } }, L('命令清单发 /voice-help，音色库在对话页右侧栏。', 'For commands send /voice-help. The voice library is in the right sidebar of a conversation.'))) : null)
    }

    // —— 挂载 ——
    const name = 'dsh-voice-engine-client'
    const inject = ['slots']
    const SIDEBAR_TAB_ID = 'dsh-voice-engine/voices'
    const SIDEBAR_KIND = 'dsh-voice-engine-voices'
    const GuideIcon = () => h('span', { style: { fontSize: 20 } }, '🎙')

    function apply(ctx) {
      try {
        ctx.inject?.(['locale'], (scope) => {
          const svc = scope.locale ?? scope.get?.('locale')
          if (svc) localeSvc = svc
        })
      } catch (error) {
        console.warn('[dsh-voice-engine] 拿不到语言服务，按网页语言显示', error)
      }
      try {
        ctx.inject?.(['sessions', 'conversation'], (scope) => {
          const sessions = scope.get?.('sessions') ?? scope.sessions
          const reader = (sessionId) => {
            const actx = sessions?.scope?.(sessionId)
            const input = actx?.get?.('conversation')?.input?.for?.(actx)
            return input && typeof input.setDraft === 'function' && typeof input.submit === 'function' ? input : null
          }
          composerOf = reader
          scope.effect?.(() => () => {
            if (composerOf === reader) composerOf = null
          }, 'dsh-voice-engine: composer')
        })
      } catch (error) {
        console.warn('[dsh-voice-engine] 拿不到对话输入框', error)
      }
      try {
        ctx.inject?.(['sidebarRight', 'sidebarRightTabs'], (scope) => {
          const right = scope.get?.('sidebarRight') ?? scope.sidebarRight
          const tabs = scope.get?.('sidebarRightTabs') ?? scope.sidebarRightTabs
          if (!right?.openTab || !tabs?.register) return
          openSidebar = () => right.openTab(SIDEBAR_KIND)
          const effect = (fn, label) => (scope.effect ? scope.effect(fn, label) : fn())
          effect(() => tabs.register({
            id: SIDEBAR_TAB_ID,
            kind: SIDEBAR_KIND,
            priority: 'extension',
            keepMounted: true,
            title: () => L('声音引擎', 'Voice Engine'),
            guide: [{
              id: 'xfyun-voices',
              order: 70,
              title: () => L('声音引擎', 'Voice Engine'),
              description: () => L('找音色、试听、对比，选一个当默认', 'Find, listen, compare, and pick a default voice'),
              icon: GuideIcon,
            }],
          }), 'dsh-voice-engine: sidebar type')
          const slots = scope.slots ?? ctx.slots
          const body = () => slots.register({ name: 'sidebar.right.pane.tab', key: SIDEBAR_TAB_ID }, VoiceLibrary)
          effect(() => (slots.inject ? slots.inject('sidebar.right.pane.tab', body) : body()), 'dsh-voice-engine: sidebar body')
        })
      } catch (error) {
        console.warn('[dsh-voice-engine] 拿不到右侧栏', error)
      }
      try {
        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register({ name: 'conversation.composer.dock', id: 'dsh-voice-engine', order: 45 }, PickerDock))
      } catch (error) {
        console.warn('[dsh-voice-engine] 音色候选条注册失败', error)
      }
      try {
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register({ name: 'settings.section', id: 'dsh-voice-engine', order: 40, label: () => L('声音引擎', 'Voice Engine') }, SettingsSection))
      } catch (error) {
        console.warn('[dsh-voice-engine] 设置页注册失败', error)
      }
    }

    module.exports = { name, inject, apply, __test: { L, sendToChat } }
    return module.exports
  },
})
