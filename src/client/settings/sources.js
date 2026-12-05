// 声音工作台「声音来源」页：勾选来源、加声音来源、凭据卡片
import { library } from '../chat.js'
import { API, GROUPS, L, S, T, ago, api, h, kindOf, pname, sourceListeners, tagsOf, useEffect, useState } from '../core.js'
import { CardHead, DoctorResult } from './common.js'

/**
 * 加声音来源：这台电脑上发现的本机服务、目录里的几家（去拿 Key 的链接）、自己填任何 OpenAI 兼容的语音接口。
 * 加完马上合成一句试试，能出声才算加好。不会自动换来源：选定的音色一直用那一家。
 */
export function AddSourcePanel({ onAdded, onClose }) {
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
 * 声音来源：声音从哪几家来。各家由注册表给出，这里不写死。
 * 勾选是全局的：没勾的那家，AI 工具、音色库、命令和出口都不用。
 * 收起时只有标题、来源勾选和一句说明；展开后是每家的状态和日常设置。给别的软件用的在「对外接口」。
 */
export function EngineCard({ status, open, onToggle, settingsBusy, setSetting, onChanged }) {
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
    : L(`勾选了 ${picked.length} 家，${ready.length} 家现在能用。AI、音色库和「对外接口」都只用勾选的。`, `${picked.length} selected, ${ready.length} ready. The AI, the voice library and the outlet use only these.`)
  return h('div', { 'data-voice-card': 'engine', style: S.card },
    h(CardHead, { title: L('声音来源', 'Voice sources'), open, onToggle, summary: open ? L('收起', 'Collapse') : L('详细', 'Details') }),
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
      h('div', { style: { ...S.muted, margin: '10px 0' } }, L(`默认音色：${status.default.name}${status.default.chosen ? '' : '（自动选择）'}。在声音工作台的「音色」页里试听、对比、更换，或发 /voice-list 打开。`, `Default voice: ${status.default.name}${status.default.chosen ? '' : ' (automatic)'}. Listen, compare, and change it on the Voices page of the Voice Studio, or send /voice-list.`)),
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
export function CredentialsCard({ provider, setup, open, onToggle, onStatus }) {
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
  const filled = provider.setup?.optional ? fields.some((f) => String(form[f.key] ?? '').trim()) : fields.every((f) => String(form[f.key] ?? '').trim())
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
    h(CardHead, { title: L(`${provider.name}：登录和 API Key`, `${pname(provider)}: sign-in and API key`), open, onToggle, summary: `${provider.on ? '' : L('没勾选 · ', 'not ticked · ')}${setup?.summary ?? ''}`, summaryColor: configured ? T.ok : T.secondary }),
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

/** 本机来源的安装卡片（Ming、Edge）：装没装、下载安装（带进度、能取消）、删掉本插件装的 */
export function InstallCard({ provider, open, onToggle, onStatus }) {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const load = () => api('installInfo', { provider: provider.id }).then((r) => { setData(r); return r }).catch((e) => { setError(e.message); return null })
  useEffect(() => { load() }, [provider.id])
  const installing = data?.info?.installing
  // 正在装：每秒看一次进度，装完刷新设置页
  useEffect(() => {
    if (!installing) return undefined
    const t = setInterval(async () => {
      const r = await load()
      if (r && !r.info.installing) { clearInterval(t); onStatus() }
    }, 1000)
    return () => clearInterval(t)
  }, [Boolean(installing)])
  const run = async (name, fn) => {
    setBusy(name)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  const install = () => run('install', async () => {
    const r = await api('install', { provider: provider.id }, 600000)
    await load()
    if (r.status?.ready) onStatus()
  })
  const cancel = () => run('cancel', async () => setData(await api('installCancel', { provider: provider.id })))
  const remove = () => run('remove', async () => { setData(await api('uninstall', { provider: provider.id }, 120000)); onStatus() })
  const info = data?.info ?? {}
  const pct = installing?.total ? Math.floor((installing.done / installing.total) * 100) : null
  const gb = (n) => `${(n / 1e9).toFixed(2)} GB`
  const summary = !data ? '' : installing ? L(`安装中：${installing.step}${pct !== null ? ` ${pct}%` : ''}`, `Installing: ${pct ?? ''}%`) : data.ready ? L('已装好，能用', 'Installed') : info.supported === false ? info.unsupported : L('还没装', 'Not installed')
  return h('div', { 'data-voice-card': `install-${provider.id}`, style: S.card },
    h(CardHead, { title: L(`${provider.name}：安装`, `${pname(provider)}: install`), open, onToggle, summary: `${provider.on ? '' : L('没勾选 · ', 'not ticked · ')}${summary}`, summaryColor: data?.ready ? T.ok : T.secondary }),
    open && data ? h('div', { style: { marginTop: 10 } },
      info.about ? h('div', { style: { ...S.muted, marginBottom: 8 } }, info.about) : null,
      info.supported === false ? h('div', { style: { ...S.muted, color: T.danger } }, info.unsupported)
        : installing ? h('div', null,
          h('div', { style: { fontSize: 12.5, marginBottom: 6 } }, installing.step, pct !== null ? `：${gb(installing.done)} / ${gb(installing.total)}` : ''),
          h('div', { style: { height: 6, borderRadius: 3, background: T.layer, overflow: 'hidden', marginBottom: 8 } },
            h('div', { style: { height: '100%', width: `${pct ?? 5}%`, background: T.accent, transition: 'width 0.5s' } })),
          h('button', { type: 'button', onClick: cancel, disabled: Boolean(busy), style: S.button }, L('取消', 'Cancel')),
          h('div', { style: { ...S.muted, marginTop: 6 } }, L('可以关掉这一页，装好会自动能用。取消后再点安装，已经下好的不用重下。', 'You can leave this page. If you cancel, finished downloads are kept.')))
          : data.ready ? h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
            h('span', { style: { color: T.ok, fontSize: 12.5 } }, info.own ? L(`已装好：${info.where}`, `Installed at ${info.where}`) : L('这台电脑上已经装好了，直接能用', 'Already installed on this computer')),
            info.own && typeof info.installed === 'boolean' && provider.id === 'ming' ? h('button', { type: 'button', onClick: remove, disabled: Boolean(busy), style: S.button, title: L('删掉本插件下载的程序和模型，释放约 2 GB', 'Remove the downloaded program and model (about 2 GB)') }, busy === 'remove' ? L('删除中…', 'Removing…') : L('删掉（释放空间）', 'Remove')) : null)
            : h('div', null,
              h('button', { type: 'button', 'data-install': provider.id, onClick: install, disabled: Boolean(busy), style: { ...S.primary, height: 32, padding: '0 16px' } }, busy === 'install' ? L('开始…', 'Starting…') : provider.id === 'ming' ? L(`下载安装（约 ${gb((info.sizeBytes ?? 0) + 450e6)}）`, 'Download and install') : L('安装', 'Install')),
              data.reason ? h('div', { style: { ...S.muted, marginTop: 6 } }, data.reason) : null),
      info.error ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 8 } }, info.error) : null) : null,
    error ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 8 } }, error) : null)
}

