// DOCX 在工作台本地解包。只读取主文档，既不展开媒体和附件，也不渲染原文档。
import { unzipSync } from 'fflate'

const main = 'word/document.xml'
const wordNamespaces = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main',
])

export function documentXml(bytes) {
  const limit = 24 * 1024 * 1024
  let found = false
  const xml = unzipSync(bytes, {
    filter({ name, size, originalSize }) {
      if (name !== main) return false
      if (found || size > limit || originalSize > limit) throw new Error('Invalid main document size')
      found = true
      return true
    },
  })[main]
  if (!xml?.length) throw new Error('Missing main document')
  const text = new TextDecoder('utf-8', { fatal: true }).decode(xml)
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('Unexpected XML declaration')
  return text
}

export async function docxText(file) {
  if (file.size > 64 * 1024 * 1024) throw new Error('Document too large')
  const raw = documentXml(new Uint8Array(await file.arrayBuffer()))
  const doc = new DOMParser().parseFromString(raw, 'application/xml')
  const root = doc.documentElement
  const ns = root.namespaceURI
  if (!wordNamespaces.has(ns) || root.localName !== 'document' || doc.querySelector('parsererror')) throw new Error('Invalid Word XML')
  const body = doc.getElementsByTagNameNS(ns, 'body')[0]
  if (!body) throw new Error('Missing document body')
  const chunks = []
  function visit(node) {
    if (node.namespaceURI !== ns) return
    switch (node.localName) {
      case 'del': case 'moveFrom': case 'drawing': case 'pict': case 'object': return
      case 't': chunks.push(node.textContent); return
      case 'tab': chunks.push('\t'); return
      case 'br': case 'cr': chunks.push('\n'); return
    }
    for (let child = node.firstElementChild; child; child = child.nextElementSibling) visit(child)
    if (node.localName === 'p') chunks.push('\n')
  }
  visit(body)
  return chunks.join('').trim()
}
