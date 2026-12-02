// 平台特性库：内置档案 + 作者自定义，可编辑、可导入导出、可恢复默认。
import { getDb, nowIso, type Row } from '../db'
import { PLATFORM_SEEDS, type PlatformSeed } from '../../shared/platformSeed'
import { bool, int, requireText, str, trimOrNull } from './util'
import { defaultTaste, mergeTaste, type PlatformTaste } from '../../shared/platformTaste'

export interface PlatformView {
  id: number
  code: string
  name: string
  audience: string | null
  payModel: string | null
  chapterWordsMin: number | null
  chapterWordsMax: number | null
  updateRhythm: string | null
  redLines: string | null
  editorTaste: string | null
  hotGenres: string | null
  signingThreshold: string | null
  hooks: string | null
  pitfalls: string | null
  isBuiltin: boolean
  updatedAt: string
}

export interface PlatformInput {
  id?: number
  code: string
  name: string
  audience?: string | null
  payModel?: string | null
  chapterWordsMin?: number | null
  chapterWordsMax?: number | null
  updateRhythm?: string | null
  redLines?: string | null
  editorTaste?: string | null
  hotGenres?: string | null
  signingThreshold?: string | null
  hooks?: string | null
  pitfalls?: string | null
}

function toView(r: Row): PlatformView {
  return {
    id: int(r, 'id'),
    code: str(r, 'code') ?? '',
    name: str(r, 'name') ?? '',
    audience: str(r, 'audience'),
    payModel: str(r, 'pay_model'),
    chapterWordsMin: r.chapter_words_min == null ? null : int(r, 'chapter_words_min'),
    chapterWordsMax: r.chapter_words_max == null ? null : int(r, 'chapter_words_max'),
    updateRhythm: str(r, 'update_rhythm'),
    redLines: str(r, 'red_lines'),
    editorTaste: str(r, 'editor_taste'),
    hotGenres: str(r, 'hot_genres'),
    signingThreshold: str(r, 'signing_threshold'),
    hooks: str(r, 'hooks'),
    pitfalls: str(r, 'pitfalls'),
    isBuiltin: bool(r, 'is_builtin'),
    updatedAt: str(r, 'updated_at') ?? '',
  }
}

export function listPlatforms(): PlatformView[] {
  return (getDb().prepare('SELECT * FROM platform_profiles ORDER BY id').all() as Row[]).map(toView)
}

export function getPlatformByCode(code: string | null | undefined): PlatformView | null {
  if (!code) return null
  const r = getDb().prepare('SELECT * FROM platform_profiles WHERE code = ?').get(code) as Row | undefined
  return r ? toView(r) : null
}

function insertSeed(seed: PlatformSeed): void {
  getDb()
    .prepare(
      'INSERT INTO platform_profiles (code, name, audience, pay_model, chapter_words_min, chapter_words_max, update_rhythm, red_lines, editor_taste, hot_genres, signing_threshold, hooks, pitfalls, is_builtin, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)'
    )
    .run(
      seed.code,
      seed.name,
      seed.audience,
      seed.payModel,
      seed.chapterWordsMin,
      seed.chapterWordsMax,
      seed.updateRhythm,
      seed.redLines,
      seed.editorTaste,
      seed.hotGenres,
      seed.signingThreshold,
      seed.hooks,
      seed.pitfalls,
      nowIso()
    )
}

/** 内置平台档案版本号。往 PLATFORM_SEEDS 里加平台时要 +1。
 * 只补种「缺失的内置平台」，不会覆盖作者改过的档案，也不会把作者自建的平台删掉。 */
export const PLATFORM_SEED_VERSION = 2

