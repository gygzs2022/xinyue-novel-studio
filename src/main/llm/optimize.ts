// 通用「AI 优化」执行器。
// 全站所有可编辑字段共用这一条链路：取提示词模板 → 填入变量 → 流式调用 → 记录生成日志。
import { getDb, nowIso, type Row } from '../db'
import { applyTemplate, chatStream, resolveModel, type ChatMessage } from './client'
import { DEFAULT_PROMPTS } from './defaultPrompts'

export interface OptimizeInput {
  requestId: string
  targetType: string
  targetId?: number | null
  field: string
  fieldLabel?: string
  currentValue: string
  userInstruction?: string
  quickTags?: string[]
  projectId?: number | null
  platform?: string | null
  modelRef?: number | null
}

export interface OptimizeResult {
  text: string
  promptTokens: number
  completionTokens: number
  model: string
  logId: number
}

export function promptFor(role: string): { system: string; user: string } {
  const row = getDb()
    .prepare('SELECT system_prompt, user_template FROM prompt_templates WHERE role = ?')
    .get(role) as Row | undefined
  if (row) return { system: String(row.system_prompt), user: String(row.user_template) }
  const def = DEFAULT_PROMPTS.find((p) => p.role === role)
  return { system: def?.systemPrompt ?? '', user: def?.userTemplate ?? '' }
}

function platformNameOf(code: string | null | undefined): string {
  if (!code) return '不限平台'
  return code
}

export function buildOptimizeMessages(input: OptimizeInput): ChatMessage[] {
  if (!input.currentValue.trim()) throw new Error('当前内容为空，无法优化')
  const tpl = promptFor('optimize')
  const instruction = [
    (input.userInstruction ?? '').trim(),
    (input.quickTags ?? []).length ? '（方向：' + (input.quickTags ?? []).join('、') + '）' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const vars: Record<string, string> = {
    targetType: input.targetType,
    field: input.fieldLabel ?? input.field,
    platform: platformNameOf(input.platform),
    instruction: instruction || '（作者未提出具体意见，请按你判断的最佳方向优化）',
    quickTags: (input.quickTags ?? []).join('、'),
    currentValue: input.currentValue,
  }
  return [
    { role: 'system', content: tpl.system },
    { role: 'user', content: applyTemplate(tpl.user, vars) },
  ]
}

function logGeneration(
  input: OptimizeInput,
  messages: ChatMessage[],
  output: string,
  modelRef: number | null,
  modelName: string,
  promptTokens: number,
  completionTokens: number,
  durationMs: number,
  status: string,
  error?: string
): number {
  const info = getDb()
    .prepare(
      'INSERT INTO generation_logs (project_id, chapter_id, role, model_ref, system_prompt, user_prompt, context_snapshot, output, prompt_tokens, completion_tokens, duration_ms, status, error, created_at) ' +
        'VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      input.projectId ?? null,
      'optimize',
      modelRef,
      messages[0]?.content ?? '',
      messages[1]?.content ?? '',
      JSON.stringify({
        targetType: input.targetType,
        targetId: input.targetId ?? null,
        field: input.field,
        userInstruction: input.userInstruction ?? '',
        quickTags: input.quickTags ?? [],
      }),
      output,
      promptTokens,
      completionTokens,
      durationMs,
      status,
      error ?? null,
      nowIso()
    )
  return Number(info.lastInsertRowid)
}

export async function runOptimize(
  input: OptimizeInput,
  onDelta: (delta: string) => void
): Promise<OptimizeResult> {
  const messages = buildOptimizeMessages(input)
  const model = resolveModel({ modelRef: input.modelRef ?? null, role: 'optimize' })
  const started = Date.now()
  try {
    const result = await chatStream(messages, { role: 'optimize', modelRef: input.modelRef ?? null }, onDelta)
    const logId = logGeneration(
      input,
      messages,
      result.text,
      result.model.modelRef,
      result.model.displayName,
      result.promptTokens,
      result.completionTokens,
      Date.now() - started,
      'ok'
    )
    return {
      text: result.text,
      promptTokens: result.promptTokens,
      completionTokens: result.completionTokens,
      model: model.displayName,
      logId,
    }
  } catch (error) {
    logGeneration(
      input,
      messages,
      '',
      model.modelRef,
      model.displayName,
      0,
      0,
      Date.now() - started,
      'error',
      (error as Error).message
    )
    throw error
  }
}

// ---------------- 修订留痕 ----------------

export interface RevisionInput {
  projectId: number
  targetType: string
  targetId?: number | null
  field: string
  before: string
  after: string
  source: string
  userInstruction?: string
}

export interface RevisionView {
  id: number
  projectId: number
  targetType: string
  targetId: number | null
  field: string
  before: string | null
  after: string | null
  source: string
  userInstruction: string | null
  createdAt: string
}

export function recordRevision(input: RevisionInput): RevisionView {
  const db = getDb()
  const info = db
    .prepare(
      'INSERT INTO content_revisions (project_id, target_type, target_id, field, before, after, source, user_instruction, created_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      input.projectId,
      input.targetType,
      input.targetId ?? null,
      input.field,
      input.before,
      input.after,
      input.source,
      input.userInstruction ?? null,
      nowIso()
    )
  const r = db.prepare('SELECT * FROM content_revisions WHERE id = ?').get(Number(info.lastInsertRowid)) as Row
  return {
    id: Number(r.id),
    projectId: Number(r.project_id),
    targetType: String(r.target_type),
    targetId: r.target_id == null ? null : Number(r.target_id),
    field: String(r.field),
    before: r.before == null ? null : String(r.before),
    after: r.after == null ? null : String(r.after),
    source: String(r.source),
    userInstruction: r.user_instruction == null ? null : String(r.user_instruction),
    createdAt: String(r.created_at),
  }
}

export function listRevisions(projectId: number, targetType?: string, targetId?: number): RevisionView[] {
  const db = getDb()
  const rows = (
    targetType && targetId != null
      ? db
          .prepare(
            'SELECT * FROM content_revisions WHERE project_id = ? AND target_type = ? AND target_id = ? ORDER BY created_at DESC LIMIT 200'
          )
          .all(projectId, targetType, targetId)
      : db
          .prepare('SELECT * FROM content_revisions WHERE project_id = ? ORDER BY created_at DESC LIMIT 200')
          .all(projectId)
  ) as Row[]
  return rows.map((r) => ({
    id: Number(r.id),
    projectId: Number(r.project_id),
    targetType: String(r.target_type),
    targetId: r.target_id == null ? null : Number(r.target_id),
    field: String(r.field),
    before: r.before == null ? null : String(r.before),
    after: r.after == null ? null : String(r.after),
    source: String(r.source),
    userInstruction: r.user_instruction == null ? null : String(r.user_instruction),
    createdAt: String(r.created_at),
  }))
}
