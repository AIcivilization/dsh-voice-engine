// 余额查询与本地文稿预估分开。输入、换文稿不会触发联网请求。
import { L, S, T, api, h, useCallback, useEffect, useRef, useState } from './core.js'

const engines = ['hyper', 'v2']
const label = engine => engine === 'hyper' ? L('超拟人', 'Ultra') : L('在线合成', 'Standard')
const n = amount => amount.toLocaleString('en-US', { maximumFractionDigits: 6 })
const chars = amount => n(amount) + L(' 字符', ' chars')
const money = (amount, currency) => (currency === 'USD' ? '$' : '¥') + amount.toFixed(2)
const details = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer', 'data-voice-link': '', style: { color: T.accent } }, text + ' ↗')
const row = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px' }

function points(count, rate) {
  if (!rate && count) return ''
  const amount = count * (rate || 0) / 10000
  return (amount > 0 && amount < 0.000001 ? '<0.000001' : n(amount)) + L(' 积分', ' points')
}

function remaining(q) {
  if (q?.status !== 'ok') return null
  if (q.kind === 'chars') return q.amount
  if (q.kind === 'tenThousand') return q.amount * 10000
  return null
}

function quotaText(balance, engine) {
  const q = balance.quotas?.[engine]
  const name = label(engine) + ' '
  if (q?.status !== 'ok') {
    if (q?.reason === 'unit') return name + L('剩余 ', 'remaining ') + n(q.amount) + L('（单位未注明）', ' (unit unknown)')
    if (q?.reason === 'auth') return name + L('请检查令牌', 'Check the token')
    if (q?.reason === 'permission') return name + L('请检查服务授权', 'Check access')
    return name + L('暂未查到额度', 'Quota unavailable')
  }
  const left = remaining(q)
  const converted = left !== null && balance.rates?.[engine] ? points(left, balance.rates[engine]) : ''
  return name + L('剩余 ', 'remaining ') + n(q.amount) + ' ' + q.unit + (converted ? L('（约 ', ' (~') + converted + L('）', ')') : '')
}

function balanceText(balance, engine) {
  if (!balance) return L('正在查询余额…', 'Checking balance…')
  if (balance.status === 'unconfigured') return L('尚未设置密钥', 'No key configured')
  if (balance.status === 'needs-token') return L('查讯飞额度需 CLI 令牌', 'iFLYTEK quota requires a CLI token')
  if (balance.provider === 'xfyun' && balance.quotas) return (engine ? [engine] : engines).map(key => quotaText(balance, key)).join(' · ')
  if (balance.status !== 'ok') return L(balance.reason || '暂时无法查询余额', 'Balance unavailable. Check your regular API key or retry.')
  return L('可用余额 ', 'Available ') + money(balance.amount, balance.currency) + (!balance.available ? L(' · 账户不可用', ' · Account unavailable') : '')
}

function useAccount(id) {
  const [account, setAccount] = useState(null)
  const [busy, setBusy] = useState(false)
  const serial = useRef(0)
  const currentId = useRef(id)
  currentId.current = id
  const refresh = useCallback(async (force = true) => {
    if (!id || currentId.current !== id) return
    const request = ++serial.current
    setBusy(true)
    try {
      const { balance } = await api('studioBalance', { provider: id, force }, 15000)
      if (request === serial.current) setAccount(balance)
    } catch {
      if (request === serial.current) setAccount({ provider: id, status: 'unavailable' })
    } finally {
      if (request === serial.current) setBusy(false)
    }
  }, [id])
  useEffect(() => {
    setAccount(null)
    setBusy(false)
    refresh(false)
    return () => { serial.current++ }
  }, [refresh])
  const balance = account?.provider === id ? account : null
  const stamp = balance?.checkedAt ? new Date(balance.checkedAt).toLocaleTimeString() : ''
  const button = h('button', {
    type: 'button', onClick: () => refresh(), disabled: busy, 'data-balance-refresh': id,
    style: { ...S.button, padding: '0 8px', height: 24 }, title: stamp ? L('查询时间 ', 'Checked at ') + stamp : '',
  }, busy ? L('查询中…', 'Checking…') : L('刷新', 'Refresh'))
  return { balance, refresh, button, stamp }
}

