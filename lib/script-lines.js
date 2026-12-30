/** 「角色：台词」一行一句；一行都不是这种写法就返回 null，交给自动断句 */
export function scriptLines(text) {
  const lines = String(text).split(/\n+/).map((l) => l.trim()).filter(Boolean)
  const parsed = lines.map((l) => /^([^：:\s]{1,12})[：:]\s*(.+)$/.exec(l))
  if (!parsed.some(Boolean)) return null
  const narrator = /^(旁白|叙述|narrator)$/i
  return lines.map((l, i) => (parsed[i] ? { ...(narrator.test(parsed[i][1]) ? {} : { role: parsed[i][1] }), text: parsed[i][2] } : { text: l }))
}
