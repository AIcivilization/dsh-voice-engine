import { fileURLToPath } from 'node:url'
import { CLONE_PREFIX } from '../../clone.js'
import { designVoices } from '../design.js'
import { mlxWorker } from '../local-worker.js'
import { VOX } from '../mlx-models.js'
import { platformModel } from './local-model.js'
import { localizedText, referencePath, referenceTag, referenceVoices, referenceWarnings, valley, valleyVoice } from './references.js'

const worker = mlxWorker('voxcpm2', 'VoxCPM2', fileURLToPath(new URL('../../../python/mlx_worker.py', import.meta.url)))
const vox = platformModel({
  id: 'voxcpm2', name: 'VoxCPM2', model: VOX, worker,
  windowsAbout: '本机多语种合成、声音设计和克隆。建议使用独立显卡，长文制作前请先试听。',
  about: '本机多语种合成、声音设计和克隆。4 位版，需要 Apple 芯片 Mac，合成较慢，建议先试听短句。与 Ming 共用运行环境。',
  languages: 'ar my zh da nl en fi fr de el he hi id it ja km ko lo ms no pl pt ru es sw sv tl th tr vi'.split(' '),
  capabilities: { clone: true, cloneDelivery: true, design: true },
  clone: { code: p => 'voxcpm2:' + CLONE_PREFIX + p.id },
  voices: () => [{ ...valleyVoice, name: '山谷 · Vox' }, ...designVoices('voxcpm2'), ...referenceVoices()],
  cacheTag: referenceTag,
  design({ design, text }, deps) {
    return vox.generate({ text: localizedText(text), design }, deps)
  },
  async synthesize({ voice, text, speed = 1, instruct, signal }, deps = {}) {
    const wav = voice === 'valley' ? valley : await referencePath(voice, deps.env)
    const audio = await vox.generate({ text: localizedText(text), ref: { wav }, ...(instruct && voice.startsWith(CLONE_PREFIX) ? { instruct } : {}) }, deps, signal)
    return { ...audio, warnings: referenceWarnings(voice, speed) }
  },
})
export default vox
