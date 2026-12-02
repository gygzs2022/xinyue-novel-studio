// 流程门控。只拦「没有依据就硬生成」的情况；质量问题（上一章没评审）只提示，不拦人。
//
// 门控链条：
//   有梗概或已分季 → 才能生成约束清单
//   约束清单已确认 → 才能生成章纲
//   有章纲 → 才能生成正文（上一章没评审只提示，可以先把这一章写完再批量补评审）
//   正文够长 → 才能定稿
import { getDb, type Row } from '../db'
import { getConstraint } from './constraints'

export interface GateState {
  ok: boolean
  /** 不满足时给作者看的原因，要具体到「去哪个页面做什么」 */
  reason?: string
  /** 允许继续、但建议先处理的事。不拦人，作者可以选择先接着写。 */
  hint?: string
}

export interface ChapterGates {
  constraints: GateState
  plan: GateState
  draft: GateState
  finalize: GateState
  /** 上一章的状态，界面上要提示 */
  previous: {
    id: number
    title: string
    reviewed: boolean
    finalized: boolean
    hasSummary: boolean
    /** 上一章是否已经有正文。只有大纲的章不该催「去评审」，那章根本还没写。 */
    hasText: boolean
  } | null
}

/** 正文里带了 HTML 时只留文字，用来判断「这一章到底写没写」。 */
function stripTags(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
}
function chapterRow(chapterId: number): Row | undefined {
  return getDb().prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId) as Row | undefined
}

/** 这一章之前的那一章（同一作品里 sort_order 最大的小于本章的）。 */
function previousChapter(projectId: number, sortOrder: number): Row | undefined {
  return getDb()
    .prepare('SELECT * FROM chapters WHERE project_id = ? AND sort_order < ? ORDER BY sort_order DESC LIMIT 1')
    .get(projectId, sortOrder) as Row | undefined
}

export function hasReview(chapterId: number): boolean {
  const r = getDb()
    .prepare("SELECT COUNT(*) AS c FROM review_sessions WHERE chapter_id = ? AND status IN ('done','error')")
    .get(chapterId) as Row | undefined
  return Number(r?.c ?? 0) > 0
}

export function chapterGates(projectId: number, chapterId: number): ChapterGates {
  const chapter = chapterRow(chapterId)
  if (!chapter) {
    const no: GateState = { ok: false, reason: '章节不存在' }
    return { constraints: no, plan: no, draft: no, finalize: no, previous: null }
  }
  const sortOrder = Number(chapter.sort_order)
  const oneLine = String(chapter.one_line ?? '').trim()
  const hasSeason = chapter.season_id != null
  const constraint = getConstraint(chapterId)
  const content = String(chapter.content ?? '').replace(/s/g, '').length

  // 约束清单：至少要有个梗概或已分季，否则 AI 无据可依
  const constraintsGate: GateState =
    oneLine || hasSeason
      ? { ok: true }
      : { ok: false, reason: '这一章还没有梗概，也还没分季。先去「大纲」页给它写一句话梗概，AI 才有依据。' }

  // 章纲：必须先用已确认的约束清单
  const planGate: GateState = !constraint
    ? { ok: false, reason: '还没有生成这一章的约束清单。先在下面点「✦ 生成约束清单」，确认之后才能生成章纲。' }
    : !constraint.confirmed
      ? { ok: false, reason: '约束清单还没确认。看过没问题就点「确认这份清单」，确认后才能生成章纲。' }
      : { ok: true }

  // 正文：要有章纲；上一章没评审只提示，不拦人（作者可以先连写，之后再批量补评审）
  const planRow = getDb().prepare('SELECT id FROM chapter_plans WHERE chapter_id = ?').get(chapterId) as Row | undefined
  const prev = previousChapter(projectId, sortOrder)
  const prevText = prev ? stripTags(String(prev.content ?? '')).trim() : ''
  const prevHasText = prevText.length > 0
  const prevReviewed = prev ? hasReview(Number(prev.id)) : true
  let draftGate: GateState = { ok: true }
  if (!planRow) {
    draftGate = { ok: false, reason: '这一章还没有章纲。去「规划」页先生成章纲，再回来写正文。' }
  } else if (!prev) {
    // 全书第一章：前面没有任何章，不需要提醒任何「上一章」
    draftGate = { ok: true }
  } else if (!prevHasText) {
    draftGate = {
      ok: true,
      hint:
        '上一章《' + String(prev.title) + '》还只有大纲、没有正文，所以它的评审和摘要都还不存在。' +
        '接着写这一章时，开头的衔接只能靠章纲，写之前先扫一眼上一章的梗概。',
    }
  } else if (!prevReviewed) {
    draftGate = {
      ok: true,
      hint:
        '上一章《' + String(prev.title) + '》还没有评审。可以先连着写，之后在「评审团」里批量补评审；' +
        '也可以现在就去把上一章的评审跑一遍。',
    }
  }

  const finalizeGate: GateState =
    content >= 200 ? { ok: true } : { ok: false, reason: '正文还不到 200 字，先写完再定稿。' }

  return {
    constraints: constraintsGate,
    plan: planGate,
    draft: draftGate,
    finalize: finalizeGate,
    previous: prev
      ? {
          id: Number(prev.id),
          title: String(prev.title),
          reviewed: prevReviewed,
          finalized: String(prev.status ?? '') === 'final',
          hasSummary: Boolean(String(prev.summary ?? '').trim()),
          hasText: prevHasText,
        }
      : null,
  }
}
