import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { downloadAsset, remaining } from '../lib/engine/native-download.js'

const sha = data => createHash('sha256').update(data).digest('hex')
const netError = () => { throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } }) }
async function fixture(t, data = Buffer.from('example-data')) {
  const dir = await mkdtemp(join(tmpdir(), 'native-tts-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const target = join(dir, 'output')
  const asset = { url: 'https://huggingface.co/test/demo.gguf', size: data.length, sha256: sha(data) }
  const controller = new AbortController()
  const progress = []
  const options = { env: { DSH_VOICE_OFFLINE_DIR: dir }, step: '下载模型', progress: v => progress.push(v), signal: controller.signal, curl: netError }
  return { asset, progress, controller, options, dir, target, data, run: () => downloadAsset(asset, target, options) }
}

test('网络中断后重试保留完整分段，校验整份文件，通过后才替换', async t => {
  const step = 8 * 1024 * 1024
  const data = Buffer.alloc(step * 2 + 19, 7)
  data[step] = 9
  const ctx = await fixture(t, data)
  let online = false
  const starts = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const [, start, end] = opts.headers.Range.match(/bytes=(\d+)-(\d+)/).map(Number)
    starts.push(start)
    if (start === step && !online) netError()
    return new Response(data.subarray(start, end + 1), { status: 206, headers: { 'content-range': `bytes ${start}-${end}/${data.length}` } })
  })
  await assert.rejects(ctx.run(), /demo.gguf.*传输中断.*续传/)
  assert.equal(remaining(ctx.target, ctx.asset), data.length - step)
  assert.equal((await stat(ctx.target + '.part')).size, step)
  await assert.rejects(stat(ctx.target), { code: 'ENOENT' })
  online = true
  await ctx.run()
  assert.equal(starts.filter(n => n === 0).length, 1)
  assert.equal(sha(await readFile(ctx.target)), ctx.asset.sha256)
  await assert.rejects(stat(ctx.target + '.part'), { code: 'ENOENT' })
})

test('程序下载失败尝试官方备用地址，模型支持镜像和系统工具，完整响应同样校验', async t => {
  const ctx = await fixture(t)
  ctx.asset.url = 'https://github.com/0xShug0/audio.cpp/releases/download/test/demo.zip'
  ctx.asset.assetId = 123
  const urls = []
  t.mock.method(globalThis, 'fetch', async url => {
    urls.push(url)
    if (!url.includes('api.github.com')) netError()
    return new Response(ctx.data)
  })
  await ctx.run()
  assert.deepEqual(urls, [ctx.asset.url, 'https://api.github.com/repos/0xShug0/audio.cpp/releases/assets/123'])
  delete ctx.asset.assetId
  ctx.asset.url = 'https://huggingface.co/test/demo.gguf'
  ctx.options.curl = async (url, start, end) => {
    assert.equal(start, 0)
    assert.equal(end, ctx.data.length - 1)
    return ctx.data
  }
  await ctx.run()
  assert.equal(urls.at(-1), 'https://hf-mirror.com/test/demo.gguf')
  assert.deepEqual(await readFile(ctx.target), ctx.data)
})

test('断点错位、校验失败和用户取消都不会覆盖已有文件', async t => {
  const ctx = await fixture(t)
  await writeFile(ctx.target, 'original')
  let mode = 'wrong-offset'
  t.mock.method(globalThis, 'fetch', async () => {
    if (mode === 'cancel') ctx.controller.abort()
    if (mode === 'wrong-offset') return new Response(ctx.data, { status: 206, headers: { 'content-range': 'bytes 1-12/13' } })
    return new Response(Buffer.alloc(ctx.asset.size))
  })
  await assert.rejects(ctx.run(), /范围/)
  mode = 'wrong-hash'
  await assert.rejects(ctx.run(), /校验不通过/)
  mode = 'cancel'
  await assert.rejects(ctx.run(), { name: 'AbortError' })
  assert.equal(await readFile(ctx.target, 'utf8'), 'original')
})

test('离线文件通过同一套大小和 SHA-256 校验，内容错误时不联网也不运行', async t => {
  const ctx = await fixture(t)
  const local = join(ctx.dir, 'demo.gguf')
  const network = t.mock.method(globalThis, 'fetch', netError)
  await writeFile(local, Buffer.alloc(ctx.asset.size))
  await assert.rejects(ctx.run(), /离线文件校验不通过/)
  await writeFile(local, ctx.data)
  await ctx.run()
  assert.equal(network.mock.callCount(), 0)
  assert.deepEqual(await readFile(ctx.target), ctx.data)
  assert.ok(ctx.progress.some(row => row.step.includes('读取离线文件')))
})
