import { fileURLToPath } from 'node:url'
import { SpeakError } from '../../speak.js'
import { CLONE_PREFIX } from '../../clone.js'
import { designVoices } from '../design.js'
import { mlxWorker } from '../local-worker.js'
import { MOSS, TOKENIZER } from '../mlx-models.js'
import { localizedText, referencePath, referenceTag, referenceVoices, referenceWarnings, valley, valleyVoice } from './references.js'
import { platformModel } from './local-model.js'

const worker = mlxWorker('moss', 'MOSS Nano', fileURLToPath(new URL('../../../python/mlx_worker.py', import.meta.url)))

const moss = platformModel({
  id: 'moss', name: 'MOSS Nano', model: MOSS, codec: TOKENIZER, worker,
  windowsAbout: 'MOSS-TTS-Nano-100M · 本机免费，无需独显。支持多语种朗读和声音克隆，不调用付费 API。',
  about: 'MOSS-TTS-Nano-100M · 本机免费。多语种朗读和声音克隆，提供「山谷」样音，也能用已保存的设计声音或已授权录音。需要 Apple 芯片 Mac，与 Ming 共用运行环境。',
  languages: 'zh en de es fr ja it hu ko ru fa ar pl pt cs da sv el tr'.split(' '),
  capabilities: { clone: true },
  clone: { code: p => 'moss:' + CLONE_PREFIX + p.id },
  voices: () => [
    valleyVoice,
    ...designVoices(), ...referenceVoices(),
  ],
  cacheTag: voice => 'nano1-' + referenceTag(voice),
  async synthesize({ voice, text, speed = 1, signal }, deps = {}) {
    const wav = voice === 'valley' ? valley : await referencePath(voice, deps.env)
    // 同一短句偶尔会拖出十几秒杂音。重试时换采样种子，异常输出不进缓存。
    const line = localizedText(text)
    const chars = line.match(/[\p{L}\p{N}]/gu)?.length ?? 0
    const limit = Math.max(6, chars * 0.55 + 1)
    for (const seed of [42, 43, 44]) {
      signal?.throwIfAborted()
      const audio = await moss.generate({ text: line, ref: { wav }, seed }, deps, signal)
      if (audio.pcm.length / (2 * audio.sampleRate) <= limit) return { ...audio, warnings: referenceWarnings(voice, speed) }
    }
    throw new SpeakError({ kind: 'engine', summary: 'MOSS Nano 连续生成了异常长的音频', hint: '请缩短句子或更换参考样音' })
  },
})
export default moss