function XfOptions({ balance, refresh }) {
  const [token, setToken] = useState('')
  const [rates, setRates] = useState(() => Object.fromEntries(engines.map(key => [key, String(balance.rates[key] ?? '')])))
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(removeToken) {
    setBusy(true)
    setMessage('')
    try {
      await api('studioSaveXfQuota', removeToken ? { removeToken: true } : { token, rates })
      setToken('')
      setMessage(removeToken ? L('已移除令牌', 'Token removed') : L('已保存', 'Saved'))
      await refresh()
    } catch (e) {
      setMessage(e.message)
    } finally { setBusy(false) }
  }
  return h('div', { style: { display: 'grid', gap: 8, marginTop: 8 } },
    h('label', null, L('讯飞 CLI 访问令牌（可选）', 'iFLYTEK CLI access token (optional)'),
      h('input', { 'data-xf-token': '', type: 'password', autoComplete: 'off', spellCheck: false, style: S.input, value: token,
        placeholder: balance.hasToken ? L('已保存，留空保留', 'Saved, leave blank to keep') : L('仅查剩余额度时需要', 'Only needed for quota lookup'),
        onChange: e => { setToken(e.target.value); setMessage('') } })),
    h('div', { style: S.muted }, details('https://console.xfyun.cn/xfyun-cli/tokens', L('管理令牌', 'Manage tokens')), '　',
      L('令牌可能有其他控制台权限。工作台仅保存在本机，只用它读取此 AppID 的合成额度。', 'The token can have broader permissions. It stays on this device and is used only to read this app’s speech quotas.')),
    h('div', null, L('套餐换算 · 每 1 万字符扣多少积分', 'Plan rate · points per 10,000 characters')),
    h('div', { style: row }, engines.map(key => h('label', { key, style: { flex: '1 1 136px' } }, label(key),
      h('input', { 'data-xf-rate': key, style: S.input, inputMode: 'decimal', value: rates[key], placeholder: L('留空只看字符', 'Blank for chars only'),
        onChange: e => { setRates({ ...rates, [key]: e.target.value }); setMessage('') } })))),
    h('div', { style: row },
      h('button', { type: 'button', disabled: busy, onClick: () => save(false), style: S.button, 'data-xf-save': '' }, L('保存额度设置', 'Save quota settings')),
      balance.hasToken ? h('button', { type: 'button', disabled: busy, onClick: () => save(true), style: S.button }, L('移除令牌', 'Remove token')) : null,
      h('span', { role: 'status' }, message)))
}

export function BalancePanel({ id, open }) {
  const { balance, refresh, button, stamp } = useAccount(id)
  const breakdown = id === 'mimo' && balance?.status === 'ok'
    ? [['cash', L('现金', 'Cash')], ['gift', L('赠金', 'Credits')], ['frozen', L('冻结', 'Frozen')]]
      .filter(([key]) => balance[key] != null).map(([key, name]) => name + ' ' + money(balance[key], balance.currency)).join(' · ') : ''
  return h('div', { 'data-balance': id, style: { marginTop: 8, borderRadius: 8, background: T.layer, padding: '8px 10px', fontSize: 12.5 } },
    h('div', { style: row }, h('strong', { role: 'status' }, balanceText(balance)), balance?.status === 'needs-token' ? null : button),
    open && stamp ? h('div', { style: S.muted }, [breakdown, L('查询于 ', 'Checked at ') + stamp].filter(Boolean).join(' · ')) : null,
    open && id === 'xfyun' && balance?.rates ? h(XfOptions, { balance, refresh }) : null,
    open && id === 'mimo' ? h('div', { style: S.muted }, L('语音合成限时免费，结算以小米平台为准。', 'TTS is free for a limited time. Check current rates. '),
      details('https://mimo.mi.com/docs/zh-CN/price/pay-as-you-go', L('官方定价', 'Pricing'))) : null)
}

