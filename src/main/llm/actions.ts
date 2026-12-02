// 大纲与规划的 AI 生成。统一：取模板 → 填变量 → 流式调用 → 解析 JSON → 交给界面决定是否应用。
import { getDb, nowIso, type Row } from '../db'
import { applyTemplate, chatStream, type ChatMessage } from './client'
import { promptFor } from './optimize'
import { contextBudgetOf, listProjectCharacterNames, renderContextText, type ContextSelectionItem, type SceneView } from '../repo/plan'
import { hooksBrief } from '../repo/hooks'
import { getPlatformByCode, type PlatformView } from '../repo/platform'
import { constraintText, saveConstraint, type ChapterConstraint } from '../repo/constraints'
import { statesText } from '../repo/characterState'
import { briefText, charactersBrief, growthBrief, platformBrief, wordRangeOf, worldBrief } from './context'
import { CHAPTER_ROLES, chapterRoleLabel, chapterRoleQuotaText } from '../../shared/chapterRole'

/** 从模型输出里抠出 JSON —— 容忍 markdown 代码块和前后废话。 */
export function extractJson(text: string): unknown {
  let t = text.trim()
  const fence = t.match(/\`\`\`(?:json)?\s*([\s\S]*?)\`\`\`/)
  if (fence) t = fence[1].trim()
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start >= 0 && end > start) t = t.slice(start, end + 1)
  return JSON.parse(t)
}

interface ProjectRow {
  title: string
  intro: string | null
  genre: string | null
  category: string | null
  synopsis: string | null
  targetWords: number | null
  platformCode: string | null
  plannedVolumes: number | null
}

function loadProject(projectId: number): ProjectRow {
  const r = getDb().prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as Row | undefined
  if (!r) throw new Error('作品不存在')
  return {
    title: String(r.title),
    intro: r.intro == null ? null : String(r.intro),
    genre: r.genre == null ? null : String(r.genre),
    category: r.category == null ? null : String(r.category),
    synopsis: r.synopsis == null ? null : String(r.synopsis),
    targetWords: r.target_words == null ? null : Number(r.target_words),
    platformCode: r.platform_code == null ? null : String(r.platform_code),
    plannedVolumes: r.planned_volumes == null ? null : Number(r.planned_volumes),
  }
}

function logGeneration(
  projectId: number | null,
  chapterId: number | null,
  role: string,
  messages: ChatMessage[],
  output: string,
  modelRef: number | null,
  promptTokens: number,
  completionTokens: number,
  durationMs: number,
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
      promptTokens,
      completionTokens,
      durationMs,
      status,
      error ?? null,
      nowIso()
    )
}

async function run(
  projectId: number,
  chapterId: number | null,
  role: string,
  vars: Record<string, string>,
  onDelta: (delta: string) => void
): Promise<string> {
  const tpl = promptFor(role)
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    { role: 'user', content: applyTemplate(tpl.user, vars) },
  ]
  const started = Date.now()
  try {
    const result = await chatStream(messages, { role }, onDelta)
    logGeneration(
      projectId,
      chapterId,
      role,
      messages,
      result.text,
      result.model.modelRef,
      result.promptTokens,
      result.completionTokens,
      Date.now() - started,
      'ok'
    )
    return result.text
  } catch (error) {
    logGeneration(projectId, chapterId, role, messages, '', null, 0, 0, Date.now() - started, 'error', (error as Error).message)
    throw error
  }
}

// ---------------- 卷数推荐 ----------------

export interface VolumeRecommendation {
  recommendedVolumes: number
  totalChapters: number
  reason: string
  volumes: { title: string; summary?: string; chapters?: number }[]
}

/** 这一章属于哪一卷、哪一季，以及这一季的定位。章纲和正文都必须知道自己在整本书的哪个位置。 */
function volumeSeasonOf(chapterId: number): { label: string; info: string } {
  const db = getDb()
  const chapter = db.prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId) as Row | undefined
  if (!chapter) return { label: '（未分卷）', info: '（未分季）' }
  const volume =
    chapter.volume_id == null
      ? undefined
      : (db.prepare('SELECT * FROM volumes WHERE id = ?').get(Number(chapter.volume_id)) as Row | undefined)
  const season =
    chapter.season_id == null
      ? undefined
      : (db.prepare('SELECT * FROM seasons WHERE id = ?').get(Number(chapter.season_id)) as Row | undefined)
  const label = (volume ? String(volume.title) : '未分卷') + ' / ' + (season ? String(season.title) : '未分季')
  const lines: string[] = []
  if (volume?.summary) lines.push('本卷梗概：' + String(volume.summary))
  if (season?.summary) lines.push('这一季讲什么：' + String(season.summary))
  if (season?.mainline) lines.push('这一季的主线推进：' + String(season.mainline))
  if (season?.start_index != null && season?.end_index != null) {
    lines.push('覆盖章节：第 ' + season.start_index + '-' + season.end_index + ' 章')
  }
  return { label, info: lines.length ? lines.join(String.fromCharCode(10)) : '（这一卷季还没写定位）' }
}

/**
 * 生成本章约束清单。作者确认后才允许生成章纲 —— 这是「AI 先生成、你确认才生效」。
 */
export async function generateConstraints(
  projectId: number,
  chapterId: number,
  onDelta: (delta: string) => void
): Promise<ChapterConstraint> {
  const db = getDb()
  const chapter = db.prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId) as Row | undefined
  if (!chapter) throw new Error('章节不存在')
  const index = Number(chapter.sort_order) + 1
  const vs = volumeSeasonOf(chapterId)
  const previous = (db
    .prepare('SELECT title, summary FROM chapters WHERE project_id = ? AND sort_order < ? AND summary IS NOT NULL ORDER BY sort_order DESC LIMIT 3')
    .all(projectId, Number(chapter.sort_order)) as Row[]).reverse()
  const text = await run(
    projectId,
    chapterId,
    'constraints',
    {
      brief: briefText(projectId),
      index: String(index),
      title: String(chapter.title),
      oneLine: String(chapter.one_line ?? '（作者没写这一章的梗概）'),
      volumeSeason: vs.label,
      seasonInfo: vs.info,
      previous:
        previous.map((r) => '【' + String(r.title) + '】' + String(r.summary)).join(String.fromCharCode(10)) || '（这是第一章）',
      hooks: hooksBrief(projectId, index),
      wordRange: wordRangeOf(projectId),
      platform: platformBrief(projectId),
      growth: growthBrief(projectId),
      states: statesText(projectId, index),
    },
    onDelta
  )
  const parsed = extractJson(text) as ChapterConstraint
  if (!parsed || typeof parsed !== 'object') throw new Error('模型返回的不是预期的约束清单 JSON')
  saveConstraint(projectId, chapterId, parsed, false)
  return parsed
}
export async function recommendVolumes(
  projectId: number,
  onDelta: (delta: string) => void
): Promise<VolumeRecommendation> {
  const p = loadProject(projectId)
  const text = await run(
    projectId,
    null,
    'outline_volumes',
    {
      title: p.title,
      genre: p.genre ?? '未定',
      category: p.category ?? '通用',
      intro: p.intro ?? p.synopsis ?? '',
      world: worldBrief(projectId) || '（暂无）',
      targetWords: String(p.targetWords ?? '未定'),
      platformRhythm: p.platformCode ? '平台：' + p.platformCode : '（未指定平台）',
      platform: platformBrief(projectId),
      growth: growthBrief(projectId),
    },
    onDelta
  )
  const parsed = extractJson(text) as VolumeRecommendation
  if (!parsed || typeof parsed.recommendedVolumes !== 'number') {
    throw new Error('模型返回的不是预期的卷数推荐 JSON')
  }
  return parsed
}

// ---------------- 大纲生成 ----------------

export interface GeneratedOutline {
  volumes: { title: string; summary?: string; chapters: { title: string; oneLine?: string }[] }[]
}

export async function generateOutline(
  projectId: number,
  volumeCount: number,
  volumePlan: { title: string; summary?: string; chapters?: number }[],
  onDelta: (delta: string) => void
): Promise<GeneratedOutline> {
  const p = loadProject(projectId)
  const planText = volumePlan.length
    ? volumePlan.map((v, i) => i + 1 + '. ' + v.title + (v.summary ? '（' + v.summary + '）' : '') + ' 约 ' + (v.chapters ?? '?') + ' 章').join('\n')
    : '（作者未指定每卷规模，请你自行分配）'
  const text = await run(
    projectId,
    null,
    'outline',
    {
      title: p.title,
      genre: p.genre ?? '未定',
      category: p.category ?? '通用',
      intro: p.intro ?? p.synopsis ?? '',
      world: worldBrief(projectId) || '（暂无）',
      characters: charactersBrief(projectId) || '（暂无）',
      targetWords: String(p.targetWords ?? '未定'),
      volumeCount: String(volumeCount),
      volumePlan: planText,
      platformRhythm: p.platformCode ? '平台：' + p.platformCode : '（未指定平台）',
      platform: platformBrief(projectId),
      growth: growthBrief(projectId),
    },
    onDelta
  )
  const parsed = extractJson(text) as GeneratedOutline
  if (!parsed || !Array.isArray(parsed.volumes)) throw new Error('模型返回的不是预期的大纲 JSON')
  return parsed
}


/**
 * 大纲分批：只把「某一卷」展开成章节列表。
 * 不再整本一次生成 —— 几百章的大纲一次要输出两万字，必然被截断，而且改起来没法局部重来。
 */
export interface ChapterOutlineInput {
  projectId: number
  volumeId: number
}

export async function generateChapterOutline(
  input: ChapterOutlineInput,
  onDelta: (delta: string) => void
): Promise<{ chapters: { title: string; oneLine?: string }[] }> {
  const db = getDb()
  const volume = db.prepare('SELECT * FROM volumes WHERE id = ?').get(input.volumeId) as Row | undefined
  if (!volume) throw new Error('这一卷不存在')
  const p = loadProject(input.projectId)
  const all = db
    .prepare('SELECT id, title, summary, sort_order FROM volumes WHERE project_id = ? ORDER BY sort_order, id')
    .all(input.projectId) as Row[]
  const idx = all.findIndex((v) => Number(v.id) === input.volumeId)
  const prev = idx > 0 ? all[idx - 1] : null
  const allText = all
    .map((v) => (Number(v.id) === input.volumeId ? '▶ ' : '  ') + (all.indexOf(v) + 1) + '. ' + String(v.title) + (v.summary ? '：' + String(v.summary) : ''))
    .join(String.fromCharCode(10))
  // 上一卷结尾：优先用上一卷最后一章的摘要，没有就用上一卷的职能说明
  let previousTail = '（这是第一卷）'
  if (prev) {
    const last = db
      .prepare('SELECT title, summary FROM chapters WHERE volume_id = ? ORDER BY sort_order DESC LIMIT 1')
      .get(Number(prev.id)) as Row | undefined
    previousTail = last && last.summary
      ? String(last.title) + '：' + String(last.summary)
      : String(prev.title) + '：' + String(prev.summary ?? '（上一卷结束）')
  }
  const planned = volume.planned_chapters == null ? 0 : Number(volume.planned_chapters)
  const fallback = Math.max(20, Math.round((p.targetWords ?? 300000) / Math.max(1, all.length) / 2500))
  const chapterCount = planned > 0 ? planned : fallback
  const text = await run(
    input.projectId,
    null,
    'outline_chapters',
    {
      title: p.title,
      genre: p.genre ?? '未定',
      intro: p.intro ?? p.synopsis ?? '',
      allVolumes: allText || '（还没有其他卷）',
      volumeTitle: String(volume.title),
      volumeSummary: String(volume.summary ?? '（没写这一卷的职能）'),
      chapterCount: String(chapterCount),
      previousTail,
      growth: growthBrief(input.projectId),
    },
    onDelta
  )
  const parsed = extractJson(text) as { chapters?: { title: string; oneLine?: string }[] } | null
  if (!parsed || !Array.isArray(parsed.chapters) || !parsed.chapters.length) {
    throw new Error('模型返回的不是预期的章节 JSON')
  }
  return { chapters: parsed.chapters.filter((c) => c && c.title) }
}
// ---------------- 章纲生成 ----------------

const NL = String.fromCharCode(10)

export interface GeneratedPlan {
  chapterRole?: string
  goal?: string
  conflict?: string
  targetWords?: number
  foreshadowPlant?: string
  foreshadowPayoff?: string
  scenes: SceneView[]
}

export async function generatePlan(
  projectId: number,
  chapterId: number,
  selection: ContextSelectionItem[] | null,
  onDelta: (delta: string) => void
): Promise<GeneratedPlan> {
  const db = getDb()
  const chapter = db.prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId) as Row | undefined
  if (!chapter) throw new Error('章节不存在')
  const p = loadProject(projectId)

  const index = Number(chapter.sort_order) + 1
  const previous = (db
    .prepare('SELECT title, summary FROM chapters WHERE project_id = ? AND sort_order < ? AND summary IS NOT NULL ORDER BY sort_order DESC LIMIT 3')
    .all(projectId, Number(chapter.sort_order)) as Row[]).reverse()
  // 前 8 章的节奏角色：配额只能靠「前面写了什么」来判，模型看不到就会章章爆发
  const prevRoleRows = (db
    .prepare(
      'SELECT c.title, p.chapter_role FROM chapters c LEFT JOIN chapter_plans p ON p.chapter_id = c.id ' +
        'WHERE c.project_id = ? AND c.sort_order < ? ORDER BY c.sort_order DESC LIMIT 8'
    )
    .all(projectId, Number(chapter.sort_order)) as Row[]).reverse()
  const roleHistory =
    prevRoleRows.map((r) => '· ' + String(r.title) + '：' + chapterRoleLabel(r.chapter_role == null ? null : String(r.chapter_role))).join(NL) ||
    '（前面还没有章 —— 这是开篇）'
  const roleOptions = CHAPTER_ROLES.map((r) => '· ' + r.key + '（' + r.label + '）：' + r.desc).join(NL)
  const context =
    selection && selection.length ? renderContextText(projectId, selection, chapterId, contextBudgetOf('plan')) : ''
  const vs = volumeSeasonOf(chapterId)

  const text = await run(
    projectId,
    chapterId,
    'plan',
    {
      index: String(index),
      title: String(chapter.title),
      oneLine: String(chapter.one_line ?? ''),
      volumeSeason: vs.label,
      seasonInfo: vs.info,
      overview: [p.synopsis, p.intro].filter(Boolean).join('\n'),
      world: worldBrief(projectId),
      characters: charactersBrief(projectId) || listProjectCharacterNames(projectId).join('、') || '（暂无）',
      previous: previous.map((r) => '【' + String(r.title) + '】' + String(r.summary)).join('\n') || '（这是第一章）',
      foreshadow: hooksBrief(projectId, index),
      constraints: constraintText(chapterId),
      platform: platformBrief(projectId),
      growth: growthBrief(projectId),
      targetWords: wordRangeOf(projectId),
      previousRoles: roleHistory,
      roleOptions,
      roleQuota: chapterRoleQuotaText(),
      context: context || '（未装配额外上下文）',
    },
    onDelta
  )
  const parsed = extractJson(text) as GeneratedPlan
  if (!parsed || !Array.isArray(parsed.scenes)) throw new Error('模型返回的不是预期的章纲 JSON')
  return parsed
}

// ---------------- 平台写作建议 ----------------

function platformVars(profile: PlatformView | null, platformCode: string | null): Record<string, string> {
  return {
    platform: profile ? profile.name : platformCode || '（未指定平台）',
    payModel: profile?.payModel ?? '（未知）',
    chapterWords: profile
      ? (profile.chapterWordsMin ?? '?') + '-' + (profile.chapterWordsMax ?? '?') + ' 字'
      : '（未知）',
    updateRhythm: profile?.updateRhythm ?? '（未知）',
    redLines: profile?.redLines ?? '（平台档案未建立，按行业最严格标准执行）',
    editorTaste: profile?.editorTaste ?? '（平台档案未建立）',
    hotGenres: profile?.hotGenres ?? '（未知）',
    signingThreshold: profile?.signingThreshold ?? '（未知）',
    hooks: profile?.hooks ?? '（未知）',
    pitfalls: profile?.pitfalls ?? '（未知）',
  }
}

export async function platformAdvice(
  platformCode: string,
  idea: string,
  onDelta: (delta: string) => void
): Promise<string> {
  const profile = getPlatformByCode(platformCode)
  const vars = { ...platformVars(profile, platformCode), idea: idea || '（作者还没想好，请给出更宽的方向建议）' }
  const tpl = promptFor('platform_advice')
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    { role: 'user', content: applyTemplate(tpl.user, vars) },
  ]
  const started = Date.now()
  try {
    const result = await chatStream(messages, { role: 'platform_advice' }, onDelta)
    logGeneration(null, null, 'platform_advice', messages, result.text, result.model.modelRef, result.promptTokens, result.completionTokens, Date.now() - started, 'ok')
    return result.text
  } catch (error) {
    logGeneration(null, null, 'platform_advice', messages, '', null, 0, 0, Date.now() - started, 'error', (error as Error).message)
    throw error
  }
}

// ---------------- 开书方向推荐 ----------------

export interface BookDirection {
  genre: string
  hook: string
  audience?: string
  opening?: string
  reference?: string
  fit?: string
}

export interface DirectionRecommendation {
  directions: BookDirection[]
}

export async function recommendDirections(
  platformCode: string,
  category: string,
  preference: string,
  count: number,
  onDelta: (delta: string) => void
): Promise<DirectionRecommendation> {
  const profile = getPlatformByCode(platformCode)
  const vars = {
    ...platformVars(profile, platformCode),
    category: category || '不限',
    preference: preference || '（作者没提特别偏好，请给出覆盖面较广的方向）',
    count: String(count),
  }
  const tpl = promptFor('recommend')
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    { role: 'user', content: applyTemplate(tpl.user, vars) },
  ]
  const started = Date.now()
  try {
    const result = await chatStream(messages, { role: 'recommend' }, onDelta)
    logGeneration(null, null, 'recommend', messages, result.text, result.model.modelRef, result.promptTokens, result.completionTokens, Date.now() - started, 'ok')
    const parsed = extractJson(result.text) as DirectionRecommendation
    if (!parsed || !Array.isArray(parsed.directions)) throw new Error('模型返回的不是预期的方向 JSON')
    return parsed
  } catch (error) {
    logGeneration(null, null, 'recommend', messages, '', null, 0, 0, Date.now() - started, 'error', (error as Error).message)
    throw error
  }
}
