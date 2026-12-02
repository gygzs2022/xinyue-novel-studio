import { getDb, nowIso, type Row } from '../db'
import { int, requireText, str, trimOrNull } from './util'
import { renumberProjectChapters } from '../db/renumber'

export interface ChapterView {
  id: number
  projectId: number
  volumeId: number | null
  seasonId: number | null
  sortOrder: number
  title: string
  oneLine: string | null
  status: string
  wordCount: number
  summary: string | null
  updatedAt: string
}

export interface VolumeView {
  id: number
  projectId: number
  title: string
  summary: string | null
  sortOrder: number
  /** 卷纲里定的计划章数，章纲按它展开 */
  plannedChapters: number | null
  chapters: ChapterView[]
}

export interface OutlineView {
  volumes: VolumeView[]
  loose: ChapterView[]
}

export interface VolumeInput {
  id?: number
  projectId: number
  title: string
  summary?: string | null
}

export interface ChapterInput {
  id?: number
  projectId: number
  volumeId?: number | null
  title: string
  oneLine?: string | null
  status?: string
}

export function toChapter(r: Row): ChapterView {
  return {
    id: int(r, 'id'),
    projectId: int(r, 'project_id'),
    volumeId: r.volume_id == null ? null : int(r, 'volume_id'),
    seasonId: r.season_id == null ? null : int(r, 'season_id'),
    sortOrder: int(r, 'sort_order'),
    title: str(r, 'title') ?? '',
    oneLine: str(r, 'one_line'),
    status: str(r, 'status') ?? 'outline',
    wordCount: int(r, 'word_count'),
    summary: str(r, 'summary'),
    updatedAt: str(r, 'updated_at') ?? '',
  }
}

export function listChapters(projectId: number): ChapterView[] {
  const rows = getDb()
    .prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY sort_order, id')
    .all(projectId) as Row[]
  return rows.map(toChapter)
}

export function listOutline(projectId: number): OutlineView {
  const db = getDb()
  const volumes = db
    .prepare('SELECT * FROM volumes WHERE project_id = ? ORDER BY sort_order, id')
    .all(projectId) as Row[]
  const chapters = listChapters(projectId)
  const result: VolumeView[] = volumes.map((v) => ({
    id: int(v, 'id'),
    projectId: int(v, 'project_id'),
    title: str(v, 'title') ?? '',
    summary: str(v, 'summary'),
    sortOrder: int(v, 'sort_order'),
    plannedChapters: v.planned_chapters == null ? null : int(v, 'planned_chapters'),
    chapters: chapters.filter((c) => c.volumeId === int(v, 'id')),
  }))
  return { volumes: result, loose: chapters.filter((c) => c.volumeId == null) }
}

export function saveVolume(input: VolumeInput): VolumeView {
  const db = getDb()
  const title = requireText(input.title, '卷名')
  if (input.id) {
    db.prepare('UPDATE volumes SET title = ?, summary = ? WHERE id = ?').run(
      title,
      trimOrNull(input.summary),
      input.id
    )
  } else {
    const next = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM volumes WHERE project_id = ?')
      .get(input.projectId) as Row
    db.prepare('INSERT INTO volumes (project_id, title, summary, sort_order, created_at) VALUES (?, ?, ?, ?, ?)').run(
      input.projectId,
      title,
      trimOrNull(input.summary),
      int(next, 'next'),
      nowIso()
    )
  }
  return listOutline(input.projectId).volumes.find((v) => v.title === title) as VolumeView
}

/** 删除卷：卷下的章节不删，变成「未分卷」。 */
export function deleteVolume(id: number): void {
  getDb().prepare('DELETE FROM volumes WHERE id = ?').run(id)
}

export function saveChapter(input: ChapterInput): ChapterView {
  const db = getDb()
  const title = requireText(input.title, '章节标题')
  if (input.id) {
    db.prepare('UPDATE chapters SET volume_id = ?, title = ?, one_line = ?, status = ?, updated_at = ? WHERE id = ?').run(
      input.volumeId ?? null,
      title,
      trimOrNull(input.oneLine),
      input.status ?? 'outline',
      nowIso(),
      input.id
    )
    const pid = db.prepare('SELECT project_id FROM chapters WHERE id = ?').get(input.id) as Row | undefined
    if (pid) renumberProjectChapters(db, int(pid, 'project_id'))
    return toChapter(db.prepare('SELECT * FROM chapters WHERE id = ?').get(input.id) as Row)
  }
  const next = db
    .prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM chapters WHERE project_id = ?')
    .get(input.projectId) as Row
  const info = db
    .prepare(
      'INSERT INTO chapters (project_id, volume_id, sort_order, title, one_line, status, word_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)'
    )
    .run(
      input.projectId,
      input.volumeId ?? null,
      int(next, 'next'),
      title,
      trimOrNull(input.oneLine),
      input.status ?? 'outline',
      nowIso(),
      nowIso()
    )
  renumberProjectChapters(db, input.projectId)
  return toChapter(db.prepare('SELECT * FROM chapters WHERE id = ?').get(Number(info.lastInsertRowid)) as Row)
}

