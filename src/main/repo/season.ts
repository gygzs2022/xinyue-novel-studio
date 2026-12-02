// 「季」：卷与章之间的中间层。一季是一个完整故事弧（起势 → 加压 → 收束）。
import { getDb, nowIso, type Row } from '../db'
import { int, requireText, str, trimOrNull } from './util'

export interface SeasonView {
  id: number
  projectId: number
  volumeId: number
  title: string
  summary: string | null
  mainline: string | null
  startIndex: number | null
  endIndex: number | null
  sortOrder: number
  chapterCount: number
  wordCount: number
}

export interface SeasonInput {
  id?: number
  projectId: number
  volumeId: number
  title: string
  summary?: string | null
  mainline?: string | null
  startIndex?: number | null
  endIndex?: number | null
}

function toSeason(r: Row): SeasonView {
  return {
    id: int(r, 'id'),
    projectId: int(r, 'project_id'),
    volumeId: int(r, 'volume_id'),
    title: str(r, 'title') ?? '',
    summary: str(r, 'summary'),
    mainline: str(r, 'mainline'),
    startIndex: r.start_index == null ? null : int(r, 'start_index'),
    endIndex: r.end_index == null ? null : int(r, 'end_index'),
    sortOrder: int(r, 'sort_order'),
    chapterCount: int(r, 'chapter_count'),
    wordCount: int(r, 'word_count'),
  }
}

const SELECT =
  'SELECT s.*, ' +
  '(SELECT COUNT(*) FROM chapters c WHERE c.season_id = s.id) AS chapter_count, ' +
  '(SELECT COALESCE(SUM(c.word_count), 0) FROM chapters c WHERE c.season_id = s.id) AS word_count ' +
  'FROM seasons s'

export function listSeasons(projectId: number, volumeId?: number | null): SeasonView[] {
  const db = getDb()
  const rows = (
    volumeId == null
      ? db.prepare(SELECT + ' WHERE s.project_id = ? ORDER BY s.sort_order, s.id').all(projectId)
      : db.prepare(SELECT + ' WHERE s.project_id = ? AND s.volume_id = ? ORDER BY s.sort_order, s.id').all(projectId, volumeId)
  ) as Row[]
  return rows.map(toSeason)
}

export function getSeason(id: number): SeasonView | null {
  const r = getDb().prepare(SELECT + ' WHERE s.id = ?').get(id) as Row | undefined
  return r ? toSeason(r) : null
}

export function saveSeason(input: SeasonInput): SeasonView {
  const db = getDb()
  const title = requireText(input.title, '季名')
  if (input.id) {
    db.prepare(
      'UPDATE seasons SET title = ?, summary = ?, mainline = ?, start_index = ?, end_index = ?, updated_at = ? WHERE id = ?'
    ).run(title, trimOrNull(input.summary), trimOrNull(input.mainline), input.startIndex ?? null, input.endIndex ?? null, nowIso(), input.id)
    return getSeason(input.id) as SeasonView
  }
  const max = db
    .prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM seasons WHERE volume_id = ?')
    .get(input.volumeId) as Row
  const info = db
    .prepare(
      'INSERT INTO seasons (project_id, volume_id, title, summary, mainline, start_index, end_index, sort_order, created_at, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      input.projectId,
      input.volumeId,
      title,
      trimOrNull(input.summary),
      trimOrNull(input.mainline),
      input.startIndex ?? null,
      input.endIndex ?? null,
      int(max, 'next'),
      nowIso(),
      nowIso()
    )
  return getSeason(Number(info.lastInsertRowid)) as SeasonView
}

export function deleteSeason(id: number): void {
  getDb().prepare('DELETE FROM seasons WHERE id = ?').run(id)
}

/** 用一批季覆盖某卷（生成季时用）。会保留原有季的 id 以便章节归属不丢。 */
export function replaceSeasons(
  projectId: number,
  volumeId: number,
  seasons: { title: string; summary?: string; mainline?: string; startChapter?: number; endChapter?: number }[]
): SeasonView[] {
  const db = getDb()
  db.prepare('DELETE FROM seasons WHERE volume_id = ?').run(volumeId)
  seasons.forEach((s, i) => {
    db.prepare(
      'INSERT INTO seasons (project_id, volume_id, title, summary, mainline, start_index, end_index, sort_order, created_at, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      projectId,
      volumeId,
      s.title,
      trimOrNull(s.summary),
      trimOrNull(s.mainline),
      s.startChapter ?? null,
      s.endChapter ?? null,
      i,
      nowIso(),
      nowIso()
    )
  })
  return listSeasons(projectId, volumeId)
}

/**
 * 按季的章节区间把本卷的章节挂到季上。
 * 为什么按序号而不是按 id：生成出来的季只知道「第 1-10 章」，
 * 而章节的 id 与序号不一定连续（有过删除）。
 */
export function assignChaptersToSeasons(projectId: number, volumeId: number): number {
  const db = getDb()
  const seasons = listSeasons(projectId, volumeId)
  if (!seasons.length) return 0
  const chapters = db
    .prepare('SELECT id FROM chapters WHERE volume_id = ? ORDER BY sort_order, id')
    .all(volumeId) as Row[]
  db.prepare('UPDATE chapters SET season_id = NULL WHERE volume_id = ?').run(volumeId)
  const stmt = db.prepare('UPDATE chapters SET season_id = ?, updated_at = ? WHERE id = ?')
  const now = nowIso()
  let assigned = 0
  chapters.forEach((c, i) => {
    const index = i + 1
    const hit = seasons.find(
      (s) => (s.startIndex == null || index >= s.startIndex) && (s.endIndex == null || index <= s.endIndex)
    )
    if (hit) {
      stmt.run(hit.id, now, int(c, 'id'))
      assigned += 1
    }
  })
  return assigned
}
