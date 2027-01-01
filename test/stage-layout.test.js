import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dock, readLayout } from '../src/client/stage/layout.js'

test('舞台可与属性栏左右换位，也可与时间轴上下换位，保留两个分区的尺寸', () => {
  const initial = readLayout({ width: 372, height: 275 })
  const left = dock(initial, 'stage', 'inspector', false)
  assert.deepEqual(left, { ...initial, left: true })
  const top = dock(left, 'stage', 'timeline', false)
  assert.deepEqual(top, { ...initial, left: true, top: true })
  const right = dock(top, 'inspector', 'stage', false)
  assert.deepEqual(right, { ...initial, top: true })
  assert.deepEqual(dock(right, 'timeline', 'stage', false), initial)
  assert.equal(dock(initial, 'timeline', 'timeline', false), initial)
  assert.equal(dock(initial, 'stage', null, false), initial)
})

test('窄屏三个分区单独排序，切回桌面和重新加载后保留两套布局', () => {
  const wide = readLayout({ top: true, width: 320, height: 250 })
  const first = dock(wide, 'timeline', 'stage', true)
  const second = dock(first, 'inspector', 'stage', true)
  assert.deepEqual(second, { ...wide, order: ['timeline', 'inspector', 'stage'] })
  const saved = readLayout(JSON.parse(JSON.stringify(second)))
  assert.deepEqual(saved, second)
  assert.deepEqual(dock(saved, 'stage', 'inspector', false), { ...second, left: true })
})

test('损坏的布局数据不能隐藏面板或覆盖自动尺寸', () => {
  assert.deepEqual(readLayout({ top: 'false', left: 1, width: '42%', height: Infinity, order: ['stage', 'stage', 'timeline'] }), readLayout())
  assert.deepEqual(readLayout({ order: ['stage', 'inspector', 'other'] }).order, ['stage', 'timeline', 'inspector'])
})
