// 章节复盘记录。
import { getDb, nowIso, type Row } from '../db'
import { int, parseJson, str, toJson } from './util'

export interface RecapLogicIssue {
  severity?: string
  where?: string
  problem?: string
  fix?: string
}

export interface RecapPayload {
  logicIssues?: RecapLogicIssue[]
  foreshadow?: {
    advanced?: { text?: string; how?: string }[]
    opened?: string[]
    overdue?: string[]
  }
  reader?: { score?: number; likes?: string[]; drops?: string[] }
  pace?: { score?: number; comment?: string }
  /** 复盘顺带产出：每个角色到本章结束为止的已知 / 未知 */
  characterKnowledge?: {
    name?: string
    location?: string
    status?: string
    knows?: string[]
    doesNotKnow?: string[]
  }[]
  nextDirections?: string[]
  planUpdates?: string[]
  verdict?: string
}

export interface RecapView {
  id: number
  projectId: number
  chapterId: number
  payload: RecapPayload
  overallScore: number | null
  createdAt: string
}

function toRecap(r: Row): RecapView {
  return {
    id: int(r, 'id'),
    projectId: int(r, 'project_id'),
    chapterId: int(r, 'chapter_id'),
    payload: parseJson<RecapPayload>(r.payload, {}),
    overallScore: r.overall_score == null ? null : Number(r.overall_score),
    createdAt: str(r, 'created_at') ?? '',
  }
}

export function saveRecap(projectId: number, chapterId: number, payload: RecapPayload, overallScore: number | null): RecapView {
  const info = getDb()
    .prepare('INSERT INTO chapter_recaps (project_id, chapter_id, payload, overall_score, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(projectId, chapterId, toJson(payload), overallScore, nowIso())
  return toRecap(getDb().prepare('SELECT * FROM chapter_recaps WHERE id = ?').get(Number(info.lastInsertRowid)) as Row)
}

export function latestRecap(chapterId: number): RecapView | null {
  const r = getDb().prepare('SELECT * FROM chapter_recaps WHERE chapter_id = ? ORDER BY id DESC LIMIT 1').get(chapterId) as Row | undefined
  return r ? toRecap(r) : null
}

export function listRecaps(projectId: number): RecapView[] {
  return (getDb().prepare('SELECT * FROM chapter_recaps WHERE project_id = ? ORDER BY id DESC').all(projectId) as Row[]).map(toRecap)
}

/** 复盘里挑出的高优先级问题 —— 交给「按评审意见重修」用。 */
export function recapIssuesText(recap: RecapView | null): string {
  if (!recap) return ''
  const lines: string[] = []
  for (const it of recap.payload.logicIssues ?? []) {
    if (!it.problem) continue
    lines.push('[' + (it.severity ?? 'mid') + '] 逻辑：' + it.problem + (it.where ? '（位置：' + it.where + '）' : '') + (it.fix ? ' → ' + it.fix : ''))
  }
  const r = recap.payload.reader
  for (const d of r?.drops ?? []) lines.push('[mid] 读者可能弃书：' + d)
  const p = recap.payload.pace
  if (p?.comment) lines.push('[mid] 节奏：' + p.comment)
  return lines.join(String.fromCharCode(10))
}
