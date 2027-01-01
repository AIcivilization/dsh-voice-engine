// 克隆声音：录音、上传、同意、云端训练
import { API, L, S, T, api, h, pname, sourceListeners, useEffect, useRef, useState } from '../core.js'
import { play, player, usePlayer } from '../player.js'
import { CardHead } from './common.js'
import { CredentialsCard } from './sources.js'
import { VoiceRow } from '../voice-row.js'

// —— 克隆声音：录一段或传一个录音文件，勾选同意，存成能克隆的声音 ——

/** 浏览器能解码的任何录音 → 16 kHz 单声道 16 位 wav。在浏览器里转，不用 ffmpeg */
export async function toWav16k(blob) {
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
export function useRecorder(maxMs, onDone) {
  const [recording, setRecording] = useState(false)
  const [ms, setMs] = useState(0)
  const ref = useRef(null)
  const done = useRef(onDone)
  done.current = onDone

  const release = (run) => {
    clearInterval(run.timer)
    run.stream?.getTracks().forEach((track) => track.stop())
    run.stream = null
  }
  const stop = () => {
    const run = ref.current
    if (!run) return
    // 用户可以在系统授权框还没返回时取消。迟到的 stream 必须马上关闭。
    if (!run.rec) {
      ref.current = null
      setRecording(false)
    } else if (run.rec.state === 'recording') {
      run.rec.stop()
      release(run)
    }
  }
  const start = async () => {
    if (ref.current) return
    const run = {}
    ref.current = run
    setMs(0)
    setRecording(true)
    try {
      run.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      if (ref.current !== run) return release(run)
      const rec = new window.MediaRecorder(run.stream)
      run.rec = rec
      const chunks = []
      rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data) }
      rec.onstop = () => {
        release(run)
        if (ref.current !== run) return
        ref.current = null
        setRecording(false)
        done.current(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }))
      }
      rec.start()
      const began = Date.now()
      run.timer = setInterval(() => {
        const now = Date.now() - began
        setMs(now)
        if (now >= maxMs) stop()
      }, 200)
    } catch (e) {
      release(run)
      if (ref.current !== run) return
      ref.current = null
      setRecording(false)
      throw e
    }
  }
  useEffect(() => () => {
    const run = ref.current
    ref.current = null
    if (!run) return
    release(run)
    if (run.rec?.state === 'recording') run.rec.stop()
  }, [])
  return { recording, ms, start, stop }
}

/**
 * 一个「克隆声音」在一家云端来源（火山引擎）的训练：选后付费或预付费 → 训练 → 听免费样音 → 用户亲手确认使用。
 * 后付费的第一次正式合成会收槽位费，所以确认之前插件拒绝用它合成。
 */
export function CloudClone({ profile, provider, onInfo, onError }) {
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

// 使用原生对话框保留正在编辑的录音和文稿。账号登录在 Fish Audio 官网完成。
function FishDialog({ close, ready }) {
  const ref = useRef(null)
  const [status, setStatus] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    api('status').then(setStatus).catch(e => setError(e.message))
    return () => dialog.close()
  }, [])
  const provider = status?.providers.find(p => p.id === 'fish')
  const refresh = async next => {
    const value = next ?? await api('status')
    setStatus(value)
    sourceListeners.forEach(fn => fn())
    if (value.providers.some(p => p.id === 'fish' && p.on && p.ready)) ready()
  }
  return h('dialog', { ref, onCancel: close, 'aria-label': 'Fish Audio · Drama 3', className: 've-fish-dialog' },
    h('div', { className: 've-row', style: { marginBottom: 10 } },
      h('strong', null, L('接入 Fish Audio', 'Connect Fish Audio')),
      h('button', { type: 'button', className: 've-btn ve-edge ve-lite', onClick: close }, L('关闭', 'Close'))),
    provider ? h(CredentialsCard, { provider, setup: status.setups.fish, open: true, onToggle: close, onStatus: refresh })
      : h('span', { role: 'status' }, error || L('读取配置…', 'Loading settings…')))
}

