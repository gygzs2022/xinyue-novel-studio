// 评审团：四个角色各自独立跑一次，结果落到 review_results / review_issues。
import { getDb, nowIso, type Row } from '../db'
import { applyTemplate, chatStream, type ChatMessage } from './client'
import { promptFor } from './optimize'
import { extractJson } from './actions'
import { saveRoleResult, type ReviewPayload, type ReviewResultView } from '../repo/review'
import { getPlatformByCode } from '../repo/platform'

export const REVIEW_ROLES = [
  'review_reader',
  'review_editor',
  'review_assistant',
  'review_consistency',
] as const

export type ReviewRole = (typeof REVIEW_ROLES)[number]

const NL = String.fromCharCode(10)

function projectRow(projectId: number): Row {
  const r = getDb().prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as Row | undefined
  if (!r) throw new Error('作品不存在')
  return r
}

/** 设定条目压缩成一段文字，供一致性审查对照。 */
function settingsText(projectId: number): string {
  const rows = getDb()
    .prepare(
      'SELECT name, summary, content, aliases FROM setting_entries WHERE project_id = ? ORDER BY importance DESC, sort_order LIMIT 40'
    )
    .all(projectId) as Row[]
  if (!rows.length) return '（还没有设定条目）'
  return rows
    .map((r) => {
      const parts = ['- ' + String(r.name)]
      if (r.aliases) parts.push('  别名：' + String(r.aliases))
      if (r.summary) parts.push('  摘要：' + String(r.summary))
      if (r.content) parts.push('  详情：' + String(r.content).slice(0, 300))
      return parts.join(NL)
    })
    .join(NL)
}

function previousText(projectId: number, sortOrder: number): string {
  const rows = getDb()
    .prepare(
      'SELECT title, summary FROM chapters WHERE project_id = ? AND sort_order < ? AND summary IS NOT NULL ORDER BY sort_order DESC LIMIT 3'
    )
    .all(projectId, sortOrder) as Row[]
  if (!rows.length) return '（没有前文摘要）'
  return rows
    .reverse()
    .map((r) => '【' + String(r.title) + '】' + String(r.summary))
    .join(NL)
}

function logGen(
  projectId: number,
  chapterId: number,
  role: string,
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
      'INSERT INTO generation_logs (project_id, chapter_id, role, model_ref, system_prompt, user_prompt, context_snapshot, output, prompt_tokens, completion_tokens, duration_ms, status, error, created_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      projectId,
      chapterId,
      role,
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

export interface ReviewRunInput {
  projectId: number
  chapterId: number
  sessionId: number
  role: ReviewRole
}

export async function runReviewRole(
  input: ReviewRunInput,
  onDelta: (delta: string) => void
): Promise<ReviewResultView> {
  const db = getDb()
  const chapter = db.prepare('SELECT * FROM chapters WHERE id = ?').get(input.chapterId) as Row | undefined
  if (!chapter) throw new Error('章节不存在')
  const content = String(chapter.content ?? '')
  if (content.replace(/\s/g, '').length < 200) {
    throw new Error('本章正文太短（不足 200 字），先写够再评审')
  }

  const project = projectRow(input.projectId)
  const platformCode = project.platform_code == null ? '' : String(project.platform_code)
  const profile = getPlatformByCode(platformCode || null)
  const audience = [project.category, project.genre].filter(Boolean).join(' · ')

  const vars: Record<string, string> = {
    platform: profile ? profile.name : platformCode || '（未指定平台）',
    audience: audience || profile?.audience || '（未指定读者画像）',
    redLines: profile?.redLines || '（平台档案尚未建立，按行业最严格标准执行）',
    editorTaste: profile?.editorTaste || '（平台档案尚未建立）',
    settings: settingsText(input.projectId),
    previous: previousText(input.projectId, Number(chapter.sort_order)),
    text: content,
  }

  const tpl = promptFor(input.role)
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    { role: 'user', content: applyTemplate(tpl.user, vars) },
  ]

  const started = Date.now()
  try {
    const result = await chatStream(messages, { role: input.role, modelRef: null }, onDelta)
    const payload = extractJson(result.text) as ReviewPayload
    if (!payload || typeof payload !== 'object') throw new Error('模型返回的不是预期的评审 JSON')
    if (payload.score == null && !payload.verdict && !payload.issues?.length) {
      throw new Error('评审结果为空，请重试')
    }
    const saved = saveRoleResult(
      input.sessionId,
      input.role,
      result.model.modelRef,
      payload,
      content
    )
    logGen(
      input.projectId,
      input.chapterId,
      input.role,
      messages,
      result.text,
      result.model.modelRef,
      result.promptTokens,
      result.completionTokens,
      Date.now() - started,
      'ok'
    )
    return saved
  } catch (error) {
    logGen(
      input.projectId,
      input.chapterId,
      input.role,
      messages,
      '',
      null,
      0,
      0,
      Date.now() - started,
      'error',
      (error as Error).message
    )
    throw error
  }
}
