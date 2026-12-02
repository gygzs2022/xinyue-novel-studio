// 本章指定手法的存取。
//
// 素材库（shared/materialLibrary.ts）里是「有哪些手法」，这里存「这一章用了哪几招」。
// 存 code 不存文案：素材库里改掉一条的写法，所有引用它的章节自动跟着变。
import { getDb, nowIso, type Row } from '../db'
import { MATERIALS, materialByCode, materialsPrompt } from '../../shared/materialLibrary'

export function listChapterMaterials(chapterId: number): string[] {
  const rows = getDb()
    .prepare('SELECT code FROM chapter_materials WHERE chapter_id = ? ORDER BY created_at, code')
    .all(chapterId) as Row[]
  return rows.map((r) => String(r.code)).filter((c) => !!materialByCode(c))
}

/** 全量覆盖。只接受素材库里真实存在的 code，防止界面传进脏数据。 */
export function setChapterMaterials(chapterId: number, codes: string[]): string[] {
  const clean = Array.from(new Set((codes ?? []).filter((c) => !!materialByCode(String(c)))))
  const db = getDb()
  const now = nowIso()
  db.prepare('DELETE FROM chapter_materials WHERE chapter_id = ?').run(chapterId)
  const ins = db.prepare('INSERT OR IGNORE INTO chapter_materials (chapter_id, code, created_at) VALUES (?, ?, ?)')
  for (const c of clean) ins.run(chapterId, c, now)
  return clean
}

/** 给提示词用的文本；没勾就是「本章没有指定手法」。 */
export function chapterMaterialsPrompt(chapterId: number): string {
  return materialsPrompt(listChapterMaterials(chapterId))
}

/** 界面展示用：勾中的条目详情。 */
export function listChapterMaterialEntries(chapterId: number) {
  return listChapterMaterials(chapterId)
    .map((c) => MATERIALS.find((m) => m.code === c))
    .filter((m): m is (typeof MATERIALS)[number] => !!m)
}
