// 引导配置：必须在数据库打开之前就能读到，所以用独立的 JSON 文件，不能存在库里。
// 数据根目录支持搬迁（便携模式 / 放到网盘），优先级：
//   1. 环境变量 XINYUE_DATA_DIR
//   2. Electron 的 userData 目录（%APPDATA%\馨月的小说工坊）
import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

export interface BootstrapConfig {
  /** 数据库与备份所在目录；留空则与根目录相同 */
  dataDir?: string
  /** 自动备份保留份数 */
  backupKeep?: number
  /** 自动备份间隔（分钟），0 表示只在退出时备份 */
  backupIntervalMinutes?: number
}

const DEFAULTS: Required<BootstrapConfig> = {
  dataDir: '',
  backupKeep: 20,
  backupIntervalMinutes: 30,
}

function ensureDir(dir: string): string {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

/** 根目录：配置、Electron 缓存、以及默认的数据库都放这里。 */
export function resolveRootDir(): string {
  const override = (process.env['XINYUE_DATA_DIR'] ?? '').trim()
  return ensureDir(override || app.getPath('userData'))
}

export function configFilePath(): string {
  return join(resolveRootDir(), 'config.json')
}

export function readBootstrap(): Required<BootstrapConfig> {
  try {
    const parsed = JSON.parse(readFileSync(configFilePath(), 'utf8')) as BootstrapConfig
    return { ...DEFAULTS, ...parsed }
  } catch {
    return { ...DEFAULTS }
  }
}

export function writeBootstrap(patch: BootstrapConfig): Required<BootstrapConfig> {
  const next = { ...readBootstrap(), ...patch }
  writeFileSync(configFilePath(), JSON.stringify(next, null, 2), 'utf8')
  return next
}

/** 数据库所在目录。 */
export function resolveDataDir(cfg = readBootstrap()): string {
  const custom = (cfg.dataDir ?? '').trim()
  return ensureDir(custom || resolveRootDir())
}

export function resolveBackupDir(cfg = readBootstrap()): string {
  return ensureDir(join(resolveDataDir(cfg), 'backups'))
}

/** 建目录并实测可写：mkdir 成功不代表能写（杀软常只拦写入）。 */
export function ensureDirFor(dir: string): string {
  const d = ensureDir(dir)
  const probe = join(d, '.xinyue-write-test')
  writeFileSync(probe, 'ok', 'utf8')
  try {
    rmSync(probe, { force: true })
  } catch {
    /* 探针删不掉不算失败 */
  }
  return d
}

/**
 * 数据库目录的候选顺序，启动时逐个尝试、第一个能建的生效。
 *
 * 为什么要有候选：打包成 exe 交给别人后，「%APPDATA% 不可写」这件事我们控制不了
 * （只读漫游目录、公司策略、杀软拦写、OneDrive 重定向都会触发），
 * 表现为一句 SQLite 的 unable to open database file，用户完全无从下手。
 * 与其报错退出，不如退到 exe 旁边的 data 目录——便携软件本来就这么用。
 */
export function dataDirCandidates(): { dir: string; label: string }[] {
  const list: { dir: string; label: string }[] = []
  const env = (process.env['XINYUE_DATA_DIR'] ?? '').trim()
  if (env) list.push({ dir: env, label: '环境变量 XINYUE_DATA_DIR' })

  let configured = ''
  try {
    configured = (readBootstrap().dataDir ?? '').trim()
  } catch {
    /* 配置读不出来就走默认 */
  }
  if (configured) list.push({ dir: configured, label: 'config.json 里的自定义目录' })

  try {
    list.push({ dir: app.getPath('userData'), label: '%APPDATA%\\馨月的小说工坊' })
  } catch {
    /* ignore */
  }
  try {
    const exeDir = dirname(app.getPath('exe'))
    list.push({ dir: join(exeDir, 'data'), label: '安装目录下的 data 文件夹' })
  } catch {
    /* ignore */
  }
  const local = (process.env['LOCALAPPDATA'] ?? '').trim()
  if (local) list.push({ dir: join(local, 'xinyue-novel-studio'), label: '%LOCALAPPDATA%\\xinyue-novel-studio' })
  list.push({ dir: join(tmpdir(), 'xinyue-novel-studio'), label: '系统临时目录（最后手段，换机前务必备份）' })

  // 去重，保留第一次出现的顺序
  const seen = new Set<string>()
  return list.filter((c) => {
    const key = c.dir.toLowerCase()
    if (!c.dir || seen.has(key)) return false
    seen.add(key)
    return true
  })
}
