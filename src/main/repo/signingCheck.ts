// 签约自检：把「够不够格投给平台」拆成可查的项目，全部依据本地数据，不花 token。
// 口径来自 src/shared/writingRules.ts 的 SIGNING_THRESHOLDS（2026 年初的公开口径，政策会变）。
import { getDb, type Row } from '../db'
import { bookOverview, foreshadowLedger } from './finish'
import { SIGNING_THRESHOLDS } from '../../shared/writingRules'

export interface SigningItem {
  key: string
  label: string
  ok: boolean
  /** 现在的状态，例如「12.3 万字 / 门槛 10 万字」 */
  detail: string
  /** 不满足时给出下一步动作 */
  hint: string
}

export interface SigningCheck {
  platformLabel: string
  wordTarget: number
  passed: number
  total: number
  items: SigningItem[]
  verdict: string
}

/** 从「约 2-3 万字」里取门槛下限（2 万 → 20000）。 */
export function parseWordTarget(text: string): number {
  const m = text.match(/(\d+(?:\.\d+)?)(?:\s*[-~–]\s*(\d+(?:\.\d+)?))?\s*万/)
  if (!m) return 30000
  const lower = Number(m[1])
  return Math.round((Number.isFinite(lower) ? lower : 3) * 10000)
}

function thresholdFor(platformCode: string | null): { platform: string; wordTarget: number } {
  const hit = SIGNING_THRESHOLDS.find((t) => platformCode != null && platformCode.includes(t.platform.slice(0, 2)))
  const t = hit ?? SIGNING_THRESHOLDS[0]
  return { platform: t.platform, wordTarget: parseWordTarget(t.words) }
}

function pct(part: number, all: number): number {
  return all <= 0 ? 0 : Math.round((part / all) * 100)
}

export function signingCheck(projectId: number): SigningCheck {
  const db = getDb()
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as Row | undefined
  if (!project) throw new Error('作品不存在')

  const platformCode = project.platform_code == null ? null : String(project.platform_code)
  const t = thresholdFor(platformCode)
  const ov = bookOverview(projectId)
  const ledger = foreshadowLedger(projectId)

  // 黄金三章：前三章都写够 1500 字（开篇立不住，编辑看不到第四章）
  const firstThree = db
    .prepare('SELECT word_count FROM chapters WHERE project_id = ? ORDER BY sort_order ASC LIMIT 3')
    .all(projectId) as Row[]
  const goldenOk = firstThree.length >= 3 && firstThree.every((r) => Number(r.word_count) >= 1500)

  const openRatio = ledger.plants.length ? ledger.openCount / ledger.plants.length : 0
  const reviewedPct = pct(ov.reviewed, ov.chapters)
  const summarizedPct = pct(ov.summarized, ov.chapters)
  const finalizedPct = pct(ov.finalized, ov.chapters)

  const items: SigningItem[] = [
    {
      key: 'words',
      label: '字数到门槛',
      ok: ov.words >= t.wordTarget,
      detail: `${(ov.words / 10000).toFixed(1)} 万字 / 门槛 ${(t.wordTarget / 10000).toFixed(0)} 万字`,
      hint: `按 ${t.platform} 的口径还差 ${Math.max(0, Math.ceil((t.wordTarget - ov.words) / 10000))} 万字，先稳住日更节奏`,
    },
    {
      key: 'golden',
      label: '黄金三章立得住',
      ok: goldenOk,
      detail: goldenOk
        ? '前三章均 ≥1500 字'
        : `前三章 ${firstThree.length} 章，其中 ${firstThree.filter((r) => Number(r.word_count) >= 1500).length} 章够 1500 字`,
      hint: '编辑只看前三章：主角/处境/麻烦要在 300 字内出现，第 1 章讲清主角要什么',
    },
    {
      key: 'finalized',
      label: '章节已定稿',
      ok: finalizedPct >= 80,
      detail: `${ov.finalized} / ${ov.chapters} 章已定稿（${finalizedPct}%）`,
      hint: '没定稿的章别急着投：投稿版本要能直接粘，中间状态会被编辑看出断点',
    },
    {
      key: 'reviewed',
      label: '质量闭环跑过',
      ok: reviewedPct >= 60,
      detail: `${ov.reviewed} / ${ov.chapters} 章跑过评审（${reviewedPct}%）`,
      hint: '至少把关键章（签约章、卷末章、大高潮）跑一遍全量评审',
    },
    {
      key: 'summary',
      label: '摘要跟得上',
      ok: summarizedPct >= 90,
      detail: `${ov.summarized} / ${ov.chapters} 章有摘要（${summarizedPct}%）`,
      hint: '摘要缺失会让后文的「前情」上下文断档，长篇越写越飘',
    },
    {
      key: 'hooks',
      label: '伏笔没烂尾',
      ok: openRatio <= 0.3,
      detail: `埋设 ${ledger.plants.length} 条，仍悬着 ${ledger.openCount} 条（${Math.round(openRatio * 100)}%）`,
      hint: '悬着的伏笔超过三成就显得「埋了不收」，完结前收掉或明确留作续作',
    },
  ]

  const passed = items.filter((i) => i.ok).length
  const verdict =
    passed === items.length
      ? '六项都过了，可以准备投稿材料'
      : passed >= 4
        ? '底子有了，还差 ' + (items.length - passed) + ' 项'
        : '离可投稿还早，先按下面的提示补'

  return {
    platformLabel: t.platform,
    wordTarget: t.wordTarget,
    passed,
    total: items.length,
    items,
    verdict,
  }
}
