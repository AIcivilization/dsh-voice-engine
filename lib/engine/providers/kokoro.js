import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findSherpa } from '../../asr/local.js'
import { SpeakError } from '../../speak.js'
import { createLocalWorker } from '../local-worker.js'
import { download, installer, run } from '../ming-install.js'
import { spokenNumbers } from '../spoken.js'
import { localModel, modelDir } from './local-model.js'

const archiveName = 'kokoro-int8-multi-lang-v1_1'
const archive = {
  size: 147082503,
  sha256: '6ea79a9e7384721688b715d0fd4075a057559ca98e82b17760ead993918c777c',
}
const dir = env => modelDir('kokoro-onnx', env)
const setup = installer('Kokoro', async (env, signal, progress) => {
  const root = dirname(dir(env))
  await mkdir(root, { recursive: true })
  const temp = await mkdtemp(join(root, 'install-'))
  try {
    const file = join(temp, archiveName + '.tar.bz2')
    await download('https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/' + archiveName + '.tar.bz2',
      file, archive, done => progress({ step: '下载 Kokoro', done, total: archive.size }), signal)
    progress({ step: '解压 Kokoro 音色和词典' })
    await run('tar', ['-xf', file, '-C', temp], { timeout: 300000, signal })
    signal.throwIfAborted()
    const model = join(temp, archiveName)
    await writeFile(join(model, '.verified'), archive.sha256)
    await rename(model, dir(env))
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})

// v1.1-zh 的 voices.bin 依次为 3 个英文女声、55 个中文女声、45 个中文男声。
// 按原始文件名固定 sid，显示顺序不改变模型编号。
const female = new Set([1,2,3,4,5,6,7,8,17,18,19,21,22,23,24,26,27,28,32,36,38,39,40,42,43,44,46,47,48,49,51,59,60,67,70,71,72,73,74,75,76,77,78,79,83,84,85,86,87,88,90,92,93,94,99])
const zh = Array.from({ length: 100 }, (_, i) => i + 1).sort((a, b) => Number(female.has(b)) - Number(female.has(a)))
export const KOKORO_VOICES = [
  ...zh.map((n, i) => {
    const f = female.has(n)
    const number = String(n).padStart(3, '0')
    return { id: (f ? 'zf_' : 'zm_') + number, sid: i + 3, name: 'Kokoro ' + (f ? '女声 ' : '男声 ') + number, lang: 'zh', gender: f ? 'female' : 'male' }
  }),
  ...['af_maple', 'af_sol', 'bf_vale'].map((id, sid) => ({
    id, sid, name: 'Kokoro ' + ['Maple', 'Sol', 'Vale'][sid], lang: 'en', gender: 'female', style: sid === 2 ? '英式英语' : '美式英语',
  })),
]

const worker = createLocalWorker({
  name: 'Kokoro',
  launch: load => ({
    command: process.execPath, args: [fileURLToPath(new URL('../kokoro-worker.js', import.meta.url))],
    env: { ELECTRON_RUN_AS_NODE: '1' }, load,
  }),
})

const kokoro = localModel({
  id: 'kokoro-onnx', name: 'Kokoro ONNX', size: archive.size, setup, stop: worker.stop,
  about: '在本机 CPU 合成，100 个中文音色和 3 个英文音色，支持调速。使用 DSH 的 sherpa-onnx 语音组件，无需 Python。',
  unsupported: env => findSherpa(env) ? '' : '缺少 sherpa-onnx，请使用带本机语音组件的 DSH 桌面版',
  installed: env => existsSync(join(dir(env), '.verified')),
  remove: async env => { worker.stop(); await rm(dir(env), { recursive: true, force: true }) },
  voices: () => KOKORO_VOICES,
  capabilities: { speed: true },
  async synthesize({ text, voice, speed = 1, signal }, deps = {}) {
    const env = deps.env ?? process.env
    const st = kokoro.status(env)
    if (!st.ready && !deps.kokoroWorker) throw new SpeakError({ kind: 'engine', summary: st.reason, hint: st.fix })
    const { sid, lang } = KOKORO_VOICES.find(v => v.id === voice)
    const found = { model: dir(env), sherpa: findSherpa(env) }
    return (deps.kokoroWorker ?? worker).synthesize(found, { text: lang === 'zh' ? spokenNumbers(text) : text, sid, speed }, signal)
  },
})
export default kokoro