/**
 * 把未分卷的章节按各卷的计划章数依次分摊进去。
 * 只改 volume_id，不动正文、不删章节、不重排已有章节的顺序。
 */
export function distributeLooseChapters(projectId: number): { moved: number; perVolume: { volumeId: number; title: string; moved: number }[] } {
  const db = getDb()
  const volumes = listOutline(projectId).volumes
  if (!volumes.length) return { moved: 0, perVolume: [] }
  const loose = db
    .prepare('SELECT id FROM chapters WHERE project_id = ? AND volume_id IS NULL ORDER BY sort_order ASC, id ASC')
    .all(projectId) as Row[]
  if (!loose.length) return { moved: 0, perVolume: [] }

  const caps = volumes.map((v) => ({
    volumeId: v.id,
    title: v.title,
    moved: 0,
    capacity: Math.max(0, (v.plannedChapters || v.chapters.length || 0) - v.chapters.length),
  }))
  // 没有任何计划章数时按均分兜底
  if (caps.every((c) => c.capacity === 0)) {
    const each = Math.ceil(loose.length / caps.length)
    for (const c of caps) c.capacity = each
  }

  const update = db.prepare('UPDATE chapters SET volume_id = ?, updated_at = ? WHERE id = ?')
  const ts = nowIso()
  let moved = 0
  let cursor = 0
  for (const c of caps) {
    while (c.capacity > 0 && cursor < loose.length) {
      update.run(c.volumeId, ts, Number(loose[cursor].id))
      cursor += 1
      c.capacity -= 1
      c.moved += 1
      moved += 1
    }
    if (cursor >= loose.length) break
  }
  return { moved, perVolume: caps.map(({ volumeId, title, moved: m }) => ({ volumeId, title, moved: m })) }
}

/**
 * 整理章序：按「卷序 → 卷内季序 → 章在季内的原序」重排全书的 sort_order，然后重新编号。
 * 为什么需要它：卷纲是一卷一卷生成的，新卷的章节被追加到全书末尾，卷内的季节也可能是后来补的，
 * 于是章节的物理顺序和它在卷/季里的位置完全脱节（卷一的第一章排在全书第 1502 位）。
 * 只动 sort_order 和章号，不动正文、不动归属；返回实际移动了多少章。
 */
export function normalizeChapterOrder(projectId: number): { total: number; moved: number } {
  const db = getDb()
  const vols = db
    .prepare('SELECT id, sort_order FROM volumes WHERE project_id = ?')
    .all(projectId) as Row[]
  const volOrder = new Map<number, number>()
  for (const v of vols) volOrder.set(int(v, 'id'), int(v, 'sort_order'))

  const seasons = db
    .prepare('SELECT id, volume_id, sort_order FROM seasons WHERE project_id = ?')
    .all(projectId) as Row[]
  const seasonOrder = new Map<number, number>()
  const seasonVol = new Map<number, number | null>()
  for (const s of seasons) {
    seasonOrder.set(int(s, 'id'), int(s, 'sort_order'))
    seasonVol.set(int(s, 'id'), s.volume_id == null ? null : int(s, 'volume_id'))
  }

  const rows = db
    .prepare('SELECT id, volume_id, season_id, sort_order FROM chapters WHERE project_id = ?')
    .all(projectId) as Row[]
  const keyed = rows.map((r) => {
    const seasonId = r.season_id == null ? null : int(r, 'season_id')
    const volId = r.volume_id == null ? null : int(r, 'volume_id')
    const effVol = volId ?? (seasonId != null ? seasonVol.get(seasonId) ?? null : null)
    return {
      id: int(r, 'id'),
      sortOrder: int(r, 'sort_order'),
      k1: effVol == null ? 9999 : volOrder.get(effVol) ?? 9998,
      k2: seasonId == null ? 9999 : seasonOrder.get(seasonId) ?? 9998,
    }
  })
  keyed.sort((a, b) => a.k1 - b.k1 || a.k2 - b.k2 || a.sortOrder - b.sortOrder || a.id - b.id)
  let moved = 0
  const upd = db.prepare('UPDATE chapters SET sort_order = ? WHERE id = ?')
  keyed.forEach((c, i) => {
    if (c.sortOrder !== i) moved += 1
    upd.run(i, c.id)
  })
  renumberProjectChapters(db, projectId)
  return { total: keyed.length, moved }
}

export function deleteChapter(id: number): void {
  const row = getDb().prepare('SELECT project_id FROM chapters WHERE id = ?').get(id) as Row | undefined
  getDb().prepare('DELETE FROM chapters WHERE id = ?').run(id)
  if (row) renumberProjectChapters(getDb(), int(row, 'project_id'))
}

