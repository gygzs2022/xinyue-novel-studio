import { getDb, nowIso, type Row } from '../db'
import { bool, int, num, parseJson, str, toJson } from './util'

export interface ReviewDimension {
  name: string
  score?: number
  comment?: string
}

export interface ReviewIssuePayload {
  severity?: string
  category?: string
  quote?: string
  problem?: string
  suggestion?: string
}

export interface ReviewPayload {
  score?: number
  verdict?: string
  dimensions?: ReviewDimension[]
  issues?: ReviewIssuePayload[]
  highlights?: string[]
  extra?: Record<string, unknown>
}

export interface ReviewIssueView {
  id: number
  resultId: number
  severity: string
  category: string | null
  quote: string | null
  charOffset: number | null
  problem: string
  suggestion: string | null
  adopted: boolean
}

export interface ReviewResultView {
  id: number
  sessionId: number
  role: string
  score: number | null
  verdict: string | null
  payload: ReviewPayload
  modelRef: number | null
  createdAt: string
  issues: ReviewIssueView[]
}

export interface ReviewSessionView {
  id: number
  chapterId: number
  versionId: number | null
  platformCode: string | null
  status: string
  overallScore: number | null
  createdAt: string
  results: ReviewResultView[]
}

const SEVERITY_ORDER: Record<string, number> = { blocker: 0, major: 1, minor: 2, info: 3 }

function toIssue(r: Row): ReviewIssueView {
  return {
    id: int(r, 'id'),
    resultId: int(r, 'result_id'),
    severity: str(r, 'severity') ?? 'info',
    category: str(r, 'category'),
    quote: str(r, 'quote'),
    charOffset: r.char_offset == null ? null : int(r, 'char_offset'),
    problem: str(r, 'problem') ?? '',
    suggestion: str(r, 'suggestion'),
    adopted: bool(r, 'adopted'),
  }
}

function toResult(r: Row): ReviewResultView {
  const issues = (
    getDb().prepare('SELECT * FROM review_issues WHERE result_id = ?').all(int(r, 'id')) as Row[]
  ).map(toIssue)
  issues.sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9))
  return {
    id: int(r, 'id'),
    sessionId: int(r, 'session_id'),
    role: str(r, 'role') ?? '',
    score: num(r, 'score'),
    verdict: str(r, 'verdict'),
    payload: parseJson<ReviewPayload>(r.raw_json, {}),
    modelRef: r.model_ref == null ? null : int(r, 'model_ref'),
    createdAt: str(r, 'created_at') ?? '',
    issues,
  }
}

export function getSession(sessionId: number): ReviewSessionView | null {
  const db = getDb()
  const r = db.prepare('SELECT * FROM review_sessions WHERE id = ?').get(sessionId) as Row | undefined
  if (!r) return null
  const results = (
    db.prepare('SELECT * FROM review_results WHERE session_id = ? ORDER BY id').all(sessionId) as Row[]
  ).map(toResult)
  return {
    id: int(r, 'id'),
    chapterId: int(r, 'chapter_id'),
    versionId: r.version_id == null ? null : int(r, 'version_id'),
    platformCode: str(r, 'platform_code'),
    status: str(r, 'status') ?? 'running',
    overallScore: num(r, 'overall_score'),
    createdAt: str(r, 'created_at') ?? '',
    results,
  }
}

export function startSession(chapterId: number, platformCode: string | null): ReviewSessionView {
  const db = getDb()
  const latest = db
    .prepare('SELECT id FROM chapter_versions WHERE chapter_id = ? ORDER BY created_at DESC, id DESC LIMIT 1')
    .get(chapterId) as Row | undefined
  const info = db
    .prepare(
      'INSERT INTO review_sessions (chapter_id, version_id, platform_code, status, overall_score, created_at) VALUES (?, ?, ?, ?, NULL, ?)'
    )
    .run(chapterId, latest ? Number(latest.id) : null, platformCode, 'running', nowIso())
  return getSession(Number(info.lastInsertRowid)) as ReviewSessionView
}

/** 写入某个角色的评审结果，并把 issue 里的 quote 定位到正文偏移。 */
export function saveRoleResult(
  sessionId: number,
  role: string,
  modelRef: number | null,
  payload: ReviewPayload,
  chapterContent: string
): ReviewResultView {
  const db = getDb()
  const info = db
    .prepare(
      'INSERT INTO review_results (session_id, role, score, verdict, raw_json, model_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      sessionId,
      role,
      typeof payload.score === 'number' ? payload.score : null,
      payload.verdict ?? null,
      toJson(payload),
      modelRef,
      nowIso()
    )
  const resultId = Number(info.lastInsertRowid)

  const insertIssue = db.prepare(
    'INSERT INTO review_issues (result_id, severity, category, quote, char_offset, problem, suggestion, adopted) VALUES (?, ?, ?, ?, ?, ?, ?, 0)'
  )
  for (const issue of payload.issues ?? []) {
    const quote = (issue.quote ?? '').trim()
    const offset = quote ? chapterContent.indexOf(quote) : -1
    insertIssue.run(
      resultId,
      issue.severity ?? 'info',
      issue.category ?? null,
      quote || null,
      offset >= 0 ? offset : null,
      issue.problem ?? '',
      issue.suggestion ?? null
    )
  }

  // 重算总分（各角色均分）
  const scores = (
    db.prepare('SELECT score FROM review_results WHERE session_id = ? AND score IS NOT NULL').all(sessionId) as Row[]
  ).map((r) => Number(r.score))
  const overall = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null
  db.prepare('UPDATE review_sessions SET overall_score = ? WHERE id = ?').run(overall, sessionId)

  return toResult(db.prepare('SELECT * FROM review_results WHERE id = ?').get(resultId) as Row)
}

export function finishSession(sessionId: number, status: string): ReviewSessionView | null {
  getDb().prepare('UPDATE review_sessions SET status = ? WHERE id = ?').run(status, sessionId)
  return getSession(sessionId)
}

export function listSessions(chapterId: number): ReviewSessionView[] {
  const rows = getDb()
    .prepare('SELECT id FROM review_sessions WHERE chapter_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(chapterId) as Row[]
  return rows.map((r) => getSession(int(r, 'id')) as ReviewSessionView)
}

export function latestSession(chapterId: number): ReviewSessionView | null {
  const r = getDb()
    .prepare('SELECT id FROM review_sessions WHERE chapter_id = ? ORDER BY created_at DESC, id DESC LIMIT 1')
    .get(chapterId) as Row | undefined
  return r ? getSession(int(r, 'id')) : null
}

export function setIssueAdopted(issueId: number, adopted: boolean): boolean {
  getDb().prepare('UPDATE review_issues SET adopted = ? WHERE id = ?').run(adopted ? 1 : 0, issueId)
  return true
}
