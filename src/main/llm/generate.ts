// 整页级的批量生成：设定 / 角色 / 成长体系。
// 都是「AI 先铺一版，作者再改」，所以直接入库，不做预览确认 ——
// 页面上本来就能随便编辑和删除。
import { getDb, nowIso, type Row } from '../db'
import { applyTemplate, chatStream, type ChatMessage } from './client'
import { promptFor } from './optimize'
import { extractJson } from './actions'
import { listCategories, listEntries, saveCategory, saveEntry } from '../repo/setting'
import { listCharacters, saveCharacter, type CharacterInput } from '../repo/characters'
import { listGrowthSystems, saveGrowthSystem, saveGrowthTier } from '../repo/growth'
import { workTypeDef } from '../../shared/workTypes'
import { briefText } from './context'

const NL = String.fromCharCode(10)

export interface GenerateResult {
  created: number
  skipped: number
  raw: string
}

function projectRow(projectId: number): Row {
  const r = getDb().prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as Row | undefined
  if (!r) throw new Error('作品不存在')
  return r
}

const STOP_BIGRAMS = new Set(['的', '了', '是', '在', '和', '与', '年', '一', '个', '条', '这', '那', '里', '上', '中'])

function bigrams(s: string): Set<string> {
  const t = s
    .replace(/\d{4}\s*年?/g, 'YEAR')
    .replace(/[\s·：:（）()「」『』【】《》、，。,.!?！？；;0-9"'“”]/g, '')
  const out = new Set<string>()
  for (let i = 0; i + 1 < t.length; i += 1) {
    const g = t.slice(i, i + 2)
    if (!STOP_BIGRAMS.has(g)) out.add(g)
  }
  return out
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0
  let inter = 0
  for (const x of a) if (b.has(x)) inter += 1
  return inter / (a.size + b.size - inter)
}

function settingText(projectId: number): string {
  const entries = listEntries(projectId)
  if (!entries.length) return '（还没有设定，请你自行建立一套自洽的世界观）'
  const cats = listCategories(projectId)
  const byId = new Map(cats.map((c) => [c.id, c.name]))
  return entries
    .slice(0, 60)
    .map((e) => {
      const cat = e.categoryId == null ? '未分类' : (byId.get(e.categoryId) ?? '未分类')
      return '- [' + cat + '] ' + e.name + (e.summary ? '：' + e.summary : '')
    })
    .join(NL)
}

function charactersText(projectId: number): string {
  const list = listCharacters(projectId)
  if (!list.length) return '（还没有角色）'
  return list
    .slice(0, 40)
    .map((c) => '- ' + c.name + (c.roleLabel ? '（' + c.roleLabel + '）' : '') + (c.identity ? ' ' + c.identity : '') + (c.goal ? ' 目标：' + c.goal : ''))
    .join(NL)
}

function logGeneration(
  projectId: number,
  role: string,
  messages: ChatMessage[],
  output: string,
  modelRef: number | null,
  p: number,
  c: number,
  ms: number,
  status: string,
  error?: string
): void {
  getDb()
    .prepare(
      'INSERT INTO generation_logs (project_id, chapter_id, role, model_ref, system_prompt, user_prompt, context_snapshot, output, prompt_tokens, completion_tokens, duration_ms, status, error, created_at) ' +
        'VALUES (?, NULL, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(projectId, role, modelRef, messages[0]?.content ?? '', messages[1]?.content ?? '', output, p, c, ms, status, error ?? null, nowIso())
}

export async function runJson<T>(
  projectId: number,
  role: string,
  vars: Record<string, string>,
  onDelta: (d: string) => void
): Promise<T> {
  const tpl = promptFor(role)
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    { role: 'user', content: applyTemplate(tpl.user, vars) },
  ]
  const started = Date.now()
  try {
    const r = await chatStream(messages, { role }, onDelta)
    const parsed = extractJson(r.text) as T
    if (!parsed) throw new Error('模型返回的内容不是合法 JSON')
    logGeneration(projectId, role, messages, r.text, r.model.modelRef, r.promptTokens, r.completionTokens, Date.now() - started, 'ok')
    return parsed
  } catch (error) {
    logGeneration(projectId, role, messages, '', null, 0, 0, Date.now() - started, 'error', (error as Error).message)
    throw error
  }
}

// ---------------- 设定 ----------------

export interface GeneratedEntry {
  category?: string
  name?: string
  summary?: string
  content?: string
  importance?: number
}

export async function generateSetting(projectId: number, onDelta: (d: string) => void): Promise<GenerateResult> {
  const cats = listCategories(projectId)
  const existingEntries = listEntries(projectId)
  const data = await runJson<{ entries?: GeneratedEntry[] }>(
    projectId,
    'setting_generate',
    {
      brief: briefText(projectId),
      categories: cats.length ? cats.map((c) => '- ' + c.name + (c.description ? '（' + c.description + '）' : '')).join(NL) : '（还没有分类，请自行拟定）',
      existing: existingEntries.length
        ? existingEntries.map((e) => '- ' + e.name + (e.summary ? '：' + String(e.summary).slice(0, 40) : '')).join(NL)
        : '（还没有设定条目）',
    },
    onDelta
  )
  const entries = Array.isArray(data.entries) ? data.entries : []
  const existing = new Set(existingEntries.map((e) => e.name))
  const existingVecs = existingEntries.map((e) => ({ name: e.name, v: bigrams(String(e.name) + String(e.summary ?? '')) }))
  const catByName = new Map(cats.map((c) => [c.name.trim(), c.id]))
  let created = 0
  let skipped = 0
  for (const item of entries) {
    const name = String(item.name ?? '').trim()
    if (!name) continue
    if (existing.has(name)) {
      skipped += 1
      continue
    }
    // 兜底：名字和摘要跟已有条目高度相似，说明是同一个设定换了个说法，跳过。
    // 语义级的重复（字面完全不同）抓不到，那个要靠「整理设定」让模型合并。
    const vec = bigrams(name + String(item.summary ?? ''))
    if (existingVecs.some((x) => jaccard(vec, x.v) >= 0.55)) {
      skipped += 1
      continue
    }
    const catName = String(item.category ?? '').trim()
    let categoryId: number | null = catByName.get(catName) ?? null
    if (catName && categoryId == null) {
      const made = saveCategory({ projectId, name: catName, groupType: 'custom' })
      categoryId = made.id
      catByName.set(catName, made.id)
    }
    saveEntry({
      projectId,
      categoryId,
      name,
      summary: item.summary ?? null,
      content: item.content ?? null,
      importance: Number(item.importance ?? 3),
    })
    existing.add(name)
    created += 1
  }
  return { created, skipped, raw: '' }
}

// ---------------- 角色 ----------------

export async function generateCharacters(projectId: number, onDelta: (d: string) => void): Promise<GenerateResult> {
  const data = await runJson<{ characters?: Partial<CharacterInput>[] }>(
    projectId,
    'characters_generate',
    { brief: briefText(projectId), setting: settingText(projectId) },
    onDelta
  )
  const list = Array.isArray(data.characters) ? data.characters : []
  const existing = new Set(listCharacters(projectId).map((c) => c.name))
  const VALID = ['protagonist', 'deuteragonist', 'supporting', 'antagonist']
  let created = 0
  let skipped = 0
  for (const item of list) {
    const name = String(item.name ?? '').trim()
    if (!name) continue
    if (existing.has(name)) {
      skipped += 1
      continue
    }
    const roleType = VALID.includes(String(item.roleType)) ? String(item.roleType) : 'supporting'
    saveCharacter({
      projectId,
      name,
      roleType,
      roleLabel: item.roleLabel ?? null,
      gender: item.gender ?? null,
      age: item.age ?? null,
      identity: item.identity ?? null,
      personality: item.personality ?? null,
      background: item.background ?? null,
      abilities: item.abilities ?? null,
      status: item.status ?? null,
      appearance: item.appearance ?? null,
      goal: item.goal ?? null,
      secret: item.secret ?? null,
      arc: item.arc ?? null,
      importance: Number(item.importance ?? 3),
    })
    existing.add(name)
    created += 1
  }
  return { created, skipped, raw: '' }
}

// ---------------- 成长体系 ----------------

export interface GeneratedSystem {
  name?: string
  kind?: string
  description?: string
  tiers?: { name?: string; description?: string; unlockCondition?: string }[]
}

export async function generateGrowth(projectId: number, onDelta: (d: string) => void): Promise<GenerateResult> {
  const data = await runJson<{ systems?: GeneratedSystem[] }>(
    projectId,
    'growth_generate',
    { brief: briefText(projectId), setting: settingText(projectId), characters: charactersText(projectId) },
    onDelta
  )
  const systems = Array.isArray(data.systems) ? data.systems : []
  const existing = new Set(listGrowthSystems(projectId).map((s) => s.name))
  let created = 0
  let skipped = 0
  for (const item of systems) {
    const name = String(item.name ?? '').trim()
    if (!name) continue
    if (existing.has(name)) {
      skipped += 1
      continue
    }
    const made = saveGrowthSystem({
      projectId,
      name,
      kind: item.kind ?? 'power',
      description: item.description ?? null,
    })
    const system = made[made.length - 1]
    const tiers = Array.isArray(item.tiers) ? item.tiers : []
    tiers.forEach((t, i) => {
      const tierName = String(t.name ?? '').trim()
      if (!tierName) return
      saveGrowthTier({
        systemId: system.id,
        name: tierName,
        tierIndex: i,
        description: t.description ?? null,
        unlockCondition: t.unlockCondition ?? null,
      })
    })
    existing.add(name)
    created += 1
  }
  return { created, skipped, raw: '' }
}
