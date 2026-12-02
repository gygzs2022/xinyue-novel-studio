// 启动日志：打包后的应用没有控制台，出错时唯一能带走的证据就是这个文件。
// 只写启动阶段的关键信息（选了哪个数据目录、每次尝试的失败原因），不碰作品内容。
import { app } from 'electron'
import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

let logPath = ''

function candidates(): string[] {
  const list: string[] = []
  // 第一选择：exe 旁边。买家解压出来的目录一定是可写的，而且在文件管理器里一眼能找到，
  // 不用教他去 %APPDATA% 里翻。
  try {
    list.push(join(dirname(app.getPath('exe')), '启动日志.txt'))
  } catch {
    /* ignore */
  }
  try {
    const dir = app.getPath('logs')
    if (dir) list.push(join(dir, 'startup.log'))
  } catch {
    /* getPath('logs') 在极少数环境会抛，忽略 */
  }
  const local = (process.env['LOCALAPPDATA'] ?? '').trim()
  if (local) list.push(join(local, 'xinyue-novel-studio', 'startup.log'))
  try {
    list.push(join(process.env['TEMP'] ?? '', 'xinyue-novel-studio-startup.log'))
  } catch {
    /* ignore */
  }
  return list
}

export function startupLogPath(): string {
  return logPath
}

/** 追加一行启动日志。任何一步（含选路径）失败都静默跳过——日志不该挡住启动。 */
export function logStartup(message: string): void {
  const line = '[' + new Date().toISOString() + '] ' + message + '\n'
  const tryPaths = logPath ? [logPath, ...candidates()] : candidates()
  for (const p of tryPaths) {
    if (!p || !/\.(log|txt)$/i.test(p)) continue
    try {
      mkdirSync(dirname(p), { recursive: true })
      appendFileSync(p, line, 'utf8')
      logPath = p
      return
    } catch {
      /* 换下一个位置 */
    }
  }
}
