// 硬件信息只在本机使用。只把内存档位、显卡和建议发给工作台，不保存设备标识。
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { release, totalmem } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const system = join(process.env.SystemRoot || 'C:\\Windows', 'System32')
const query = async (file, args) => (await exec(file, args, { windowsHide: true, timeout: 3500, maxBuffer: 65536 })).stdout.trim()

export const windowsX64 = process.platform === 'win32' && process.arch === 'x64'
// 官方 macOS 二进制的最低版本为 13.3（Darwin 22.4）。
const [major, minor] = release().split('.').map(Number)
export const macNative = process.platform === 'darwin' && ['arm64', 'x64'].includes(process.arch) &&
  (major > 22 || (major === 22 && minor >= 4))
const basic = { platform: process.platform, arch: process.arch, ram: Math.round(totalmem() / 2 ** 30), backend: 'cpu' }
let hardware = basic
let detection
export const localHardware = () => hardware

// nvidia-smi 的显存比 WMI 的 32 位 AdapterRAM 可靠。没有合适的驱动时尝试 Vulkan。
// 真正使用前还要由已下载的运行程序列出可用设备。
export async function windowsGPU(run = query, vulkan = existsSync(join(system, 'vulkan-1.dll'))) {
  try {
    const rows = await run(join(system, 'nvidia-smi.exe'), ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader,nounits'])
    const cards = rows.split(/\r?\n/).map(line => line.split(/,\s*/))
      .filter(([name, mb, driver]) => /NVIDIA|GeForce|Quadro/i.test(name) && Number(mb) > 0 && parseFloat(driver) >= 551.61)
      .sort((a, b) => b[1] - a[1])
    if (cards.length) return { gpu: cards[0][0], vram: Math.round(Number(cards[0][1]) / 1024), backend: 'cuda' }
  } catch { /* 未安装 NVIDIA 驱动 */ }
  if (vulkan) {
    try {
      const out = await run(join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command',
        '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-CimInstance Win32_VideoController | Where-Object Status -eq "OK" | ForEach-Object Name'])
      const cards = out.split(/\r?\n/).filter(name => /AMD|Radeon|Intel|NVIDIA/i.test(name))
      const gpu = cards.find(name => /GeForce|Quadro|RTX|Radeon.*RX|Arc.*[AB]\d/i.test(name)) || cards[0]
      if (gpu) return { gpu, backend: 'vulkan' }
    } catch { /* 系统策略可能禁用 PowerShell */ }
  }
  return { backend: 'cpu' }
}

export function detectHardware() {
  if (windowsX64) detection ??= windowsGPU().then(info => (hardware = { ...basic, ...info }))
  return detection ?? Promise.resolve(hardware)
}

// 内存、显存仅用来排序，不限制用户手选。普通电脑优先轻量朗读，独显优先可控音色。
// Kokoro 保留在完整列表，用户设过的默认音色和工程中的显式选择由工作台优先处理。
export function localGuide(providers, device = localHardware(), disabled = {}) {
  const models = providers.filter(p => p.kind === 'local' && p.setup?.installable && p.supported !== false)
  const mac = device.platform === 'darwin' && device.arch === 'arm64'
  const discrete = device.backend === 'cuda' ? device.vram >= 4 :
    device.backend === 'vulkan' && /GeForce|Quadro|RTX|Radeon.*RX|Arc.*[AB]\d/i.test(device.gpu)
  const fast = mac || (device.ram >= 8 && discrete)
  const pro = device.ram >= 16 && (mac || (device.backend === 'cuda' && device.vram >= 8) || (device.backend === 'vulkan' && discrete))
  const compact = ['moss', 'ming']
  const creative = fast ? ['ming', 'moss'] : compact
  const qwenFirst = pro && (mac || device.platform === 'win32') && models.some(p => p.id === 'qwen3-tts')
  const extra = qwenFirst ? ['qwen3-tts', 'voxcpm2'] : pro ? ['voxcpm2'] : []
  const order = {
    read: qwenFirst ? ['qwen3-tts', 'ming', 'moss'] : fast && device.ram >= 16 ? creative : compact,
    video: [...creative, ...extra],
    book: [...compact, ...extra],
    dialogue: ['ming', ...extra],
    clone: qwenFirst ? [...extra, 'moss', 'ming'] : ['moss', 'ming', ...extra],
    design: qwenFirst ? [...extra, 'ming'] : ['ming', ...extra],
  }
  const ranks = {}
  for (const [purpose, ids] of Object.entries(order)) {
    ranks[purpose] = ids.filter(id => models.some(p => p.id === id && disabled[id] !== false &&
      (!['design', 'clone'].includes(purpose) || p.capabilities?.[purpose])))
  }
  return { device, ranks, models: models.map(({ id, name, ready, on, capabilities }) => ({
    id, name, ready, on, design: !!capabilities.design, clone: !!capabilities.clone,
  })) }
}
