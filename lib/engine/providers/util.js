// lib/engine/providers/util.js — 各家声明共用的小工具

/** 在一张音色表里按编号或名字找，返回注册表要的格式 { id, name, raw } */
export function byIdOrName(list, text) {
  const t = String(text ?? '').trim()
  const v = list.find((x) => x.id === t || x.name === t)
  return v ? { id: v.id, name: v.name, raw: v } : null
}
