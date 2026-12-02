// 写章相关的 AI 动作：生成正文、接着写、改写选中段落、生成摘要。
import { getDb, nowIso, type Row } from '../db'
import { applyTemplate, chat, chatStream, type ChatMessage } from './client'
import { promptFor } from './optimize'
import { countWords } from '../repo/chapter'
import { contextBudgetOf, renderContextText, type ContextSelectionItem, type SceneView } from '../repo/plan'
import { workTypeDef } from '../../shared/workTypes'
import { rulesText } from '../../shared/writingRules'
import { charactersBrief, growthBrief, platformBrief, wordRangeOf, worldBrief } from './context'
import { constraintText } from '../repo/constraints'
import { statesText } from '../repo/characterState'
import { hooksBrief } from '../repo/hooks'
import { getStyleTarget } from '../repo/styleTarget'
import { getVoice } from '../repo/voice'
import { chapterMaterialsPrompt } from '../repo/materials'
import { styleTargetPrompt } from '../../shared/styleMetrics'
import { voicePrompt } from '../../shared/voiceCard'
import { chapterRoleLabel } from '../../shared/chapterRole'
import { getTaste } from '../repo/platform'
import { tastePrompt } from '../../shared/platformTaste'

export type DraftMode = 'full' | 'continue'

const NL = String.fromCharCode(10)

/**
 * 黄金三章：平台编辑与读者只给前三章机会。
 * 这里只追加一段文字要求 —— 不多花一次调用，也不改任何 JSON 契约。
 * 关键词是「前三章必须发生点什么」，防止 AI 把开篇写成设定展示。
 */
function goldenOpeningRules(index: number): string {
  const head =
    index === 1
      ? '【第 1 章 · 开篇铁律（编辑多半只看这一章的前 800 字就决定要不要往下读）】'
      : '【第 ' + index + ' 章 · 尚在黄金三章范围内】'
  return [
    head,
    '- 开篇 300 字内必须出现：主角、他此刻的处境、一个已经发生的麻烦。不要世界观介绍、不要回忆、不要天气和街景。',
    '- 第 1 章 1500 字内要让读者清楚「主角想要什么」「他为什么现在就要」。',
    '- 前三章每章都要有一次让处境变坏或变好的具体事件（有人出手、有东西被拿走、有规则被打破），不能整章铺垫。',
    '- 每章结尾必须让人忍不住点下一章：一句反常的话、一个突然出现的人、一个不能忽略的细节。不许总结、抒情、「欲知后事」。',
    '- 对话占比不低于三成；人物第一次出场靠说话或做事被记住，不靠外貌描写。',
  ].join(NL)
}

function loadProject(projectId: number): Row {
  const r = getDb().prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as Row | undefined
  if (!r) throw new Error('作品不存在')
  return r
}

function planToText(chapterId: number): string {
  const plan = getDb().prepare('SELECT * FROM chapter_plans WHERE chapter_id = ?').get(chapterId) as Row | undefined
  if (!plan) return '（本章还没有章纲，请按章节梗概自行铺开）'
  const lines: string[] = []
  if (plan.chapter_role) lines.push('本章节奏角色：' + chapterRoleLabel(String(plan.chapter_role)))
  if (plan.goal) lines.push('本章目标：' + String(plan.goal))
  if (plan.conflict) lines.push('核心冲突：' + String(plan.conflict))
  if (plan.foreshadow_plant) lines.push('需埋设：' + String(plan.foreshadow_plant))
  if (plan.foreshadow_payoff) lines.push('需回收：' + String(plan.foreshadow_payoff))
  let scenes: SceneView[] = []
  try {
    scenes = JSON.parse(String(plan.scenes ?? '[]')) as SceneView[]
  } catch {
    scenes = []
  }
  scenes.forEach((sc, i) => {
    lines.push(
      '场景' + (i + 1) + '：' + sc.name + (sc.location ? '（' + sc.location + '）' : '') +
        (sc.characters?.length ? ' 出场：' + sc.characters.join('、') : '') +
        (sc.wordTarget ? ' 约 ' + sc.wordTarget + ' 字' : '')
    )
    for (const b of sc.beats ?? []) lines.push('  · ' + b)
  })
  return lines.join(NL)
}

function previousSummary(projectId: number, sortOrder: number): string {
  const rows = getDb()
    .prepare(
      'SELECT title, summary FROM chapters WHERE project_id = ? AND sort_order < ? AND summary IS NOT NULL ORDER BY sort_order DESC LIMIT 3'
    )
    .all(projectId, sortOrder) as Row[]
  if (!rows.length) return '（这是开头几章，没有前情）'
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
  error?: string,
  snapshot?: string | null
): void {
  getDb()
    .prepare(
      'INSERT INTO generation_logs (project_id, chapter_id, role, model_ref, system_prompt, user_prompt, context_snapshot, output, prompt_tokens, completion_tokens, duration_ms, status, error, created_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      projectId,
      chapterId,
      role,
      modelRef,
      messages[0]?.content ?? '',
      messages[1]?.content ?? '',
      snapshot ?? null,
      output,
      pTok,
      cTok,
      ms,
      status,
      error ?? null,
      nowIso()
    )
}

export interface DraftRequest {
  projectId: number
  chapterId: number
  mode: DraftMode
  selection: ContextSelectionItem[] | null
  existingText?: string
}

