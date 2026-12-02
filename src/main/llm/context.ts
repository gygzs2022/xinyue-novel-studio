// 共用的上下文摘要。
//
// 放在独立模块里是为了断掉循环依赖：actions / generate / draft 都要用这几个摘要，
// 如果互相 import 会绕成一圈。
import { getDb, type Row } from '../db'
import { workTypeDef } from '../../shared/workTypes'
import { listCategories, listEntries } from '../repo/setting'
import { listCharacters } from '../repo/characters'
import { listGrowthSystems } from '../repo/growth'
import { getPlatformByCode } from '../repo/platform'

const NL = String.fromCharCode(10)

/** 库里存的是 JSON 数组文本，直接拼进提示词会变成 ["都市高武","x"]，模型会照抄这个格式 */
function readTagArray(raw: unknown): string[] {
  if (raw == null) return []
  try {
    const v = JSON.parse(String(raw))
    return Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : []
  } catch {
    return []
  }
}

export function platformName(code: string | null): string {
  if (!code) return '未指定'
  const r = getDb().prepare('SELECT name FROM platform_profiles WHERE code = ?').get(code) as Row | undefined
  return r ? String(r.name) : code
}

/** 作品档案摘要 —— 所有生成环节都靠它保持口径一致。 */
export function briefText(projectId: number): string {
  const p = getDb().prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as Row | undefined
  if (!p) throw new Error('作品不存在')
  const wt = workTypeDef(String(p.work_type ?? 'long'))
  const parts: string[] = [
    '书名：' + String(p.title),
    '形态：' + wt.label + '（单' + wt.unitLabel + ' ' + wt.unitWordsMin + '-' + wt.unitWordsMax + ' 字，目标约 ' + (p.target_words ?? wt.defaultTargetWords) + ' 字）',
    '发布平台：' + platformName(p.platform_code == null ? null : String(p.platform_code)),
    '读者向：' + String(p.category ?? '未定') + ' · 题材：' + String(p.genre ?? '未定'),
  ]
  const readTags = readTagArray(p.tags)
  const contentTags = readTagArray(p.tags_content)
  if (readTags.length) parts.push('阅读标签：' + readTags.join('、'))
  if (contentTags.length) parts.push('内容标签：' + contentTags.join('、'))
  if (p.synopsis) parts.push('一句话卖点：' + String(p.synopsis))
  if (p.intro) parts.push('故事介绍：' + String(p.intro))
  if (p.style_guide) parts.push('文风要求：' + String(p.style_guide))
  return parts.join(NL)
}

/**
 * 世界观设定摘要 —— 只给「名字 + 一句话」，绝不塞正文。
 *
 * 这是血的教训：以前把每条设定的 content 也带上，一本书 60 多条设定一注入就是两万字，
 * 模型收到两万字设定再让它写两千字正文，写出来就成了设定说明的缝合怪（读起来「狗屁不通」）。
 * 设定是用来「不写错」的，不是用来「写进去」的。所以只保留能一句话概括的部分。
 */
export function worldBrief(projectId: number, limit = 24): string {
  const entries = listEntries(projectId)
  if (!entries.length) return '（还没有世界观设定。可以先去「设定」页生成，或直接写；设定为空时容易前后矛盾。）'
  const cats = listCategories(projectId)
  const byId = new Map(cats.map((c) => [c.id, c.name]))
  const ranked = [...entries].sort((a, b) => (b.importance ?? 3) - (a.importance ?? 3))
  const groups = new Map<string, string[]>()
  for (const e of ranked.slice(0, limit)) {
    const cat = e.categoryId == null ? '未分类' : (byId.get(e.categoryId) ?? '未分类')
    if (!groups.has(cat)) groups.set(cat, [])
    const brief = (e.summary ?? '').trim().replace(/\s+/g, '').slice(0, 40)
    groups.get(cat)!.push('- ' + e.name + (brief ? '：' + brief : ''))
  }
  const hidden = entries.length - Math.min(entries.length, limit)
  const tail = hidden > 0 ? NL + '（另有 ' + hidden + ' 条设定未列出，需要时按名字引用即可）' : ''
  return [...groups.entries()].map(([cat, ls]) => '【' + cat + '】' + NL + ls.join(NL)).join(NL + NL) + tail
}
/** 角色设定摘要。 */
/**
 * 成长体系摘要。
 *
 * 为什么所有环节都要带上：世界观说「这个世界有什么」，成长体系说「变强要走哪几级」。
 * 少了它，模型写主角用能力时会自己发明一套等级，跟作者的设定对不上。
 */
