// lib/stream.js — 实时发音：文字一边来，声音一边出
//
// 给交互对话用：AI 一边写回复，这里一边切句、一边合成、按顺序交出去，用户插话时可以立刻打断。
//   const s = createSpeechStream({ voice: 'ming:灵小雅' })
//   s.push('你好，')             // 文字可以一点点给（模型流式输出的片段）
//   s.push('今天天气不错。')
//   s.end()                      // 没有更多文字了
//   for await (const seg of s) play(seg.audio)   // 一句一段，按顺序；seg.error 表示这一句失败
//   s.cancel()                   // 打断：没合成的不再合成，没交出的不再交
//
// 延迟：第一段在第一个逗号处就切（够 6 个字），先出声；之后按句号切，太长的在逗号处切。
// 最多同时合成 2 句（ahead），后面的边播边合成。哪家声音都能用；收费的由调用方用 check 把关。

import { synthesizeAny } from './engine/index.js'

const HARD = /[。！？!?；;…\n]/
const SOFT = /[，,、：:]/
const CLOSERS = /[。！？!?；;…”’」』）)\]\s]/

/**
 * 增量切句。push 给新到的文字，返回已经完整的句子；flush 把剩下的都交出来。
 * 英文句点后面要跟空白才算句末（3.14、v1.2 不切），所以句点在最后一个字时先等一等。
 */
export function createSplitter({ firstSoftMin = 6, maxLen = 80 } = {}) {
  let buf = ''
  let count = 0
  const take = () => {
    const out = []
    for (;;) {
      let cut = -1
      for (let i = 0; i < buf.length; i += 1) {
        if (HARD.test(buf[i]) || (buf[i] === '.' && /\s/.test(buf[i + 1] ?? ''))) {
          cut = i
          break
        }
      }
      if (count === 0) {
        // 第一段：句号和够长的第一个逗号，哪个在前在哪切，早点出声
        const limit = cut < 0 ? buf.length : cut
        for (let i = firstSoftMin - 1; i < limit; i += 1) {
          if (SOFT.test(buf[i])) {
            cut = i
            break
          }
        }
      }
      if (cut < 0 && buf.length > maxLen) {
        // 一句太长：在最后一个逗号处切，没有逗号就硬切
        let soft = -1
        for (let i = 0; i < maxLen; i += 1) if (SOFT.test(buf[i])) soft = i
        cut = soft >= 0 ? soft : maxLen - 1
      }
      if (cut < 0) break
      let end = cut + 1
      while (end < buf.length && CLOSERS.test(buf[end])) end += 1
      out.push(buf.slice(0, end))
      buf = buf.slice(end)
      count += 1
    }
    return out
  }
  return {
    push(delta) {
      buf += String(delta ?? '')
      return take()
    },
    flush() {
      const rest = buf
      buf = ''
      return rest.trim() ? [rest] : []
    },
  }
}

