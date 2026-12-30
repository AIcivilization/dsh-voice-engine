// 1.7B VoiceDesign 生成样音，Base 用相同的参考音频读新的文稿。两份权重共享 Windows 运行程序。
import { CLONE_PREFIX, ensureCleanRef, refOf } from '../../clone.js'
import { designRef, designVoices } from '../design.js'
import { windowsModel } from '../windows-native.js'
import { localizedText, referenceTag, referenceVoices, referenceWarnings, valley, valleyVoice } from './references.js'
import { byIdOrName } from './util.js'

const id = 'qwen3-tts'
const name = 'Qwen3-TTS 1.7B'
const native = windowsModel(id, name, '本机声音设计与多语种克隆。包含 VoiceDesign 和 Base 两个模型，建议使用独立显卡。')
const voices = () => [{ ...valleyVoice, name: '山谷 · Qwen' }, ...designVoices(id), ...referenceVoices()]
const generate = (input, deps, signal) => deps.qwenWorker
  ? deps.qwenWorker.synthesize({}, input, signal) : native.generate(input, deps, signal)

export default {
  ...native, id, name, nameEn: name, kind: 'local', onWhenInstalled: true,
  languages: 'zh en ja ko de fr ru pt es it'.split(' '),
  capabilities: { clone: true, design: true },
  clone: { code: profile => id + ':' + CLONE_PREFIX + profile.id },
  voices, findVoice: text => byIdOrName(voices(), text),
  cacheTag: referenceTag,
  design({ design, text }, deps = {}) {
    return generate({ text: localizedText(text), design }, deps)
  },
  async synthesize({ text, voice, speed = 1, signal }, deps = {}) {
    let ref
    if (voice === 'valley') ref = { wav: valley }
    else if (voice.startsWith('design-')) ref = designRef(voice, deps.env)
    else {
      await ensureCleanRef(voice, deps.env)
      ref = refOf(voice, deps.env)
    }
    const audio = await generate({ text: localizedText(text), ref }, deps, signal)
    return { ...audio, warnings: referenceWarnings(voice, speed) }
  },
}
