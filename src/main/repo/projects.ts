import { getDb, nowIso, type Row } from '../db'
import { DEFAULT_SETTING_CATEGORIES } from '../../shared/defaultCategories'
import { int, num, parseJson, requireText, str, toJson, trimOrNull } from './util'

export interface TitleCandidate {
  title: string
  style?: string
  reason?: string
}

export interface ProjectView {
  id: number
  title: string
  workType: string
  platformCode: string | null
  category: string | null
  genre: string | null
  tags: string[]
  tagsContent: string[]
  synopsis: string | null
  intro: string | null
  coverPrompt: string | null
  coverImagePath: string | null
  titleCandidates: TitleCandidate[]
  styleGuide: string | null
  targetWords: number | null
  plannedVolumes: number | null
  status: string
  mode: string
  createdAt: string
  updatedAt: string
  stats: { volumes: number; chapters: number; words: number; categories: number; characters: number }
}

export interface ProjectInput {
  id?: number
  title: string
  workType?: string
  platformCode?: string | null
  category?: string | null
  genre?: string | null
  tags?: string[]
  tagsContent?: string[]
  synopsis?: string | null
  intro?: string | null
  coverPrompt?: string | null
  titleCandidates?: TitleCandidate[]
  styleGuide?: string | null
  targetWords?: number | null
  plannedVolumes?: number | null
  status?: string
  mode?: string
}

const LIST_SQL = [
  'SELECT p.*,',
  '  (SELECT COUNT(*) FROM volumes v WHERE v.project_id = p.id) AS c_volumes,',
  '  (SELECT COUNT(*) FROM chapters c WHERE c.project_id = p.id) AS c_chapters,',
  '  (SELECT COALESCE(SUM(c.word_count), 0) FROM chapters c WHERE c.project_id = p.id) AS c_words,',
  '  (SELECT COUNT(*) FROM setting_categories sc WHERE sc.project_id = p.id) AS c_categories,',
  '  (SELECT COUNT(*) FROM characters ch WHERE ch.project_id = p.id) AS c_characters',
  'FROM projects p',
].join(' ')

function toProject(r: Row): ProjectView {
  return {
    id: int(r, 'id'),
    title: str(r, 'title') ?? '',
    workType: str(r, 'work_type') ?? 'long',
    platformCode: str(r, 'platform_code'),
    category: str(r, 'category'),
    genre: str(r, 'genre'),
    tags: parseJson<string[]>(r.tags, []),
    tagsContent: parseJson<string[]>(r.tags_content, []),
    synopsis: str(r, 'synopsis'),
    intro: str(r, 'intro'),
    coverPrompt: str(r, 'cover_prompt'),
    coverImagePath: str(r, 'cover_image_path'),
    titleCandidates: parseJson<TitleCandidate[]>(r.title_candidates, []),
    styleGuide: str(r, 'style_guide'),
    targetWords: num(r, 'target_words'),
    plannedVolumes: num(r, 'planned_volumes'),
    status: str(r, 'status') ?? 'setting',
    mode: str(r, 'mode') ?? 'assist',
    createdAt: str(r, 'created_at') ?? '',
    updatedAt: str(r, 'updated_at') ?? '',
    stats: {
      volumes: int(r, 'c_volumes'),
      chapters: int(r, 'c_chapters'),
      words: int(r, 'c_words'),
      categories: int(r, 'c_categories'),
      characters: int(r, 'c_characters'),
    },
  }
}

export function listProjects(): ProjectView[] {
  const rows = getDb().prepare(LIST_SQL + ' ORDER BY p.updated_at DESC').all() as Row[]
  return rows.map(toProject)
}

export function getProject(id: number): ProjectView | null {
  const r = getDb().prepare(LIST_SQL + ' WHERE p.id = ?').get(id) as Row | undefined
  return r ? toProject(r) : null
}