/** 生成正文。mode=full 从零写；mode=continue 接着已有正文往下写。 */
export interface DraftResult {
  text: string
  /** 模型输出达到上限被截断 —— 章节会突然断掉，必须让作者知道 */
  truncated: boolean
}

export async function generateDraft(
  req: DraftRequest,
  onDelta: (delta: string) => void
): Promise<DraftResult> {
  const db = getDb()
  const chapter = db.prepare('SELECT * FROM chapters WHERE id = ?').get(req.chapterId) as Row | undefined
  if (!chapter) throw new Error('章节不存在')
  const project = loadProject(req.projectId)
  const tpl = promptFor('draft')

  const wt = workTypeDef(String(project.work_type ?? 'long'))
  // 目标字数优先取本章章纲里定的；章纲没有才退回平台/形态的字数区间
  const planRow = db.prepare('SELECT target_words FROM chapter_plans WHERE chapter_id = ?').get(req.chapterId) as Row | undefined
  const plannedWords = planRow?.target_words == null ? 0 : Number(planRow.target_words)
  const targetWords = plannedWords > 0 ? plannedWords : wordRangeOf(req.projectId)
  const index = Number(chapter.sort_order) + 1
  const context =
    req.selection && req.selection.length
      ? renderContextText(req.projectId, req.selection, req.chapterId, contextBudgetOf('draft'))
      : ''

  let userContent = applyTemplate(tpl.user, {
    workType: wt.label,
    workTypeHint: wt.promptHint,
    rules: rulesText('draft'),
    style: String(project.style_guide ?? '（未指定，按平台常见网文语感写）'),
    styleTarget: styleTargetPrompt(getStyleTarget(req.projectId)),
    voice: voicePrompt(getVoice(req.projectId)),
    materials: chapterMaterialsPrompt(req.chapterId),
    plan: planToText(req.chapterId),
    constraints: constraintText(req.chapterId),
    characters: charactersBrief(req.projectId),
    states: statesText(req.projectId, index),
    world: worldBrief(req.projectId),
    hooks: hooksBrief(req.projectId, index),
    growth: growthBrief(req.projectId),
    platform: platformBrief(req.projectId),
    platformTaste: tastePrompt(getTaste(project.platform_code == null ? null : String(project.platform_code))),
    previous: previousSummary(req.projectId, Number(chapter.sort_order)),
    context: context || '（未装配额外上下文）',
    targetWords: String(targetWords),
  })

  if (req.mode === 'continue') {
    const tail = (req.existingText ?? '').slice(-800)
    userContent += NL + NL + '【已写正文的结尾（请从这里自然接下去，不要重复已有内容）】' + NL + tail
  }

  // 黄金三章：编辑和读者基本只看前三章。只追加提示词，不新增调用、不改 schema。
  if (index <= 3) userContent += NL + NL + goldenOpeningRules(index)

  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    { role: 'user', content: userContent },
  ]
  const started = Date.now()
  try {
    const result = await chatStream(messages, { role: 'draft' }, onDelta)
    logGen(
      req.projectId,
      req.chapterId,
      'draft',
      messages,
      result.text,
      result.model.modelRef,
      result.promptTokens,
      result.completionTokens,
      Date.now() - started,
      'ok',
      undefined,
      // 装配选择快照：这条记录能回答「这次到底挂了哪些文献/设定/角色」
      JSON.stringify(req.selection ?? [])
    )
    return { text: result.text, truncated: result.finishReason === 'length' }
  } catch (error) {
    logGen(req.projectId, req.chapterId, 'draft', messages, '', null, 0, 0, Date.now() - started, 'error', (error as Error).message)
    throw error
  }
}

/** 改写选中的段落。 */
export async function rewriteText(
  projectId: number,
  chapterId: number,
  text: string,
  instruction: string,
  onDelta: (delta: string) => void
): Promise<string> {
  const tpl = promptFor('rewrite')
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    { role: 'user', content: applyTemplate(tpl.user, { instruction, text }) },
  ]
  const started = Date.now()
  try {
    const result = await chatStream(messages, { role: 'rewrite' }, onDelta)
    logGen(projectId, chapterId, 'rewrite', messages, result.text, result.model.modelRef, result.promptTokens, result.completionTokens, Date.now() - started, 'ok')
    return result.text
  } catch (error) {
    logGen(projectId, chapterId, 'rewrite', messages, '', null, 0, 0, Date.now() - started, 'error', (error as Error).message)
    throw error
  }
}

/** 生成章节摘要（供长篇记忆使用）。非流式，一次拿完。 */
export async function summarizeChapter(projectId: number, chapterId: number): Promise<string> {
  const chapter = getDb().prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId) as Row | undefined
  if (!chapter) throw new Error('章节不存在')
  const text = String(chapter.content ?? '')
  if (countWords(text) < 50) throw new Error('本章内容太短，先写够正文再生成摘要')
  const tpl = promptFor('summary')
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    { role: 'user', content: applyTemplate(tpl.user, { text }) },
  ]
  const started = Date.now()
  try {
    const result = await chat(messages, { role: 'summary' })
    logGen(projectId, chapterId, 'summary', messages, result.text, result.model.modelRef, result.promptTokens, result.completionTokens, Date.now() - started, 'ok')
    return result.text.trim()
  } catch (error) {
    logGen(projectId, chapterId, 'summary', messages, '', null, 0, 0, Date.now() - started, 'error', (error as Error).message)
    throw error
  }
}