// 设定整理：把分多次生成出来的重复条目按语义合并。
//
// 为什么必须让 AI 做：规则相似度只能抓到「临江市红星电子元件厂」vs「江城市与红星电子元件厂」这种字面接近的，
// 但抓不到「1983年的钱有多重」vs「1983年购买力坐标系」—— 字面完全不同、讲的却是同一件事。
// 所以判断重复交给模型，删除动作交给人确认。
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getDb, nowIso, type Row } from '../db'
import { applyTemplate, chatStream, type ChatMessage } from './client'
import { promptFor } from './optimize'
import { extractJson } from './actions'
import { briefText } from './context'
import { deleteEntry, listCategories, listEntries, saveCategory, saveEntry } from '../repo/setting'
import { resolveBackupDir } from '../bootstrap'

const NL = String.fromCharCode(10)

export interface ConsolidateGroup {
  name: string
  summary?: string
  content?: string
  category?: string
  importance?: number
  /** 这条合并结果来自哪几个原条目 */
  sourceIds: number[]
}

export interface ConsolidatePlan {
  groups: ConsolidateGroup[]
  /** 没有重复、原样保留的条目 id */
  keepIds: number[]
  raw: string
}

export interface ConsolidateApplyResult {
  created: number
  removed: number
  /** 快照文件路径，出问题可以拿它恢复 */
  snapshotPath: string
}

function logConsolidate(projectId: number, messages: ChatMessage[], output: string, ms: number, status: string, error?: string): void {
  getDb()
    .prepare(
      'INSERT INTO generation_logs (project_id, chapter_id, role, model_ref, system_prompt, user_prompt, context_snapshot, output, prompt_tokens, completion_tokens, duration_ms, status, error, created_at) ' +
        "VALUES (?, NULL, 'setting_consolidate', NULL, ?, ?, NULL, ?, 0, 0, ?, ?, ?, ?)"
    )
    .run(projectId, messages[0]?.content ?? '', messages[1]?.content ?? '', output, ms, status, error ?? null, nowIso())
}

/** 让模型出一份合并方案，不动数据库。 */
export async function planConsolidate(projectId: number, onDelta: (d: string) => void): Promise<ConsolidatePlan> {
  const entries = listEntries(projectId)
  if (entries.length < 4) throw new Error('设定太少（不足 4 条），不需要整理')
  const cats = listCategories(projectId)
  const catName = new Map(cats.map((c) => [c.id, c.name]))

  const list = entries
    .map((e) => {
      const cat = e.categoryId == null ? '未分类' : (catName.get(e.categoryId) ?? '未分类')
      const body = String(e.content ?? '').replace(/\s+/g, ' ').slice(0, 90)
      return '#' + e.id + ' [' + cat + '] ' + e.name + ' ｜ ' + String(e.summary ?? '').slice(0, 40) + ' ｜ ' + body
    })
    .join(NL)

  const tpl = promptFor('setting_consolidate')
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    { role: 'user', content: applyTemplate(tpl.user, { brief: briefText(projectId), entries: list }) },
  ]
  const started = Date.now()
  try {
    const r = await chatStream(messages, { role: 'setting_consolidate' }, onDelta)
    const parsed = extractJson(r.text) as Partial<ConsolidatePlan> | null
    const groups = (Array.isArray(parsed?.groups) ? parsed!.groups! : [])
      .map((g) => ({
        name: String(g.name ?? '').trim(),
        summary: g.summary,
        content: g.content,
        category: g.category,
        importance: Number(g.importance ?? 3),
        sourceIds: (Array.isArray(g.sourceIds) ? g.sourceIds : []).map((x) => Number(x)).filter((x) => Number.isFinite(x)),
      }))
      .filter((g) => g.name && g.sourceIds.length >= 2)
    const keepIds = (Array.isArray(parsed?.keepIds) ? parsed!.keepIds! : []).map((x) => Number(x)).filter((x) => Number.isFinite(x))
    logConsolidate(projectId, messages, r.text, Date.now() - started, 'ok')
    return { groups, keepIds, raw: r.text }
  } catch (error) {
    logConsolidate(projectId, messages, '', Date.now() - started, 'error', (error as Error).message)
    throw error
  }
}

/** 应用合并方案：先存一份快照，再删旧的、写新的。 */
export function applyConsolidate(projectId: number, plan: ConsolidatePlan): ConsolidateApplyResult {
  const db = getDb()
  const all = listEntries(projectId)
  const byId = new Map(all.map((e) => [e.id, e]))

  // 快照：把所有会被删掉的条目原样存一份 JSON，出问题能人工恢复
  const affected = new Set<number>()
  for (const g of plan.groups) for (const id of g.sourceIds) affected.add(id)
  const snapshot = all
    .filter((e) => affected.has(e.id))
    .map((e) => ({ id: e.id, name: e.name, summary: e.summary, content: e.content, categoryId: e.categoryId, importance: e.importance }))
  const dir = resolveBackupDir()
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  const snapshotPath = join(dir, 'settings-before-consolidate-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json')
  writeFileSync(snapshotPath, JSON.stringify({ projectId, at: nowIso(), entries: snapshot }, null, 2), 'utf8')

  const cats = listCategories(projectId)
  const catByName = new Map(cats.map((c) => [c.name.trim(), c.id]))
  let created = 0
  let removed = 0

  for (const g of plan.groups) {
    const catName = String(g.category ?? '').trim()
    let categoryId: number | null = catName ? (catByName.get(catName) ?? null) : null
    if (catName && categoryId == null) {
      const made = saveCategory({ projectId, name: catName, groupType: 'custom' })
      categoryId = made.id
      catByName.set(catName, made.id)
    }
    saveEntry({
      projectId,
      categoryId,
      name: g.name,
      summary: g.summary ?? null,
      content: g.content ?? null,
      importance: Number(g.importance ?? 3),
    })
    created += 1
    for (const id of g.sourceIds) {
      if (byId.has(id)) {
        deleteEntry(id)
        removed += 1
      }
    }
  }
  return { created, removed, snapshotPath }
}

/** 快照文件大小，界面提示用。 */
export function snapshotNote(path: string): string {
  const r = getDb().prepare('SELECT 1').get() as Row | undefined
  void r
  return path
}
