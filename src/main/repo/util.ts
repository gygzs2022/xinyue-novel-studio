// 仓库层公用的小工具。
import type { Row } from '../db'

export function toJson(value: unknown): string | null {
  if (value == null) return null
  return JSON.stringify(value)
}

export function parseJson<T>(text: unknown, fallback: T): T {
  if (typeof text !== 'string' || text.length === 0) return fallback
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}

export function str(r: Row, key: string): string | null {
  const v = r[key]
  return v == null ? null : String(v)
}

export function num(r: Row, key: string): number | null {
  const v = r[key]
  if (v == null) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export function int(r: Row, key: string, fallback = 0): number {
  return num(r, key) ?? fallback
}

export function bool(r: Row, key: string): boolean {
  return int(r, key) === 1
}

export function trimOrNull(v: string | null | undefined): string | null {
  if (v == null) return null
  const t = String(v).trim()
  return t.length ? t : null
}

export function requireText(v: string | null | undefined, field: string): string {
  const t = (v ?? '').trim()
  if (!t) throw new Error(field + '不能为空')
  return t
}
