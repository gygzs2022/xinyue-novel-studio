// 文风目标卡的存取与蒸馏。
//
// 蒸馏的意思：把作者「已经写出来的样子」算成一组指标区间，之后每次生成正文都照着这个区间写。
// 比提示词里写「口语化网文语感」有用得多 —— 那是形容词，这是数字。
import { getDb, nowIso, type Row } from '../db'
import { parseJson, toJson } from './util'
import { distillTarget, type StyleTarget } from '../../shared/styleMetrics'

function row(projectId: number): Row | undefined {
  return getDb().prepare('SELECT * FROM style_targets WHERE project_id = ?').get(projectId) as Row | undefined
}

export function getStyleTarget(projectId: number): StyleTarget | null {
  const r = row(projectId)
  if (!r) return null
  const payload = parseJson<StyleTarget | null>(r.payload, null)
  if (!payload || !payload.ranges) return null
  return payload
}

function save(projectId: number, target: StyleTarget): StyleTarget {
  const db = getDb()
  const now = nowIso()
  const exists = row(projectId)
  if (exists) {
    db.prepare('UPDATE style_targets SET payload = ?, source = ?, sample_count = ?, sample_chars = ?, updated_at = ? WHERE project_id = ?').run(
      toJson(target),
      target.source,
      target.sampleCount,
      target.sampleChars,
      now,
      projectId
    )
  } else {
    db.prepare(
      'INSERT INTO style_targets (project_id, payload, source, sample_count, sample_chars, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(projectId, toJson(target), target.source, target.sampleCount, target.sampleChars, now, now)
  }
  return target
}

export function clearStyleTarget(projectId: number): void {
  getDb().prepare('DELETE FROM style_targets WHERE project_id = ?').run(projectId)
}

/** 从本项目的章节正文蒸馏。onlyFinal=true 只用已定稿章节。 */
export function distillFromChapters(projectId: number, onlyFinal: boolean): StyleTarget {
  const sql =
    'SELECT title, content, status FROM chapters WHERE project_id = ? AND content IS NOT NULL AND LENGTH(content) >= 200' +
    (onlyFinal ? " AND status = 'final'" : '') +
    ' ORDER BY sort_order'
  const rows = getDb().prepare(sql).all(projectId) as Row[]
  if (!rows.length) {
    throw new Error(
      onlyFinal
        ? '还没有已定稿的章节（不足 200 字的也算不了）。先从「写章」页定稿几章再来蒸馏。'
        : '这本书还没有写过 200 字以上的章节，蒸馏不了。'
    )
  }
  const texts = rows.map((r) => String(r.content ?? ''))
  const label = onlyFinal ? '已定稿章节' : '全部已写章节'
  return save(projectId, distillTarget(texts, label + '蒸馏', nowIso()))
}

/** 从粘贴的一段样文蒸馏（开书时定调用）。 */
export function distillFromSample(projectId: number, text: string): StyleTarget {
  const plain = String(text ?? '').replace(/\s/g, '')
  if (plain.length < 300) throw new Error('样文太短（不足 300 字），算出来的指标不可靠')
  return save(projectId, distillTarget([text], '参考样文蒸馏', nowIso()))
}

/** 只分析，不落库。给界面实时算用。 */
export function analyzeOnly(text: string): { ok: boolean; chars: number } {
  return { ok: true, chars: String(text ?? '').replace(/\s/g, '').length }
}