function costText(quote, conversion) {
  const amount = conversion(quote.billableChars)
  const cost = [amount, chars(quote.billableChars)].filter(Boolean).join(' · ')
  const cached = quote.cachedChars ? L(' · 已扣除缓存 ', ' · Cached ') + chars(quote.cachedChars) : ''
  return (quote.approximate ? L('预计最多 ', 'Up to ') : L('预计消耗 ', 'Estimated ')) + cost + cached
}

export function useDraftCost({ provider, voice, content, format }) {
  const code = voice?.code
  const id = code?.startsWith('mimo:') ? 'mimo' : ['xfyun', 'mimo', 'moss-pro'].includes(provider?.id) ? provider.id : ''
  const moss = id === 'moss-pro'
  const { balance, refresh, button } = useAccount(moss ? '' : id)
  const [version, setVersion] = useState(0)
  const [editing, setEditing] = useState(false)
  const [result, setResult] = useState(null)
  const hasText = !!id && !!content.trim()
  useEffect(() => {
    setResult(null)
    if (!hasText || id === 'mimo') return
    let active = true
    const timer = setTimeout(async () => {
      let estimate
      try {
        const r = await api('studioDraftEstimate', { text: content, voice: code, format })
        if (r.estimate?.provider === id) estimate = r.estimate
      } catch { /* 预估不可用时仍允许按实际工程重新核价 */ }
      if (active) setResult({ content, code, format, version, estimate })
    }, 280)
    return () => { active = false; clearTimeout(timer) }
  }, [code, content, format, id, version, hasText])
  if (!id) return {}
  const current = !!result && result.content === content && result.code === code && result.format === format && result.version === version
  const quote = current ? result.estimate : null
  const engine = quote?.engine || voice?.engine
  const rate = balance?.rates?.[engine]
  const quota = balance?.quotas?.[engine]
  const left = remaining(quota)
  const short = quote && (left !== null ? left < quote.billableChars : quota?.kind === 'calls' && quota.amount < quote.calls)
  const conversion = moss ? amount => '¥' + n(amount * provider.pricePer10k / 10000) : amount => points(amount, rate)
  const cost = id === 'mimo' ? L('预计 0 积分 · 语音合成限时免费', 'Estimated 0 points · TTS free for a limited time')
    : quote ? costText(quote, conversion) : current ? L('预估不可用，生成时将重新核算', 'Estimate unavailable. Checked again at generation.') : L('计算预计消耗…', 'Estimating…')
  const options = id === 'xfyun' && balance?.rates
  const display = h('div', { 'data-draft-cost': id, style: { ...row, padding: '6px 0', fontSize: 12.5, fontVariantNumeric: 'tabular-nums' } },
    hasText ? h('strong', { role: 'status', title: quote ? L('按本次合成的文字估算，实际扣量以平台为准。', 'Based on text to synthesize. Actual usage is determined by the provider.') : '' }, cost) : null,
    short ? h('span', { style: { color: T.danger } }, L('额度可能不足', 'Quota may be insufficient')) : null,
    h('span', { className: 've-dim' }, moss
      ? L(`参考价 ¥${provider.pricePer10k.toFixed(2)} / 万输入字符，以平台账单为准`, `¥${provider.pricePer10k.toFixed(2)} per 10,000 input characters. Actual charges may vary.`)
      : balanceText(balance, engine)),
    balance && !['needs-token', 'unconfigured'].includes(balance.status) ? button : null,
    options ? h('button', { type: 'button', className: 've-btn ve-lite', 'aria-expanded': editing, 'data-draft-options': '',
      onClick: () => setEditing(!editing) }, editing ? L('收起', 'Close') : L('额度与积分设置', 'Quota & rates')) : null,
    editing && options ? h('div', { style: { flexBasis: '100%', paddingBottom: 8 } }, h(XfOptions, { balance, refresh })) : null)
  return {
    display, billable: quote?.billableChars,
    conversion,
    afterPreview() { setVersion(v => v + 1); if (id === 'xfyun') refresh() },
  }
}