export function MyVoicesCard({ open, onToggle, initial, choose, onUse, solo = false }) {
  const [model, setModel] = useState(initial || '')
  const [fishOpen, setFishOpen] = useState(false)
  usePlayer()
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState(null)
  const [scriptAt, setScriptAt] = useState(0)
  const [draft, setDraft] = useState({ name: '', gender: 'unknown', text: '' })
  const [audio, setAudio] = useState(null)
  useEffect(() => () => {
    if (audio?.url) URL.revokeObjectURL(audio.url)
  }, [audio])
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
      sourceListeners.forEach((fn) => fn()) // 选声音的菜单、音色页马上看得到新声音
      setNotice({ name: r.profile.name, warnings: r.warnings })
      setDraft({ name: '', gender: 'unknown', text: '' })
      setAudio(null)
      setConsent(false)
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
      sourceListeners.forEach((fn) => fn())
    } catch (e) {
      setError(e.message)
    }
    return undefined
  }
  const profiles = info?.profiles ?? []
  const locals = (info?.providers ?? []).filter(p => p.kind === 'local' && p.ready)
  const onlineModels = (info?.providers ?? []).filter(p => ['mimo', 'fish'].includes(p.id) && p.ready)
  const choices = solo ? [
    ...locals.filter(p => p.id === 'voxcpm2'), ...onlineModels,
    ...locals.filter(p => p.id !== 'voxcpm2'),
  ] : locals
  const selected = choices.find(p => p.id === model) || choices[0]
  const fish = selected?.id === 'fish'
  const online = fish || selected?.id === 'mimo'
  const can = !!selected || (!solo && (info?.providers ?? []).some(p => p.kind !== 'local'))
  const ready = Boolean(draft.name.trim() && audio && text.trim() && consent)
  const small = { ...S.button, height: 24, padding: '0 8px', fontSize: 12 }
  const asVoice = (p) => {
    const local = selected
    const code = p.codes.find(c => c.startsWith(local?.id + ':'))
    return { code: code ?? 'clone:' + p.id, name: p.name + (local ? ' · ' + local.name : ''), free: !fish, kind: selected?.kind || 'local', status: code ? 'ok' : 'unavailable', hasSample: false, trialText: L('你好，这是用我自己的声音合成的。', 'Hello, this is my own voice.'), gender: p.gender }
  }
  const summary = !info ? '' : profiles.length ? L(`${profiles.length} 个`, `${profiles.length}`) : can ? L('录十几秒，就能用自己的声音', 'Record a few seconds to use your own voice') : L('现在没有能克隆的来源', 'No source can clone right now')

  return h('div', { 'data-voice-card': 'clone', style: solo ? undefined : S.card },
    solo ? h('div', { className: 've-dim' }, !info ? L('读取声音…', 'Loading voices…')
      : fish ? L('Drama 3 支持逐句导演、选词演绎和停顿。试听和制作会把参考录音、原话、台词及标记发送给 Fish Audio，按量收费。请使用已授权的声音，并核对录音原话。', 'Drama 3 supports word-level direction and pauses. Paid previews and renders send the reference clip, transcript, lines and tags to Fish Audio. Use authorized voices and check the transcript.')
      : online ? L('小米 MiMo 支持逐句情绪注释。试听克隆效果和生成时会将参考录音、台词及所用注释发给小米，费用以平台为准。', 'MiMo supports delivery notes. Previews and generation send your recording, lines and notes to Xiaomi. Provider charges may apply.')
        : selected?.id === 'voxcpm2' ? L('VoxCPM2 在本机克隆和合成，支持 AI 逐句情绪注释。可以复用已有声音或录制新样音。', 'VoxCPM2 clones and renders locally with per-line delivery notes. Choose or record a voice.')
          : L('要使用 AI 情绪注释，请选 VoxCPM2（本机）、小米 MiMo 或 Fish Audio（云端）。可在「本机与在线服务」安装模型或配置密钥。', 'For AI delivery notes, use VoxCPM2 locally or MiMo or Fish Audio online. Set them up in Local and online services.'))
      : h(CardHead, { title: L('克隆声音', 'Cloned voices'), open, onToggle, summary }),
    open && info ? h('div', { style: { marginTop: 10 } },
      h('div', { className: 've-row', style: { marginBottom: 10 } },
        selected ? h('label', null, solo ? L('克隆模型　', 'Clone model  ') : L('本机克隆　', 'Clone locally  '),
          h('select', { value: selected.id, style: { ...S.input, width: 'auto' }, onChange: e => setModel(e.target.value) },
            choices.map(p => h('option', { key: p.id, value: p.id }, pname(p) + (solo ? p.id === 'fish' ? L(' · 云端收费', ' · Paid cloud') : p.id === 'mimo' ? L(' · 云端', ' · Online') : L(' · 本机', ' · Local') : ''))))) : null,
        choose && (info.localClone || solo) ? h('button', { type: 'button', style: small, onClick: () => choose('clone') },
          solo ? L('本机与在线服务', 'Local and online services') : L('选择本机模型', 'Choose local model')) : null,
        solo && !onlineModels.some(p => p.id === 'fish') ? h('button', { type: 'button', style: small, 'data-fish-setup': '', onClick: () => setFishOpen(true) },
          L('接入 Drama 3 · 获取 API Key', 'Connect Drama 3 · Get API key')) : null),
      fishOpen ? h(FishDialog, { close: () => setFishOpen(false), ready: () => { setModel('fish'); setFishOpen(false) } }) : null,
      profiles.map((p) => h('div', { key: p.id, 'data-voice-profile': p.id },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
          h('div', { style: { flex: '1 1 150px', minWidth: 0 } }, h(VoiceRow, { key: asVoice(p).code, voice: asVoice(p), compact: true })),
          selected && onUse && asVoice(p).status === 'ok' ? h('button', { type: 'button', style: solo ? S.primary : small, onClick: () => solo ? onUse(asVoice(p).code, asVoice(p).name) : onUse(asVoice(p).code) }, fish ? L('用 Drama 3 配音', 'Use Drama 3') : online ? L('用 MiMo 云端配音', 'Use MiMo online') : solo ? L('用这个声音', 'Use this voice') : L('用于创作', 'Use voice')) : null,
          h('button', { type: 'button', onClick: () => play(`ref:${p.id}`, { cloneRef: p.id }).catch((e) => setError(e.message)), title: p.text, style: small }, player.key === `ref:${p.id}` ? L('停止', 'Stop') : L('原录音', 'Original')),
          solo ? null : h('button', { type: 'button', onClick: () => remove(p.id), style: { ...small, ...(removing === p.id ? { color: T.danger, borderColor: T.danger } : {}) } }, removing === p.id ? L('确认删除', 'Confirm') : L('删除', 'Delete'))),
        // 要训练的云端来源（火山引擎）：一家一块
        solo ? null : (info.providers ?? []).filter((x) => x.needsTraining).map((x) => h(CloudClone, { key: x.id, profile: p, provider: x, onInfo: (next) => { setInfo(next); sourceListeners.forEach((fn) => fn()) }, onError: setError })))),
      notice ? h('div', { style: { ...S.muted, color: T.ok, margin: '8px 0' } },
        L(`已新建「${notice.name}」，点上面的 ▶ 听听像不像。AI 里说「用${notice.name}的声音读」就行。`, `Created "${notice.name}". Press ▶ above to hear it. In a conversation, ask the AI to read with "${notice.name}".`),
        (notice.warnings ?? []).map((w) => h('div', { key: w, style: { color: T.secondary } }, w))) : null,

      can ? h('div', { style: { borderTop: profiles.length ? `0.5px solid ${T.border}` : 'none', marginTop: profiles.length ? 10 : 0, paddingTop: profiles.length ? 10 : 0 } },
        h('div', { style: { ...S.title, marginBottom: 6 } }, L('新建', 'New voice')),
        h('div', { style: { display: 'flex', gap: 6, marginBottom: 8 } },
          h('input', { value: draft.name, maxLength: 20, onChange: (e) => setDraft({ ...draft, name: e.target.value }), placeholder: L('起个名字，比如「克隆声音」', 'Name, e.g. "Cloned voice"'), style: { ...S.input, flex: 1 } }),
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
        h('div', { style: { ...S.muted, marginTop: 6 } }, online ? L('保存时录音留在本机。云端试听和合成时会上传参考录音。', 'Saved locally. The reference is uploaded for cloud previews and synthesis.') : L('录音保存在这台电脑上。可在选声时切换已启用的本机模型，免费离线合成。', 'Recordings stay on this computer. Choose any enabled local cloning model for free offline synthesis.'))) : null) : null,
    error ? h('div', { style: { ...S.muted, color: T.danger, marginTop: 8 } }, error) : null)
}
