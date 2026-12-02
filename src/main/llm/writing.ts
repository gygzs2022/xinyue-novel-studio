// 写作流水线的几个执行环节：分季、复盘、去 AI 味、按评审重修、指令式优化、字数预估。
//
// 设计依据（调研结论）：AI 写长篇最大的坑是「写得多错得多」——
// 同一个执行者自己写自己审是无效的，所以这里的每个环节都是**独立的一次模型请求**，
// 各自只拿到自己需要的信息，职责不重叠。
import { getDb, nowIso, type Row } from '../db'
import { applyTemplate, chat, chatStream, type ChatMessage } from './client'
import { promptFor } from './optimize'
import { extractJson } from './actions'
import { briefText, growthBrief, platformBrief } from './context'
import { notesPrompt } from '../repo/notes'
import { getChapterDetail } from '../repo/chapter'
import { getPlan } from '../repo/plan'
import { listOutline } from '../repo/outline'
import { latestSession } from '../repo/review'
import { hooksBrief, overdueHooks, resolveHook, touchHook, upsertHookByText } from '../repo/hooks'
import { saveRecap, type RecapPayload, type RecapView } from '../repo/recap'
import { saveState } from '../repo/characterState'
import { listCharacters } from '../repo/characters'
import { replaceSeasons, type SeasonView } from '../repo/season'
import { rulesText } from '../../shared/writingRules'
import { chapterRoleLabel } from '../../shared/chapterRole'

const NL = String.fromCharCode(10)

function log(projectId: number | null, chapterId: number | null, role: string, messages: ChatMessage[], output: string, modelRef: number | null, p: number, c: number, ms: number, status: string, error?: string): void {
  getDb()
    .prepare(
      'INSERT INTO generation_logs (project_id, chapter_id, role, model_ref, system_prompt, user_prompt, context_snapshot, output, prompt_tokens, completion_tokens, duration_ms, status, error, created_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(projectId, chapterId, role, modelRef, messages[0]?.content ?? '', messages[1]?.content ?? '', output, p, c, ms, status, error ?? null, nowIso())
}

async function runStream(projectId: number | null, chapterId: number | null, role: string, vars: Record<string, string>, onDelta: (d: string) => void): Promise<string> {
  const tpl = promptFor(role)
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    { role: 'user', content: applyTemplate(tpl.user, vars) },
  ]
  const started = Date.now()
  try {
    const r = await chatStream(messages, { role }, onDelta)
    log(projectId, chapterId, role, messages, r.text, r.model.modelRef, r.promptTokens, r.completionTokens, Date.now() - started, 'ok')
    return r.text
  } catch (error) {
    log(projectId, chapterId, role, messages, '', null, 0, 0, Date.now() - started, 'error', (error as Error).message)
    throw error
  }
}

function planText(chapterId: number): string {
  const plan = getPlan(chapterId)
  if (!plan) return '（本章还没有章纲）'
  const lines: string[] = []
  if (plan.chapterRole) lines.push('本章节奏角色：' + chapterRoleLabel(plan.chapterRole))
  if (plan.goal) lines.push('本章目标：' + plan.goal)
  if (plan.conflict) lines.push('核心冲突：' + plan.conflict)
  if (plan.foreshadowPlant) lines.push('埋设伏笔：' + plan.foreshadowPlant)
  if (plan.foreshadowPayoff) lines.push('回收伏笔：' + plan.foreshadowPayoff)
  plan.scenes.forEach((s, i) => {
    lines.push('场景' + (i + 1) + '：' + s.name + '（约 ' + (s.wordTarget ?? '?') + ' 字）')
    for (const b of s.beats ?? []) lines.push('  · ' + b)
  })
  return lines.join(NL)
}

function chapterIndex(projectId: number, chapterId: number): number {
  const outline = listOutline(projectId)
  const all = outline.volumes.flatMap((v) => v.chapters).concat(outline.loose)
  const i = all.findIndex((c) => c.id === chapterId)
  return i < 0 ? 0 : i + 1
}

