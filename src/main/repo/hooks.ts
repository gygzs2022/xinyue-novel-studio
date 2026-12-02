// 伏笔账本。四种状态：open（埋下）→ advance（推进过）→ escalate（升级）→ resolved（回收）。
// 「半衰期」用 last_touched_index 衡量：太久没被动过的伏笔会被标成 overdue，提醒作者回收。
import { getDb, nowIso, type Row } from '../db'
import { int, requireText, str, trimOrNull } from './util'

const NL = String.fromCharCode(10)

export interface HookView {
  id: number
  projectId: number
  text: string
  kind: string
  status: string
  openedChapterId: number | null
  openedIndex: number | null
  lastTouchedIndex: number | null
  resolvedChapterId: number | null
  advanceCount: number
  importance: number
  note: string | null
  createdAt: string
  updatedAt: string
}

export interface HookInput {
  id?: number
  projectId: number
  text: string
  kind?: string
  status?: string
  openedChapterId?: number | null
  openedIndex?: number | null
  importance?: number
  note?: string | null
}

function toHook(r: Row): HookView {
  return {
    id: int(r, 'id'),
    projectId: int(r, 'project_id'),
    text: str(r, 'text') ?? '',
    kind: str(r, 'kind') ?? 'foreshadow',
    status: str(r, 'status') ?? 'open',
    openedChapterId: r.opened_chapter_id == null ? null : int(r, 'opened_chapter_id'),
    openedIndex: r.opened_index == null ? null : int(r, 'opened_index'),
    lastTouchedIndex: r.last_touched_index == null ? null : int(r, 'last_touched_index'),
    resolvedChapterId: r.resolved_chapter_id == null ? null : int(r, 'resolved_chapter_id'),
    advanceCount: int(r, 'advance_count'),
    importance: int(r, 'importance', 3),
    note: str(r, 'note'),
    createdAt: str(r, 'created_at') ?? '',
    updatedAt: str(r, 'updated_at') ?? '',
  }
}

export function listHooks(projectId: number, status?: string): HookView[] {
  const db = getDb()
  const rows = (
    status
      ? db.prepare('SELECT * FROM story_hooks WHERE project_id = ? AND status = ? ORDER BY importance DESC, id').all(projectId, status)
      : db.prepare('SELECT * FROM story_hooks WHERE project_id = ? ORDER BY importance DESC, id').all(projectId)
  ) as Row[]
  return rows.map(toHook)
}

export function saveHook(input: HookInput): HookView {
  const db = getDb()
  const text = requireText(input.text, '伏笔内容')
  if (input.id) {
    db.prepare('UPDATE story_hooks SET text = ?, kind = ?, status = ?, importance = ?, note = ?, updated_at = ? WHERE id = ?').run(
      text,
      input.kind ?? 'foreshadow',
      input.status ?? 'open',
      input.importance ?? 3,
      trimOrNull(input.note),
      nowIso(),
      input.id
    )
    return toHook(db.prepare('SELECT * FROM story_hooks WHERE id = ?').get(input.id) as Row)
  }
  const info = db
    .prepare(
      'INSERT INTO story_hooks (project_id, text, kind, status, opened_chapter_id, opened_index, last_touched_index, advance_count, importance, note, created_at, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)'
    )
    .run(
      input.projectId,
      text,
      input.kind ?? 'foreshadow',
      input.status ?? 'open',
      input.openedChapterId ?? null,
      input.openedIndex ?? null,
      input.openedIndex ?? null,
      input.importance ?? 3,
      trimOrNull(input.note),
      nowIso(),
      nowIso()
    )
  return toHook(db.prepare('SELECT * FROM story_hooks WHERE id = ?').get(Number(info.lastInsertRowid)) as Row)
}

/** 同名伏笔不重复记 —— 复盘会反复提到同一条，靠这个去重。 */
export function upsertHookByText(input: HookInput & { index?: number | null; chapterId?: number | null }): HookView {
  const db = getDb()
  const existing = db
    .prepare('SELECT * FROM story_hooks WHERE project_id = ? AND text = ? LIMIT 1')
    .get(input.projectId, input.text.trim()) as Row | undefined
  if (existing) {
    db.prepare('UPDATE story_hooks SET advance_count = advance_count + 1, last_touched_index = ?, updated_at = ? WHERE id = ?').run(
      input.index ?? null,
      nowIso(),
      int(existing, 'id')
    )
    return toHook(db.prepare('SELECT * FROM story_hooks WHERE id = ?').get(int(existing, 'id')) as Row)
  }
  return saveHook({ ...input, openedChapterId: input.chapterId ?? null, openedIndex: input.index ?? null })
}

