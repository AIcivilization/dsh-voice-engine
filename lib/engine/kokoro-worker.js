// sherpa-onnx 的 CPU 合成是同步调用，放到独立进程，避免阻塞 DSH。
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

function load({ sherpa, model }) {
  const { OfflineTts } = createRequire(import.meta.url)(sherpa)
  if (!OfflineTts) throw new Error('请升级 DSH 的 sherpa-onnx 语音组件')
  const file = f => join(model, f)
  const kokoro = {
    model: file('model.int8.onnx'), voices: file('voices.bin'), tokens: file('tokens.txt'),
    dataDir: file('espeak-ng-data'), dictDir: file('dict'),
    lexicon: ['lexicon-zh.txt', 'lexicon-us-en.txt'].map(file).join(','), lang: '', lengthScale: 1,
  }
  const tts = new OfflineTts({
    model: { kokoro, numThreads: 4, provider: 'cpu', debug: 0 },
    ruleFsts: ['phone', 'date', 'number'].map(t => file(t + '-zh.fst')).join(','),
    maxNumSentences: 1, silenceScale: 0.2,
  })
  if (tts.numSpeakers !== 103) throw new Error('Kokoro 音色表与模型版本不匹配')
  return tts
}

let engine
for await (const line of createInterface({ input: process.stdin })) {
  let id, reply
  try {
    const msg = JSON.parse(line)
    id = msg.id
    if (msg.op === 'load') {
      engine = load(msg)
      reply = { ok: true }
    } else {
      const { samples } = engine.generate({ text: msg.text, sid: msg.sid, speed: msg.speed })
      const pcm = Buffer.alloc(samples.length * 2)
      for (let i = 0; i < samples.length; i++) pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 2 * i)
      reply = { ok: true, pcm16: pcm.toString('base64'), sampleRate: engine.sampleRate }
    }
  } catch (error) { reply = { ok: false, error: error.message } }
  process.stdout.write(JSON.stringify({ id, ...reply }) + '\n')
}