export function seedPlatforms(): number {
  const db = getDb()
  const row = db.prepare("SELECT value FROM settings WHERE key = 'platform_seed_version'").get() as
    | Row
    | undefined
  if (row && Number(row.value) >= PLATFORM_SEED_VERSION) return 0
  const existing = new Set(
    (db.prepare('SELECT code FROM platform_profiles').all() as Row[]).map((r) => String(r.code))
  )
  let added = 0
  for (const seed of PLATFORM_SEEDS) {
    if (existing.has(seed.code)) continue
    insertSeed(seed)
    added += 1
  }
  db.prepare(
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ' +
      'ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  ).run('platform_seed_version', String(PLATFORM_SEED_VERSION), nowIso())
  return added
}

export function savePlatform(input: PlatformInput): PlatformView {
  const db = getDb()
  const code = requireText(input.code, '平台标识')
  const name = requireText(input.name, '平台名称')
  const values = [
    name,
    trimOrNull(input.audience),
    trimOrNull(input.payModel),
    input.chapterWordsMin ?? null,
    input.chapterWordsMax ?? null,
    trimOrNull(input.updateRhythm),
    trimOrNull(input.redLines),
    trimOrNull(input.editorTaste),
    trimOrNull(input.hotGenres),
    trimOrNull(input.signingThreshold),
    trimOrNull(input.hooks),
    trimOrNull(input.pitfalls),
    nowIso(),
  ]
  if (input.id) {
    db.prepare(
      'UPDATE platform_profiles SET name = ?, audience = ?, pay_model = ?, chapter_words_min = ?, chapter_words_max = ?, update_rhythm = ?, red_lines = ?, editor_taste = ?, hot_genres = ?, signing_threshold = ?, hooks = ?, pitfalls = ?, is_builtin = 0, updated_at = ? WHERE id = ?'
    ).run(...(values as never[]), input.id)
  } else {
    const existing = db.prepare('SELECT id FROM platform_profiles WHERE code = ?').get(code) as Row | undefined
    if (existing) {
      db.prepare(
        'UPDATE platform_profiles SET name = ?, audience = ?, pay_model = ?, chapter_words_min = ?, chapter_words_max = ?, update_rhythm = ?, red_lines = ?, editor_taste = ?, hot_genres = ?, signing_threshold = ?, hooks = ?, pitfalls = ?, is_builtin = 0, updated_at = ? WHERE id = ?'
      ).run(...(values as never[]), Number(existing.id))
    } else {
      db.prepare(
        'INSERT INTO platform_profiles (name, audience, pay_model, chapter_words_min, chapter_words_max, update_rhythm, red_lines, editor_taste, hot_genres, signing_threshold, hooks, pitfalls, is_builtin, updated_at, code) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)'
      ).run(...(values as never[]), code)
    }
  }
  return getPlatformByCode(code) as PlatformView
}

export function deletePlatform(id: number): void {
  getDb().prepare('DELETE FROM platform_profiles WHERE id = ?').run(id)
}

export function resetPlatform(code: string): PlatformView | null {
  const db = getDb()
  const seed = PLATFORM_SEEDS.find((s) => s.code === code)
  if (!seed) return null
  const existing = db.prepare('SELECT id FROM platform_profiles WHERE code = ?').get(code) as Row | undefined
  if (existing) db.prepare('DELETE FROM platform_profiles WHERE id = ?').run(Number(existing.id))
  insertSeed(seed)
  return getPlatformByCode(code)
}

export function resetAllPlatforms(): number {
  getDb().prepare('DELETE FROM platform_profiles').run()
  for (const seed of PLATFORM_SEEDS) insertSeed(seed)
  return PLATFORM_SEEDS.length
}

export function exportPlatforms(): string {
  const platforms = listPlatforms().map((p) => ({
    code: p.code,
    name: p.name,
    audience: p.audience,
    payModel: p.payModel,
    chapterWordsMin: p.chapterWordsMin,
    chapterWordsMax: p.chapterWordsMax,
    updateRhythm: p.updateRhythm,
    redLines: p.redLines,
    editorTaste: p.editorTaste,
    hotGenres: p.hotGenres,
    signingThreshold: p.signingThreshold,
    hooks: p.hooks,
    pitfalls: p.pitfalls,
  }))
  return JSON.stringify({ version: 1, platforms }, null, 2)
}

export function importPlatforms(json: string): number {
  const parsed = JSON.parse(json) as { platforms?: PlatformInput[] }
  const list = Array.isArray(parsed.platforms) ? parsed.platforms : []
  if (!list.length) throw new Error('JSON 里没有 platforms 数组')
  let count = 0
  for (const p of list) {
    if (!p?.code || !p?.name) continue
    savePlatform(p)
    count += 1
  }
  return count
}

/** 平台口味包：默认值在 shared/platformTaste.ts，作者改过的覆盖存在 taste_json。 */
export function getTaste(code: string | null | undefined): PlatformTaste {
  const keyCode = String(code ?? '').trim()
  if (!keyCode) return defaultTaste('other')
  const row = getDb().prepare('SELECT taste_json FROM platform_profiles WHERE code = ?').get(keyCode) as Row | undefined
  const raw = row ? str(row, 'taste_json') : null
  if (!raw) return defaultTaste(keyCode)
  try {
    return mergeTaste(keyCode, JSON.parse(raw) as Partial<PlatformTaste>)
  } catch {
    return defaultTaste(keyCode)
  }
}

export function saveTaste(code: string, patch: Partial<PlatformTaste>): PlatformTaste {
  const keyCode = requireText(code, '平台代码')
  const current = getTaste(keyCode)
  const next = mergeTaste(keyCode, { ...current, ...patch })
  const row = getDb().prepare('SELECT id FROM platform_profiles WHERE code = ?').get(keyCode) as Row | undefined
  if (!row) throw new Error('找不到平台档案：' + keyCode)
  // 只存和默认值不一样的字段，作者哪天改回去，JSON 里也不会留垃圾
  const base = defaultTaste(keyCode)
  const diff: Record<string, unknown> = {}
  const keys: (keyof PlatformTaste)[] = ['beatEvery', 'beatsPerChapter', 'dialogueRatio', 'maxParagraphLines', 'hook', 'openingBeats', 'tasteLine']
  for (const k of keys) {
    if (JSON.stringify(next[k]) !== JSON.stringify(base[k])) diff[k] = next[k]
  }
  const json = Object.keys(diff).length ? JSON.stringify(diff) : null
  getDb()
    .prepare('UPDATE platform_profiles SET taste_json = ?, updated_at = ? WHERE id = ?')
    .run(json, nowIso(), int(row, 'id'))
  return next
}

export function resetTaste(code: string): PlatformTaste {
  const keyCode = requireText(code, '平台代码')
  getDb().prepare('UPDATE platform_profiles SET taste_json = NULL, updated_at = ? WHERE code = ?').run(nowIso(), keyCode)
  return defaultTaste(keyCode)
}
