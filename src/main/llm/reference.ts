// 文献摘要：给上传的参考资料生成摘要、标签和可直接用的要点。
import { getDb, nowIso, type Row } from '../db'
import { applyTemplate, chat, type ChatMessage } from './client'
import { promptFor } from './optimize'
import { extractJson } from './actions'
import { setRefSummary, type RefView } from '../repo/reference'

export interface RefSummaryResult {
  summary: string
  tags: string[]
  usablePoints: string[]
}

function logGen(refId: number, messages: ChatMessage[], output: string, modelRef: number | null, pTok: number, cTok: number, ms: number, status: string, error?: string): void {
  getDb()
    .prepare(
      'INSERT INTO generation_logs (project_id, chapter_id, role, model_ref, system_prompt, user_prompt, context_snapshot, output, prompt_tokens, completion_tokens, duration_ms, status, error, created_at) ' +
        'VALUES (NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      'ref_summary',
      modelRef,
      messages[0]?.content ?? '',
      messages[1]?.content ?? '',
      JSON.stringify({ refId }),
      output,
      pTok,
      cTok,
      ms,
      status,
      error ?? null,
      nowIso()
    )
}

export async function summarizeReference(refId: number): Promise<{ result: RefSummaryResult; ref: RefView }> {
  const row = getDb().prepare('SELECT * FROM ref_docs WHERE id = ?').get(refId) as Row | undefined
  if (!row) throw new Error('文献不存在')
  const content = String(row.content_md ?? '')
  if (content.replace(/\s/g, '').length < 100) throw new Error('文献内容太短，不足以生成摘要')

  // 超长文献只取前 12000 字，避免把上下文塞爆
  const text = content.length > 12000 ? content.slice(0, 12000) + '\n\n（后文略）' : content
  const tpl = promptFor('ref_summary')
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    { role: 'user', content: applyTemplate(tpl.user, { title: String(row.title), text }) },
  ]
  const started = Date.now()
  try {
    const r = await chat(messages, { role: 'ref_summary' })
    const parsed = extractJson(r.text) as RefSummaryResult
    if (!parsed || typeof parsed.summary !== 'string') throw new Error('模型返回的不是预期的文献摘要 JSON')
    const points = Array.isArray(parsed.usablePoints) ? parsed.usablePoints.filter(Boolean) : []
    const fullSummary =
      parsed.summary + (points.length ? '\n\n可用要点：\n' + points.map((p) => '· ' + p).join('\n') : '')
    const ref = setRefSummary(refId, fullSummary, Array.isArray(parsed.tags) ? parsed.tags : [])
    logGen(refId, messages, r.text, r.model.modelRef, r.promptTokens, r.completionTokens, Date.now() - started, 'ok')
    return {
      result: { summary: parsed.summary, tags: parsed.tags ?? [], usablePoints: parsed.usablePoints ?? [] },
      ref,
    }
  } catch (error) {
    logGen(refId, messages, '', null, 0, 0, Date.now() - started, 'error', (error as Error).message)
    throw error
  }
}