/** 新建作品时同时播种默认世界观分类。 */
export function createProject(input: ProjectInput): ProjectView {
  const db = getDb()
  const now = nowIso()
  const info = db
    .prepare(
      'INSERT INTO projects (title, work_type, platform_code, category, genre, tags, tags_content, synopsis, intro, cover_prompt, title_candidates, style_guide, target_words, planned_volumes, status, mode, created_at, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      requireText(input.title, '书名'),
      input.workType ?? 'long',
      trimOrNull(input.platformCode),
      trimOrNull(input.category),
      trimOrNull(input.genre),
      toJson(input.tags ?? []),
      toJson(input.tagsContent ?? []),
      trimOrNull(input.synopsis),
      trimOrNull(input.intro),
      trimOrNull(input.coverPrompt),
      toJson(input.titleCandidates ?? []),
      trimOrNull(input.styleGuide),
      input.targetWords ?? null,
      input.plannedVolumes ?? null,
      input.status ?? 'setting',
      input.mode ?? 'assist',
      now,
      now
    )
  const id = Number(info.lastInsertRowid)
  seedCategories(id)
  return getProject(id) as ProjectView
}

export function updateProject(input: ProjectInput & { id: number }): ProjectView {
  const db = getDb()
  db.prepare(
    'UPDATE projects SET title = ?, work_type = ?, platform_code = ?, category = ?, genre = ?, tags = ?, tags_content = ?, synopsis = ?, intro = ?, ' +
      'cover_prompt = ?, title_candidates = ?, style_guide = ?, target_words = ?, planned_volumes = ?, status = ?, mode = ?, updated_at = ? WHERE id = ?'
  ).run(
    requireText(input.title, '书名'),
    input.workType ?? 'long',
    trimOrNull(input.platformCode),
    trimOrNull(input.category),
    trimOrNull(input.genre),
    toJson(input.tags ?? []),
    toJson(input.tagsContent ?? []),
    trimOrNull(input.synopsis),
    trimOrNull(input.intro),
    trimOrNull(input.coverPrompt),
    toJson(input.titleCandidates ?? []),
    trimOrNull(input.styleGuide),
    input.targetWords ?? null,
    input.plannedVolumes ?? null,
    input.status ?? 'setting',
    input.mode ?? 'assist',
    nowIso(),
    input.id
  )
  return getProject(input.id) as ProjectView
}

/** 作品档案的局部更新（AI 产出的书名候选、封面提示词等都走这里）。 */
export function patchProject(id: number, patch: Record<string, unknown>): ProjectView {
  const allowed: Record<string, string> = {
    title: 'title',
    workType: 'work_type',
    platformCode: 'platform_code',
    category: 'category',
    genre: 'genre',
    synopsis: 'synopsis',
    intro: 'intro',
    coverPrompt: 'cover_prompt',
    coverImagePath: 'cover_image_path',
    styleGuide: 'style_guide',
    targetWords: 'target_words',
    plannedVolumes: 'planned_volumes',
    status: 'status',
    mode: 'mode',
    tags: 'tags',
    tagsContent: 'tags_content',
    titleCandidates: 'title_candidates',
  }
  const sets: string[] = []
  const values: unknown[] = []
  for (const [key, value] of Object.entries(patch)) {
    const column = allowed[key]
    if (!column) continue
    sets.push(column + ' = ?')
    values.push(key === 'tags' || key === 'tagsContent' || key === 'titleCandidates' ? toJson(value) : (value as never))
  }
  if (sets.length === 0) return getProject(id) as ProjectView
  sets.push('updated_at = ?')
  values.push(nowIso())
  values.push(id)
  getDb().prepare('UPDATE projects SET ' + sets.join(', ') + ' WHERE id = ?').run(...(values as never[]))
  return getProject(id) as ProjectView
}

export function deleteProject(id: number): void {
  getDb().prepare('DELETE FROM projects WHERE id = ?').run(id)
}

/** 按默认模板生成世界观分类；已存在同名分类则跳过。 */
export function seedCategories(projectId: number): number {
  const db = getDb()
  const existing = new Set(
    (db.prepare('SELECT name FROM setting_categories WHERE project_id = ?').all(projectId) as Row[]).map((r) =>
      String(r.name)
    )
  )
  const now = nowIso()
  const stmt = db.prepare(
    'INSERT INTO setting_categories (project_id, name, group_type, description, icon, sort_order, is_default, created_at, updated_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)'
  )
  let added = 0
  let order = existing.size
  for (const c of DEFAULT_SETTING_CATEGORIES) {
    if (existing.has(c.name)) continue
    stmt.run(projectId, c.name, c.groupType, c.description, c.icon, order, now, now)
    order += 1
    added += 1
  }
  return added
}
