import { test } from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
import { documentXml } from '../src/client/studio/docx.js'
import { textFile } from '../src/client/studio/composition.js'

test('Word 导入仅选主文档，忽略页眉、附件和其他条目', () => {
  const main = '<w:document><w:body><w:p><w:r><w:t>明天见。</w:t></w:r></w:p></w:body></w:document>'
  const bytes = zipSync({ 'word/document.xml': strToU8(main), 'word/header1.xml': strToU8('页眉'), 'word/media/img.jpg': new Uint8Array(64) })
  assert.equal(documentXml(bytes), main)
  assert.ok(textFile.test('文案.DOCX'))
  assert.ok(!textFile.test('旧文案.doc'))
})

test('损坏的 Word、缺失正文和带实体声明的 XML 拒绝导入', () => {
  assert.throws(() => documentXml(strToU8('not-a-docx')))
  assert.throws(() => documentXml(zipSync({ 'word/header.xml': strToU8('header') })))
  assert.throws(() => documentXml(zipSync({ 'word/document.xml': strToU8('<!DOCTYPE doc><doc/>') })))
})
