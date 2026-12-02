// 口吻卡的存取与蒸馏。
//
// 跟 styleTarget 的分别：那张卡存「节奏区间」（句子平均多少字、对话占比多少），
// 这张卡存「说法」—— 一段作者亲手写的样文 + 几条习惯描述。
// 只有写正文时才注入，且只注入一小段：提示词里给口吻留位置，就等于从正文里拿走字数。
import { getDb, nowIso, type Row } from '../db'
import { parseJson, toJson } from './util'
import { distillVoice, type VoiceCard } from '../../shared/voiceCard'

function row(projectId: number): Row | undefined {
  return getDb().prepare('SELECT * FROM voice_cards WHERE project_id = ?').get(projectId) as Row | undefined
}

export function getVoice(projectId: number): VoiceCard | null {
  const r = row(projectId)
  if (!r) return null
  const payload = parseJson<VoiceCard | null>(r.payload, null)
  if (!payload || !payload.sample) return null
  return payload
}

export function saveVoice(projectId: number, card: VoiceCard): VoiceCard {
  const db = getDb()
  const now = nowIso()
  if (row(projectId)) {
    db.prepare('UPDATE voice_cards SET payload = ?, source = ?, sample_chars = ?, updated_at = ? WHERE project_id = ?').run(
      toJson(card),
      card.source,
      card.sampleChars,
      now,
      projectId
    )
  } else {
    db.prepare(
      'INSERT INTO voice_cards (project_id, payload, source, sample_chars, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(projectId, toJson(card), card.source, card.sampleChars, now, now)
  }
  return card
}

export function clearVoice(projectId: number): void {
  getDb().prepare('DELETE FROM voice_cards WHERE project_id = ?').run(projectId)
}

/** 从本书章节蒸馏。onlyFinal=true 只用已定稿的。 */
export function distillVoiceFromChapters(projectId: number, onlyFinal: boolean): VoiceCard {
  const sql =
    'SELECT title, content, status FROM chapters WHERE project_id = ? AND content IS NOT NULL AND LENGTH(content) >= 200' +
    (onlyFinal ? " AND status = 'final'" : '') +
    ' ORDER BY sort_order'
  const rows = getDb().prepare(sql).all(projectId) as Row[]
  if (!rows.length) {
    throw new Error(
      onlyFinal
        ? '还没有已定稿的章节（不足 200 字的也算不了）。先定稿几章，或者手动粘一段你自己写的文字。'
        : '这本书还没有写过 200 字以上的章节，生成不了口吻卡。可以手动粘一段你自己写的文字。'
    )
  }
  const texts = rows.map((r) => String(r.content ?? ''))
  const label = onlyFinal ? '已定稿章节' : '已写章节'
  return saveVoice(projectId, distillVoice(texts, label + '（' + rows.length + ' 章）', nowIso()))
}

/** 从粘贴的一段文字蒸馏（很多人开新书时手上只有旧文）。 */
export function distillVoiceFromSample(projectId: number, text: string, label = '粘贴样文'): VoiceCard {
  const plain = String(text ?? '').replace(/\s/g, '')
  if (plain.length < 300) throw new Error('样文太短（不足 300 字），算不出可靠的口吻。粘一段你真正写过的东西，越长越准。')
  return saveVoice(projectId, distillVoice([text], label + '（' + plain.length + ' 字）', nowIso()))
}
