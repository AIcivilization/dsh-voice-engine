// 只保存引擎本次实际生成的样音，不接受客户端回传的音频。与用户授权录音分开存放，
// 设计音色不会进入云端克隆、训练或自动选声。
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getState, paths, saveState } from '../config.js'
import { SpeakError, wavFromPcm } from '../speak.js'
import { analyzeWav } from '../clone.js'

const fail = (summary, hint = '') => new SpeakError({ kind: 'param', summary, hint })
const records = () => getState().designs ??= {}
const fileOf = (id, env) => join(paths(env).root, 'designs', id + '.wav')
export const listDesigns = () => Object.values(records()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
export const designVoices = (provider) => listDesigns().filter(d => !provider || d.provider === provider)
  .map(d => ({ id: d.id, name: d.name, gender: 'unknown', lang: 'zh', style: '设计声音', designed: true }))

function record(id) {
  if (typeof id !== 'string' || !Object.hasOwn(records(), id)) throw fail('找不到这个设计声音')
  return records()[id]
}
export function designRef(id, env) {
  const d = record(id)
  return { wav: fileOf(d.id, env), text: d.text }
}
export const readDesign = (id, env) => readFile(designRef(id, env).wav)

export async function deleteDesign(id, env) {
  const d = record(id)
  const state = getState()
  delete records()[id]
  if (state.settings.defaultVcn?.endsWith(':' + d.id)) state.settings.defaultVcn = ''
  await saveState(env)
  await rm(fileOf(d.id, env), { force: true })
}

// 每个工作台服务最多保留四次试听，过期后释放音频。保存时直接使用选中的那次输出。
export function designActions(env, providerFor, deps) {
  const previews = new Map()
  return {
    async designPreview({ provider = 'ming', design, text, emotion, speed }) {
      const p = providerFor(provider)
      if (speed != null && (!Number.isFinite(speed) || speed < 0.5 || speed > 2)) throw fail('语速需要在 0.5 到 2 之间')
      const prompt = String(design ?? '').trim()
      const line = String(text ?? '').trim()
      if (!prompt || prompt.length > 240) throw fail('请用 1 到 240 个字描述声音')
      if (!line || line.length > 120) throw fail('请用 1 到 120 个字作为试听稿')
      const { pcm, sampleRate } = await p.design({ design: prompt, text: line, emotion, speed }, deps)
      const wav = wavFromPcm(pcm, sampleRate)
      const check = analyzeWav(wav)
      const token = randomUUID()
      const problem = check.ok ? '' : check.problems.join('，')
      if (!problem) {
        if (previews.size >= 4) previews.delete(previews.keys().next().value)
        const timer = setTimeout(() => previews.delete(token), 15 * 60 * 1000)
        timer.unref()
        previews.set(token, { provider, design: prompt, text: line, durationMs: check.durationMs, wav })
      }
      return { token: problem ? null : token, problem, durationMs: check.durationMs, audio: wav.toString('base64') }
    },
    async designSave({ token, name }) {
      const saved = previews.get(token)
      if (!saved) throw fail('样音已过期，请重新生成试听')
      providerFor(saved.provider)
      const label = String(name ?? '').trim()
      if (!label || label.length > 20) throw fail('请给声音起一个不超过 20 字的名字')
      if (listDesigns().some(d => d.name === label)) throw fail('已经有同名的设计声音，请换个名字')
      const { wav, ...info } = saved
      const id = 'design-' + randomUUID()
      const d = { ...info, id, name: label, createdAt: new Date().toISOString() }
      previews.delete(token)
      await mkdir(join(paths(env).root, 'designs'), { recursive: true, mode: 0o700 })
      await writeFile(fileOf(id, env), wav, { mode: 0o600, flag: 'wx' })
      records()[id] = d
      await saveState(env)
      return { code: d.provider + ':' + id, designs: listDesigns() }
    },
    async designDelete({ id }) {
      await deleteDesign(id, env)
      return { designs: listDesigns() }
    },
  }
}
