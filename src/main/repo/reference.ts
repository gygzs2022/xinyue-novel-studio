import { copyFileSync, existsSync, mkdirSync, statSync, unlinkSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { getDb, nowIso, type Row } from '../db'
import { bool, int, parseJson, requireText, str, toJson, trimOrNull } from './util'
import { htmlTitle, htmlToText, parseTextFile } from '../refs/parse'

export interface RefView {
  id: number
  title: string
  author: string | null
  docType: string
  sourcePath: string | null
  sourceUrl: string | null
  contentMd: string
  summary: string | null
  tags: string[]
  wordCount: number
  createdAt: string
  updatedAt: string
  excerptCount: number
}

export interface RefExcerptView {
  id: number
  referenceId: number
  label: string | null
  content: string
  note: string | null
  sortOrder: number
}

export interface ProjectRefView {
  id: number
  projectId: number
  referenceId: number
  refTitle: string
  scope: string
  chapterId: number | null
  excerptIds: number[]
  injectMode: string
  weight: number
  enabled: boolean
}

export interface RefInput {
  title: string
  author?: string | null
  docType: string
  content: string
  sourceUrl?: string | null
  sourcePath?: string | null
  tags?: string[]
}

export interface ProjectRefInput {
  id?: number
  projectId: number
  referenceId: number
  scope?: string
  chapterId?: number | null
  excerptIds?: number[]
  injectMode?: string
  weight?: number
  enabled?: boolean
}

function countChars(text: string): number {
  return text.replace(/\s/g, '').length
}

function toRef(r: Row): RefView {
  return {
    id: int(r, 'id'),
    title: str(r, 'title') ?? '',
    author: str(r, 'author'),
    docType: str(r, 'doc_type') ?? 'paste',
    sourcePath: str(r, 'source_path'),
    sourceUrl: str(r, 'source_url'),
    contentMd: str(r, 'content_md') ?? '',
    summary: str(r, 'summary'),
    tags: parseJson<string[]>(r.tags, []),
    wordCount: int(r, 'word_count'),
    createdAt: str(r, 'created_at') ?? '',
    updatedAt: str(r, 'updated_at') ?? '',
    excerptCount: int(r, 'excerpt_count'),
  }
}

const REF_SELECT =
  'SELECT d.*, (SELECT COUNT(*) FROM ref_excerpts e WHERE e.reference_id = d.id) AS excerpt_count FROM ref_docs d'

export function listRefs(search?: string): RefView[] {
  const db = getDb()
  if (search && search.trim()) {
    const q = '%' + search.trim() + '%'
    const rows = db
      .prepare(
        REF_SELECT +
          ' WHERE d.title LIKE ? OR d.content_md LIKE ? OR d.summary LIKE ? OR d.tags LIKE ? ORDER BY d.updated_at DESC'
      )
      .all(q, q, q, q) as Row[]
    return rows.map(toRef)
  }
  return (db.prepare(REF_SELECT + ' ORDER BY d.updated_at DESC').all() as Row[]).map(toRef)
}

export function getRef(id: number): RefView | null {
  const r = getDb().prepare(REF_SELECT + ' WHERE d.id = ?').get(id) as Row | undefined
  return r ? toRef(r) : null
}

export function refsDir(dataDir: string): string {
  const dir = join(dataDir, 'refs')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

function insertRef(input: RefInput): number {
  const now = nowIso()
  const content = input.content.trim()
  const info = getDb()
    .prepare(
      'INSERT INTO ref_docs (title, author, doc_type, source_path, source_url, content_md, summary, tags, word_count, created_at, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)'
    )
    .run(
      requireText(input.title, '文献标题'),
      trimOrNull(input.author),
      input.docType,
      trimOrNull(input.sourcePath),
      trimOrNull(input.sourceUrl),
      content,
      toJson(input.tags ?? []),
      countChars(content),
      now,
      now
    )
  return Number(info.lastInsertRowid)
}

export function createRefFromText(input: RefInput): RefView {
  if (!input.content.trim()) throw new Error('文献内容是空的')
  return getRef(insertRef(input)) as RefView
}

const DOC_TYPE_BY_EXT: Record<string, string> = {
  '.docx': 'docx',
  '.pdf': 'pdf',
  '.md': 'md',
  '.markdown': 'md',
  '.html': 'web',
  '.htm': 'web',
  '.txt': 'txt',
}

/** 从磁盘上的文件导入：原件复制到 refs/，正文解析后入库。 */
export function createRefFromFile(dataDir: string, filePath: string): RefView {
  const parsed = parseTextFile(filePath)
  const ext = extname(filePath).toLowerCase()
  const dir = refsDir(dataDir)
  const target = join(dir, Date.now() + '-' + basename(filePath))
  try {
    copyFileSync(filePath, target)
  } catch {
    // 复制失败不影响入库，正文已经在内存里
  }
  return createRefFromText({
    title: parsed.title,
    docType: DOC_TYPE_BY_EXT[ext] ?? 'txt',
    content: parsed.text,
    sourcePath: existsSync(target) ? target : filePath,
  })
}

/** 抓网页正文：只取 HTML 转纯文本，不执行 JS。 */
export async function createRefFromUrl(url: string): Promise<RefView> {
  const u = url.trim()
  if (!/^https?:\/\//i.test(u)) throw new Error('只支持 http/https 链接')
  const res = await fetch(u, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(30000),
  })
  if (!res.ok) throw new Error('抓取失败 HTTP ' + res.status)
  const contentType = res.headers.get('content-type') ?? ''
  const body = await res.text()
  if (/html/i.test(contentType) || /<html[\s>]/i.test(body.slice(0, 2000))) {
    const title = htmlTitle(body) ?? u
    return createRefFromText({
      title,
      docType: 'web',
      content: htmlToText(body),
      sourceUrl: u,
    })
  }
  return createRefFromText({
    title: decodeURIComponent(u.split('/').pop() ?? u),
    docType: 'web',
    content: body,
    sourceUrl: u,
  })
}

export function deleteRef(id: number): void {
  const ref = getRef(id)
  getDb().prepare('DELETE FROM ref_docs WHERE id = ?').run(id)
  if (ref?.sourcePath && existsSync(ref.sourcePath)) {
    try {
      const st = statSync(ref.sourcePath)
      if (st.isFile()) unlinkSync(ref.sourcePath)
    } catch {
      // 删不掉就算了，不影响数据
    }
  }
}

export function setRefSummary(id: number, summary: string, tags?: string[]): RefView {
  getDb()
    .prepare('UPDATE ref_docs SET summary = ?, tags = COALESCE(?, tags), updated_at = ? WHERE id = ?')
    .run(summary, tags && tags.length ? toJson(tags) : null, nowIso(), id)
  return getRef(id) as RefView
}

export function updateRef(input: { id: number; title?: string; author?: string | null; tags?: string[] }): RefView {
  const db = getDb()
  if (input.title != null) {
    db.prepare('UPDATE ref_docs SET title = ?, author = ?, tags = ?, updated_at = ? WHERE id = ?').run(
      requireText(input.title, '文献标题'),
      trimOrNull(input.author),
      toJson(input.tags ?? []),
      nowIso(),
      input.id
    )
  }
  return getRef(input.id) as RefView
}

// ---------------- 摘录 ----------------

function toExcerpt(r: Row): RefExcerptView {
  return {
    id: int(r, 'id'),
    referenceId: int(r, 'reference_id'),
    label: str(r, 'label'),
    content: str(r, 'content') ?? '',
    note: str(r, 'note'),
    sortOrder: int(r, 'sort_order'),
  }
}

export function listExcerpts(referenceId: number): RefExcerptView[] {
  return (
    getDb()
      .prepare('SELECT * FROM ref_excerpts WHERE reference_id = ? ORDER BY sort_order, id')
      .all(referenceId) as Row[]
  ).map(toExcerpt)
}

export function saveExcerpt(input: {
  id?: number
  referenceId: number
  label?: string | null
  content: string
  note?: string | null
}): RefExcerptView {
  const db = getDb()
  const content = requireText(input.content, '摘录内容')
  if (input.id) {
    db.prepare('UPDATE ref_excerpts SET label = ?, content = ?, note = ? WHERE id = ?').run(
      trimOrNull(input.label),
      content,
      trimOrNull(input.note),
      input.id
    )
    return toExcerpt(db.prepare('SELECT * FROM ref_excerpts WHERE id = ?').get(input.id) as Row)
  }
  const next = db
    .prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM ref_excerpts WHERE reference_id = ?')
    .get(input.referenceId) as Row
  const info = db
    .prepare('INSERT INTO ref_excerpts (reference_id, label, content, note, sort_order) VALUES (?, ?, ?, ?, ?)')
    .run(input.referenceId, trimOrNull(input.label), content, trimOrNull(input.note), int(next, 'next'))
  return toExcerpt(db.prepare('SELECT * FROM ref_excerpts WHERE id = ?').get(Number(info.lastInsertRowid)) as Row)
}

export function deleteExcerpt(id: number): void {
  getDb().prepare('DELETE FROM ref_excerpts WHERE id = ?').run(id)
}

// ---------------- 与作品关联 ----------------

function toProjectRef(r: Row): ProjectRefView {
  return {
    id: int(r, 'id'),
    projectId: int(r, 'project_id'),
    referenceId: int(r, 'reference_id'),
    refTitle: str(r, 'ref_title') ?? '',
    scope: str(r, 'scope') ?? 'project',
    chapterId: r.chapter_id == null ? null : int(r, 'chapter_id'),
    excerptIds: parseJson<number[]>(r.excerpt_ids, []),
    injectMode: str(r, 'inject_mode') ?? 'excerpt',
    weight: int(r, 'weight', 3),
    enabled: bool(r, 'enabled'),
  }
}

const LINK_SELECT =
  'SELECT r.*, d.title AS ref_title FROM project_references r JOIN ref_docs d ON d.id = r.reference_id'

export function listProjectRefs(projectId: number): ProjectRefView[] {
  return (
    getDb().prepare(LINK_SELECT + ' WHERE r.project_id = ? ORDER BY r.id').all(projectId) as Row[]
  ).map(toProjectRef)
}

export function linkRef(input: ProjectRefInput): ProjectRefView {
  const db = getDb()
  const values = [
    trimOrNull(input.scope) ?? 'project',
    input.chapterId ?? null,
    toJson(input.excerptIds ?? []),
    trimOrNull(input.injectMode) ?? 'excerpt',
    input.weight ?? 3,
    input.enabled === false ? 0 : 1,
  ]
  if (input.id) {
    db.prepare(
      'UPDATE project_references SET scope = ?, chapter_id = ?, excerpt_ids = ?, inject_mode = ?, weight = ?, enabled = ? WHERE id = ?'
    ).run(...(values as never[]), input.id)
  } else {
    const existing = db
      .prepare('SELECT id FROM project_references WHERE project_id = ? AND reference_id = ? AND COALESCE(chapter_id, -1) = COALESCE(?, -1)')
      .get(input.projectId, input.referenceId, input.chapterId ?? null) as Row | undefined
    if (existing) {
      db.prepare(
        'UPDATE project_references SET scope = ?, chapter_id = ?, excerpt_ids = ?, inject_mode = ?, weight = ?, enabled = ? WHERE id = ?'
      ).run(...(values as never[]), Number(existing.id))
    } else {
      db.prepare(
        'INSERT INTO project_references (project_id, reference_id, scope, chapter_id, excerpt_ids, inject_mode, weight, enabled, created_at) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(
        input.projectId,
        input.referenceId,
        ...(values as never[]),
        nowIso()
      )
    }
  }
  return listProjectRefs(input.projectId).find((x) => x.referenceId === input.referenceId) as ProjectRefView
}

export function unlinkRef(id: number): void {
  getDb().prepare('DELETE FROM project_references WHERE id = ?').run(id)
}

/** 关键词检索：在文献正文里找含关键词的段落。一期用 LIKE，二期换向量检索。 */
export function searchRefs(projectId: number, query: string, limit = 8): { refId: number; title: string; snippet: string }[] {
  const q = query.trim()
  if (!q) return []
  const db = getDb()
  const linked = listProjectRefs(projectId).filter((r) => r.enabled)
  const ids = linked.length ? linked.map((r) => r.referenceId) : null
  const rows = (
    ids
      ? db
          .prepare(
            'SELECT id, title, content_md FROM ref_docs WHERE id IN (' + ids.map(() => '?').join(',') + ") AND content_md LIKE ? LIMIT ?"
          )
          .all(...(ids as never[]), '%' + q + '%', limit)
      : db
          .prepare('SELECT id, title, content_md FROM ref_docs WHERE content_md LIKE ? LIMIT ?')
          .all('%' + q + '%', limit)
  ) as Row[]
  const out: { refId: number; title: string; snippet: string }[] = []
  for (const r of rows) {
    const content = String(r.content_md ?? '')
    const at = content.indexOf(q)
    const start = Math.max(0, at - 60)
    out.push({
      refId: int(r, 'id'),
      title: str(r, 'title') ?? '',
      snippet: (start > 0 ? '…' : '') + content.slice(start, at + q.length + 80).replace(/\s+/g, ' ') + '…',
    })
  }
  return out
}

/** 给上下文装配用：某作品（可选指定章节）里启用的文献与它们的摘录。 */
export function refsForContext(
  projectId: number,
  chapterId: number | null
): { ref: RefView; mode: string; excerpts: RefExcerptView[] }[] {
  const linked = listProjectRefs(projectId).filter(
    (r) => r.enabled && (r.scope === 'project' || (r.scope === 'chapter' && r.chapterId === chapterId))
  )
  const out: { ref: RefView; mode: string; excerpts: RefExcerptView[] }[] = []
  for (const link of linked) {
    const ref = getRef(link.referenceId)
    if (!ref) continue
    const all = listExcerpts(ref.id)
    const chosen = link.excerptIds.length ? all.filter((e) => link.excerptIds.includes(e.id)) : all
    out.push({ ref, mode: link.injectMode, excerpts: chosen })
  }
  return out
}