export function growthBrief(projectId: number, limit = 8): string {
  const systems = listGrowthSystems(projectId)
  if (!systems.length) return '（还没有成长体系。写变强相关的情节时，请只按已有设定来，不要自行发明等级划分。）'
  return systems
    .slice(0, limit)
    .map((s) => {
      const head = '【' + s.name + '】' + (s.description ? ' ' + s.description : '')
      const tiers = s.tiers
        .slice(0, 12)
        .map((t) => '  ' + (t.tierIndex + 1) + '. ' + t.name + (t.description ? '：' + t.description : '') + (t.unlockCondition ? '（提升条件：' + t.unlockCondition + '）' : ''))
        .join(NL)
      return head + (tiers ? NL + tiers : '')
    })
    .join(NL + NL)
}

/** 平台档案摘要：正文生成必须知道自己是在给哪个平台写。 */
export function platformBrief(projectId: number): string {
  const p = getDb().prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as Row | undefined
  if (!p) return '（未指定平台）'
  const code = p.platform_code == null ? '' : String(p.platform_code)
  const profile = code ? getPlatformByCode(code) : null
  if (!profile) {
    return '（平台：' + platformName(code || null) + '，但还没有平台档案。按行业通用标准执行。）'
  }
  const lines = [
    '平台：' + profile.name,
    '付费模式：' + (profile.payModel || '未知'),
    '单章字数：' + (profile.chapterWordsMin ?? '?') + '-' + (profile.chapterWordsMax ?? '?') + ' 字',
    '更新节奏：' + (profile.updateRhythm || '未知'),
    '这个平台的编辑在意的：' + (profile.editorTaste || '未知'),
    '读者吃这些爽点：' + (profile.hooks || '未知'),
    '读者最反感的雷点：' + (profile.pitfalls || '未知'),
    '必须避开的红线：' + (profile.redLines || '未知'),
  ]
  return lines.join(NL)
}

export function charactersBrief(projectId: number, limit = 20): string {
  const list = listCharacters(projectId)
  if (!list.length) return '（还没有角色）'
  return list
    .slice(0, limit)
    .map((c) => {
      const bits = [
        c.name + (c.roleLabel ? '（' + c.roleLabel + '）' : ''),
        c.identity ? '身份：' + c.identity : '',
        c.personality ? '性格：' + c.personality : '',
        c.goal ? '目标：' + c.goal : '',
        c.abilities ? '能力：' + c.abilities : '',
        c.appearance ? '外貌：' + c.appearance : '',
      ].filter(Boolean)
      return '- ' + bits.join('　')
    })
    .join(NL)
}

/** 这一章该写多少字：优先平台档案，其次作品形态。绝不写死。 */
export function wordRangeOf(projectId: number): string {
  const p = getDb().prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as Row | undefined
  if (!p) return '未指定'
  const code = p.platform_code == null ? '' : String(p.platform_code)
  const profile = code ? getPlatformByCode(code) : null
  if (profile?.chapterWordsMin && profile?.chapterWordsMax) {
    return profile.chapterWordsMin + '-' + profile.chapterWordsMax + ' 字（按' + profile.name + '的单章要求）'
  }
  const wt = workTypeDef(String(p.work_type ?? 'long'))
  return wt.unitWordsMin + '-' + wt.unitWordsMax + ' 字（按' + wt.label + '的单' + wt.unitLabel + '要求）'
}
