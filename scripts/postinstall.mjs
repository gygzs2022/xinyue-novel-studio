// 确保 Electron 二进制存在。
// 本机 github.com 不通，所以默认走 npmmirror 镜像。
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)

let electronDir
try {
  electronDir = dirname(require.resolve('electron'))
} catch {
  console.log('[postinstall] 未安装 electron，跳过')
  process.exit(0)
}

if (existsSync(join(electronDir, 'path.txt'))) {
  process.exit(0)
}

const mirror = process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/'
console.log('[postinstall] 下载 Electron 二进制，镜像：' + mirror)
execFileSync(process.execPath, ['install.js'], {
  cwd: electronDir,
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_MIRROR: mirror },
})
