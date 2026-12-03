import { getDb, nowIso, type Row } from '../db'
import type { HardAuditContext, HardAuditIssue } from '../../shared/hardAudit'
import { hardAudit } from '../../shared/hardAudit'
import { getChapterDetail } from './chapter'
import { int, requireText, str, trimOrNull } from './util'

export interface ItemView {
  id: number
  projectId: number
  name: string
  owner: string | null
  state: 'held' | 'consumed' | 'lost' | 'destroyed'
  note: string | null
  chapterNo: number | null
  updatedAt: string
}

export interface BoundView {
  id: number
  projectId: number
  character: string
  fact: string
  state: 'known' | 'unknown'
  note: string | null
  updatedAt: string
}

function toItem(r: Row): ItemView {
  return {
    id: int(r, 'id'),
    projectId: int(r, 'project_id'),
    name: str(r, 'name') ?? '',
    owner: str(r, 'owner'),
    state: (str(r, 'state') ?? 'held') as ItemView['state'],
    note: str(r, 'note'),
    chapterNo: r.chapter_no == null ? null : int(r, 'chapter_no'),
    updatedAt: str(r, 'updated_at') ?? '',
  }
}

function toBound(r: Row): BoundView {
  return {
    id: int(r, 'id'),
    projectId: int(r, 'project_id'),
    character: str(r, 'character_name') ?? '',
    fact: str(r, 'fact') ?? '',
    state: (str(r, 'state') ?? 'unknown') as BoundView['state'],
    note: str(r, 'note'),
    updatedAt: str(r, 'updated_at') ?? '',
  }
}

// ---------- 资源账本 ----------
export function listItems(projectId: number): ItemView[] {
  const rows = getDb()
    .prepare('SELECT * FROM item_ledger WHERE project_id = ? ORDER BY id')
    .all(projectId) as Row[]
  return rows.map(toItem)
}

export function saveItem(input: {
  id?: number
  projectId: number
  name: string
  owner?: string | null
  state?: string
  note?: string | null
  chapterNo?: number | null
}): ItemView {
  const db = getDb()
  const name = requireText(input.name, '物品名')
  const state = input.state ?? 'held'
  if (input.id) {
    db.prepare(
      'UPDATE item_ledger SET name = ?, owner = ?, state = ?, note = ?, chapter_no = ?, updated_at = ? WHERE id = ?'
    ).run(
      name,
      trimOrNull(input.owner),
      state,
      trimOrNull(input.note),
      input.chapterNo ?? null,
      nowIso(),
      input.id
    )
    return toItem(db.prepare('SELECT * FROM item_ledger WHERE id = ?').get(input.id) as Row)
  }
  const info = db
    .prepare(
      'INSERT INTO item_ledger (project_id, name, owner, state, note, chapter_no, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      input.projectId,
      name,
      trimOrNull(input.owner),
      state,
      trimOrNull(input.note),
      input.chapterNo ?? null,
      nowIso(),
      nowIso()
    )
  return toItem(db.prepare('SELECT * FROM item_ledger WHERE id = ?').get(Number(info.lastInsertRowid)) as Row)
}

export function deleteItem(id: number): void {
  getDb().prepare('DELETE FROM item_ledger WHERE id = ?').run(id)
}

// ---------- 信息边界 ----------
export function listBounds(projectId: number): BoundView[] {
  const rows = getDb()
    .prepare('SELECT * FROM knowledge_bounds WHERE project_id = ? ORDER BY id')
    .all(projectId) as Row[]
  return rows.map(toBound)
}

export function saveBound(input: {
  id?: number
  projectId: number
  character: string
  fact: string
  state?: string
  note?: string | null
}): BoundView {
  const db = getDb()
  const character = requireText(input.character, '角色名')
  const fact = requireText(input.fact, '这件事')
  const state = input.state === 'known' ? 'known' : 'unknown'
  if (input.id) {
    db.prepare(
      'UPDATE knowledge_bounds SET character_name = ?, fact = ?, state = ?, note = ?, updated_at = ? WHERE id = ?'
    ).run(character, fact, state, trimOrNull(input.note), nowIso(), input.id)
    return toBound(db.prepare('SELECT * FROM knowledge_bounds WHERE id = ?').get(input.id) as Row)
  }
  const info = db
    .prepare(
      'INSERT INTO knowledge_bounds (project_id, character_name, fact, state, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(input.projectId, character, fact, state, trimOrNull(input.note), nowIso(), nowIso())
  return toBound(db.prepare('SELECT * FROM knowledge_bounds WHERE id = ?').get(Number(info.lastInsertRowid)) as Row)
}

export function deleteBound(id: number): void {
  getDb().prepare('DELETE FROM knowledge_bounds WHERE id = ?').run(id)
}

// ---------- 角色生死 ----------
export function setLifeState(characterId: number, state: string): void {
  const next = state === 'dead' || state === 'absent' ? state : 'active'
  getDb().prepare('UPDATE characters SET life_state = ?, updated_at = ? WHERE id = ?').run(next, nowIso(), characterId)
}

export interface AuditReport {
  chapterId: number
  chapterTitle: string
  issues: HardAuditIssue[]
  stats: {
    characters: number
    deadOrAbsent: number
    items: number
    offBook: number
    bounds: number
    unknown: number
    words: number
  }
}

function stripTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
}

/** 读底账 + 正文，跑一遍纯代码审计。不调模型、不发请求、不花钱。 */
export function auditChapter(chapterId: number): AuditReport {
  const ch = getChapterDetail(chapterId)
  if (!ch) throw new Error('章节不存在')
  const text = stripTags(ch.content ?? '')
  const ctx = auditContext(ch.projectId)
  const issues = hardAudit(text, ctx)
  return {
    chapterId,
    chapterTitle: ch.title,
    issues,
    stats: {
      characters: ctx.characters.length,
      deadOrAbsent: ctx.characters.filter((c) => c.lifeState !== 'active').length,
      items: ctx.items.length,
      offBook: ctx.items.filter((i) => i.state !== 'held').length,
      bounds: ctx.bounds.length,
      unknown: ctx.bounds.filter((b) => b.state === 'unknown').length,
      words: text.replace(/\s/g, '').length,
    },
  }
}

export function auditContext(projectId: number): HardAuditContext {
  const db = getDb()
  const chars = db
    .prepare('SELECT name, aliases, life_state FROM characters WHERE project_id = ? ORDER BY sort_order, id')
    .all(projectId) as Row[]
  return {
    characters: chars.map((r) => {
      const raw = str(r, 'aliases')
      let aliases: string[] = []
      if (raw) {
        try {
          const parsed = JSON.parse(raw)
          if (Array.isArray(parsed)) aliases = parsed.filter((x): x is string => typeof x === 'string')
        } catch {
          aliases = []
        }
      }
      const life = str(r, 'life_state') ?? 'active'
      return {
        name: str(r, 'name') ?? '',
        aliases,
        lifeState: (life === 'dead' || life === 'absent' ? life : 'active') as 'active' | 'dead' | 'absent',
      }
    }),
    items: listItems(projectId).map((i) => ({ id: i.id, name: i.name, owner: i.owner, state: i.state, note: i.note })),
    bounds: listBounds(projectId).map((b) => ({
      id: b.id,
      character: b.character,
      fact: b.fact,
      state: b.state,
    })),
  }
}
