import { getDb, nowIso, type Row } from '../db'
import { resolveHookByText, upsertHookByText } from './hooks'
import { int, parseJson, str, toJson, trimOrNull } from './util'
import { toChapter, type ChapterView } from './outline'
import { refsForContext } from './reference'

export interface SceneView {
  name: string
  location: string
  characters: string[]
  beats: string[]
  wordTarget?: number
}

export interface ContextSelectionItem {
  kind: string
  refId: number
}

export interface PlanView {
  id: number
  chapterId: number
  /** 章节角色：breath/setup/escalate/payoff/aftermath，见 shared/chapterRole.ts */
  chapterRole: string | null
  goal: string | null
  conflict: string | null
  scenes: SceneView[]
  characters: number[]
  foreshadowPlant: string | null
  foreshadowPayoff: string | null
  targetWords: number | null
  notes: string | null
  context: ContextSelectionItem[]
  updatedAt: string
}

export interface PlanInput {
  chapterId: number
  chapterRole?: string | null
  goal?: string | null
  conflict?: string | null
  scenes?: SceneView[]
  characters?: number[]
  foreshadowPlant?: string | null
  foreshadowPayoff?: string | null
  targetWords?: number | null
  notes?: string | null
  context?: ContextSelectionItem[]
}

function toPlan(r: Row): PlanView {
  return {
    id: int(r, 'id'),
    chapterId: int(r, 'chapter_id'),
    chapterRole: str(r, 'chapter_role'),
    goal: str(r, 'goal'),
    conflict: str(r, 'conflict'),
    scenes: parseJson<SceneView[]>(r.scenes, []),
    characters: parseJson<number[]>(r.characters, []),
    foreshadowPlant: str(r, 'foreshadow_plant'),
    foreshadowPayoff: str(r, 'foreshadow_payoff'),
    targetWords: r.target_words == null ? null : int(r, 'target_words'),
    notes: str(r, 'notes'),
    context: parseJson<ContextSelectionItem[]>(r.context_json, []),
    updatedAt: str(r, 'updated_at') ?? '',
  }
}

export function getPlan(chapterId: number): PlanView | null {
  const r = getDb().prepare('SELECT * FROM chapter_plans WHERE chapter_id = ?').get(chapterId) as Row | undefined
  return r ? toPlan(r) : null
}

