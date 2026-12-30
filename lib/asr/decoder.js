// 文件和实时听写共用同一套模型配置。每路音频有自己的 VAD 状态。
import { createRequire } from 'node:module'

export const RATE = 16000
export const WINDOW = 512
export const LEAD = RATE / 2

export function createDecoder(opt) {
  const sherpa = createRequire(import.meta.url)(opt.sherpa || 'sherpa-onnx-node')
  const threads = opt.threads || 2

  const recognizer = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: RATE, featureDim: 80 },
    modelConfig: {
      senseVoice: { model: opt.models.model, language: opt.language || 'auto', useInverseTextNormalization: 1 },
      tokens: opt.models.tokens,
      numThreads: threads,
      provider: 'cpu',
      debug: 0,
    },
  })
  const maxSpeech = opt.maxSpeechSeconds || 20
  const minSilence = opt.minSilenceSeconds || 0.6
  const createVad = () => new sherpa.Vad({
    sileroVad: {
      model: opt.models.vad,
      threshold: opt.vadThreshold || 0.5,
      minSilenceDuration: minSilence,
      minSpeechDuration: opt.live ? 0.1 : 0.25,
      maxSpeechDuration: maxSpeech,
      windowSize: WINDOW,
    },
    sampleRate: RATE,
    numThreads: 1,
    provider: 'cpu',
    debug: 0,
  }, maxSpeech + minSilence + 5)

  const decode = (samples) => {
    const stream = recognizer.createStream()
    stream.acceptWaveform({ sampleRate: RATE, samples })
    recognizer.decode(stream)
    return recognizer.getResult(stream).text.trim()
  }
  return { createVad, decode, sherpa }
}
