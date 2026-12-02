// 全书体检：完结时把摘要层 + 伏笔台账交给模型做全局检查。
import { getDb, nowIso } from '../db'
import { applyTemplate, chatStream, type ChatMessage } from './client'
import { promptFor } from './optimize'
import { bookOverview, buildFinishContext, foreshadowLedger, projectMeta } from '../repo/finish'

const NL = String.fromCharCode(10)

export async function runFinishCheck(projectId: number, onDelta: (delta: string) => void): Promise<string> {
  const overview = bookOverview(projectId)
  if (overview.chapters === 0) throw new Error('这本书还没有章节')
  const ledger = foreshadowLedger(projectId)
  const meta = projectMeta(projectId)

  const vars = {
    title: meta.title,
    genre: meta.genre || '未定',
    platform: meta.platform || '（未指定）',
    chapters: String(overview.chapters),
    words: String(overview.words),
    finalized: String(overview.finalized),
    summarized: String(overview.summarized),
    plants: ledger.plants.length
      ? ledger.plants.map((p) => '第 ' + p.chapterIndex + ' 章《' + p.chapterTitle + '》：' + p.text).join(NL)
      : '（没有记录到伏笔）',
    payoffs: ledger.payoffs.length
      ? ledger.payoffs.map((p) => '第 ' + p.chapterIndex + ' 章《' + p.chapterTitle + '》：' + p.text).join(NL)
      : '（没有记录到回收）',
    context: buildFinishContext(projectId),
  }

  const tpl = promptFor('finish_check')
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    { role: 'user', content: applyTemplate(tpl.user, vars) },
  ]

  const started = Date.now()
  const log = (output: string, modelRef: number | null, p: number, c: number, status: string, error?: string): void => {
    getDb()
      .prepare(
        'INSERT INTO generation_logs (project_id, chapter_id, role, model_ref, system_prompt, user_prompt, context_snapshot, output, prompt_tokens, completion_tokens, duration_ms, status, error, created_at) ' +
          'VALUES (?, NULL, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        projectId,
        'finish_check',
        modelRef,
        messages[0]?.content ?? '',
        messages[1]?.content ?? '',
        output,
        p,
        c,
        Date.now() - started,
        status,
        error ?? null,
        nowIso()
      )
  }

  try {
    const r = await chatStream(messages, { role: 'finish_check' }, onDelta)
    log(r.text, r.model.modelRef, r.promptTokens, r.completionTokens, 'ok')
    return r.text
  } catch (error) {
    log('', null, 0, 0, 'error', (error as Error).message)
    throw error
  }
}
