// 完结阶段：伏笔台账与全书概览。
import { getDb, type Row } from '../db'
import { int, str } from './util'
import { listOutline } from './outline'
import { getPlan } from './plan'
import { listHooks } from './hooks'

export interface ForeshadowItem {
  chapterId: number | null
  chapterIndex: number
  chapterTitle: string
  text: string
  /** ledger = story_hooks 账本；plan = 章纲里手写的（保留，不删） */
  source: 'ledger' | 'plan'
  status?: string
}

export interface OpenHookItem {
  text: string
  openedIndex: number | null
  advanceCount: number
  importance: number
  /** 太久没推进，建议回收 */
  overdue: boolean
}

export interface ForeshadowLedger {
  plants: ForeshadowItem[]
  payoffs: ForeshadowItem[]
  /** 账本里还没回收的 —— 这才是「到底欠了多少伏笔」的真实答案 */
  open: OpenHookItem[]
  openCount: number
}

/**
 * 伏笔台账。两个来源合并：
 *   1. story_hooks 账本（权威）—— 复盘写入、章纲手写同步进来的都在这里
 *   2. chapter_plans 里手写的那两行（保留展示，方便对照）
 * 之前只读第 2 个来源，导致完结页说的和写正文时注入的账本不是同一份数据。
 */
export function foreshadowLedger(projectId: number): ForeshadowLedger {
  const outline = listOutline(projectId)
  const chapters = outline.volumes.flatMap((v) => v.chapters).concat(outline.loose)
  const indexOf = new Map<number, number>()
  const titleOf = new Map<number, string>()
  chapters.forEach((c, i) => {
    indexOf.set(c.id, i + 1)
    titleOf.set(c.id, c.title)
  })

  const plants: ForeshadowItem[] = []
  const payoffs: ForeshadowItem[] = []

  // 来源一：账本
  for (const hook of listHooks(projectId)) {
    const openedIndex = hook.openedIndex ?? (hook.openedChapterId != null ? (indexOf.get(hook.openedChapterId) ?? null) : null)
    if (openedIndex != null) {
      plants.push({
        chapterId: hook.openedChapterId,
        chapterIndex: openedIndex,
        chapterTitle: hook.openedChapterId != null ? (titleOf.get(hook.openedChapterId) ?? '') : '',
        text: hook.text,
        source: 'ledger',
        status: hook.status,
      })
    }
    if (hook.resolvedChapterId != null) {
      payoffs.push({
        chapterId: hook.resolvedChapterId,
        chapterIndex: indexOf.get(hook.resolvedChapterId) ?? 0,
        chapterTitle: titleOf.get(hook.resolvedChapterId) ?? '',
        text: hook.text,
        source: 'ledger',
      })
    }
  }

  // 来源二：章纲里手写的（两条并存，这里只用于展示对照）
  chapters.forEach((c, i) => {
    const plan = getPlan(c.id)
    if (!plan) return
    const base = { chapterId: c.id, chapterIndex: i + 1, chapterTitle: c.title, source: 'plan' as const }
    const plant = (plan.foreshadowPlant ?? '').trim()
    const payoff = (plan.foreshadowPayoff ?? '').trim()
    if (plant) plants.push({ ...base, text: plant })
    if (payoff) payoffs.push({ ...base, text: payoff })
  })

  plants.sort((a, b) => a.chapterIndex - b.chapterIndex)
  payoffs.sort((a, b) => a.chapterIndex - b.chapterIndex)

  const currentIndex = chapters.length
  const openHooks = listHooks(projectId)
    .filter((x) => x.status !== 'resolved')
    .map((x) => ({
      text: x.text,
      openedIndex: x.openedIndex,
      advanceCount: x.advanceCount,
      importance: x.importance,
      overdue: x.lastTouchedIndex != null && currentIndex - x.lastTouchedIndex > 15,
    }))

  return { plants, payoffs, open: openHooks, openCount: openHooks.length }
}
export interface BookOverview {
  volumes: number
  chapters: number
  finalized: number
  words: number
  summarized: number
  reviewed: number
  planCount: number
}

export function bookOverview(projectId: number): BookOverview {
  const db = getDb()
  const row = db
    .prepare(
      'SELECT COUNT(*) AS chapters, COALESCE(SUM(word_count), 0) AS words, ' +
        "SUM(CASE WHEN status = 'final' THEN 1 ELSE 0 END) AS finalized, " +
        'SUM(CASE WHEN summary IS NOT NULL AND summary != \'\' THEN 1 ELSE 0 END) AS summarized ' +
        'FROM chapters WHERE project_id = ?'
    )
    .get(projectId) as Row
  const volumes = Number(
    (db.prepare('SELECT COUNT(*) AS c FROM volumes WHERE project_id = ?').get(projectId) as Row).c
  )
  const plans = Number(
    (
      db
        .prepare(
          'SELECT COUNT(*) AS c FROM chapter_plans p JOIN chapters c ON c.id = p.chapter_id WHERE c.project_id = ?'
        )
        .get(projectId) as Row
    ).c
  )
  const reviewed = Number(
    (
      db
        .prepare(
          'SELECT COUNT(DISTINCT s.chapter_id) AS c FROM review_sessions s JOIN chapters c ON c.id = s.chapter_id WHERE c.project_id = ?'
        )
        .get(projectId) as Row
    ).c
  )
  return {
    volumes,
    chapters: int(row, 'chapters'),
    finalized: int(row, 'finalized'),
    words: int(row, 'words'),
    summarized: int(row, 'summarized'),
    reviewed,
    planCount: plans,
  }
}

export interface FinishCheckInput {
  projectId: number
  overview: BookOverview
  ledger: ForeshadowLedger
}

/** 组装体检提示词需要的上下文。 */
export function buildFinishContext(projectId: number): string {
  const db = getDb()
  const NL = String.fromCharCode(10)
  const lines: string[] = []

  const chapters = db
    .prepare('SELECT title, summary FROM chapters WHERE project_id = ? ORDER BY sort_order')
    .all(projectId) as Row[]
  lines.push('【章节摘要】')
  chapters.forEach((c, i) => {
    lines.push(i + 1 + '. ' + String(c.title) + (c.summary ? '：' + String(c.summary) : '（无摘要）'))
  })

  const settings = db
    .prepare('SELECT name, summary FROM setting_entries WHERE project_id = ? ORDER BY importance DESC LIMIT 30')
    .all(projectId) as Row[]
  lines.push('', '【设定条目】')
  for (const s of settings) lines.push('- ' + String(s.name) + (s.summary ? '：' + String(s.summary) : ''))

  const chars = db
    .prepare('SELECT name, identity, status, goal FROM characters WHERE project_id = ? ORDER BY importance DESC LIMIT 30')
    .all(projectId) as Row[]
  lines.push('', '【角色】')
  for (const c of chars) {
    lines.push(
      '- ' + String(c.name) + (c.identity ? '（' + String(c.identity) + '）' : '') +
        (c.status ? ' 状态：' + String(c.status) : '') +
        (c.goal ? ' 目标：' + String(c.goal) : '')
    )
  }
  return lines.join(NL)
}

export function projectMeta(projectId: number): { title: string; genre: string; platform: string } {
  const r = getDb().prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as Row | undefined
  return {
    title: str(r ?? {}, 'title') ?? '',
    genre: [str(r ?? {}, 'category'), str(r ?? {}, 'genre')].filter(Boolean).join(' · '),
    platform: str(r ?? {}, 'platform_code') ?? '',
  }
}