export function savePlan(input: PlanInput): PlanView {
  const db = getDb()
  const existing = db.prepare('SELECT id FROM chapter_plans WHERE chapter_id = ?').get(input.chapterId) as
    | Row
    | undefined
  const values = [
    trimOrNull(input.goal),
    trimOrNull(input.conflict),
    toJson(input.scenes ?? []),
    toJson(input.characters ?? []),
    trimOrNull(input.foreshadowPlant),
    trimOrNull(input.foreshadowPayoff),
    input.targetWords ?? null,
    trimOrNull(input.notes),
    toJson(input.context ?? []),
    trimOrNull(input.chapterRole),
  ]
  if (existing) {
    db.prepare(
      'UPDATE chapter_plans SET goal = ?, conflict = ?, scenes = ?, characters = ?, foreshadow_plant = ?, foreshadow_payoff = ?, target_words = ?, notes = ?, context_json = ?, chapter_role = ?, updated_at = ? WHERE chapter_id = ?'
    ).run(...(values as never[]), nowIso(), input.chapterId)
  } else {
    db.prepare(
      'INSERT INTO chapter_plans (goal, conflict, scenes, characters, foreshadow_plant, foreshadow_payoff, target_words, notes, context_json, chapter_role, updated_at, chapter_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(...(values as never[]), nowIso(), input.chapterId)
  }
  syncForeshadowToLedger(input)
  return getPlan(input.chapterId) as PlanView
}

/**
 * 章纲里手写的伏笔，同步进 story_hooks 账本。
 * 作者选的是「两条并存」：章纲那一行保留不动，账本也记一份 ——
 * 这样完结页的台账和写正文时注入的账本是同一份数据，不会各说各话。
 */
function syncForeshadowToLedger(input: PlanInput): void {
  const chapter = getDb()
    .prepare('SELECT project_id, sort_order FROM chapters WHERE id = ?')
    .get(input.chapterId) as Row | undefined
  if (!chapter) return
  const projectId = Number(chapter.project_id)
  const index = Number(chapter.sort_order) + 1
  const plant = (input.foreshadowPlant ?? '').trim()
  const payoff = (input.foreshadowPayoff ?? '').trim()
  if (plant) {
    for (const line of plant.split(String.fromCharCode(10))) {
      const t = line.replace(/^[-·•\d.、\s]+/, '').trim()
      if (t) upsertHookByText({ projectId, text: t, index, chapterId: input.chapterId })
    }
  }
  if (payoff) {
    for (const line of payoff.split(String.fromCharCode(10))) {
      const t = line.replace(/^[-·•\d.、\s]+/, '').trim()
      if (t) resolveHookByText(projectId, t, input.chapterId, index)
    }
  }
}

export function deletePlan(chapterId: number): void {
  getDb().prepare('DELETE FROM chapter_plans WHERE chapter_id = ?').run(chapterId)
}

// ---------------- 上下文装配 ----------------

export interface ContextCandidate {
  kind: 'setting' | 'character' | 'previous' | 'reference'
  refId: number
  label: string
  sublabel: string
  chars: number
  tokens: number
  recommended: boolean
  /** 设定条目的分类名，界面按它分组折叠 */
  group?: string
}

export interface ContextPreview {
  chapterId: number
  chapter: ChapterView | null
  candidates: ContextCandidate[]
  selected: ContextSelectionItem[]
  totalChars: number
  totalTokens: number
  /** 装配字数预算，超过会被截断 */
  budget: number
  /** 各环节实际使用的预算：章纲与写章不同档 */
  budgets: { plan: number; draft: number }
}

/** 粗略估算：中文按 1.5 字/token。够用，前端会标注是估算。 */
const NL = String.fromCharCode(10)

/**
 * 装配上下文的字数预算。
 *
 * 为什么要预算：作者很容易在装配面板里「全选」，一本书 60 多条设定全挂上，
 * 提示词就能撑到三万字 —— 模型被设定灌满，写出来的正文就成了设定说明书。
 * 这里硬性截断，宁可少给，也不要淹掉模型。
 */
export const CONTEXT_BUDGET = 6000

/**
 * 按环节分档的装配预算。写章最贵也最需要设定，给满；章纲只要够撑起场景，
 * 复盘和评审是「回头检查」，塞太多反而稀释注意力 —— 同一个预算全环节通用是错误的省事。
 */
export const CONTEXT_BUDGET_BY_ROLE: Record<string, number> = {
  draft: 6000,
  plan: 4000,
  outline: 4000,
  review: 3000,
  recap: 3000,
  fixer: 4000,
}

export function contextBudgetOf(role?: string | null): number {
  return (role && CONTEXT_BUDGET_BY_ROLE[role]) || CONTEXT_BUDGET
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 1.5))
}

function settingText(r: Row): string {
  return [str(r, 'name'), str(r, 'summary'), str(r, 'content')].filter(Boolean).join('\n')
}

function characterText(r: Row): string {
  return [
    str(r, 'name'),
    str(r, 'identity') ? '身份：' + String(r.identity) : '',
    str(r, 'personality') ? '性格：' + String(r.personality) : '',
    str(r, 'background') ? '背景：' + String(r.background) : '',
    str(r, 'abilities') ? '能力：' + String(r.abilities) : '',
    str(r, 'goal') ? '目标：' + String(r.goal) : '',
  ]
    .filter(Boolean)
    .join('\n')
}

/** 把本章所有可能相关的文字拼起来，用来判断某条设定跟这一章有没有关系。 */
function chapterKeywords(chapterId: number, oneLine: string, title: string): Set<string> {
  const parts: string[] = [oneLine, title]
  const plan = getPlan(chapterId)
  if (plan) {
    parts.push(plan.goal ?? '', plan.conflict ?? '', plan.foreshadowPlant ?? '', plan.foreshadowPayoff ?? '')
    for (const s of plan.scenes ?? []) {
      parts.push(s.name ?? '', s.location ?? '', ...(s.beats ?? []), ...(s.characters ?? []))
    }
    // plan.characters 存的是角色 id，转成名字才有相关性价值
    const ids = (plan.characters ?? []).filter((x) => Number.isFinite(Number(x)))
    if (ids.length) {
      const rows = getDb()
        .prepare('SELECT name FROM characters WHERE id IN (' + ids.map(() => '?').join(',') + ')')
        .all(...(ids as never[])) as Row[]
      for (const r of rows) parts.push(String(r.name))
    }
  }
  return bigramsOf(parts.join(''))
}

