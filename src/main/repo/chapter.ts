import { getDb, nowIso, type Row } from '../db'
import { int, str, toJson } from './util'

export interface ChapterDetail {
  id: number
  projectId: number
  volumeId: number | null
  sortOrder: number
  title: string
  oneLine: string | null
  status: string
  wordCount: number
  content: string
  summary: string | null
  updatedAt: string
}

export interface ChapterVersionView {
  id: number
  chapterId: number
  content: string
  wordCount: number
  source: string
  label: string | null
  createdAt: string
}

/** 本地日期 YYYY-MM-DD。
 * 不能直接用 toISOString()：在东八区，本地零点会落到 UTC 的前一天，统计会整体错位。 */
export function dayKey(d = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}

/** 中文按「非空白字符数」算字数 —— 与网文平台的口径一致。 */
export function countWords(text: string): number {
  return text.replace(/\s/g, '').length
}

function toDetail(r: Row): ChapterDetail {
  return {
    id: int(r, 'id'),
    projectId: int(r, 'project_id'),
    volumeId: r.volume_id == null ? null : int(r, 'volume_id'),
    sortOrder: int(r, 'sort_order'),
    title: str(r, 'title') ?? '',
    oneLine: str(r, 'one_line'),
    status: str(r, 'status') ?? 'outline',
    wordCount: int(r, 'word_count'),
    content: str(r, 'content') ?? '',
    summary: str(r, 'summary'),
    updatedAt: str(r, 'updated_at') ?? '',
  }
}

export function getChapterDetail(chapterId: number): ChapterDetail | null {
  const r = getDb().prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId) as Row | undefined
  return r ? toDetail(r) : null
}

function bumpStats(projectId: number, deltaWords: number): void {
  if (!deltaWords) return
  const day = dayKey()
  getDb()
    .prepare(
      'INSERT INTO writing_stats (project_id, day, words_added, minutes, chapters_finalized) VALUES (?, ?, ?, 0, 0) ' +
        'ON CONFLICT(project_id, day) DO UPDATE SET words_added = words_added + excluded.words_added'
    )
    .run(projectId, day, deltaWords)
}

/** 自动保存：只更新正文与字数，不留版本（避免每敲一个字产生一条历史）。 */
export function saveDraft(chapterId: number, content: string): ChapterDetail {
  const db = getDb()
  const before = getChapterDetail(chapterId)
  if (!before) throw new Error('章节不存在')
  const words = countWords(content)
  db.prepare('UPDATE chapters SET content = ?, word_count = ?, updated_at = ? WHERE id = ?').run(
    content,
    words,
    nowIso(),
    chapterId
  )
  bumpStats(before.projectId, Math.max(0, words - before.wordCount))
  return getChapterDetail(chapterId) as ChapterDetail
}

/** 留一个版本（AI 生成、手动存档、恢复前快照都走这里）。 */
export function commitVersion(
  chapterId: number,
  content: string,
  source: string,
  label?: string | null
): ChapterDetail {
  const db = getDb()
  const before = getChapterDetail(chapterId)
  if (!before) throw new Error('章节不存在')
  const words = countWords(content)
  db.prepare('INSERT INTO chapter_versions (chapter_id, content, word_count, source, label, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    chapterId,
    content,
    words,
    source,
    label ?? null,
    nowIso()
  )
  db.prepare('UPDATE chapters SET content = ?, word_count = ?, status = ?, updated_at = ? WHERE id = ?').run(
    content,
    words,
    source === 'manual' ? before.status : 'drafting',
    nowIso(),
    chapterId
  )
  bumpStats(before.projectId, Math.max(0, words - before.wordCount))
  return getChapterDetail(chapterId) as ChapterDetail
}

export function listVersions(chapterId: number): ChapterVersionView[] {
  const rows = getDb()
    .prepare('SELECT * FROM chapter_versions WHERE chapter_id = ? ORDER BY created_at DESC, id DESC LIMIT 100')
    .all(chapterId) as Row[]
  return rows.map((r) => ({
    id: int(r, 'id'),
    chapterId: int(r, 'chapter_id'),
    content: str(r, 'content') ?? '',
    wordCount: int(r, 'word_count'),
    source: str(r, 'source') ?? 'manual',
    label: str(r, 'label'),
    createdAt: str(r, 'created_at') ?? '',
  }))
}

/** 回滚到某个版本：回滚前先给当前内容存一份快照，保证可反悔。 */
export function restoreVersion(versionId: number): ChapterDetail {
  const db = getDb()
  const v = db.prepare('SELECT * FROM chapter_versions WHERE id = ?').get(versionId) as Row | undefined
  if (!v) throw new Error('版本不存在')
  const chapterId = int(v, 'chapter_id')
  const current = getChapterDetail(chapterId)
  if (current) {
    db.prepare('INSERT INTO chapter_versions (chapter_id, content, word_count, source, label, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      chapterId,
      current.content,
      countWords(current.content),
      'manual',
      '回滚前快照',
      nowIso()
    )
  }
  return commitVersion(chapterId, String(v.content), 'restore', '回滚到 ' + String(v.created_at))
}