function previousSummaries(projectId: number, chapterId: number, limit = 8): string {
  const outline = listOutline(projectId)
  const all = outline.volumes.flatMap((v) => v.chapters).concat(outline.loose)
  const idx = all.findIndex((c) => c.id === chapterId)
  if (idx <= 0) return '（这是第一章）'
  return all
    .slice(Math.max(0, idx - limit), idx)
    .map((c, i) => {
      const d = getChapterDetail(c.id)
      const s = d?.summary ?? ''
      return Math.max(0, idx - limit) + i + 1 + '. ' + c.title + (s ? '：' + s : '（无摘要）')
    })
    .join(NL)
}

// ---------------- 分季 ----------------

export interface GeneratedSeason {
  title?: string
  summary?: string
  mainline?: string
  startChapter?: number
  endChapter?: number
}

export async function generateSeasons(
  projectId: number,
  volumeId: number,
  seasonCount: number,
  onDelta: (d: string) => void
): Promise<{ seasons: SeasonView[]; raw: string }> {
  const outline = listOutline(projectId)
  const volume = outline.volumes.find((v) => v.id === volumeId)
  if (!volume) throw new Error('这一卷不存在')
  const chapters = volume.chapters
  if (!chapters.length) throw new Error('这一卷还没有章节，先去大纲页把章节建出来')

  const text = await runStream(
    projectId,
    null,
    'season_plan',
    {
      brief: briefText(projectId),
      volumeTitle: volume.title,
      volumeSummary: volume.summary ?? '（没写梗概）',
      chapterCount: String(chapters.length),
      chapters: chapters.map((c, i) => i + 1 + '. ' + c.title + (c.oneLine ? '：' + c.oneLine : '')).join(NL),
      seasonCount: String(seasonCount),
      platform: platformBrief(projectId),
      growth: growthBrief(projectId),
    },
    onDelta
  )
  const parsed = extractJson(text) as { seasons?: GeneratedSeason[] } | null
  if (!parsed || !Array.isArray(parsed.seasons) || !parsed.seasons.length) {
    throw new Error('模型返回的不是预期的分季 JSON')
  }
  const cleaned = parsed.seasons
    .filter((s) => s.title)
    .map((s) => ({
      title: String(s.title),
      summary: s.summary,
      mainline: s.mainline,
      startChapter: s.startChapter,
      endChapter: s.endChapter,
    }))
  const made = replaceSeasons(projectId, volumeId, cleaned)
  return { seasons: made, raw: text }
}

// ---------------- 复盘 ----------------

/**
 * 句子级改动率：把两段文本按句末标点切开，统计有多少句真的变了。
 * 用来识别「润色了个寂寞」—— 返回相似度很高说明模型只是删了几个字。
 */
