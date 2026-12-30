// lib/engine/providers/edge.js — 云端免费：微软 Edge「大声朗读」，经 edge-tts（实现在 ../edge.js）

import { EDGE_VOICES, edgeSpeak, edgeStatus, installEdge } from '../edge.js'
import { byIdOrName } from './util.js'

export default {
  id: 'edge',
  name: 'Edge',
  nameEn: 'Edge',
  kind: 'cloud-free',
  note: '免费，要联网，文字发到微软；不是微软的正式接口，可能失效',
  capabilities: { speed: true },
  setup: { type: 'install' },
  status: (env = process.env) => edgeStatus(env),
  install: (env = process.env) => installEdge(env),
  voices: () => EDGE_VOICES,
  findVoice: (text) => byIdOrName(EDGE_VOICES, text),
  async synthesize({ text, voice, speed = 1, signal }, deps = {}) {
    const mp3 = await edgeSpeak(text, voice, { speed, signal, beforeRetry: deps.beforeRetry, env: deps.env ?? process.env, ...(deps.edgeRun ? { run: deps.edgeRun } : {}) })
    return { mp3 }
  },
}