export function setChapterStatus(chapterId: number, status: string): ChapterDetail {
  getDb().prepare('UPDATE chapters SET status = ?, updated_at = ? WHERE id = ?').run(status, nowIso(), chapterId)
  return getChapterDetail(chapterId) as ChapterDetail
}

export function setChapterSummary(chapterId: number, summary: string): ChapterDetail {
  getDb().prepare('UPDATE chapters SET summary = ?, updated_at = ? WHERE id = ?').run(summary, nowIso(), chapterId)
  return getChapterDetail(chapterId) as ChapterDetail
}

/** 定稿：写摘要、标记 final、并累加统计。 */
export function finalizeChapter(chapterId: number, summary: string): ChapterDetail {
  const db = getDb()
  commitVersion(chapterId, (getChapterDetail(chapterId) as ChapterDetail).content, 'manual', '定稿存档')
  db.prepare('UPDATE chapters SET summary = ?, status = ?, updated_at = ? WHERE id = ?').run(
    summary,
    'final',
    nowIso(),
    chapterId
  )
  const detail = getChapterDetail(chapterId) as ChapterDetail
  const day = dayKey()
  db.prepare(
    'INSERT INTO writing_stats (project_id, day, words_added, minutes, chapters_finalized) VALUES (?, ?, 0, 0, 1) ' +
      'ON CONFLICT(project_id, day) DO UPDATE SET chapters_finalized = chapters_finalized + 1'
  ).run(detail.projectId, day)
  return detail
}

export interface DailyPoint {
  day: string
  words: number
  finalized: number
}

/** 最近 N 天的每日字数（跨作品汇总），缺失的日期补 0。 */
export function dailySeries(days = 30): DailyPoint[] {
  const db = getDb()
  const rows = db
    .prepare(
      'SELECT day, SUM(words_added) AS w, SUM(chapters_finalized) AS f FROM writing_stats GROUP BY day'
    )
    .all() as Row[]
  const map = new Map<string, { words: number; finalized: number }>()
  for (const r of rows) {
    map.set(String(r.day), { words: Number(r.w ?? 0), finalized: Number(r.f ?? 0) })
  }
  const out: DailyPoint[] = []
  const cursor = new Date()
  cursor.setHours(0, 0, 0, 0)
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(cursor)
    d.setDate(d.getDate() - i)
    const key = dayKey(d)
    const hit = map.get(key)
    out.push({ day: key, words: hit?.words ?? 0, finalized: hit?.finalized ?? 0 })
  }
  return out
}

export interface StatsOverview {
  todayWords: number
  totalWords: number
  streakDays: number
  activeDays: number
  projectCount: number
  chapterCount: number
}

/** 首页用的全局统计：今日字数、总字数、连续写作天数。 */
export function statsOverview(): StatsOverview {
  const db = getDb()
  const today = dayKey()
  const todayRow = db
    .prepare('SELECT COALESCE(SUM(words_added), 0) AS w FROM writing_stats WHERE day = ?')
    .get(today) as Row
  const totalRow = db.prepare('SELECT COALESCE(SUM(word_count), 0) AS w FROM chapters').get() as Row
  const days = (db
    .prepare('SELECT day FROM writing_stats WHERE words_added > 0 GROUP BY day ORDER BY day DESC LIMIT 400')
    .all() as Row[]).map((r) => String(r.day))
  let streak = 0
  if (days.length) {
    const cursor = new Date(today + 'T00:00:00Z')
    // 今天没写不打断连续记录，从昨天开始算
    if (days[0] !== today) cursor.setUTCDate(cursor.getUTCDate() - 1)
    for (const day of days) {
      const key = cursor.toISOString().slice(0, 10)
      if (day !== key) break
      streak += 1
      cursor.setUTCDate(cursor.getUTCDate() - 1)
    }
  }
  const counts = db
    .prepare(
      'SELECT (SELECT COUNT(*) FROM projects) AS p, (SELECT COUNT(*) FROM chapters) AS c'
    )
    .get() as Row
  return {
    todayWords: Number(todayRow.w),
    totalWords: Number(totalRow.w),
    streakDays: streak,
    activeDays: days.length,
    projectCount: Number(counts.p),
    chapterCount: Number(counts.c),
  }
}

export function listWritingStats(projectId: number): { day: string; wordsAdded: number; minutes: number; finalized: number }[] {
  const rows = getDb()
    .prepare('SELECT * FROM writing_stats WHERE project_id = ? ORDER BY day DESC LIMIT 400')
    .all(projectId) as Row[]
  return rows.map((r) => ({
    day: str(r, 'day') ?? '',
    wordsAdded: int(r, 'words_added'),
    minutes: int(r, 'minutes'),
    finalized: int(r, 'chapters_finalized'),
  }))
}

export { toJson }
