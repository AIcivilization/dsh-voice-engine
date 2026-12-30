// 最小 DSH 示例。把命令的文字显示出来，用户允许时同时朗读。无需导入引擎内部模块。
export const name = 'dsh-reminder-example'

export function apply(ctx) {
  let engine
  let playing
  let voice
  const stop = () => { playing?.stop(); playing = undefined }
  const show = (text) => ({ kind: 'success', text })

  ctx.inject(['voiceEngine'], c => {
    c.effect(() => {
      engine = c.voiceEngine
      return () => { stop(); engine = undefined }
    }, 'reminder:voice')
  })
  ctx.inject(['commands'], c => {
    c.effect(() => c.commands.register({
      name: 'remind',
      description: '提醒并朗读。可用 --voices、--voice 编号、--default、--stop',
      input: { hint: '该出发了' },
      async handler({ rawInput }) {
        const text = String(rawInput ?? '').trim() || '该出发了'
        if (text === '--stop') { stop(); return show('已停止') }
        const svc = engine
        if (!svc?.capabilities || !svc.play) return show(text)
        try {
          const options = { freeOnly: true }
          const caps = await svc.capabilities(options)
          if (svc !== engine) return show(text)
          if (text === '--voices') {
            const list = svc.voices(options).voices
            return show(list.map(v => v.name + ' · ' + v.id + (v.network ? '（联网）' : '（本机）')).join('\n') || caps.speak.fix)
          }
          if (text === '--default') { voice = undefined; return show('已恢复默认声音') }
          if (text.startsWith('--voice ')) {
            voice = svc.selectVoice({ ...options, voice: text.slice(8).trim() }).id
            return show('已选择 ' + voice)
          }
          if (!caps.play.ready) return show(text)
          stop()
          playing = svc.play(text, { ...options, voice })
          playing.done.catch(error => ctx.logger?.warn(error.hint ?? error.kind))
        } catch (error) {
          return show(text + '\n' + (error.hint ?? '请检查声音设置'))
        }
        return show(text)
      },
    }), 'reminder:command')
  })
}

export default { name, apply }
