// 角色状态：到某一章为止，这个角色在哪、知道什么、还不知道什么。
//
// 与 characters 表分开的理由（调研结论）：
// 「徐棠有个哥哥」是**设定**，永远成立；
// 「徐棠不知道这封信是哥哥寄的」是**状态**，只在她知道之前成立。
// 两者混在一起，模型就会让角色提前说出他此刻不该知道的事。
import { getDb, nowIso, type Row } from '../db'
import { int, parseJson, str, toJson, trimOrNull } from './util'

const NL = String.fromCharCode(10)

export interface CharacterStateView {
  id: number
  projectId: number
  characterId: number
  characterName: string
  chapterId: number | null
  chapterIndex: number | null
  location: string | null
  status: string | null
  knows: string[]
  doesNotKnow: string[]
  note: string | null
  updatedAt: string
}

export interface CharacterStateInput {
  id?: number
  projectId: number
  characterId: number
  chapterId?: number | null
  chapterIndex?: number | null
  location?: string | null
  status?: string | null
  knows?: string[]
  doesNotKnow?: string[]
  note?: string | null
}

const SELECT =
  'SELECT s.*, c.name AS character_name FROM character_states s JOIN characters c ON c.id = s.character_id'

function toView(r: Row): CharacterStateView {
  return {
    id: int(r, 'id'),
    projectId: int(r, 'project_id'),
    characterId: int(r, 'character_id'),
    characterName: str(r, 'character_name') ?? '',
    chapterId: r.chapter_id == null ? null : int(r, 'chapter_id'),
    chapterIndex: r.chapter_index == null ? null : int(r, 'chapter_index'),
    location: str(r, 'location'),
    status: str(r, 'status'),
    knows: parseJson<string[]>(r.knows, []),
    doesNotKnow: parseJson<string[]>(r.does_not_know, []),
    note: str(r, 'note'),
    updatedAt: str(r, 'updated_at') ?? '',
  }
}

/** 某一章的全部状态快照。 */
export function listStatesAtChapter(projectId: number, chapterId: number): CharacterStateView[] {
  return (
    getDb().prepare(SELECT + ' WHERE s.project_id = ? AND s.chapter_id = ? ORDER BY c.importance DESC, s.id').all(projectId, chapterId) as Row[]
  ).map(toView)
}

/**
 * 每个角色在「第 index 章之前」的最新状态。
 * 用 max(chapter_index) < index 取，所以第 5 章的写作看到的是第 4 章结束时（或更早）的状态。
 */
export function listStatesBefore(projectId: number, index: number): CharacterStateView[] {
  return (
    getDb()
      .prepare(
        SELECT +
          ' WHERE s.project_id = ? AND s.chapter_index IS NOT NULL AND s.chapter_index < ? ' +
          ' AND s.id = (SELECT MAX(s2.id) FROM character_states s2 WHERE s2.character_id = s.character_id AND s2.chapter_index < ?)' +
          ' ORDER BY c.importance DESC, s.id'
      )
      .all(projectId, index, index) as Row[]
  ).map(toView)
}

/**
 * 每个角色最新的一条状态。
 * 与 listStatesBefore 的分工：
 *   - 注入正文用 listStatesBefore(index)：要的是「写这一章之前」的状态，不能把本章的结果提前给模型；
 *   - 界面展示用 listLatestStates：作者想看的是「现在各角色到哪儿了」。
 */
export function listLatestStates(projectId: number): CharacterStateView[] {
  return (
    getDb()
      .prepare(
        SELECT +
          ' WHERE s.project_id = ?' +
          ' AND s.id = (SELECT MAX(s2.id) FROM character_states s2 WHERE s2.character_id = s.character_id)' +
          ' ORDER BY c.importance DESC, s.id'
      )
      .all(projectId) as Row[]
  ).map(toView)
}

export function saveState(input: CharacterStateInput): CharacterStateView {
  const db = getDb()
  const now = nowIso()
  if (input.id) {
    db.prepare(
      'UPDATE character_states SET location = ?, status = ?, knows = ?, does_not_know = ?, note = ?, updated_at = ? WHERE id = ?'
    ).run(trimOrNull(input.location), trimOrNull(input.status), toJson(input.knows ?? []), toJson(input.doesNotKnow ?? []), trimOrNull(input.note), now, input.id)
    return toView(db.prepare(SELECT + ' WHERE s.id = ?').get(input.id) as Row)
  }
  const existing = db
    .prepare('SELECT id FROM character_states WHERE character_id = ? AND COALESCE(chapter_index, -1) = COALESCE(?, -1)')
    .get(input.characterId, input.chapterIndex ?? null) as Row | undefined
  if (existing) {
    db.prepare(
      'UPDATE character_states SET location = ?, status = ?, knows = ?, does_not_know = ?, note = ?, updated_at = ? WHERE id = ?'
    ).run(
      trimOrNull(input.location),
      trimOrNull(input.status),
      toJson(input.knows ?? []),
      toJson(input.doesNotKnow ?? []),
      trimOrNull(input.note),
      now,
      int(existing, 'id')
    )
    return toView(db.prepare(SELECT + ' WHERE s.id = ?').get(int(existing, 'id')) as Row)
  }
  const info = db
    .prepare(
      'INSERT INTO character_states (project_id, character_id, chapter_id, chapter_index, location, status, knows, does_not_know, note, created_at, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      input.projectId,
      input.characterId,
      input.chapterId ?? null,
      input.chapterIndex ?? null,
      trimOrNull(input.location),
      trimOrNull(input.status),
      toJson(input.knows ?? []),
      toJson(input.doesNotKnow ?? []),
      trimOrNull(input.note),
      now,
      now
    )
  return toView(db.prepare(SELECT + ' WHERE s.id = ?').get(Number(info.lastInsertRowid)) as Row)
}

export function deleteState(id: number): void {
  getDb().prepare('DELETE FROM character_states WHERE id = ?').run(id)
}

/** 各角色在当前进度上的「已知 / 未知」—— 注入正文生成，防止角色提前知道答案。 */
export function statesText(projectId: number, index: number): string {
  const states = listStatesBefore(projectId, index)
  if (!states.length) return '（还没有角色状态记录。第一次写时先按角色设定来；写完这一章会由复盘自动补上。）'
  const blocks = states
    .filter((s) => s.knows.length || s.doesNotKnow.length || s.location || s.status)
    .map((s) => {
      const lines = ['【' + s.characterName + '】']
      if (s.location) lines.push('  当前位置：' + s.location)
      if (s.status) lines.push('  当前状态：' + s.status)
      if (s.knows.length) lines.push('  已经知道：' + s.knows.join('；'))
      if (s.doesNotKnow.length) lines.push('  还不知道（绝对不能让他说出来或表现出知道）：' + s.doesNotKnow.join('；'))
      return lines.join(NL)
    })
  return blocks.length ? blocks.join(NL + NL) : '（角色状态记录都是空的）'
}
