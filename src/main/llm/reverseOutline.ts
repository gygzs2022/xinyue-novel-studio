// 旧书反推大纲：已经写了（或导入）一大段正文，但没有卷纲和章纲 —— 让模型只归纳、不创作。
//
// 为什么要单独一个环节：这活儿和「生成大纲」方向相反。生成大纲是从设定往外推（可以有建议），
// 反推是从既成事实往回看（不许编造没发生过的事）。混进 outline 模板会让模型分不清该编还是该归纳。
import { getDb, nowIso, type Row } from '../db'
import { applyTemplate, chat, type ChatMessage } from './client'
import { promptFor } from './optimize'

export interface ReverseVolume {
  title: string
  summary: string
  fromIndex: number
  toIndex: number
}

export interface ReverseChapter {
  index: number
  title: string
  oneLine: string
}

export interface ReverseOutlineResult {
  volumes: ReverseVolume[]
  chapters: ReverseChapter[]
  notes: string
  /** 实际喂给模型多少字（让作者知道它「看了多少」） */
  readChars: number
}

function parseJson(text: string): Record<string, unknown> {
  let t = text.trim()
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fence) t = fence[1].trim()
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start >= 0 && end > start) t = t.slice(start, end + 1)
  return JSON.parse(t) as Record<string, unknown>
}

function str(v: unknown): string {
  return v == null ? '' : String(v)
}

function num(v: unknown, fallback: number): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

/** 每章给模型看多少字：只够判断「这一章发生了什么」，不需要整章。 */
const PER_CHAPTER_CHARS = 260
/** 总预算，超过就隔章采样，保住首尾。 */
const TOTAL_BUDGET = 12000

export async function reverseOutline(projectId: number): Promise<ReverseOutlineResult> {
  const db = getDb()
  const rows = db
    .prepare(
      'SELECT title, content, summary, word_count FROM chapters WHERE project_id = ? ORDER BY sort_order ASC'
    )
    .all(projectId) as Row[]
  if (!rows.length) throw new Error('还没有任何章节，先把正文写进来再反推')

  const excerptOf = (r: Row): string => {
    const summary = str(r.summary).trim()
    if (summary) return '（摘要）' + summary
    const text = str(r.content).replace(/\s+/g, ' ').trim()
    return text ? text.slice(0, PER_CHAPTER_CHARS) : '（空章）'
  }

  let excerpted = rows
  const total = rows.reduce((n, r) => n + excerptOf(r).length, 0)
  if (total > TOTAL_BUDGET) {
    // 隔章取样：首章、末章必留，中间等距抽，保证模型能看到开头与结尾
    const keep = new Set<number>([0, rows.length - 1])
    const stride = Math.ceil(rows.length / Math.max(1, Math.floor(TOTAL_BUDGET / (PER_CHAPTER_CHARS + 20))))
    for (let i = 0; i < rows.length - 1; i += stride) keep.add(i)
    excerpted = rows.filter((_, i) => keep.has(i))
  }

  const catalog = excerpted
    .map((r, i) => String(num(rows.indexOf(r), i) + 1) + '. ' + String(r.title) + ' —— ' + excerptOf(r))
    .join(String.fromCharCode(10))

  const tpl = promptFor('outline_reverse')
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    {
      role: 'user',
      content: applyTemplate(tpl.user, {
        chapterCount: String(rows.length),
        catalog: catalog || '（没有可读的正文）',
      }),
    },
  ]

  const started = Date.now()
  const result = await chat(messages, { role: 'outline_reverse', temperature: 0.2 })
  logReverse(projectId, messages, result.text, result.model.modelRef, result.promptTokens, result.completionTokens, Date.now() - started)

  const parsed = parseJson(result.text)
  const volumes = Array.isArray(parsed.volumes)
    ? (parsed.volumes as Record<string, unknown>[]).map((v, i) => ({
        title: str(v.title) || '第' + (i + 1) + '卷',
        summary: str(v.summary),
        fromIndex: Math.max(1, num(v.fromIndex ?? v.from_index, i * 20 + 1)),
        toIndex: Math.max(1, num(v.toIndex ?? v.to_index, i * 20 + 20)),
      }))
    : []
  const chapters = Array.isArray(parsed.chapters)
    ? (parsed.chapters as Record<string, unknown>[]).map((c, i) => ({
        index: num(c.index, i + 1),
        title: str(c.title),
        oneLine: str(c.oneLine ?? c.one_line),
      }))
    : []

  return {
    volumes,
    chapters,
    notes: str(parsed.notes),
    readChars: catalog.length,
  }
}

function logReverse(
  projectId: number,
  messages: ChatMessage[],
  output: string,
  modelRef: number | null,
  pTok: number,
  cTok: number,
  ms: number
): void {
  getDb()
    .prepare(
      'INSERT INTO generation_logs (project_id, chapter_id, role, model_ref, system_prompt, user_prompt, output, prompt_tokens, completion_tokens, duration_ms, status, error, created_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(projectId, null, 'outline_reverse', modelRef, messages[0]?.content ?? '', messages[1]?.content ?? '', output, pTok, cTok, ms, 'ok', null, nowIso())
}
