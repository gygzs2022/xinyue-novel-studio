import { getDb, nowIso, type Row } from '../db'
import { bool, int, parseJson, requireText, str, toJson, trimOrNull } from './util'

export interface CategoryView {
  id: number
  projectId: number
  name: string
  groupType: string
  description: string | null
  icon: string | null
  sortOrder: number
  isDefault: boolean
  entryCount: number
}

export interface CategoryInput {
  id?: number
  projectId: number
  name: string
  groupType?: string
  description?: string | null
  icon?: string | null
}

function toCategory(r: Row): CategoryView {
  return {
    id: int(r, 'id'),
    projectId: int(r, 'project_id'),
    name: str(r, 'name') ?? '',
    groupType: str(r, 'group_type') ?? 'custom',
    description: str(r, 'description'),
    icon: str(r, 'icon'),
    sortOrder: int(r, 'sort_order'),
    isDefault: bool(r, 'is_default'),
    entryCount: int(r, 'entry_count'),
  }
}

export function listCategories(projectId: number): CategoryView[] {
  const rows = getDb()
    .prepare(
      'SELECT c.*, (SELECT COUNT(*) FROM setting_entries e WHERE e.category_id = c.id) AS entry_count ' +
        'FROM setting_categories c WHERE c.project_id = ? ORDER BY c.sort_order, c.id'
    )
    .all(projectId) as Row[]
  return rows.map(toCategory)
}

export function saveCategory(input: CategoryInput): CategoryView {
  const db = getDb()
  const name = requireText(input.name, '分类名称')
  if (input.id) {
    db.prepare('UPDATE setting_categories SET name = ?, group_type = ?, description = ?, icon = ?, updated_at = ? WHERE id = ?').run(
      name,
      input.groupType ?? 'custom',
      trimOrNull(input.description),
      trimOrNull(input.icon),
      nowIso(),
      input.id
    )
  } else {
    const max = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM setting_categories WHERE project_id = ?')
      .get(input.projectId) as Row
    db.prepare(
      'INSERT INTO setting_categories (project_id, name, group_type, description, icon, sort_order, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)'
    ).run(input.projectId, name, input.groupType ?? 'custom', trimOrNull(input.description), trimOrNull(input.icon), int(max, 'next'), nowIso(), nowIso())
  }
  const rows = listCategories(input.projectId)
  return rows.find((c) => c.name === name) ?? rows[0]
}

export function deleteCategory(id: number): void {
  getDb().prepare('DELETE FROM setting_categories WHERE id = ?').run(id)
}

export function reorderCategories(ids: number[]): void {
  const db = getDb()
  const stmt = db.prepare('UPDATE setting_categories SET sort_order = ?, updated_at = ? WHERE id = ?')
  const now = nowIso()
  ids.forEach((id, index) => stmt.run(index, now, id))
}

// ---------------- 设定条目 ----------------

export interface EntryView {
  id: number
  projectId: number
  categoryId: number | null
  name: string
  summary: string | null
  content: string | null
  aliases: string[]
  attributes: Record<string, string>
  importance: number
  locked: boolean
  sortOrder: number
  updatedAt: string
}

export interface EntryInput {
  id?: number
  projectId: number
  categoryId?: number | null
  name: string
  summary?: string | null
  content?: string | null
  aliases?: string[]
  attributes?: Record<string, string>
  importance?: number
  locked?: boolean
}

function toEntry(r: Row): EntryView {
  return {
    id: int(r, 'id'),
    projectId: int(r, 'project_id'),
    categoryId: r.category_id == null ? null : int(r, 'category_id'),
    name: str(r, 'name') ?? '',
    summary: str(r, 'summary'),
    content: str(r, 'content'),
    aliases: parseJson<string[]>(r.aliases, []),
    attributes: parseJson<Record<string, string>>(r.attributes, {}),
    importance: int(r, 'importance', 3),
    locked: bool(r, 'locked'),
    sortOrder: int(r, 'sort_order'),
    updatedAt: str(r, 'updated_at') ?? '',
  }
}

export function listEntries(projectId: number, categoryId?: number | null): EntryView[] {
  const db = getDb()
  const rows = (
    categoryId == null
      ? db.prepare('SELECT * FROM setting_entries WHERE project_id = ? ORDER BY sort_order, id').all(projectId)
      : db.prepare('SELECT * FROM setting_entries WHERE project_id = ? AND category_id = ? ORDER BY sort_order, id').all(projectId, categoryId)
  ) as Row[]
  return rows.map(toEntry)
}

export function saveEntry(input: EntryInput): EntryView {
  const db = getDb()
  const name = requireText(input.name, '条目名称')
  if (input.id) {
    db.prepare(
      'UPDATE setting_entries SET category_id = ?, name = ?, summary = ?, content = ?, aliases = ?, attributes = ?, importance = ?, locked = ?, updated_at = ? WHERE id = ?'
    ).run(
      input.categoryId ?? null,
      name,
      trimOrNull(input.summary),
      trimOrNull(input.content),
      toJson(input.aliases ?? []),
      toJson(input.attributes ?? {}),
      input.importance ?? 3,
      input.locked ? 1 : 0,
      nowIso(),
      input.id
    )
    return toEntry(db.prepare('SELECT * FROM setting_entries WHERE id = ?').get(input.id) as Row)
  }
  const max = db
    .prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM setting_entries WHERE project_id = ? AND category_id IS ?')
    .get(input.projectId, input.categoryId ?? null) as Row
  const info = db.prepare(
    'INSERT INTO setting_entries (project_id, category_id, name, summary, content, aliases, attributes, importance, locked, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    input.projectId,
    input.categoryId ?? null,
    name,
    trimOrNull(input.summary),
    trimOrNull(input.content),
    toJson(input.aliases ?? []),
    toJson(input.attributes ?? {}),
    input.importance ?? 3,
    input.locked ? 1 : 0,
    int(max, 'next'),
    nowIso(),
    nowIso()
  )
  return toEntry(db.prepare('SELECT * FROM setting_entries WHERE id = ?').get(Number(info.lastInsertRowid)) as Row)
}

export function deleteEntry(id: number): void {
  getDb().prepare('DELETE FROM setting_entries WHERE id = ?').run(id)
}