export function changeRate(before: string, after: string): number {
  const split = (t: string): string[] =>
    t
      .split(/[。！？；\n]+/)
      .map((s) => s.replace(/[\s\u3000，、："'「」『』（）]/g, ""))
      .filter((s) => s.length > 1)
  const a = split(before)
  const b = split(after)
  if (!a.length) return 1
  const pool = new Map<string, number>()
  for (const s of b) pool.set(s, (pool.get(s) ?? 0) + 1)
  let same = 0
  for (const s of a) {
    const n = pool.get(s) ?? 0
    if (n > 0) {
      same += 1
      pool.set(s, n - 1)
    }
  }
  return Math.round((1 - same / a.length) * 1000) / 1000
}

export interface RecapResult {
  recap: RecapView
  payload: RecapPayload
}

export async function recapChapter(projectId: number, chapterId: number, onDelta: (d: string) => void): Promise<RecapResult> {
  const detail = getChapterDetail(chapterId)
  if (!detail) throw new Error('章节不存在')
  const text = detail.content ?? ''
  if (text.replace(/\s/g, '').length < 200) throw new Error('这一章还太短（不足 200 字），先写完再复盘')

  const index = chapterIndex(projectId, chapterId)
  const raw = await runStream(
    projectId,
    chapterId,
    'recap',
    {
      rules: rulesText('recap'),
      brief: briefText(projectId),
      plan: planText(chapterId),
      text,
      previous: previousSummaries(projectId, chapterId),
      hooks: hooksBrief(projectId, index),
      growth: growthBrief(projectId),
    },
    onDelta
  )
  const payload = (extractJson(raw) as RecapPayload | null) ?? {}
  const readerScore = Number(payload.reader?.score ?? 0)
  const paceScore = Number(payload.pace?.score ?? 0)
  const overall = readerScore || paceScore ? Math.round((readerScore + paceScore) / 2) : null
  const recap = saveRecap(projectId, chapterId, payload, overall)

  // 复盘提到的新伏笔进账本；提到的旧伏笔推进一次
  const known = new Set(
    (getDb().prepare('SELECT text FROM story_hooks WHERE project_id = ?').all(projectId) as Row[]).map((r) => String(r.text))
  )
  for (const item of payload.foreshadow?.opened ?? []) {
    const t = String(item ?? '').trim()
    if (t && !known.has(t)) upsertHookByText({ projectId, text: t, index, chapterId })
  }
  for (const item of payload.foreshadow?.advanced ?? []) {
    const t = String(item?.text ?? '').trim()
    if (!t) continue
    const hit = (getDb().prepare('SELECT id FROM story_hooks WHERE project_id = ? AND status != \'resolved\'').all(projectId) as Row[]).find((r) => false)
    void hit
    // 用 4 字以上的公共片段做匹配 —— 复盘的说法与原账本措辞不会完全一致
    const all = getDb().prepare("SELECT id, text FROM story_hooks WHERE project_id = ? AND status != 'resolved'").all(projectId) as Row[]
    const match = all.find((r) => {
      const a = String(r.text)
      for (let i = 0; i + 4 <= t.length; i += 1) if (a.includes(t.slice(i, i + 4))) return true
      return false
    })
    if (match) touchHook(Number(match.id), index)
  }
  // 复盘里带出的角色「已知/未知」写进状态表 —— 下一次写正文会注入，防止角色提前知道答案
  const charIdByName = new Map(listCharacters(projectId).map((c) => [c.name, c.id]))
  for (const k of payload.characterKnowledge ?? []) {
    const characterId = charIdByName.get(String(k.name ?? '').trim())
    if (characterId == null) continue
    saveState({
      projectId,
      characterId,
      chapterId,
      chapterIndex: index,
      location: k.location ?? null,
      status: k.status ?? null,
      knows: Array.isArray(k.knows) ? k.knows : [],
      doesNotKnow: Array.isArray(k.doesNotKnow) ? k.doesNotKnow : [],
    })
  }

  return { recap, payload }
}

// ---------------- 去 AI 味润色 ----------------

export interface PolishResult {
  text: string
  /** 句子级改动率 0-1。太低说明模型只是删了几个字，等于白跑 */
  changeRate: number
}

export async function polishChapter(chapterId: number, onDelta: (d: string) => void): Promise<PolishResult> {
  const detail = getChapterDetail(chapterId)
  if (!detail || !(detail.content ?? '').trim()) throw new Error('这一章还没有正文')
  const source = detail.content ?? ''
  const before = charCount(source)
  const text = await runStream(
    detail.projectId,
    chapterId,
    'polish',
    { rules: rulesText('polish'), text: source, platform: platformBrief(detail.projectId), growth: growthBrief(detail.projectId) },
    onDelta
  )
  assertSameLength(text, before, '润色')
  return { text, changeRate: changeRate(source, text) }
}

/** 非空白字符数。 */
function charCount(text: string): number {
  return text.replace(/\s/g, '').length
}

/**
 * 长度护栏。
 * 这一步存在的理由：模型偶尔会把「润色」或「重修」做成一篇文章的缩略版，
 * 如果直接写库，作者辛苦写的正文就被一份短稿覆盖掉了。宁可报错让它重试。
 */
function assertSameLength(next: string, before: number, label: string): void {
  const after = charCount(next)
  if (before <= 0) return
  if (after < Math.max(200, before * 0.5)) {
    throw new Error(
      label + '返回的内容比原文短太多（原文 ' + before + ' 字，返回 ' + after + ' 字），八成是模型截断了。' +
        '已放弃写入，原文没有被动过 —— 请重试，或在指令里把范围说得更具体一些。'
    )
  }
  if (after > before * 2.5) {
    throw new Error(
      label + '返回的内容比原文长太多（原文 ' + before + ' 字，返回 ' + after + ' 字），可能跑题了。' +
        '已放弃写入，原文没有被动过。'
    )
  }
}

// ---------------- 按评审意见重修 ----------------

export function collectIssues(chapterId: number, recap: RecapView | null): string {
  const lines: string[] = []
  const session = latestSession(chapterId)
  if (session) {
    for (const r of session.results) {
      for (const issue of r.issues) {
        lines.push('[' + issue.severity + '] ' + r.role.replace('review_', '') + '：' + issue.problem + (issue.suggestion ? ' → 建议：' + issue.suggestion : ''))
      }
    }
  }
  if (recap) {
    for (const it of recap.payload.logicIssues ?? []) {
      lines.push('[' + (it.severity ?? 'mid') + '] 复盘-逻辑：' + (it.problem ?? '') + (it.fix ? ' → 建议：' + it.fix : ''))
    }
    for (const d of recap.payload.reader?.drops ?? []) lines.push('[mid] 复盘-读者可能弃书：' + d)
    if (recap.payload.pace?.comment) lines.push('[mid] 复盘-节奏：' + recap.payload.pace.comment)
  }
  return lines.join(NL)
}

export async function fixChapterByReview(
  chapterId: number,
  extraInstruction: string,
  onDelta: (d: string) => void
): Promise<{ text: string; issueCount: number }> {
  const detail = getChapterDetail(chapterId)
  if (!detail || !(detail.content ?? '').trim()) throw new Error('这一章还没有正文')
  const recap = getDb().prepare('SELECT * FROM chapter_recaps WHERE chapter_id = ? ORDER BY id DESC LIMIT 1').get(chapterId) as Row | undefined
  const recapView = recap
    ? {
        id: Number(recap.id),
        projectId: Number(recap.project_id),
        chapterId: Number(recap.chapter_id),
        payload: JSON.parse(String(recap.payload)) as RecapPayload,
        overallScore: recap.overall_score == null ? null : Number(recap.overall_score),
        createdAt: String(recap.created_at),
      }
    : null
  let issues = collectIssues(chapterId, recapView)
  if (extraInstruction.trim()) issues += NL + NL + '【作者补充要求】' + NL + extraInstruction.trim()
  // 作者圈的批注也走同一条道：它们比评审意见更具体（指着某一句说怎么改），
  // 所以放在最后，让模型带着评审意见读完之后落到具体句子上。
  const notes = notesPrompt(chapterId)
  if (notes) issues += NL + NL + '【作者批注 —— 逐条落到我指的是那一句上，别整段重写】' + NL + notes
  if (!issues.trim()) throw new Error('还没有评审意见、复盘结果或批注，先跑一次评审团或复盘，或者在右栏写一条批注')
  const issueCount = issues.split(NL).filter((l) => l.trim()).length
  const before = charCount(detail.content ?? '')
  const text = await runStream(
    detail.projectId,
    chapterId,
    'fixer',
    {
      rules: rulesText('fixer'),
      plan: planText(chapterId),
      text: detail.content ?? '',
      issues,
      growth: growthBrief(detail.projectId),
      platform: platformBrief(detail.projectId),
    },
    onDelta
  )
  assertSameLength(text, before, '重修')
  return { text, issueCount }
}

// ---------------- 两段式去 AI 味（脱壳 → 重写） ----------------

export interface HumanizeInput {
  projectId: number
  chapterId: number
  text: string
}

export interface HumanizeResult {
  text: string
  /** 脱壳出的场景数；0 表示脱壳失败、退化成单段重写 */
  sceneCount: number
  fellBack: boolean
}

/**
 * 两段式去 AI 味：先把正文剥成剧情骨架（只留事件与事实），再按骨架重写。
 *
 * 为什么要两段：一段式润色时模型眼前就是原句，它只会做同义替换（读者一眼看出是机器改的）。
 * 脱壳之后模型手里没有原句可抄，只能按事件重新组织叙述 —— 这是「去 AI 味」真正起作用的机制。
 * 代价：两次调用（脱壳不发流、重写发流），所以做成显式按钮，不挂在自动流程里。
 */
export async function humanizeChapter(input: HumanizeInput, onDelta: (d: string) => void): Promise<HumanizeResult> {
  const text = input.text.trim()
  if (charCount(text) < 200) throw new Error('这一章还太短，先写点内容再来脱壳重写')
  const platform = platformBrief(input.projectId)
  const rules = rulesText('humanize')
  let skeleton = ''
  try {
    skeleton = await runStream(input.projectId, input.chapterId, 'humanize_extract', { text }, () => {})
  } catch {
    // 脱壳失败不该让作者白等：退回单段重写，至少还能去一层 AI 腔
    skeleton = ''
  }
  const parsed = skeleton ? (extractJson(skeleton) as { scenes?: unknown[] } | null) : null
  const scenes = parsed && Array.isArray(parsed.scenes) ? parsed.scenes : []
  if (!scenes.length) {
    const out = await runStream(
      input.projectId,
      input.chapterId,
      'humanize',
      { rules, platform, text, skeleton: '（脱壳失败：直接按正文重写，只改表达、不改情节与事实）' },
      onDelta
    )
    return { text: out, sceneCount: 0, fellBack: true }
  }
  const out = await runStream(
    input.projectId,
    input.chapterId,
    'humanize',
    { rules, platform, text, skeleton: JSON.stringify(parsed) },
    onDelta
  )
  return { text: out, sceneCount: scenes.length, fellBack: false }
}

// ---------------- 指令式优化 ----------------

export interface TargetedInput {
  projectId: number
  targetLabel: string
  current: string
  instruction: string
  deepThink: boolean
}

export async function optimizeTargeted(input: TargetedInput, onDelta: (d: string) => void): Promise<string> {
  if (!input.instruction.trim()) throw new Error('请先写下你想改什么')
  return runStream(
    input.projectId,
    null,
    'targeted_optimize',
    {
      brief: briefText(input.projectId),
      targetLabel: input.targetLabel,
      instruction: input.instruction.trim(),
      deepThink: input.deepThink
        ? '在改写前先在心里过一遍：这样改会不会破坏前后逻辑、会不会与其他设定冲突。想清楚再写。'
        : '',
      current: input.current,
    },
    onDelta
  )
}

// ---------------- 字数预估 ----------------

export interface WordEstimate {
  estimated: number
  reason: string
}

/** 按章纲预估这一章最终会写多少字。纯本地计算 —— 不再为了一个数字多发一次模型请求。 */
export async function estimateChapterWords(projectId: number, chapterId: number): Promise<WordEstimate> {
  const plan = getPlan(chapterId)
  const scenes = plan?.scenes ?? []
  const sum = scenes.reduce((s, sc) => s + (sc.wordTarget ?? 0), 0)
  const detail = getChapterDetail(chapterId)
  const current = (detail?.content ?? '').replace(/\s/g, '').length
  if (!plan || !scenes.length) {
    return { estimated: Math.max(current, 2000), reason: '还没有章纲，按平台常规单章字数估的' }
  }
  const fromPlan = sum > 0 ? sum : (plan.targetWords ?? 0)
  if (fromPlan > 0) {
    return { estimated: fromPlan, reason: '按章纲各场景的目标字数相加（本地估算，不发请求）' }
  }
  return { estimated: Math.max(current, 2000), reason: '章纲里没写场景字数，按平台常规单章字数估的' }
}
