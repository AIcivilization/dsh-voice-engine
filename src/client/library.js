// 音色库：声音工作台里的「音色」页
import { Delivery } from './settings/design.js'
import { confirmUsage } from './confirm.js'
import { SEND_ERROR, library, pickText, sendToChat } from './chat.js'
import { GROUPS, L, LANGS, MAX_COMPARE, S, T, TRY_TEXT, USE_CHIPS, api, h, kindOf, pname, sourceListeners, useCallback, useEffect, useRef, useState, voiceMeta } from './core.js'
import { play, player, stopPlayer, usePlayer } from './player.js'
import { CompareList, VoiceRow } from './voice-row.js'

// —— 音色库。每家一栏；收费的那栏很长，默认收起 ——
export const PAGE = 60
export const SECTIONS_KEY = 'dsh-voice-engine.sections'
export const loadOpen = () => {
  try {
    return JSON.parse(window.localStorage.getItem(SECTIONS_KEY) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

export function Section({ provider, count, open, onToggle, children }) {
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
export function EngineNote({ provider, onInstalled }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [started, setStarted] = useState(false)
  if (!provider || provider.ready) return null
  const background = provider.kind === 'local'
  const install = async () => {
    setBusy(true)
    setError('')
    try {
      await api('install', { provider: provider.id }, 600000)
      if (background) setStarted(true)
      onInstalled()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return h('div', { style: { ...S.muted, padding: '6px 8px', borderRadius: 7, background: T.layer, marginBottom: 6 } },
    provider.reason, provider.fix ? `。${provider.fix}` : '',
    provider.setup?.type === 'install' && !started && !/正在安装/.test(provider.reason ?? '') ? h('button', { type: 'button', onClick: install, disabled: busy, style: { ...S.button, height: 22, padding: '0 7px', fontSize: 11.5, marginLeft: 4 } }, busy ? L('开始…', 'Starting…') : background ? L('下载安装', 'Download and install') : L('安装', 'Install')) : null,
    started ? h('div', { style: { color: T.ok } }, L('已开始下载，可在「设置 → 本机与在线服务」查看进度。', 'Download started. Check progress under Settings → Local and online services.')) : null,
    error ? h('div', { style: { color: T.danger } }, error) : null)
}

/** 日常用：输入文字，用默认音色读出来，可以存成文件 */
export function ReadAloud({ voice, paid, initialText }) {
  usePlayer()
  const [text, setText] = useState(initialText || '')
  const [error, setError] = useState('')
  const [saved, setDone] = useState(null)
  const clean = text.trim()
  const [settings, setSettings] = useState({})
  const engine = voice?.code.split(':')[0]
  const delivery = settings[engine] || {}
  const key = `read:${voice?.code}:${clean}:${JSON.stringify(delivery)}`
  const chars = [...clean].filter((c) => !/\s/.test(c)).length
  const done = saved?.key === key ? saved : null
  useEffect(() => {
    setDone(null)
    return () => { if (player.key === key) stopPlayer() }
  }, [key])
  const speak = () => {
    if (paid && player.key !== key && !confirmUsage(voice.name, chars)) return
    setError('')
    play(key, { code: voice.code, text: clean, ...delivery }).then(async (r) => {
      if (!r || player.key !== key || !player.url) return
      // 留下播放器本地的 Blob。点击「存成文件」绝不能再调用一次收费服务。
      const blob = await (await fetch(player.url)).blob()
      setDone({ ...r, key, blob })
    }).catch((e) => setError(e.message))
  }
  const save = async () => {
    setError('')
    try {
      if (!done) return
      const { blob } = done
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
    ['ming', 'kokoro-onnx'].includes(engine) ? h(Delivery, { speed: 1, emotion: '', ...delivery, stepped: engine === 'ming',
      onChange: patch => setSettings({ ...settings, [engine]: { ...delivery, ...patch } }) }) : null,
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' } },
      h('button', { type: 'button', onClick: speak, disabled: !clean, style: { ...S.primary, ...(!clean ? { opacity: 0.45, cursor: 'default' } : {}) } }, playing ? (player.loading ? L('合成中…', 'Working…') : L('停止', 'Stop')) : L('朗读', 'Read aloud')),
      h('button', { type: 'button', onClick: save, disabled: !done, title: done ? '' : L('先朗读一次', 'Read it first'), style: { ...S.button, ...(!done ? { opacity: 0.45, cursor: 'default' } : {}) } }, L('存成文件', 'Save as file')),
      h('span', { style: { fontSize: 11.5, color: paid ? T.secondary : T.ok } },
        done ? [done.durationMs ? L(`${(done.durationMs / 1000).toFixed(1)} 秒 · `, `${(done.durationMs / 1000).toFixed(1)}s · `) : '', done.charged ? L(`扣了 ${done.charged} 字`, `used ${done.charged} characters`) : L('没扣字', 'free')].join('')
          : clean ? (paid ? L(`收费，约扣 ${chars} 字`, `Paid, about ${chars} characters`) : L('免费', 'Free')) : '')),
    error ? h('div', { style: { fontSize: 12, color: T.danger, marginTop: 6 } }, error) : null)
}

export function VoiceLibrary(props) {
  const sessionId = props?.sessionId ? String(props.sessionId) : ''
  const [query, setQuery] = useState('')
  const [gender, setGender] = useState('')
  const [status, setStatus] = useState('')
  const [place, setPlace] = useState('')
  const [freeOnly, setFreeOnly] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const [result, setResult] = useState(null)
  const [others, setOthers] = useState({})
  const [clones, setClones] = useState(null) // 克隆的声音：单独一栏，标明是哪家克隆的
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
    api('clonedVoices').then((r) => setClones(r.voices)).catch(() => setClones([]))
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
      Promise.all(ids.map((provider) => api('voices', { provider, query, gender, noClones: true }).catch(() => null))).then((lists) => {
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
      sourceListeners.forEach((fn) => fn())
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
    if (!confirmUsage(pname(catalog), meta.hyperTotal * 2, true)) return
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
  const row = (voice) => h(VoiceRow, { key: voice.code, voice, isDefault: isDefault(voice), onPick: onUse, pickLabel: L('设为默认', 'Set default'), compared: compare.some((v) => v.code === voice.code), onCompare: toggleCompare, onChanged: refresh })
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
      !meta?.configured && meta ? h('div', { style: { ...S.muted, marginTop: 6 } }, L('免费样音可以直接听。要合成试听，先到「设置 → 本机与在线服务」填写凭据。', 'Free samples play right away. To synthesize, add credentials in Settings → Local and online services.')) : null,
      result && !result.total ? h('div', { style: { ...S.muted, padding: '12px 0' } }, L('没有匹配的音色。放宽条件试试。', 'No matching voices. Try fewer filters.')) : null,
      (result?.voices ?? []).map(row),
      result && result.total > result.voices.length ? h('button', { type: 'button', onClick: () => setLimit((n) => n + PAGE), style: { ...S.button, width: '100%', marginTop: 8 } }, L(`再显示一些（还有 ${result.total - result.voices.length} 个）`, `Show more (${result.total - result.voices.length} left)`)) : null)
  const plainSection = (p) => h(Section, { key: p.id, provider: p, count: others[p.id]?.total ?? null, open: isOpenSection(p), onToggle: toggle },
      h(EngineNote, { provider: p, onInstalled: refresh }),
      others[p.id] && !others[p.id].total ? h('div', { style: { ...S.muted, padding: '8px 0' } }, L('没有匹配的音色。', 'No matching voices.')) : null,
      (others[p.id]?.voices ?? []).map(row))

  return h('div', { 'data-voice-library': '', style: { maxWidth: 760, color: T.text, fontSize: 13 } },
    meta ? h('div', { style: { fontSize: 12.5, marginBottom: 8 } },
      L('默认音色：', 'Default voice: '),
      h('strong', null, meta.default.name),
      defaultProvider ? h('span', { style: { color: T.secondary } }, ` · ${pname(defaultProvider)}`) : null,
      meta.default.chosen ? null : h('span', { style: { color: T.secondary } }, L('（自动选择）', ' (automatic)'))) : null,
    noSource ? h('div', { style: { ...S.muted, padding: '6px 8px', borderRadius: 7, background: T.layer, marginBottom: 8 } }, L('一个来源都没勾选。到「设置 → 本机与在线服务」勾选要用的。', 'No source is selected. Tick the ones you want in Settings → Local and online services.')) : null,
    meta && !noSource ? h(ReadAloud, { voice: meta.default, paid: defaultProvider?.cost === 'paid', initialText: props.initialText }) : null,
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
      h(CompareList, { voices: compare, initialText: props.initialText, isDefault, onPick: onUse, pickLabel: L('设为默认', 'Set default'), onRemove: toggleCompare, onChanged: refresh })) : null,

    // 克隆的声音：放在最前面，一个声音在几家克隆过就有几行，各自标明是哪家克隆的、收不收费
    clones?.length ? h('div', { 'data-voice-group': 'clones', style: { marginTop: 14 } },
      h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 4 } },
        h('span', { style: { fontSize: 12, fontWeight: 600, color: T.accent } }, L(`克隆声音 ${clones.length} 个`, `Cloned voices (${clones.length})`)),
        h('span', { style: { fontSize: 11, color: T.tertiary } }, L('用你录的声音合成；在「设置 → 克隆声音」录制或移除', 'Your own recorded voices; record or remove them under Cloned voices'))),
      clones.map((v) => row({ ...v, style: L(v.cloneBy.zh, v.cloneBy.en ?? v.cloneBy.zh) + (v.free ? '' : L(' · 收费', ' · paid')) }))) : null,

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