/**
 * VoiceStudio：用户自己装的本机声音程序。没装给下载链接；装了没设置给「打开 VoiceStudio」；
 * 装好了说明「用到时自动在后台启动」，也能现在启动、刷新它里面的声音。
 */
export function VoiceStudioCard({ provider, open, onToggle, onStatus }) {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const call = async (what, timeout = 30000) => {
    setBusy(what || 'load')
    setError('')
    try {
      const r = await api('voiceStudio', { do: what }, timeout)
      setData(r)
      if (what) onStatus()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  useEffect(() => { call('') }, [])
  const info = data?.info ?? {}
  const summary = !data ? '' : !info.installed ? L('还没装', 'Not installed') : info.setupRequired ? L('还没完成设置', 'Setup not finished') : info.running ? L(`运行中${info.voices ? ` · ${info.voices} 个自己的声音` : ''}`, 'Running') : L('装好了，用到时自动启动', 'Installed, starts when needed')
  const link = (url, label) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', style: { color: T.accent, fontSize: 12.5, textDecoration: 'underline' } }, `${label} ↗`)
  return h('div', { 'data-voice-card': 'voicestudio', style: S.card },
    h(CardHead, { title: L('VoiceStudio：安装和启动', 'VoiceStudio: install and start'), open, onToggle, summary: `${provider.on ? '' : L('没勾选 · ', 'not ticked · ')}${summary}`, summaryColor: info.installed && !info.setupRequired ? T.ok : T.secondary }),
    open && data ? h('div', { style: { marginTop: 10 } },
      h('div', { style: { ...S.muted, marginBottom: 8, lineHeight: 1.6 } }, info.about),
      !info.installed ? h('div', null,
        h('div', { style: { fontSize: 12.5, lineHeight: 1.7, marginBottom: 8 } },
          L('1. 下载安装 VoiceStudio；2. 打开一次，完成设置、下载模型；3. 回到这里勾选 VoiceStudio。', '1. Download and install VoiceStudio. 2. Open it once to finish setup and download a model. 3. Tick VoiceStudio here.')),
        h('div', { style: { display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' } },
          link(info.downloadUrl, L('下载 VoiceStudio', 'Download VoiceStudio')), link(info.homeUrl, L('官网', 'Website')),
          h('button', { type: 'button', onClick: () => call('refresh'), disabled: Boolean(busy), style: S.button }, busy === 'refresh' ? L('检查中…', 'Checking…') : L('装好了，再检查一次', 'Installed — check again'))))
        : h('div', null,
          info.setupRequired ? h('div', { style: { fontSize: 12.5, marginBottom: 8 } }, L('VoiceStudio 还没完成设置：打开它一次，按提示下载模型。', 'VoiceStudio has not finished setup: open it once and download a model.')) : null,
          info.running ? h('div', { style: { fontSize: 12.5, color: T.ok, marginBottom: 8 } }, L(`运行中${info.version ? `（版本 ${info.version}）` : ''}，地址 ${info.url}`, `Running at ${info.url}`)) : null,
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            !info.running && !info.setupRequired ? h('button', { type: 'button', 'data-voicestudio-start': '', onClick: () => call('start', 200000), disabled: Boolean(busy), style: S.primary }, busy === 'start' ? L('启动中…（第一次要加载模型）', 'Starting…') : L('现在在后台启动', 'Start in the background')) : null,
            h('button', { type: 'button', onClick: () => call('open'), disabled: Boolean(busy), style: S.button }, L('打开 VoiceStudio 窗口', 'Open VoiceStudio')),
            info.running ? h('button', { type: 'button', onClick: () => call('refresh'), disabled: Boolean(busy), style: S.button }, busy === 'refresh' ? L('刷新中…', 'Refreshing…') : L('刷新它里面的声音', 'Refresh its voices')) : null),
          h('div', { style: { ...S.muted, marginTop: 8 } }, L('在 VoiceStudio 里克隆、设计的声音，会出现在「音色」页的 VoiceStudio 一栏。', 'Voices you clone or design in VoiceStudio show up under VoiceStudio on the Voices page.'))),
      h('div', { style: { ...S.muted, marginTop: 10, fontSize: 11.5 } }, info.license)) : null,
    error ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 8, whiteSpace: 'pre-wrap' } }, error) : null)
}