/** 固定的二元组拆分 —— 去掉标点和高频虚词，避免「的了个」制造假相关。 */
const STOP_BI = new Set(['的', '了', '是', '在', '和', '与', '年', '一', '个', '条', '这', '那', '里', '上', '中', '有', '他', '她', '我'])
function bigramsOf(s: string): Set<string> {
  const t = String(s).replace(/\d{4}\s*年?/g, 'YEAR').replace(/[\s·：:（）()「」『』【】《》、，。,.!?！？；;0-9\"'“”]/g, '')
  const out = new Set<string>()
  for (let i = 0; i + 1 < t.length; i += 1) {
    const g = t.slice(i, i + 2)
    if (!STOP_BI.has(g)) out.add(g)
  }
  return out
}
function jac(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0
  let inter = 0
  for (const x of a) if (b.has(x)) inter += 1
  return inter / (a.size + b.size - inter)
}

export function buildContextPreview(projectId: number, chapterId: number): ContextPreview {
  const db = getDb()
  const chapterRow = db.prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId) as Row | undefined
  const chapter = chapterRow ? toChapter(chapterRow) : null
  const candidates: ContextCandidate[] = []

  const keywords = chapter ? chapterKeywords(chapterId, chapter.oneLine ?? '', chapter.title) : new Set<string>()
  const catName = new Map(
    (db.prepare('SELECT id, name FROM setting_categories WHERE project_id = ?').all(projectId) as Row[]).map((r) => [
      int(r, 'id'),
      str(r, 'name') ?? '',
    ])
  )

  for (const r of db
    .prepare('SELECT * FROM setting_entries WHERE project_id = ? ORDER BY importance DESC, sort_order, id')
    .all(projectId) as Row[]) {
    const text = settingText(r)
    const name = str(r, 'name') ?? ''
    const summary = str(r, 'summary') ?? ''
    const importance = int(r, 'importance', 3)
    // 推荐 = 跟本章的字面相关度够高，或者本身是核心设定（重要度 5）。
    // 以前是「重要度 ≥4 就算推荐」，结果一大半都被标成推荐，等于没推荐。
    const rel = jac(bigramsOf(name + summary), keywords)
    candidates.push({
      kind: 'setting',
      refId: int(r, 'id'),
      label: name,
      sublabel: summary,
      chars: text.length,
      tokens: estimateTokens(text),
      recommended: rel >= 0.06 || importance >= 5,
      group: r.category_id == null ? '未分类' : (catName.get(int(r, 'category_id')) ?? '未分类'),
    })
  }

  for (const r of db
    .prepare('SELECT * FROM characters WHERE project_id = ? ORDER BY importance DESC, sort_order, id')
    .all(projectId) as Row[]) {
    const text = characterText(r)
    candidates.push({
      kind: 'character',
      refId: int(r, 'id'),
      label: str(r, 'name') ?? '',
      sublabel: str(r, 'identity') ?? '',
      chars: text.length,
      tokens: estimateTokens(text),
      recommended: int(r, 'importance', 3) >= 4,
    })
  }

  if (chapter) {
    const previous = (db
      .prepare('SELECT * FROM chapters WHERE project_id = ? AND sort_order < ? AND summary IS NOT NULL ORDER BY sort_order DESC LIMIT 5')
      .all(projectId, chapter.sortOrder) as Row[]).reverse()
    previous.forEach((r, index) => {
      const text = String(r.summary ?? '')
      candidates.push({
        kind: 'previous',
        refId: int(r, 'id'),
        label: str(r, 'title') ?? '',
        sublabel: '第 ' + (index + 1) + ' 章前情摘要',
        chars: text.length,
        tokens: estimateTokens(text),
        recommended: index >= previous.length - 3,
      })
    })
  }

  // 文献：按作品/章节关联，全文或摘录注入
  for (const item of refsForContext(projectId, chapterId)) {
    const text =
      item.mode === 'full'
        ? item.ref.contentMd
        : item.excerpts.map((e) => (e.label ? '【' + e.label + '】' : '') + e.content).join('\n\n')
    candidates.push({
      kind: 'reference',
      refId: item.ref.id,
      label: item.ref.title,
      sublabel: item.mode === 'full' ? '全文注入' : item.excerpts.length + ' 条摘录',
      chars: text.length,
      tokens: estimateTokens(text),
      recommended: false,
    })
  }

  const plan = getPlan(chapterId)
  const stored = plan?.context ?? []
  const selected = stored.length
    ? stored
    : candidates.filter((c) => c.recommended).map((c) => ({ kind: c.kind, refId: c.refId }))

  const key = (i: ContextSelectionItem): string => i.kind + ':' + i.refId
  const chosen = new Set(selected.map(key))
  const totalChars = candidates
    .filter((c) => chosen.has(key({ kind: c.kind, refId: c.refId })))
    .reduce((sum, c) => sum + c.chars, 0)

  return {
    chapterId,
    chapter,
    candidates,
    selected,
    totalChars,
    totalTokens: estimateTokens('x'.repeat(totalChars)),
    budget: CONTEXT_BUDGET,
    budgets: { plan: contextBudgetOf('plan'), draft: contextBudgetOf('draft') },
  }
}

/** 把勾选的内容拼成给模型的上下文块。 */
/**
 * 装配上下文的字数预算。
 *
 * 为什么要预算：作者很容易在装配面板里「全选」，一本书 60 多条设定全挂上，
 * 提示词就能撑到三万字 —— 模型被设定灌满，写出来的正文就成了设定说明书。
 * 这里硬性截断，宁可少给，也不要淹掉模型。
 */
export function renderContextText(
  projectId: number,
  selection: ContextSelectionItem[],
  chapterId?: number | null,
  budget: number = CONTEXT_BUDGET
): string {
  const db = getDb()
  const parts: string[] = []
  let used = 0
  let dropped = 0
  for (const item of selection) {
    if (item.kind === 'setting') {
      const r = db.prepare('SELECT * FROM setting_entries WHERE id = ?').get(item.refId) as Row | undefined
      if (r) {
        const t = '【设定·' + String(r.name) + '】' + NL + settingText(r)
        if (used + t.length > budget) {
          dropped += 1
          continue
        }
        used += t.length
        parts.push(t)
      }
    } else if (item.kind === 'character') {
      const r = db.prepare('SELECT * FROM characters WHERE id = ?').get(item.refId) as Row | undefined
      if (r) {
        const t = '【角色·' + String(r.name) + '】' + NL + characterText(r)
        if (used + t.length > budget) {
          dropped += 1
          continue
        }
        used += t.length
        parts.push(t)
      }
    } else if (item.kind === 'previous') {
      const r = db.prepare('SELECT * FROM chapters WHERE id = ?').get(item.refId) as Row | undefined
      if (r) {
        const t = '【前情·' + String(r.title) + '】' + NL + String(r.summary ?? '')
        if (used + t.length > budget) {
          dropped += 1
          continue
        }
        used += t.length
        parts.push(t)
      }
    } else if (item.kind === 'reference') {
      const r = db.prepare('SELECT * FROM ref_docs WHERE id = ?').get(item.refId) as Row | undefined
      if (r) {
        // 必须把章节传进去，否则「只在某一章用」的关联查不到，摘录模式还会退化成全文
        const linked = refsForContext(projectId, chapterId ?? null).find((x) => x.ref.id === item.refId)
        const text =
          linked && linked.mode !== 'full'
            ? linked.excerpts.map((e) => (e.label ? '【' + e.label + '】' : '') + e.content).join(NL + NL)
            : String(r.content_md ?? '')
        const t = '【参考·' + String(r.title) + '】' + NL + text
        if (used + t.length > budget) {
          dropped += 1
          continue
        }
        used += t.length
        parts.push(t)
      }
    }
  }
  const body = parts.join('\n\n')
  if (dropped > 0) {
    return body + '\n\n（另有 ' + dropped + ' 条装配内容因超出 ' + budget + ' 字预算没有注入 —— 想让它进来，就取消勾选一些不相关的，或去少勾几条。）'
  }
  return body
}

export function listProjectCharacterNames(projectId: number): string[] {
  return (getDb().prepare('SELECT name FROM characters WHERE project_id = ? ORDER BY sort_order, id').all(projectId) as Row[]).map(
    (r) => String(r.name)
  )
}
