// 数据层：Electron 内置的 node:sqlite（Electron 44 自带 SQLite 3.53.4），
// 无需任何原生模块，也就没有 ABI 重编译问题。
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { MIGRATIONS } from './migrations'

export type Row = Record<string, unknown>

let instance: DatabaseSync | null = null
let instancePath = ''

export function nowIso(): string {
  return new Date().toISOString()
}

export function dbPathIn(dataDir: string): string {
  return join(dataDir, 'xinyue.db')
}

function applyPragmas(db: DatabaseSync): void {
  // WAL 的好处是读写不互相堵。但它需要在数据目录里额外建 -wal / -shm 两个文件，
  // 网络盘（公司的漫游盘、映射盘）上这一步会直接失败，SQLite 只报一句
  // "unable to open database file" —— 于是退回传统日志模式：慢一点，但能开。
  let mode = 'wal'
  try {
    db.exec('PRAGMA journal_mode = WAL')
  } catch {
    try {
      db.exec('PRAGMA journal_mode = DELETE')
    } catch {
      /* 连 DELETE 都不行，交给后面真正失败的那一步报错 */
    }
    mode = 'delete'
  }
  journalMode = mode
  db.exec('PRAGMA foreign_keys = ON')
  db.exec('PRAGMA synchronous = NORMAL')
}

/** 实际生效的日志模式（wal / delete），写进启动日志便于排障。 */
let journalMode = ''
export function getJournalMode(): string {
  return journalMode
}

/** 迁移里能用到的最小的库接口：跑 SQL + 读写行。 */
export type MigrateDb = Pick<DatabaseSync, 'exec' | 'prepare'>

export function migrate(db: DatabaseSync): number {
  db.exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (' +
      'version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)'
  )
  const applied = new Set(
    (db.prepare('SELECT version FROM schema_migrations').all() as Row[]).map((r) => Number(r.version))
  )
  let count = 0
  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue
    db.exec('BEGIN')
    try {
      db.exec(m.sql)
      if (m.run) m.run(db)
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        m.version,
        m.name,
        nowIso()
      )
      db.exec('COMMIT')
      count += 1
    } catch (error) {
      db.exec('ROLLBACK')
      throw new Error('迁移 ' + m.version + ' (' + m.name + ') 失败: ' + (error as Error).message)
    }
  }
  return count
}

export function initDatabase(dataDir: string): { db: DatabaseSync; applied: number } {
  if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true })
  const path = dbPathIn(dataDir)
  const db = new DatabaseSync(path)
  applyPragmas(db)
  const applied = migrate(db)
  instance = db
  instancePath = path
  return { db, applied }
}

export function getDb(): DatabaseSync {
  if (!instance) throw new Error('数据库尚未初始化')
  return instance
}

export function getDbPath(): string {
  return instancePath
}

export function closeDb(): void {
  if (instance) {
    instance.close()
    instance = null
  }
}

export interface DbStats {
  path: string
  sizeBytes: number
  migrations: { version: number; name: string; applied_at: string }[]
  tables: { name: string; rows: number }[]
}

export function dbStats(): DbStats {
  const db = getDb()
  const migrations = db
    .prepare('SELECT version, name, applied_at FROM schema_migrations ORDER BY version')
    .all() as Row[]
  const names = (db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all() as Row[]).map((r) => String(r.name))
  const tables = names.map((name) => {
    const r = db.prepare('SELECT COUNT(*) AS c FROM "' + name + '"').get() as Row
    return { name, rows: Number(r.c) }
  })
  let sizeBytes = 0
  try { sizeBytes = statSync(instancePath).size } catch { sizeBytes = 0 }
  return {
    path: instancePath,
    sizeBytes,
    migrations: migrations.map((m) => ({
      version: Number(m.version),
      name: String(m.name),
      applied_at: String(m.applied_at),
    })),
    tables,
  }
}
