// 章间接力校验：只查一处硬伤 —— 上一章结尾抛出的东西，本章开头有没有接住。
//
// 为什么不并进评审团：评审要读全章、要四个视角；接力只需要两段文字对一下。
// 单独跑一次短调用，成本比评审团低一个数量级，也才能在「一键修好」之前先提醒作者。
import { getDb, nowIso, type Row } from '../db'
import { applyTemplate, chat, type ChatMessage } from './client'
import { promptFor } from './optimize'

export interface ContinuityResult {
  /** 本章是第一，或读者不会被绊住 */
  pass: boolean
  score: number
  /** 上一章结尾把读者停在哪（一句话） */
  prevHook: string
  openingOk: boolean
  issue: string
  suggestion: string
  prevTitle: string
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

export async function checkContinuity(projectId: number, chapterId: number): Promise<ContinuityResult> {
  const db = getDb()
  const chapter = db.prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId) as Row | undefined
  if (!chapter) throw new Error('章节不存在')
  const text = String(chapter.content ?? '')
  if (!text.replace(/\s/g, '').length) throw new Error('本章还没有正文，先写点什么再校验')

  const prev = db
    .prepare('SELECT title, content FROM chapters WHERE project_id = ? AND sort_order < ? ORDER BY sort_order DESC LIMIT 1')
    .get(projectId, Number(chapter.sort_order)) as Row | undefined

  // 第一章没有上一章可比，直接算通过 —— 不要为了出一行结果凭空造一次调用。
  if (!prev) {
    return {
      pass: true,
      score: 10,
      prevHook: '',
      openingOk: true,
      issue: '',
      suggestion: '这是第一章，没有上一章可接。',
      prevTitle: '',
    }
  }

  const prevTail = String(prev.content ?? '').slice(-900)
  const opening = text.slice(0, 700)
  const tpl = promptFor('continuity')
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    {
      role: 'user',
      content: applyTemplate(tpl.user, {
        prevTitle: String(prev.title),
        prevTail: prevTail || '（上一章没有留下正文）',
        opening,
      }),
    },
  ]

  const started = Date.now()
  try {
    const result = await chat(messages, { role: 'continuity', temperature: 0.2 })
    let parsed: Record<string, unknown> | null = null
    try {
      parsed = parseJson(result.text)
    } catch {
      // 模型没吐 JSON 时不要把报错丢给作者：接力校验失败不该挡住写作
      parsed = null
    }
    const score = parsed && Number.isFinite(Number(parsed.score)) ? Number(parsed.score) : 8
    const out: ContinuityResult = {
      pass: parsed ? parsed.pass !== false && score >= 7 : true,
      score,
      prevHook: str(parsed?.prev_hook),
      openingOk: parsed ? parsed.opening_ok !== false : true,
      issue: str(parsed?.issue),
      suggestion: str(parsed?.suggestion),
      prevTitle: String(prev.title),
    }
    logCheck(projectId, chapterId, messages, result.text, result.model.modelRef, result.promptTokens, result.completionTokens, Date.now() - started, 'ok')
    return out
  } catch (error) {
    logCheck(projectId, chapterId, messages, '', null, 0, 0, Date.now() - started, 'error', (error as Error).message)
    throw error
  }
}

function logCheck(
  projectId: number,
  chapterId: number,
  messages: ChatMessage[],
  output: string,
  modelRef: number | null,
  pTok: number,
  cTok: number,
  ms: number,
  status: string,
  error?: string
): void {
  getDb()
    .prepare(
      'INSERT INTO generation_logs (project_id, chapter_id, role, model_ref, system_prompt, user_prompt, output, prompt_tokens, completion_tokens, duration_ms, status, error, created_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      projectId,
      chapterId,
      'continuity',
      modelRef,
      messages[0]?.content ?? '',
      messages[1]?.content ?? '',
      output,
      pTok,
      cTok,
      ms,
      status,
      error ?? null,
      nowIso()
    )
}
