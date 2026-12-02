// 编辑批注的存取。
//
// 作者读自己的稿子时会冒出一句「这里太拖了」「这个人不该说这句话」。以前这种念头只能
// 变成一条笼统的「重修」指令，模型不知道具体动哪。批注把它锚在一句话上：
// quote 是原文片段（作者随手圈的一句），note 是意见。
//
// 为什么按 quote 存、不按段落序号：作者改字、插段、重排之后序号全变，
// 而 quote 只要那句话还在就还能定位。start/end 只是「写批注那一刻」的位置，允许失效。
import { getDb, nowIso, type Row } from '../db'

export interface ChapterNote {
  id: number
  chapterId: number
  quote: string
  note: string
  startOffset: number
  endOffset: number
  status: 'open' | 'done'
  createdAt: string
  updatedAt: string
}

function toView(r: Row): ChapterNote {
  return {
    id: Number(r.id),
    chapterId: Number(r.chapter_id),
    quote: String(r.quote ?? ''),
    note: String(r.note ?? ''),
    startOffset: Number(r.start_offset ?? -1),
    endOffset: Number(r.end_offset ?? -1),
    status: String(r.status) === 'done' ? 'done' : 'open',
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }
}

export function listNotes(chapterId: number, includeDone = true): ChapterNote[] {
  const sql = includeDone
    ? 'SELECT * FROM chapter_notes WHERE chapter_id = ? ORDER BY status, id'
    : "SELECT * FROM chapter_notes WHERE chapter_id = ? AND status = 'open' ORDER BY id"
  return (getDb().prepare(sql).all(chapterId) as Row[]).map(toView)
}

export interface NoteInput {
  chapterId: number
  quote?: string
  note: string
  startOffset?: number
  endOffset?: number
}

export function addNote(input: NoteInput): ChapterNote {
  const note = (input.note ?? '').trim()
  if (!note) throw new Error('批注不能是空的')
  if (note.length > 2000) throw new Error('一条批注最多 2000 字，说清楚哪里不对就行')
  const now = nowIso()
  const info = getDb()
    .prepare(
      `INSERT INTO chapter_notes (chapter_id, quote, note, start_offset, end_offset, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'open', ?, ?)`
    )
    .run(
      input.chapterId,
      (input.quote ?? '').slice(0, 2000),
      note,
      input.startOffset ?? -1,
      input.endOffset ?? -1,
      now,
      now
    )
  return getNote(Number(info.lastInsertRowid)) as ChapterNote
}

export function getNote(id: number): ChapterNote | null {
  const r = getDb().prepare('SELECT * FROM chapter_notes WHERE id = ?').get(id) as Row | undefined
  return r ? toView(r) : null
}

export function updateNote(
  id: number,
  patch: { note?: string; status?: 'open' | 'done' }
): ChapterNote {
  const cur = getNote(id)
  if (!cur) throw new Error('批注不存在，可能已经被删了')
  const note = patch.note == null ? cur.note : String(patch.note).trim()
  if (!note) throw new Error('批注不能是空的')
  const status = patch.status ?? cur.status
  getDb()
    .prepare('UPDATE chapter_notes SET note = ?, status = ?, updated_at = ? WHERE id = ?')
    .run(note, status, nowIso(), id)
  return getNote(id) as ChapterNote
}

export function deleteNote(id: number): boolean {
  return Number(getDb().prepare('DELETE FROM chapter_notes WHERE id = ?').run(id).changes) > 0
}

export function clearDoneNotes(chapterId: number): number {
  return Number(
    getDb()
      .prepare("DELETE FROM chapter_notes WHERE chapter_id = ? AND status = 'done'")
      .run(chapterId).changes
  )
}

/** 给 fixer 当「作者补充要求」用的文本；没有未解决批注就返回空串。 */
export function notesPrompt(chapterId: number): string {
  const open = listNotes(chapterId, false)
  if (!open.length) return ''
  const lines = open.slice(0, 20).map((n, i) => {
    const q = n.quote.trim() ? '「' + n.quote.trim().slice(0, 80) + '」' : '（未指定原句）'
    return i + 1 + '. ' + q + ' → ' + n.note.replace(/\s+/g, ' ').trim()
  })
  return lines.join('\n')
}
