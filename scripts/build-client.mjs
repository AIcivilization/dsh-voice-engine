// scripts/build-client.mjs — 把 src/client/ 打包成 DSH 要的一个文件 lib/client.js
//
// DSH 给浏览器的只有 package.json exports["./client"] 指的那一个文件，它要调用一次
// window.__ModuleLoader__.load({ id, factory })，里面不能有 import / export。
// react 不打进来：用 DSH 给的那一份（factory 的 require），打进第二份会让 hooks 出错。
// 做法参考了 any-audio（MIT）。

import { build } from 'esbuild'
import { writeFile } from 'node:fs/promises'

const OUT = 'lib/client.js'

const result = await build({
  entryPoints: ['src/client/index.js'],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: '__VoiceEngineClient',
  target: ['chrome120'],
  platform: 'browser',
  external: ['react', 'react-dom'],
  legalComments: 'none',
  charset: 'utf8',
  logLevel: 'warning',
})

const bundled = result.outputFiles[0].text
if (/^\s*(import|export)\s/m.test(bundled)) throw new Error('打包结果里还有 import / export，DSH 加载不了')

const source = `/* global window, document, fetch, navigator, setTimeout, clearTimeout, setInterval, clearInterval, Audio, URL, AbortSignal, console */
// lib/client.js — 界面。由 scripts/build-client.mjs 从 src/client/ 生成，不要直接改：改 src/client/ 后运行 npm run build
window.__ModuleLoader__.load({
  id: 'dsh-voice-engine',
  factory: (require) => {
    const module = { exports: {} }
${bundled}
    const mod = __VoiceEngineClient
    module.exports = { name: mod.name, inject: mod.inject, apply: mod.apply, __test: mod.__test }
    return module.exports
  },
})
`

const calls = (source.match(/__ModuleLoader__\.load\(/g) || []).length
if (calls !== 1) throw new Error(`应该正好调用一次 __ModuleLoader__.load，实际 ${calls} 次`)
await writeFile(OUT, source)
console.log(`built ${OUT} (${(Buffer.byteLength(source) / 1024).toFixed(1)} KB)`)