export interface GeneratedOutline {
  volumes: {
    title: string
    summary?: string
    /** 卷纲阶段给出的计划章数 */
    chapterCount?: number
    chapters?: { title: string; oneLine?: string }[]
  }[]
}


/**
 * 给某一卷追加章节（不删已有章节）。
 * 大纲分批生成用：先出卷，再一卷一卷展开章纲。
 */
export function appendChaptersToVolume(
  projectId: number,
  volumeId: number,
  chapters: { title: string; oneLine?: string }[],
  replaceExisting: boolean
): ChapterView[] {
  const db = getDb()
  if (replaceExisting) {
    db.prepare('DELETE FROM chapters WHERE project_id = ? AND volume_id = ?').run(projectId, volumeId)
  }
  const next = db
    .prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM chapters WHERE project_id = ?')
    .get(projectId) as Row
  let order = int(next, 'next')
  const now = nowIso()
  const ins = db.prepare(
    'INSERT INTO chapters (project_id, volume_id, sort_order, title, one_line, status, word_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)'
  )
  for (const c of chapters) {
    ins.run(projectId, volumeId, order, requireText(c.title, '章节标题'), trimOrNull(c.oneLine), 'outline', now, now)
    order += 1
  }
  renumberProjectChapters(db, projectId)
  return listChapters(projectId).filter((c) => c.volumeId === volumeId)
}
/**
 * 用 AI 生成的结构替换现有大纲。
 *
 * **已有章节一律不删。** 这是血的教训：以前的实现是无条件
 *   DELETE FROM chapters WHERE project_id = ?
 * 结果作者觉得卷名不好、重新生成一次卷纲并应用，几百章大纲瞬间清零。
 *
 * 现在的规则：
 *   · 新卷纲里有同名卷 → 那个卷的章节原样保留，挂到新卷上
 *   · 旧卷在新卷纲里找不到 → 它的章节变成「未分卷」，仍然保留
 *   · 章节的正文、摘要、状态全都不动
 */
export function replaceOutline(projectId: number, generated: GeneratedOutline): OutlineView {
  const db = getDb()
  // 先把现有卷和章节记下来（按卷标题索引章节）
  const oldVolumes = db
    .prepare('SELECT id, title FROM volumes WHERE project_id = ? ORDER BY sort_order, id')
    .all(projectId) as Row[]
  const oldChapters = db
    .prepare('SELECT id, volume_id, title FROM chapters WHERE project_id = ?')
    .all(projectId) as Row[]

  db.exec('BEGIN')
  try {
    // 只删卷，不删章节。章节先解绑，等新卷建好再按标题重新挂回去。
    db.prepare('UPDATE chapters SET volume_id = NULL WHERE project_id = ?').run(projectId)
    db.prepare('DELETE FROM volumes WHERE project_id = ?').run(projectId)

    const now = nowIso()
    const insVolume = db.prepare(
      'INSERT INTO volumes (project_id, title, summary, planned_chapters, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    /** 新卷标题 → 新卷 id */
    const newVolumeIdByTitle = new Map<string, number>()
    generated.volumes.forEach((v, vi) => {
      const title = requireText(v.title, '卷名')
      const info = insVolume.run(projectId, title, trimOrNull(v.summary), v.chapterCount ?? null, vi, now)
      newVolumeIdByTitle.set(title.trim(), Number(info.lastInsertRowid))
    })

    // 按卷标题把原有章节挂回新卷；挂不上的留在「未分卷」
    const oldTitleById = new Map(oldVolumes.map((v) => [Number(v.id), String(v.title).trim()]))
    const bind = db.prepare('UPDATE chapters SET volume_id = ? WHERE id = ?')
    let kept = 0
    let loose = 0
    for (const c of oldChapters) {
      const oldTitle = c.volume_id == null ? null : oldTitleById.get(Number(c.volume_id))
      const newId = oldTitle == null ? undefined : newVolumeIdByTitle.get(oldTitle)
      if (newId != null) {
        bind.run(newId, Number(c.id))
        kept += 1
      } else {
        loose += 1
      }
    }

    // 模型自己带了章节的（旧版全量大纲），按顺序插到对应卷后面
    const insChapter = db.prepare(
      'INSERT INTO chapters (project_id, volume_id, sort_order, title, one_line, status, word_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)'
    )
    const maxOrder = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS mx FROM chapters WHERE project_id = ?')
      .get(projectId) as Row
    let order = int(maxOrder, 'mx') + 1
    for (const v of generated.volumes) {
      const vid = newVolumeIdByTitle.get(String(v.title).trim())
      if (vid == null) continue
      for (const c of v.chapters ?? []) {
        if (!c.title) continue
        insChapter.run(projectId, vid, order, String(c.title), trimOrNull(c.oneLine), 'outline', now, now)
        order += 1
      }
    }

    db.exec('COMMIT')
    renumberProjectChapters(db, projectId)
    void kept
    void loose
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return listOutline(projectId)
}
