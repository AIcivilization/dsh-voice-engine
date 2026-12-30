// 可下载的本机模型。只在用户点安装后下载，装好才默认列入音色库；手动开关始终优先。
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { paths } from '../../config.js'
import { SpeakError } from '../../speak.js'
import { installer, installRuntime, downloadModel, removeMlxModel, runtimeReady, mlxPython } from '../ming-install.js'
import { mingUnsupported } from '../ming.js'
import { windowsModel } from '../windows-native.js'
import { windowsX64 } from '../local-guide.js'
import { byIdOrName } from './util.js'

export const modelDir = (id, env) => join(paths(env).root, id, 'model')

export function localModel({ id, name, about, size, unsupported, installed, setup, remove, voices, ...spec }) {
  const status = (env = process.env) => {
    const why = unsupported(env)
    if (why) return { ready: false, reason: why }
    const { installing } = setup.state()
    if (installing) return { ready: false, reason: '正在安装 ' + name + '，' + installing.step }
    if (installed(env)) return { ready: true, where: modelDir(id, env) }
    return { ready: false, reason: '尚未安装 ' + name, fix: '请到「声音工作台 → 设置 → 本机与在线服务」下载模型' }
  }
  return {
    id, name, nameEn: name, kind: 'local', onWhenInstalled: true,
    note: about, setup: { type: 'install' }, modelBytes: size, status,
    voices, findVoice: text => byIdOrName(voices(), text),
    install(env = process.env) {
      const reason = unsupported(env)
      if (reason) throw new SpeakError({ kind: 'engine', summary: reason })
      if (!installed(env)) setup.start(env)
      return status(env)
    },
    cancelInstall: setup.cancel,
    installInfo(env = process.env) {
      const reason = unsupported(env)
      const own = installed(env)
      return {
        supported: !reason, unsupported: reason || '', installed: own, own,
        where: own ? modelDir(id, env) : '', about, sizeBytes: size,
        runtimeBytes: spec.mlx && !runtimeReady(env) ? 450e6 : 0, ...setup.state(),
      }
    },
    async uninstall(env = process.env) {
      if (setup.state().installing) throw new Error('正在安装，先取消或等装完')
      await remove(env)
      return status(env)
    },
    ...spec,
  }
}

export function platformModel({ id, name, model, codec, worker, windowsAbout, ...spec }) {
  if (windowsX64) {
    const native = windowsModel(id, name, windowsAbout)
    return {
      ...spec, ...native, id, name, nameEn: name, kind: 'local', onWhenInstalled: true,
      findVoice: text => byIdOrName(spec.voices(), text),
      cacheTag: voice => 'gguf1-' + spec.cacheTag(voice),
      generate(message, deps = {}, signal) {
        const injected = deps[id + 'Worker']
        return injected ? injected.synthesize({}, message, signal) : native.generate(message, deps, signal)
      },
    }
  }
  const size = model.size + (codec?.size ?? 0)
  const setup = installer(name, async (env, signal, progress) => {
    await installRuntime(env, signal, progress)
    const dir = modelDir(id, env)
    const report = done => progress({ step: '下载 ' + name, done, total: size })
    if (codec) await downloadModel(join(dir, 'audio_tokenizer'), report, signal, codec)
    await downloadModel(dir, done => report((codec?.size ?? 0) + done), signal, model)
  }, true)
  const provider = localModel({
    ...spec, id, name, size, setup, mlx: true, stop: worker.stop,
    unsupported: () => mingUnsupported()?.replace('本机 Ming', name),
    installed: env => {
      const dir = modelDir(id, env)
      return runtimeReady(env) && existsSync(join(dir, '.verified')) &&
        (!codec || existsSync(join(dir, 'audio_tokenizer', '.verified')))
    },
    remove: env => removeMlxModel(id, env, worker.stop),
  })
  provider.generate = (message, deps, signal) => {
    const env = deps.env ?? process.env
    const injected = deps[id + 'Worker']
    if (!injected) {
      const st = provider.status(env)
      if (!st.ready) throw new SpeakError({ kind: 'engine', summary: st.reason, hint: st.fix })
    }
    return (injected || worker).synthesize({ python: mlxPython(env), model: modelDir(id, env) }, message, signal)
  }
  return provider
}
