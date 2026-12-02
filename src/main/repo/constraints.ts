// 章节约束清单。
//
// 为什么要有这一层：AI 写偏了，多半不是因为它写得不好，而是因为动笔前根本没说清
// 「这一章必须发生什么、绝对不能发生什么、从哪儿开始、停在哪儿」。
// 所以把约束先落成一份结构化清单，**作者确认过**才允许生成章纲和正文。
import { getDb, nowIso, type Row } from '../db'
import { bool, int, parseJson, str, toJson } from './util'

const NL = String.fromCharCode(10)

export interface ChapterConstraint {
  /** 例如「1500-2500 字」，来自平台档案 */
  wordRange?: string
  /** 这一章必须发生的事，逐条 */
  mustHappen?: string[]
  /** 这一章绝对不能出现的事（抢后面的情节、写死角色、提前揭底等） */
  mustNotHappen?: string[]
  /** 本章出场角色 */
  cast?: string[]
  /** 时间锚点：故事内时间、与上一章间隔 */
  timeAnchor?: string
  /** 停笔点：这一章写到哪儿为止 */
  stopPoint?: string
  /** 章尾要留下的新债（新钩子/新悬念） */
  newDebt?: string
  /** 章末钩子类型：危机 / 悬念 / 反转 */
  hookType?: string
}

export interface ConstraintView {
  id: number
  projectId: number
  chapterId: number
  payload: ChapterConstraint
  confirmed: boolean
  createdAt: string
  updatedAt: string
}

function toView(r: Row): ConstraintView {
  return {
    id: int(r, 'id'),
    projectId: int(r, 'project_id'),
    chapterId: int(r, 'chapter_id'),
    payload: parseJson<ChapterConstraint>(r.payload, {}),
    confirmed: bool(r, 'confirmed'),
    createdAt: str(r, 'created_at') ?? '',
    updatedAt: str(r, 'updated_at') ?? '',
  }
}

export function getConstraint(chapterId: number): ConstraintView | null {
  const r = getDb().prepare('SELECT * FROM chapter_constraints WHERE chapter_id = ?').get(chapterId) as Row | undefined
  return r ? toView(r) : null
}

export function saveConstraint(projectId: number, chapterId: number, payload: ChapterConstraint, confirmed: boolean): ConstraintView {
  const db = getDb()
  const existing = db.prepare('SELECT id FROM chapter_constraints WHERE chapter_id = ?').get(chapterId) as Row | undefined
  const now = nowIso()
  if (existing) {
    db.prepare('UPDATE chapter_constraints SET payload = ?, confirmed = ?, updated_at = ? WHERE chapter_id = ?').run(
      toJson(payload),
      confirmed ? 1 : 0,
      now,
      chapterId
    )
  } else {
    db.prepare(
      'INSERT INTO chapter_constraints (project_id, chapter_id, payload, confirmed, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(projectId, chapterId, toJson(payload), confirmed ? 1 : 0, now, now)
  }
  return getConstraint(chapterId) as ConstraintView
}

export function confirmConstraint(chapterId: number): ConstraintView | null {
  getDb().prepare('UPDATE chapter_constraints SET confirmed = 1, updated_at = ? WHERE chapter_id = ?').run(nowIso(), chapterId)
  return getConstraint(chapterId)
}

export function deleteConstraint(chapterId: number): void {
  getDb().prepare('DELETE FROM chapter_constraints WHERE chapter_id = ?').run(chapterId)
}

/** 给提示词用的文本。只有已确认的清单才会被注入。 */
export function constraintText(chapterId: number): string {
  const c = getConstraint(chapterId)
  if (!c) return '（本章还没有约束清单）'
  const p = c.payload
  const lines: string[] = []
  const list = (label: string, arr?: string[]): void => {
    if (!arr || !arr.length) return
    lines.push(label + '：')
    for (const item of arr) lines.push('  · ' + item)
  }
  if (p.wordRange) lines.push('字数范围：' + p.wordRange)
  if (p.timeAnchor) lines.push('时间锚点：' + p.timeAnchor)
  list('必须发生', p.mustHappen)
  list('绝对不能发生', p.mustNotHappen)
  if (p.cast?.length) lines.push('出场角色：' + p.cast.join('、'))
  if (p.stopPoint) lines.push('停笔点：' + p.stopPoint)
  if (p.hookType) lines.push('章末钩子类型：' + p.hookType)
  if (p.newDebt) lines.push('章尾要留下的新债：' + p.newDebt)
  return lines.length ? lines.join(NL) : '（约束清单是空的）'
}

/** 缺口检查：返回还缺什么，用来做硬门控。 */
export function constraintGaps(chapterId: number): string[] {
  const c = getConstraint(chapterId)
  if (!c) return ['还没有生成本章的约束清单']
  if (!c.confirmed) return ['约束清单还没有确认']
  const gaps: string[] = []
  const p = c.payload
  if (!p.mustHappen?.length) gaps.push('约束清单里没有「必须发生」')
  if (!p.stopPoint) gaps.push('约束清单里没有「停笔点」')
  return gaps
}
