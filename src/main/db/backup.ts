// 备份：用 SQLite 的 VACUUM INTO 生成一致性快照（比直接拷文件安全，WAL 也会被合并）。
import { copyFileSync, existsSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { readBootstrap, resolveBackupDir } from '../bootstrap'
import { closeDb, getDb, getDbPath, initDatabase, nowIso, type Row } from './index'

export interface BackupRecord {
  id: number
  file_path: string
  size_bytes: number
  kind: string
  note: string | null
  created_at: string
}

function toRecord(r: Row): BackupRecord {
  return {
    id: Number(r.id),
    file_path: String(r.file_path),
    size_bytes: Number(r.size_bytes ?? 0),
    kind: String(r.kind),
    note: r.note == null ? null : String(r.note),
    created_at: String(r.created_at),
  }
}

function timestamp(): string {
  const d = new Date()
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return (
    String(d.getFullYear()) + p(d.getMonth() + 1) + p(d.getDate()) + '-' +
    p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds())
  )
}

export function createBackup(kind: 'auto' | 'manual' = 'manual', note?: string): BackupRecord {
  const db = getDb()
  const dir = resolveBackupDir()
  let file = join(dir, 'xinyue-' + timestamp() + '.db')
  let n = 1
  while (existsSync(file)) {
    file = join(dir, 'xinyue-' + timestamp() + '-' + String(n) + '.db')
    n += 1
  }
  db.exec("VACUUM INTO '" + file.replace(/'/g, "''") + "'")
  const size = statSync(file).size
  const created = nowIso()
  const info = db
    .prepare('INSERT INTO backups (file_path, size_bytes, kind, note, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(file, size, kind, note ?? null, created)
  const rec: BackupRecord = {
    id: Number(info.lastInsertRowid),
    file_path: file,
    size_bytes: size,
    kind,
    note: note ?? null,
    created_at: created,
  }
  pruneBackups()
  return rec
}

export function listBackups(): BackupRecord[] {
  const db = getDb()
  const rows = db
    .prepare('SELECT id, file_path, size_bytes, kind, note, created_at FROM backups ORDER BY created_at DESC')
    .all() as Row[]
  return rows.map(toRecord).filter((r) => existsSync(r.file_path))
}

/** 自动备份只保留最近 N 份；手动备份不清理。 */
export function pruneBackups(keep = readBootstrap().backupKeep): number {
  const db = getDb()
  const rows = db
    .prepare("SELECT id, file_path FROM backups WHERE kind = 'auto' ORDER BY created_at DESC")
    .all() as Row[]
  let removed = 0
  for (const r of rows.slice(keep)) {
    try { unlinkSync(String(r.file_path)) } catch { /* 文件可能已被手动删除 */ }
    db.prepare('DELETE FROM backups WHERE id = ?').run(Number(r.id))
    removed += 1
  }
  return removed
}

export function restoreBackup(filePath: string, dataDir: string): void {
  if (!existsSync(filePath)) throw new Error('备份文件不存在: ' + filePath)
  const target = getDbPath()
  // 恢复前先把当前状态另存一份，避免误操作不可逆
  createBackup('auto', '恢复前自动快照')
  closeDb()
  copyFileSync(filePath, target)
  for (const suffix of ['-wal', '-shm']) {
    const f = target + suffix
    if (existsSync(f)) { try { unlinkSync(f) } catch { /* 忽略 */ } }
  }
  initDatabase(dataDir)
}
