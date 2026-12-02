// 标签换词：作者自己编的标签在番茄后台上选不到，让模型在官方词库里找最接近的一个。
//
// 为什么交给模型：字面相似度只能把「宗门」推到「东方仙侠」这种，遇到「断剑金手指」
// 就完全靠不住 —— 它得看着作品档案（题材、卖点、主角能力）判断该归到哪一类。
// 但换词是有代价的（作者的意图会被抹平），所以模型只出方案，写库由作者逐条确认。
import { getDb, nowIso } from '../db'
import { applyTemplate, chat, type ChatMessage } from './client'
import { promptFor } from './optimize'
import { extractJson } from './actions'
import { briefText } from './context'
import {
  FANQIE_CONTENT_GROUPS,
  FANQIE_READ_GROUPS,
  isFanqieTag,
  type FanqieTagKind,
} from '../../shared/fanqieTags'

const NL = String.fromCharCode(10)

export interface TagMapItem {
  /** 作者原来的词，原样返回给界面做 key */
  from: string
  /** 平台词；空字符串表示词库里找不到对应的 */
  to: string
  reason: string
}

export interface TagMapResult {
  items: TagMapItem[]
  /** 模型给了但词库里没有的词，说明它自己造了词，直接丢掉并告诉界面 */
  rejected: string[]
  raw: string
}

function logTagMap(projectId: number, messages: ChatMessage[], output: string, ms: number, status: string, error?: string): void {
  getDb()
    .prepare(
      'INSERT INTO generation_logs (project_id, chapter_id, role, model_ref, system_prompt, user_prompt, context_snapshot, output, prompt_tokens, completion_tokens, duration_ms, status, error, created_at) ' +
        "VALUES (?, NULL, 'tag_map', NULL, ?, ?, NULL, ?, 0, 0, ?, ?, ?, ?)"
    )
    .run(projectId, messages[0]?.content ?? '', messages[1]?.content ?? '', output, ms, status, error ?? null, nowIso())
}

function groupsFor(kind: FanqieTagKind) {
  return kind === 'read' ? FANQIE_READ_GROUPS : FANQIE_CONTENT_GROUPS
}

function poolText(kind: FanqieTagKind): string {
  return groupsFor(kind)
    .map((g) => '【' + g.label + '】（最多 ' + g.limit + ' 个）' + g.tags.join('、'))
    .join(NL)
}

/**
 * 把 tags 里不属于该类平台词库的词映射到官方词库。
 * 只处理不认识的词 —— 认识的原样不动，避免把已经合法的标签换坏。
 */
export async function mapTagsToPlatform(
  projectId: number,
  tags: string[],
  kind: FanqieTagKind
): Promise<TagMapResult> {
  const unknown = tags.filter((t) => t.trim() && !isFanqieTag(t))
  if (!unknown.length) return { items: [], rejected: [], raw: '' }

  const kindLabel = kind === 'read' ? '阅读标签' : '内容标签'
  const tpl = promptFor('tag_map')
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    {
      role: 'user',
      content: applyTemplate(tpl.user, {
        brief: briefText(projectId),
        kindLabel,
        pool: poolText(kind),
        tags: unknown.map((t) => '- ' + t).join(NL),
      }),
    },
  ]

  // 词库校验用：只认这一类的词，跨类别的词（比如内容标签里塞「东方仙侠」）也算无效
  const pool = new Set(groupsFor(kind).flatMap((g) => g.tags))

  const started = Date.now()
  try {
    const r = await chat(messages, { role: 'tag_map' })
    const parsed = extractJson(r.text) as { map?: unknown } | null
    const rawList = Array.isArray(parsed?.map) ? (parsed!.map as Record<string, unknown>[]) : []
    const items: TagMapItem[] = []
    const rejected: string[] = []
    for (const row of rawList) {
      const from = String(row?.from ?? '').trim()
      const to = String(row?.to ?? '').trim()
      const reason = String(row?.reason ?? '').trim().slice(0, 60)
      if (!unknown.includes(from)) continue
      if (!to) {
        items.push({ from, to: '', reason: reason || '词库里没有对应的标签' })
        continue
      }
      if (!pool.has(to)) {
        rejected.push(to)
        items.push({ from, to: '', reason: '模型给的「' + to + '」不在平台词库里，用不了' })
        continue
      }
      items.push({ from, to, reason })
    }
    logTagMap(projectId, messages, r.text, Date.now() - started, 'ok')
    return { items, rejected, raw: r.text }
  } catch (error) {
    logTagMap(projectId, messages, '', Date.now() - started, 'error', (error as Error).message)
    throw error
  }
}
