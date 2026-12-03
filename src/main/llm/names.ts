// 取名器：按作品的题材与已定设定，批量出人名 / 地名 / 势力 / 功法 / 宝物。
// 三条硬规矩来自实际踩过的坑：
// 1) 必须防撞名 —— 把库里已有的名字全塞进提示词，代码再兜一遍；
// 2) 候选不落盘 —— 采纳了才写进角色卡或设定，避免污染设定库；
// 3) 有上限 —— 人名 60、全书名字总计 200，超了就不给生成，免得书里几十个「林某」。
import { listCharacters, saveCharacter } from '../repo/characters'
import { listCategories, listEntries, saveCategory, saveEntry } from '../repo/setting'
import { runJson } from './generate'
import { briefText } from './context'

export const NAME_PERSON_MAX = 60
export const NAME_TOTAL_MAX = 200

export interface NameKindDef {
  key: 'person' | 'place' | 'faction' | 'technique' | 'treasure'
  label: string
  /** 采纳后写到哪里 */
  store: 'character' | 'setting'
  /** 写设定时优先落到的分类名 */
  category?: string
  hint: string
}

export const NAME_KINDS: NameKindDef[] = [
  { key: 'person', label: '人名', store: 'character', hint: '主角、配角、反派的名字。姓要符合世界观，别用现代大姓堆砌。' },
  { key: 'place', label: '地名', store: 'setting', category: '地理势力', hint: '城镇、山门、秘境、坊市、道路的名字。' },
  { key: 'faction', label: '势力', store: 'setting', category: '地理势力', hint: '宗门、家族、帮派、朝廷机构、商号的名字。' },
  { key: 'technique', label: '功法', store: 'setting', category: '修炼体系', hint: '功法、招式、心法、丹方、阵法的名字。' },
  { key: 'treasure', label: '宝物', store: 'setting', category: '金手指设定', hint: '法宝、丹药、灵材、信物的名字。' },
]

export function nameKindDef(key: string): NameKindDef | undefined {
  return NAME_KINDS.find((k) => k.key === key)
}

export interface NameInventory {
  counts: Record<string, number>
  total: number
  personMax: number
  totalMax: number
  categoryIds: Record<string, number | null>
}

function categoryIdFor(projectId: number, category: string | undefined): number | null {
  if (!category) return null
  const hit = listCategories(projectId).find((c) => c.name.includes(category) || category.includes(c.name))
  return hit ? hit.id : null
}

