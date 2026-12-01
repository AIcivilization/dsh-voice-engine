// lib/engine/providers/ming.js — 本机：Ming 语音，Apple 芯片的 Mac 上离线合成（实现在 ../ming.js）
//
// 能克隆：「我的声音」（lib/clone.js）的录音直接当参考，不用训练、不联网、不花钱。
// 克隆出来的音色编号是 ming:clone-<编号>，名字就是用户起的名字。

import { CLONE_PREFIX, ensureCleanRef, getProfile, listProfiles, refOf } from '../../clone.js'
import { SpeakError } from '../../speak.js'
import { MING_VOICES, findMing, mingSpeak, mingStatus, mingUnsupported } from '../ming.js'
import { MODEL_BYTES, cancelInstall, installState, ownRoot, startInstall, uninstall } from '../ming-install.js'
import { byIdOrName } from './util.js'

/**
 * 克隆跑偏的样子（真机实测）：一句三秒的话生成到十几秒的上限，全是啸叫；或者又长又轻的嗡嗡声。
 * 正常的人声峰值在 0.6 上下。按字数估一个正常长度来比。
 */
export function looksBroken(pcm, sampleRate, text) {
  const ms = (pcm.length / 2 / sampleRate) * 1000
  const words = [...String(text)].filter((c) => /[\p{L}\p{N}]/u.test(c)).length
  const expected = Math.max(1500, words * 280)
  if (ms > Math.max(6000, expected * 2.5)) return true
  let peak = 0
  for (let i = 0; i < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)))
  // 太轻：正常的克隆人声峰值在 0.6 上下，嗡嗡声只有 0.2 左右。重来一次的代价只是几秒钟
  return ms > 800 && peak / 32768 < 0.3
}

const cloneVoices = () => listProfiles().map((p) => ({ id: `${CLONE_PREFIX}${p.id}`, name: p.name, gender: p.gender, lang: 'zh', style: '我的声音', clone: true }))
const allVoices = () => [...MING_VOICES, ...cloneVoices()]

export default {
  id: 'ming',
  name: 'Ming',
  nameEn: 'Ming',
  kind: 'local',
  note: '免费，在本机合成，不联网；只支持 Apple 芯片的 Mac，第一次要加载模型。能用「我的声音」克隆',
  capabilities: { clone: true },
  setup: { type: 'install' },
  /** 下载安装：在后台装，进度看 installInfo */
  install(env = process.env) {
    const why = mingUnsupported()
    if (why) throw new SpeakError({ kind: 'param', summary: why, hint: '换一家来源：Edge、小米 MiMo 都免费' })
    if (findMing(env)) return mingStatus(env)
    startInstall(env)
    return mingStatus(env)
  },
  cancelInstall: () => cancelInstall(),
  async uninstall(env = process.env) {
    await uninstall(env)
    return mingStatus(env)
  },
  installInfo(env = process.env) {
    const found = findMing(env)
    const state = installState()
    return {
      supported: !mingUnsupported(),
      unsupported: mingUnsupported() ?? '',
      installed: Boolean(found),
      own: Boolean(found && found.root === ownRoot(env)),
      where: found?.root ?? '',
      sizeBytes: MODEL_BYTES,
      about: '离线、免费，在这台电脑上合成，文字不出电脑；能用「我的声音」克隆。要下载约 1.6 GB 的声音模型和约 450 MB 的程序，第一次合成要加载模型（约 2 GB 内存）。',
      ...state,
    }
  },
  status: (env = process.env) => mingStatus(env),
  voices: allVoices,
  /** 克隆的录音清理过（或重录）以后，之前合成的缓存作废：里面可能是跑偏的啸叫 */
  cacheTag: (voice) => {
    if (!String(voice).startsWith(CLONE_PREFIX)) return ''
    const p = getProfile(voice.slice(CLONE_PREFIX.length))
    return p ? `clean${p.cleaned ?? 0}` : ''
  },
  findVoice: (text) => byIdOrName(allVoices(), text),
  /** 克隆不用训练：录音就是参考。这里只确认录音还在 */
  clone: {
    code: (profile) => `ming:${CLONE_PREFIX}${profile.id}`, // 不用训练，录音就是参考
  },
  async synthesize({ text, voice, speed = 1 }, deps = {}) {
    const env = deps.env ?? process.env
    const clone = String(voice).startsWith(CLONE_PREFIX)
    if (clone) await ensureCleanRef(voice.slice(CLONE_PREFIX.length), env)
    const ref = clone ? refOf(voice, env) : undefined
    const run = () => mingSpeak(text, voice, { env, ref, ...(deps.mingWorker ? { workerImpl: deps.mingWorker } : {}) })
    let { pcm, sampleRate } = await run()
    // 克隆偶尔会跑偏，出来的是啸叫或嗡嗡的长音：认出来就重来，最多三次
    for (let attempt = 1; clone && looksBroken(pcm, sampleRate, text); attempt += 1) {
      if (attempt >= 3) throw new SpeakError({ kind: 'engine', summary: '用这段录音克隆，连续三次出来的都不是人声', hint: '请用户到「设置 → 声音引擎 → 我的声音」重录：安静的地方、不要有嗡嗡声（风扇、电器），照着稿子读完' })
      ;({ pcm, sampleRate } = await run())
    }
    const warnings = Math.abs(speed - 1) > 0.01 ? ['Ming 没有调语速，用的是正常语速'] : []
    if (ref) warnings.push('这是用「我的声音」克隆合成的：发布时要标明是 AI 合成')
    return { pcm, sampleRate, warnings }
  },
}
