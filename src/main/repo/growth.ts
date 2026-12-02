import { getDb, nowIso, type Row } from '../db'
import { int, requireText, str, trimOrNull } from './util'

export interface GrowthTierView {
  id: number
  systemId: number
  name: string
  tierIndex: number
  description: string | null
  unlockCondition: string | null
}

export interface GrowthSystemView {
  id: number
  projectId: number
  name: string
  kind: string
  description: string | null
  sortOrder: number
  tiers: GrowthTierView[]
}

export interface GrowthSystemInput {
  id?: number
  projectId: number
  name: string
  kind?: string
  description?: string | null
}

export interface GrowthTierInput {
  id?: number
  systemId: number
  name: string
  tierIndex?: number
  description?: string | null
  unlockCondition?: string | null
}

function toTier(r: Row): GrowthTierView {
  return {
    id: int(r, 'id'),
    systemId: int(r, 'system_id'),
    name: str(r, 'name') ?? '',
    tierIndex: int(r, 'tier_index'),
    description: str(r, 'description'),
    unlockCondition: str(r, 'unlock_condition'),
  }
}

export function listGrowthSystems(projectId: number): GrowthSystemView[] {
  const db = getDb()
  const systems = db
    .prepare('SELECT * FROM growth_systems WHERE project_id = ? ORDER BY sort_order, id')
    .all(projectId) as Row[]
  return systems.map((s) => ({
    id: int(s, 'id'),
    projectId: int(s, 'project_id'),
    name: str(s, 'name') ?? '',
    kind: str(s, 'kind') ?? 'level',
    description: str(s, 'description'),
    sortOrder: int(s, 'sort_order'),
    tiers: (
      db
        .prepare('SELECT * FROM growth_tiers WHERE system_id = ? ORDER BY tier_index, id')
        .all(int(s, 'id')) as Row[]
    ).map(toTier),
  }))
}

export function saveGrowthSystem(input: GrowthSystemInput): GrowthSystemView[] {
  const db = getDb()
  const name = requireText(input.name, '体系名称')
  if (input.id) {
    db.prepare('UPDATE growth_systems SET name = ?, kind = ?, description = ?, updated_at = ? WHERE id = ?').run(
      name,
      input.kind ?? 'level',
      trimOrNull(input.description),
      nowIso(),
      input.id
    )
  } else {
    const next = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM growth_systems WHERE project_id = ?')
      .get(input.projectId) as Row
    db.prepare(
      'INSERT INTO growth_systems (project_id, name, kind, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(input.projectId, name, input.kind ?? 'level', trimOrNull(input.description), int(next, 'next'), nowIso(), nowIso())
  }
  return listGrowthSystems(input.projectId)
}

export function deleteGrowthSystem(id: number): void {
  getDb().prepare('DELETE FROM growth_systems WHERE id = ?').run(id)
}

export function saveGrowthTier(input: GrowthTierInput): GrowthTierView {
  const db = getDb()
  const name = requireText(input.name, '层级名称')
  if (input.id) {
    db.prepare('UPDATE growth_tiers SET name = ?, tier_index = ?, description = ?, unlock_condition = ? WHERE id = ?').run(
      name,
      input.tierIndex ?? 0,
      trimOrNull(input.description),
      trimOrNull(input.unlockCondition),
      input.id
    )
    return toTier(db.prepare('SELECT * FROM growth_tiers WHERE id = ?').get(input.id) as Row)
  }
  const next = db
    .prepare('SELECT COALESCE(MAX(tier_index), -1) + 1 AS next FROM growth_tiers WHERE system_id = ?')
    .get(input.systemId) as Row
  const info = db.prepare(
    'INSERT INTO growth_tiers (system_id, name, tier_index, description, unlock_condition, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(input.systemId, name, input.tierIndex ?? int(next, 'next'), trimOrNull(input.description), trimOrNull(input.unlockCondition), nowIso())
  return toTier(db.prepare('SELECT * FROM growth_tiers WHERE id = ?').get(Number(info.lastInsertRowid)) as Row)
}

export function deleteGrowthTier(id: number): void {
  getDb().prepare('DELETE FROM growth_tiers WHERE id = ?').run(id)
}