export function namesInventory(projectId: number): NameInventory {
  const chars = listCharacters(projectId)
  const entries = listEntries(projectId)
  const counts: Record<string, number> = { person: chars.length }
  const categoryIds: Record<string, number | null> = {}
  for (const k of NAME_KINDS) {
    if (k.key === 'person') continue
    const cid = categoryIdFor(projectId, k.category)
    categoryIds[k.key] = cid
    counts[k.key] = cid == null ? 0 : entries.filter((e) => e.categoryId === cid).length
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  return { counts, total, personMax: NAME_PERSON_MAX, totalMax: NAME_TOTAL_MAX, categoryIds }
}

/** 库里已有的所有名字，用作防撞名的底料。 */
function existingNames(projectId: number): string[] {
  const chars = listCharacters(projectId).map((c) => c.name)
  // 设定条目里有一堆「后山杂役的站队」这种长标题，塞进提示词既占字数又不防撞名，
  // 只留短名字（≤10 字），人名池本来就该由角色卡负责。
  const entries = listEntries(projectId)
    .map((e) => e.name)
    .filter((n) => n && n.length <= 10)
  return [...chars, ...entries].filter(Boolean)
}

export interface NameCandidate {
  name: string
  note: string
}

export interface NameResult {
  kind: string
  candidates: NameCandidate[]
  dropped: number
  raw: string
}

const STOP = new Set(['的', '了', '是', '在', '和', '与', '之', '一', '个', '大']);

function bigrams(s: string): Set<string> {
  const t = s.replace(/[\s·：:（）()「」『』【】《》、，。,.!?！？；;0-9"'“”]/g, '')
  const out = new Set<string>()
  for (let i = 0; i + 1 < t.length; i += 1) {
    const g = t.slice(i, i + 2)
    if (!STOP.has(g)) out.add(g)
  }
  return out
}

function similar(a: string, b: string): boolean {
  if (a === b) return true
  if (a.includes(b) || b.includes(a)) return true
  const A = bigrams(a)
  const B = bigrams(b)
  if (!A.size || !B.size) return false
  let inter = 0
  for (const x of A) if (B.has(x)) inter += 1
  return inter / (A.size + B.size - inter) >= 0.6
}

export async function generateNames(
  projectId: number,
  kind: string,
  count: number,
  extra: string,
  onDelta: (d: string) => void
): Promise<NameResult> {
  const def = nameKindDef(kind)
  if (!def) throw new Error('未知的取名类型')
  const inv = namesInventory(projectId)
  if (inv.total >= NAME_TOTAL_MAX) {
    throw new Error(
      '这本书的名字已经 ' + inv.total + ' 个，到了上限 ' + NAME_TOTAL_MAX + ' 个。先用设定页的「整理」合并重复条目，再来取名。'
    )
  }
  if (kind === 'person' && inv.counts.person >= NAME_PERSON_MAX) {
    throw new Error('人名已经 ' + inv.counts.person + ' 个，到了上限 ' + NAME_PERSON_MAX + ' 个。先删掉用不上的配角再取名。')
  }
  const n = Math.max(3, Math.min(12, Math.floor(count) || 8))
  const existing = existingNames(projectId)
  const existingText = existing.length ? existing.slice(0, 120).join('、') : '（还没有起过名字）'
  const data = await runJson<{ names?: { name?: string; note?: string }[] }>(
    projectId,
    'name_forge',
    {
      kind: def.label,
      hint: def.hint,
      count: String(n),
      existing: existingText,
      brief: briefText(projectId),
      extra: extra.trim() || '（作者没有额外要求）',
    },
    onDelta
  )
  const raw = (data.names ?? []).map((x) => ({ name: (x.name ?? '').trim(), note: (x.note ?? '').trim() }))
  const seen: string[] = []
  const candidates: NameCandidate[] = []
  let dropped = 0
  for (const c of raw) {
    if (!c.name) {
      dropped += 1
      continue
    }
    if (c.name.length > 12) {
      dropped += 1
      continue
    }
    if (existing.some((e) => similar(c.name, e)) || seen.some((e) => similar(c.name, e))) {
      dropped += 1
      continue
    }
    seen.push(c.name)
    candidates.push(c)
  }
  return { kind, candidates: candidates.slice(0, n), dropped, raw: JSON.stringify(data) }
}

export interface AdoptResult {
  store: 'character' | 'setting'
  id: number
  category: string | null
}

/** 采纳一个候选：人名进角色卡（配角），其余进设定（优先落对应分类，没有就落未分类）。 */
export function adoptName(projectId: number, kind: string, name: string, note: string): AdoptResult {
  const def = nameKindDef(kind)
  if (!def) throw new Error('未知的取名类型')
  const clean = name.trim()
  if (!clean) throw new Error('名字不能为空')
  if (def.store === 'character') {
    const c = saveCharacter({
      projectId,
      name: clean,
      roleType: 'supporting',
      roleLabel: '配角',
      identity: note || null,
    })
    return { store: 'character', id: c.id, category: null }
  }
  let cid = categoryIdFor(projectId, def.category)
  if (cid == null && def.category) {
    const created = saveCategory({ projectId, name: def.category, groupType: 'world' })
    cid = created.id
  }
  const e = saveEntry({ projectId, categoryId: cid, name: clean, summary: note || null })
  return { store: 'setting', id: e.id, category: def.category ?? null }
}
