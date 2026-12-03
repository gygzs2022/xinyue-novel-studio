import { getDb, nowIso, type Row } from '../db'
import { bool, int, parseJson, requireText, str, toJson, trimOrNull } from './util'

export interface CharacterRelation {
  targetId: number | null
  targetName: string
  relation: string
  note?: string
}

export interface CharacterView {
  id: number
  projectId: number
  roleType: string
  roleLabel: string | null
  name: string
  aliases: string[]
  gender: string | null
  age: string | null
  identity: string | null
  personality: string | null
  background: string | null
  abilities: string | null
  status: string | null
  appearance: string | null
  goal: string | null
  secret: string | null
  relations: CharacterRelation[]
  arc: string | null
  importance: number
  /** 生死：active 在场 / dead 已死 / absent 已离场（硬规则审计用） */
  lifeState: 'active' | 'dead' | 'absent'
  locked: boolean
  sortOrder: number
  updatedAt: string
}

export interface CharacterInput {
  id?: number
  projectId: number
  name: string
  roleType?: string
  roleLabel?: string | null
  aliases?: string[]
  gender?: string | null
  age?: string | null
  identity?: string | null
  personality?: string | null
  background?: string | null
  abilities?: string | null
  status?: string | null
  appearance?: string | null
  goal?: string | null
  secret?: string | null
  /** 生死：active 在场 / dead 已死 / absent 已离场。硬规则审计靠它判断「死人有没有出场」 */
  lifeState?: 'active' | 'dead' | 'absent'
  relations?: CharacterRelation[]
  arc?: string | null
  importance?: number
  locked?: boolean
}

/** 字段名 -> 数据库列名。新增文本字段只要加一行。 */
const TEXT_COLUMNS: Record<string, string> = {
  roleLabel: 'role_label',
  gender: 'gender',
  age: 'age',
  identity: 'identity',
  personality: 'personality',
  background: 'background',
  abilities: 'abilities',
  status: 'status',
  appearance: 'appearance',
  goal: 'goal',
  secret: 'secret',
  arc: 'arc',
}

function toCharacter(r: Row): CharacterView {
  const out: CharacterView = {
    id: int(r, 'id'),
    projectId: int(r, 'project_id'),
    roleType: str(r, 'role_type') ?? 'supporting',
    roleLabel: str(r, 'role_label'),
    name: str(r, 'name') ?? '',
    aliases: parseJson<string[]>(r.aliases, []),
    gender: str(r, 'gender'),
    age: str(r, 'age'),
    identity: str(r, 'identity'),
    personality: str(r, 'personality'),
    background: str(r, 'background'),
    abilities: str(r, 'abilities'),
    status: str(r, 'status'),
    appearance: str(r, 'appearance'),
    goal: str(r, 'goal'),
    secret: str(r, 'secret'),
    relations: parseJson<CharacterRelation[]>(r.relations, []),
    arc: str(r, 'arc'),
    importance: int(r, 'importance', 3),
    lifeState: (() => {
      const v = str(r, 'life_state') ?? 'active'
      return (v === 'dead' || v === 'absent' ? v : 'active') as 'active' | 'dead' | 'absent'
    })(),
    locked: bool(r, 'locked'),
    sortOrder: int(r, 'sort_order'),
    updatedAt: str(r, 'updated_at') ?? '',
  }
  return out
}

export function listCharacters(projectId: number): CharacterView[] {
  const rows = getDb()
    .prepare('SELECT * FROM characters WHERE project_id = ? ORDER BY sort_order, id')
    .all(projectId) as Row[]
  return rows.map(toCharacter)
}

export function saveCharacter(input: CharacterInput): CharacterView {
  const db = getDb()
  const name = requireText(input.name, '角色名')

  const columns: string[] = ['project_id', 'role_type', 'name', 'importance', 'locked', 'aliases', 'relations']
  const values: unknown[] = [
    input.projectId,
    input.roleType ?? 'supporting',
    name,
    input.importance ?? 3,
    input.locked ? 1 : 0,
    toJson(input.aliases ?? []),
    toJson(input.relations ?? []),
  ]
  for (const [field, column] of Object.entries(TEXT_COLUMNS)) {
    columns.push(column)
    values.push(trimOrNull(input[field as keyof CharacterInput] as string | null | undefined))
  }
  const life = input.lifeState
  columns.push('life_state')
  values.push(life === 'dead' || life === 'absent' ? life : 'active')

  if (input.id) {
    const assignments = columns.filter((c) => c !== 'project_id').map((c) => c + ' = ?')
    const updateValues = values.slice(1)
    updateValues.push(nowIso())
    db.prepare('UPDATE characters SET ' + assignments.join(', ') + ', updated_at = ? WHERE id = ?').run(
      ...(updateValues as never[]),
      input.id
    )
    return toCharacter(db.prepare('SELECT * FROM characters WHERE id = ?').get(input.id) as Row)
  }

  const next = db
    .prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM characters WHERE project_id = ?')
    .get(input.projectId) as Row
  columns.push('sort_order', 'created_at', 'updated_at')
  values.push(int(next, 'next'), nowIso(), nowIso())
  const info = db
    .prepare(
      'INSERT INTO characters (' + columns.join(', ') + ') VALUES (' + columns.map(() => '?').join(', ') + ')'
    )
    .run(...(values as never[]))
  return toCharacter(db.prepare('SELECT * FROM characters WHERE id = ?').get(Number(info.lastInsertRowid)) as Row)
}

export function deleteCharacter(id: number): void {
  getDb().prepare('DELETE FROM characters WHERE id = ?').run(id)
}
