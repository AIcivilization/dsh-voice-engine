import { L } from './core.js'

// 收费操作不能通过「已选音色」或「少于全局阈值」推断同意。
export function confirmUsage(name, chars, preview = false, points = '') {
  const usage = chars > 0 ? L(`约 ${chars} 字`, `about ${chars} characters`) : L('按实际用量计费', 'charged by actual usage')
  const amount = points ? [usage, points].join(' · ') : usage
  return window.confirm(L(`${preview ? '试听' : '合成'}将使用「${name}」的付费额度（${amount}）。继续吗？`,
    `${preview ? 'Preview' : 'Synthesis'} uses your paid quota for ${name} (${amount}). Continue?`))
}
