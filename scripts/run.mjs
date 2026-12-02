// 启动包装器：修掉本机两个会破坏 Electron 的环境问题，再执行目标命令。
//
// 1) ELECTRON_RUN_AS_NODE=1 存在于本机环境中，会让 Electron 退化成纯 Node 运行，
//    症状是主进程里 require('electron') 拿到字符串而不是 API。
// 2) 本机 Chromium 沙箱初始化失败，Electron 会在任何用户脚本执行前以 0x80000003 崩溃。
//    设置 ELECTRON_DISABLE_SANDBOX=1（直接启动）与 NO_SANDBOX=1（electron-vite 会据此加 --no-sandbox）。
//    如确需在别的机器上开启沙箱，运行前设置 XINYUE_SANDBOX=on 即可。
import { spawn } from 'node:child_process'

delete process.env.ELECTRON_RUN_AS_NODE

if (process.env.XINYUE_SANDBOX !== 'on') {
  process.env.ELECTRON_DISABLE_SANDBOX = '1'
  process.env.NO_SANDBOX = '1'
}

const argv = process.argv.slice(2)
if (argv.length === 0) {
  console.error('用法: node scripts/run.mjs <命令> [参数...]')
  process.exit(1)
}

const child = spawn(argv[0], argv.slice(1), {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: process.env,
})

child.on('close', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  process.exit(code ?? 0)
})