/** 模型的回复常带 Markdown：念出来之前去掉记号、链接地址、代码 */
export function speakable(text) {
  const clean = String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\*\*|__|~~|\*/g, '')
    .replace(/^\s*#{1,6}\s*/gm, '')
    .replace(/^\s*(?:[-+>]|\d+\.)\s+/gm, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return /[\p{L}\p{N}]/u.test(clean) ? clean : ''
}

/**
 * 一路实时发音。
 * options：voice、speed（倍数）、format（mp3/wav）、ahead（同时合成几句，默认 2）、
 *   check(text) 合成每句前调用，抛错就不合成这句（收费、对外开放的规则在调用方）
 * 交出的每段：{ index, text, audio, format, contentType, durationMs, engine, voice, charged, cached, readyMs } 或 { index, text, error }
 */
export function createSpeechStream({ voice, emotion, speed = 1, format = 'mp3', ahead = 2, check, splitter: splitOptions, signal, mapError } = {}, deps = {}) {
  ahead = Math.max(1, Math.min(8, Math.floor(Number(ahead)) || 2))
  if (splitOptions?.maxLen !== undefined && !(Number.isInteger(splitOptions.maxLen) && splitOptions.maxLen > 0)) throw new RangeError('maxLen 必须是正整数')
  const controller = new AbortController()
  const splitter = createSplitter(splitOptions)
  const segments = []
  const queue = []
  const started = Date.now()
  let ended = false
  let cancelled = false
  let running = 0
  let inputError
  let waiters = []
  const wake = () => {
    const list = waiters
    waiters = []
    for (const fn of list) fn()
  }
  const pump = () => {
    while (!cancelled && running < ahead && queue.length) {
      const seg = queue.shift()
      running += 1
      seg.run().finally(() => {
        running -= 1
        pump()
      })
    }
  }
  const add = (raw) => {
    const text = speakable(raw)
    if (!text) return
    const index = segments.length
    let settle
    const result = new Promise((resolve) => { settle = resolve })
    segments.push({
      result,
      settle,
      run: async () => {
        try {
          if (check) await check(text)
          const r = await synthesizeAny({ voice, text, emotion, speed, format, signal: controller.signal }, deps)
          settle({ index, text, audio: r.audio, format: r.format, contentType: r.contentType, durationMs: r.durationMs, engine: r.engine, voice: r.voice, charged: r.charged, cached: r.cached, readyMs: Date.now() - started })
        } catch (error) {
          settle({ index, text, error: mapError ? mapError(error) : error })
        }
      },
    })
    queue.push(segments[index])
    pump()
    wake()
  }

  const stream = {
    /** 新到的文字；可以是半句 */
    push(delta) {
      if (cancelled) return
      if (ended) throw new Error('已经 end 了，不能再 push')
      for (const s of splitter.push(delta)) add(s)
    },
    /** 没有更多文字：剩下的半句也念 */
    end(rest, error) {
      if (ended || cancelled) return
      inputError = error
      if (rest) for (const s of splitter.push(rest)) add(s)
      for (const s of splitter.flush()) add(s)
      ended = true
      wake()
    },
    /** 打断：正在合成的放弃，后面的不再合成，迭代马上结束 */
    cancel() {
      if (cancelled) return
      cancelled = true
      ended = true
      queue.length = 0
      // 有些来源无法中止正在计算的那一句，也必须立即唤醒等它的消费者。
      for (const seg of segments) seg.settle()
      controller.abort()
      signal?.removeEventListener('abort', stream.cancel)
      wake()
    },
    get cancelled() {
      return cancelled
    },
    get signal() {
      return controller.signal
    },
    get size() {
      return segments.length
    },
    async* [Symbol.asyncIterator]() {
      let i = 0
      try {
        for (;;) {
          if (cancelled) return
          if (i < segments.length) {
            const seg = await segments[i].result
            if (cancelled) return
            i += 1
            yield seg
            continue
          }
          if (ended) {
            if (inputError) throw inputError
            return
          }
          await new Promise((resolve) => waiters.push(resolve))
        }
      } finally {
        signal?.removeEventListener('abort', stream.cancel)
        if (!ended || i < segments.length) stream.cancel()
      }
    },
  }
  if (signal?.aborted) stream.cancel()
  else signal?.addEventListener('abort', stream.cancel, { once: true })
  return stream
}

/** 一次给全部文字（字符串，或者模型流式输出那样的异步可迭代对象），返回同样的流 */
export function speakStream(input, options = {}, deps = {}) {
  const stream = createSpeechStream(options, deps)
  if (typeof input === 'string') {
    stream.end(input)
  } else {
    ;(async () => {
      let iter
      const stop = () => { Promise.resolve().then(() => iter?.return?.()).catch(() => {}) }
      try {
        if (stream.cancelled) return
        iter = input[Symbol.asyncIterator]?.() ?? input[Symbol.iterator]()
        stream.signal.addEventListener('abort', stop, { once: true })
        while (!stream.cancelled) {
          const { value, done } = await iter.next()
          if (done) break
          stream.push(value)
        }
      } catch (error) {
        stream.end('', error)
      } finally {
        stream.signal.removeEventListener('abort', stop)
        stream.end()
      }
    })()
  }
  return stream
}
