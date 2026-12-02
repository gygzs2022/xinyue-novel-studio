// 生成记录。
//
// 这是调提示词的唯一依据 —— 模型写偏了，必须先看它到底看到了什么。
// 没有这个界面，提示词就只能是盲调。
import { getDb, nowIso, type Row } from '../db'
import { int, str } from './util'

export interface GenLogRow {
  id: number
  projectId: number | null
  chapterId: number | null
  role: string
  roleLabel: string
  modelName: string | null
  promptTokens: number
  completionTokens: number
  durationMs: number
  /** 用户提示词的字数 —— 超过 12000 基本就是「设定百科」把模型淹了 */
  promptChars: number
  status: string
  error: string | null
  createdAt: string
}

export interface GenLogDetail extends GenLogRow {
  systemPrompt: string
  userPrompt: string
  contextSnapshot: string | null
  output: string
}

const SELECT =
  'SELECT g.*, p.title AS project_title, c.title AS chapter_title, m.display_name AS model_name ' +
  'FROM generation_logs g ' +
  'LEFT JOIN projects p ON p.id = g.project_id ' +
  'LEFT JOIN chapters c ON c.id = g.chapter_id ' +
  'LEFT JOIN models m ON m.id = g.model_ref'

function toRow(r: Row): GenLogRow {
  return {
    id: int(r, 'id'),
    projectId: r.project_id == null ? null : int(r, 'project_id'),
    chapterId: r.chapter_id == null ? null : int(r, 'chapter_id'),
    role: str(r, 'role') ?? '',
    roleLabel: str(r, 'chapter_title') ? String(r.chapter_title) + ' / ' + String(r.role) : String(r.role ?? ''),
    modelName: str(r, 'model_name'),
    promptTokens: int(r, 'prompt_tokens'),
    completionTokens: int(r, 'completion_tokens'),
    durationMs: int(r, 'duration_ms'),
    promptChars: String(r.user_prompt ?? '').length,
    status: str(r, 'status') ?? '',
    error: str(r, 'error'),
    createdAt: str(r, 'created_at') ?? '',
  }
}

export interface GenLogFilter {
  projectId?: number | null
  role?: string | null
  status?: string | null
  limit?: number
}

export function listGenLogs(filter: GenLogFilter): GenLogRow[] {
  const where: string[] = []
  const args: unknown[] = []
  if (filter.projectId != null) {
    where.push('g.project_id = ?')
    args.push(filter.projectId)
  }
  if (filter.role) {
    where.push('g.role = ?')
    args.push(filter.role)
  }
  if (filter.status) {
    where.push('g.status = ?')
    args.push(filter.status)
  }
  const limit = Math.min(500, Math.max(1, filter.limit ?? 100))
  const sql = SELECT + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY g.id DESC LIMIT ' + limit
  return (getDb().prepare(sql).all(...(args as never[])) as Row[]).map(toRow)
}

export function getGenLog(id: number): GenLogDetail | null {
  const r = getDb().prepare(SELECT + ' WHERE g.id = ?').get(id) as Row | undefined
  if (!r) return null
  return {
    ...toRow(r),
    systemPrompt: str(r, 'system_prompt') ?? '',
    userPrompt: str(r, 'user_prompt') ?? '',
    contextSnapshot: str(r, 'context_snapshot'),
    output: str(r, 'output') ?? '',
  }
}

export interface ChapterUsage {
  /** 这一章迄今为止的模型调用次数（含失败） */
  calls: number
  promptTokens: number
  completionTokens: number
  /** 失败调用单独给出来：结果不可用，但作者应该知道「有一次白花了」 */
  failedCalls: number
}

/** 这一章到现在花了多少调用与 token。写章页的成本条用它 —— 最贵的地方必须能看见钱。 */
export function chapterUsage(projectId: number, chapterId: number): ChapterUsage {
  const r = getDb()
    .prepare(
      'SELECT COUNT(*) AS calls, ' +
        "COALESCE(SUM(CASE WHEN status = 'ok' THEN prompt_tokens ELSE 0 END), 0) AS p, " +
        "COALESCE(SUM(CASE WHEN status = 'ok' THEN completion_tokens ELSE 0 END), 0) AS c, " +
        "COALESCE(SUM(CASE WHEN status <> 'ok' THEN 1 ELSE 0 END), 0) AS failed " +
        'FROM generation_logs WHERE project_id = ? AND chapter_id = ?'
    )
    .get(projectId, chapterId) as Row
  return {
    calls: int(r, 'calls'),
    promptTokens: int(r, 'p'),
    completionTokens: int(r, 'c'),
    failedCalls: int(r, 'failed'),
  }
}

/** 清掉多少天以前的记录。默认保留 7 天 —— 提示词调试不需要无限历史。 */export function clearGenLogs(keepDays = 7): number {
  const cutoff = new Date(Date.now() - keepDays * 86400000).toISOString()
  const info = getDb().prepare('DELETE FROM generation_logs WHERE created_at < ?').run(cutoff)
  return Number(info.changes)
}

/** 界面上要用的环节清单（只列真正出现过的）。 */
export function genLogRoles(): string[] {
  return (getDb().prepare('SELECT DISTINCT role FROM generation_logs ORDER BY role').all() as Row[]).map((r) => String(r.role))
}

export function nowStr(): string {
  return nowIso()
}