export function resolveHook(id: number, chapterId: number | null, index: number | null): void {
  getDb()
    .prepare(
      "UPDATE story_hooks SET status = 'resolved', resolved_chapter_id = ?, last_touched_index = ?, advance_count = advance_count + 1, updated_at = ? WHERE id = ?"
    )
    .run(chapterId, index, nowIso(), id)
}

/**
 * 按文本模糊回收一条未回收的伏笔。
 * 章纲里手写的「本章回收」和账本里的措辞不会完全一致，所以用 4 字公共片段匹配。
 * 返回是否真的匹配上，没匹上就什么都不做（不硬造一条回收记录）。
 */
export function resolveHookByText(projectId: number, text: string, chapterId: number | null, index: number | null): boolean {
  const t = text.trim()
  if (!t) return false
  const open = listHooks(projectId).filter((x) => x.status !== 'resolved')
  let hit: HookView | undefined
  for (const hook of open) {
    for (let i = 0; i + 4 <= t.length; i += 1) {
      if (hook.text.includes(t.slice(i, i + 4))) { hit = hook; break }
    }
    if (hit) break
  }
  if (!hit) return false
  resolveHook(hit.id, chapterId, index)
  return true
}

export function touchHook(id: number, index: number): void {
  getDb()
    .prepare("UPDATE story_hooks SET advance_count = advance_count + 1, last_touched_index = ?, status = CASE WHEN status = 'open' THEN 'advance' ELSE status END, updated_at = ? WHERE id = ?")
    .run(index, nowIso(), id)
}

export function deleteHook(id: number): void {
  getDb().prepare('DELETE FROM story_hooks WHERE id = ?').run(id)
}

/** 太久没动的未回收伏笔。默认 15 章为半衰期。 */
export function overdueHooks(projectId: number, currentIndex: number, halfLife = 15): HookView[] {
  return listHooks(projectId).filter(
    (h) =>
      h.status !== 'resolved' &&
      (h.lastTouchedIndex == null || currentIndex - h.lastTouchedIndex >= halfLife)
  )
}

/**
 * 给提示词用的伏笔账本文本。
 *
 * 为什么只给 8 条，而不是把账本全量倒进去：
 * 账本攒到十几二十条时，全量塞给模型等于告诉它「这一章要管所有这些伏笔」，
 * 结果它每章都提一句、每章都不推进。实测某本书 18 条未回收伏笔全部被标成
 * 「已拖 1501 章，该回收了」—— 同一个标签贴在每一条上，等于没有优先级。
 * 所以这里：去重 → 按「最久没动」排序 → 只摆最要紧的 8 条 → 剩下的汇成一句。
 */
export function hooksBrief(projectId: number, currentIndex?: number): string {
  const all = listHooks(projectId).filter((h) => h.status !== 'resolved')
  if (!all.length) return '（账本里还没有未回收的伏笔）'

  const norm = (s: string): string => String(s ?? '').replace(/[\s\u3000，。、；：""''（）()【】《》…—·,.!?！？]/g, '')
  const seen = new Set<string>()
  const rows: { hook: HookView; stagnancy: number }[] = []
  for (const h of all) {
    const k = norm(h.text)
    if (!k || seen.has(k)) continue
    seen.add(k)
    const last = h.lastTouchedIndex ?? h.openedIndex ?? null
    const stagnancy = currentIndex != null && last != null ? Math.max(0, currentIndex - last) : 0
    rows.push({ hook: h, stagnancy })
  }
  rows.sort((a, b) => b.stagnancy - a.stagnancy)

  const top = rows.slice(0, 8)
  const lines = top.map(({ hook: h, stagnancy }) => {
    const flag = stagnancy >= 15 ? '【已拖 ' + stagnancy + ' 章，该回收了】' : ''
    return '- ' + h.text + '（状态：' + h.status + '，第 ' + (h.openedIndex ?? '?') + ' 章埋下）' + flag
  })
  if (rows.length > top.length) {
    lines.push('- 另有 ' + (rows.length - top.length) + ' 条未回收伏笔，本章不必都碰，按章纲挑。')
  }
  return lines.join(NL)
}
