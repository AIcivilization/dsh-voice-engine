// lib/llm.js — 用 DSH 里配好的大模型（ctx.llm），不用另填密钥
//
// 对外：complete({ system, user, maxTokens, signal }) → 文本。插件启动时把 DSH 的 llm 和「默认模型」交进来；
// 用户在 DSH 里换了默认模型，下一次调用就跟着换。测试里直接给一个假的 { complete }。

import { randomUUID } from 'node:crypto'
import { SpeakError } from './speak.js'

let hostLlm = null
let defaults = null

export function setHostLlm(llm) {
  hostLlm = llm ?? null
}
export function setDefaultModel(service) {
  defaults = service ?? null
}

/** 现在用的模型 { provider, model }；没有返回 null */
export function currentModel() {
  try {
    const sel = defaults?.currentSelection?.()
    return sel?.provider && sel?.model ? { provider: sel.provider, model: sel.model } : null
  } catch {
    return null
  }
}

/** 包成 complete()。拿不到模型时报清楚 */
export function dshLlm(llm = hostLlm, route = currentModel) {
  return {
    label() {
      const r = route()
      return r ? `${r.provider}/${r.model}` : ''
    },
    async complete({ system, user, maxTokens = 16000, signal }) {
      if (!llm || typeof llm.stream !== 'function') throw new SpeakError({ kind: 'engine', summary: '翻译要用 DSH 里的大模型，现在拿不到', hint: '在 DSH 桌面版里用；单独运行声音引擎时不能翻译' })
      const r = route()
      if (!r) throw new SpeakError({ kind: 'engine', summary: '找不到可用的大模型', hint: '请在 DSH 里选一个默认模型' })
      const message = { id: randomUUID(), role: 'user', source: { kind: 'plugin', plugin: 'dsh-voice-engine' }, content: [{ type: 'text', text: user }] }
      let text = ''
      for await (const chunk of llm.stream({ provider: r.provider, model: r.model, system, messages: [message], maxTokens, ...(signal ? { signal } : {}) })) {
        if (chunk.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text
        if (chunk.type === 'finish' && chunk.reason && chunk.reason.kind !== 'stop') {
          const why = chunk.reason.failure?.message
          throw new SpeakError({ kind: 'engine', summary: `大模型没有正常结束（${chunk.reason.kind}${why ? `：${why}` : ''}）`, hint: '再试一次；还不行就在 DSH 里换个默认模型' })
        }
      }
      return text
    },
  }
}
