// 各本机模型各自按需拉起一个子进程，串行发送 JSON 行。空闲退出，切换模型目录时重载。
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

export function createLocalWorker({ name, launch, spawnImpl = spawn, idleMs = 5 * 60 * 1000 }) {
  let current
  let timer
  let generation = 0
  let next = 0
  let chain = Promise.resolve()
  const close = () => {
    clearTimeout(timer)
    const child = current
    current = null
    child?.pending?.reject(new Error(name + ' 已停止'))
    child?.proc.kill()
  }

  function start(found, key) {
    const { command, args, env, load } = launch(found)
    const proc = spawnImpl(command, args, {
      stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
      env: { ...process.env, ...env },
    })
    const child = { proc, key, pending: null }
    current = child
    let tail = ''
    proc.stderr.on('data', d => { tail = (tail + d).slice(-1000) })
    function fail(why) {
      if (current !== child) return
      child.pending?.reject(new Error(name + ' 退出了（' + why + '）' + tail.trim().split('\n').slice(-2).join(' ')))
      close()
    }
    proc.on('error', e => fail(e.message))
    proc.on('exit', code => fail('退出码 ' + code))
    proc.stdin.on('error', e => fail(e.message))
    createInterface({ input: proc.stdout }).on('line', line => {
      let reply
      try { reply = JSON.parse(line) } catch { return }
      const pending = child.pending
      if (!pending || pending.id !== reply?.id) return
      child.pending = null
      if (reply.ok) pending.resolve(reply)
      else pending.reject(new Error(name + ' 合成失败，' + reply.error))
    })
    return send({ op: 'load', ...load })
  }

  function send(message) {
    return new Promise((resolve, reject) => {
      const id = ++next
      current.pending = { id, resolve, reject }
      current.proc.stdin.write(JSON.stringify({ ...message, id }) + '\n')
    })
  }

  function synthesize(found, message, signal) {
    const queued = generation
    const run = chain.catch(() => {}).then(async () => {
      signal?.throwIfAborted()
      if (queued !== generation) throw new Error(name + ' 已停止')
      clearTimeout(timer)
      const key = JSON.stringify(found)
      if (current?.key !== key) {
        close()
        try { await start(found, key) } catch (e) { close(); throw e }
      }
      signal?.throwIfAborted()
      const reply = await send({ op: 'speak', ...message })
      signal?.throwIfAborted()
      const pcm = Buffer.from(reply.pcm16, 'base64')
      if (!pcm.length || pcm.length % 2 || !(reply.sampleRate > 0)) throw new Error(name + ' 没有生成有效音频')
      return { pcm, sampleRate: reply.sampleRate }
    }).finally(() => {
      clearTimeout(timer)
      timer = setTimeout(close, idleMs)
      timer.unref?.()
    })
    chain = run
    return run
  }
  function stop() {
    generation++
    close()
  }
  return { synthesize, stop, running: () => Boolean(current) }
}

export function mlxWorker(engine, name, script, options) {
  return createLocalWorker({
    name,
    launch: ({ python, model }) => ({
      command: python, args: ['-I', '-B', script],
      env: { HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1', TOKENIZERS_PARALLELISM: 'false', PYTHONUNBUFFERED: '1' },
      load: { engine, model },
    }),
    ...options,
  })
}
