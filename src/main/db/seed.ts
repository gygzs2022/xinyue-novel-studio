// 首次启动写入默认数据；之后随版本升级刷新「仍是出厂默认」的提示词。
// 作者手动改过的模板（is_default = 0）永远不会被覆盖。
import { getDb, nowIso, type Row } from './index'
import { DEFAULT_PROMPTS } from '../llm/defaultPrompts'
import { seedPlatforms } from '../repo/platform'

/** 提示词模板版本号。改动 DEFAULT_PROMPTS 时必须 +1，否则老库不会刷新。 */
export const PROMPT_SEED_VERSION = 32

export interface SeedResult {
  inserted: number
  refreshed: number
}

export function seedDefaults(): SeedResult {
  const db = getDb()
  const versionRow = db
    .prepare("SELECT value FROM settings WHERE key = 'prompt_seed_version'")
    .get() as Row | undefined
  const current = versionRow ? Number(versionRow.value) : 0
  seedPlatforms()

  if (current >= PROMPT_SEED_VERSION) return { inserted: 0, refreshed: 0 }

  const now = nowIso()
  let inserted = 0
  let refreshed = 0
  for (const p of DEFAULT_PROMPTS) {
    const existing = db.prepare('SELECT id, is_default FROM prompt_templates WHERE role = ?').get(p.role) as
      | Row
      | undefined
    if (!existing) {
      db.prepare(
        'INSERT INTO prompt_templates (role, name, system_prompt, user_template, is_default, updated_at) VALUES (?, ?, ?, ?, 1, ?)'
      ).run(p.role, p.name, p.systemPrompt, p.userTemplate, now)
      inserted += 1
    } else if (Number(existing.is_default) === 1) {
      db.prepare(
        'UPDATE prompt_templates SET name = ?, system_prompt = ?, user_template = ?, updated_at = ? WHERE id = ?'
      ).run(p.name, p.systemPrompt, p.userTemplate, now, Number(existing.id))
      refreshed += 1
    }
  }
  db.prepare(
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ' +
      'ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  ).run('prompt_seed_version', String(PROMPT_SEED_VERSION), now)
  return { inserted, refreshed }
}

/** 把某个环节的提示词恢复成出厂默认 */
export function resetPromptTemplate(role: string): boolean {
  const def = DEFAULT_PROMPTS.find((p) => p.role === role)
  if (!def) return false
  getDb()
    .prepare('UPDATE prompt_templates SET name = ?, system_prompt = ?, user_template = ?, is_default = 1, updated_at = ? WHERE role = ?')
    .run(def.name, def.systemPrompt, def.userTemplate, nowIso(), role)
  return true
}