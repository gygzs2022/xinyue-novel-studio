// 模型接入的持久化层：供应商、模型、环节绑定、提示词模板。
// API Key 用 Electron safeStorage（Windows 上是 DPAPI）加密后存 BLOB，绝不落明文。
import { safeStorage } from 'electron'
import { getDb, nowIso, type Row } from '../db'

export interface ProviderView {
  id: number
  name: string
  kind: string
  baseUrl: string
  hasKey: boolean
  keyHint: string
  enabled: boolean
  createdAt: string
}

export interface ProviderInput {
  id?: number
  name: string
  kind: string
  baseUrl: string
  enabled?: boolean
}

export interface ProviderSecret {
  id: number
  name: string
  kind: string
  baseUrl: string
  apiKey: string
}

export interface ModelView {
  id: number
  providerId: number
  providerName: string
  modelId: string
  displayName: string
  contextWindow: number | null
  maxOutput: number | null
  supportsStream: boolean
  enabled: boolean
}

export interface ModelInput {
  id?: number
  providerId: number
  modelId: string
  displayName: string
  contextWindow?: number | null
  maxOutput?: number | null
  supportsStream?: boolean
  enabled?: boolean
}

export interface RoleBindingView {
  role: string
  modelRef: number | null
  temperature: number | null
  maxTokens: number | null
}

export interface PromptTemplateView {
  id: number
  role: string
  name: string
  systemPrompt: string
  userTemplate: string
  isDefault: boolean
  updatedAt: string
}

// ---------- 密钥 ----------

function assertEncryption(): void {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('系统加密不可用，拒绝以明文保存 API Key')
  }
}

function encryptKey(plain: string): Uint8Array {
  assertEncryption()
  return new Uint8Array(safeStorage.encryptString(plain))
}

function decryptKey(blob: unknown): string {
  if (blob == null) return ''
  try {
    const buf = Buffer.isBuffer(blob) ? blob : Buffer.from(blob as Uint8Array)
    return safeStorage.decryptString(buf)
  } catch {
    return ''
  }
}

function hintOf(key: string): string {
  if (!key) return ''
  return key.length <= 4 ? '****' : '****' + key.slice(-4)
}

function toProvider(r: Row): ProviderView {
  const key = decryptKey(r.api_key_enc)
  return {
    id: Number(r.id),
    name: String(r.name),
    kind: String(r.kind),
    baseUrl: String(r.base_url),
    hasKey: key.length > 0,
    keyHint: hintOf(key),
    enabled: Number(r.enabled) === 1,
    createdAt: String(r.created_at),
  }
}

// ---------- 供应商 ----------

export function listProviders(): ProviderView[] {
  const rows = getDb().prepare('SELECT * FROM providers ORDER BY id').all() as Row[]
  return rows.map(toProvider)
}

export function saveProvider(input: ProviderInput): ProviderView {
  const db = getDb()
  const enabled = input.enabled === false ? 0 : 1
  if (input.id) {
    db.prepare('UPDATE providers SET name = ?, kind = ?, base_url = ?, enabled = ? WHERE id = ?').run(
      input.name.trim(), input.kind, input.baseUrl.trim().replace(/\/+$/, ''), enabled, input.id
    )
    return toProvider(db.prepare('SELECT * FROM providers WHERE id = ?').get(input.id) as Row)
  }
  const info = db
    .prepare('INSERT INTO providers (name, kind, base_url, api_key_enc, enabled, created_at) VALUES (?, ?, ?, NULL, ?, ?)')
    .run(input.name.trim(), input.kind, input.baseUrl.trim().replace(/\/+$/, ''), enabled, nowIso())
  return toProvider(db.prepare('SELECT * FROM providers WHERE id = ?').get(Number(info.lastInsertRowid)) as Row)
}

export function deleteProvider(id: number): void {
  getDb().prepare('DELETE FROM providers WHERE id = ?').run(id)
}

export function setProviderKey(id: number, plain: string | null): ProviderView {
  const db = getDb()
  if (plain == null || plain === '') {
    db.prepare('UPDATE providers SET api_key_enc = NULL WHERE id = ?').run(id)
  } else {
    db.prepare('UPDATE providers SET api_key_enc = ? WHERE id = ?').run(encryptKey(plain), id)
  }
  return toProvider(db.prepare('SELECT * FROM providers WHERE id = ?').get(id) as Row)
}

/** 仅供主进程内部调用（发起请求时） */
export function getProviderSecret(id: number): ProviderSecret | null {
  const r = getDb().prepare('SELECT * FROM providers WHERE id = ?').get(id) as Row | undefined
  if (!r) return null
  return {
    id: Number(r.id),
    name: String(r.name),
    kind: String(r.kind),
    baseUrl: String(r.base_url),
    apiKey: decryptKey(r.api_key_enc),
  }
}

// ---------- 模型 ----------

function toModel(r: Row): ModelView {
  return {
    id: Number(r.id),
    providerId: Number(r.provider_id),
    providerName: String(r.provider_name ?? ''),
    modelId: String(r.model_id),
    displayName: String(r.display_name),
    contextWindow: r.context_window == null ? null : Number(r.context_window),
    maxOutput: r.max_output == null ? null : Number(r.max_output),
    supportsStream: Number(r.supports_stream) === 1,
    enabled: Number(r.enabled) === 1,
  }
}

const MODEL_SELECT =
  'SELECT m.*, p.name AS provider_name FROM models m JOIN providers p ON p.id = m.provider_id ORDER BY p.id, m.id'

export function listModels(): ModelView[] {
  return (getDb().prepare(MODEL_SELECT).all() as Row[]).map(toModel)
}

export function saveModel(input: ModelInput): ModelView {
  const db = getDb()
  const stream = input.supportsStream === false ? 0 : 1
  const enabled = input.enabled === false ? 0 : 1
  if (input.id) {
    db.prepare(
      'UPDATE models SET model_id = ?, display_name = ?, context_window = ?, max_output = ?, supports_stream = ?, enabled = ? WHERE id = ?'
    ).run(input.modelId.trim(), input.displayName.trim(), input.contextWindow ?? null, input.maxOutput ?? null, stream, enabled, input.id)
    const r = db
      .prepare('SELECT m.*, p.name AS provider_name FROM models m JOIN providers p ON p.id = m.provider_id WHERE m.id = ?')
      .get(input.id) as Row
    return toModel(r)
  }
  const info = db
    .prepare(
      'INSERT INTO models (provider_id, model_id, display_name, context_window, max_output, supports_stream, enabled) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(input.providerId, input.modelId.trim(), input.displayName.trim(), input.contextWindow ?? null, input.maxOutput ?? null, stream, enabled)
  const r = db
    .prepare('SELECT m.*, p.name AS provider_name FROM models m JOIN providers p ON p.id = m.provider_id WHERE m.id = ?')
    .get(Number(info.lastInsertRowid)) as Row
  return toModel(r)
}

export function deleteModel(id: number): void {
  getDb().prepare('DELETE FROM models WHERE id = ?').run(id)
}

// ---------- 环节绑定 ----------

export function listRoleBindings(): RoleBindingView[] {
  const rows = getDb().prepare('SELECT * FROM role_bindings').all() as Row[]
  return rows.map((r) => ({
    role: String(r.role),
    modelRef: r.model_ref == null ? null : Number(r.model_ref),
    temperature: r.temperature == null ? null : Number(r.temperature),
    maxTokens: r.max_tokens == null ? null : Number(r.max_tokens),
  }))
}

export function saveRoleBinding(input: RoleBindingView): void {
  getDb()
    .prepare(
      'INSERT INTO role_bindings (role, model_ref, temperature, max_tokens) VALUES (?, ?, ?, ?) ' +
        'ON CONFLICT(role) DO UPDATE SET model_ref = excluded.model_ref, temperature = excluded.temperature, max_tokens = excluded.max_tokens'
    )
    .run(input.role, input.modelRef ?? null, input.temperature ?? null, input.maxTokens ?? null)
}

// ---------- 提示词模板 ----------

function toPrompt(r: Row): PromptTemplateView {
  return {
    id: Number(r.id),
    role: String(r.role),
    name: String(r.name),
    systemPrompt: String(r.system_prompt),
    userTemplate: String(r.user_template),
    isDefault: Number(r.is_default) === 1,
    updatedAt: String(r.updated_at),
  }
}

export function listPromptTemplates(): PromptTemplateView[] {
  return (getDb().prepare('SELECT * FROM prompt_templates ORDER BY id').all() as Row[]).map(toPrompt)
}

export function savePromptTemplate(input: {
  role: string
  name: string
  systemPrompt: string
  userTemplate: string
}): PromptTemplateView {
  const db = getDb()
  const existing = db.prepare('SELECT id FROM prompt_templates WHERE role = ?').get(input.role) as Row | undefined
  if (existing) {
    db.prepare('UPDATE prompt_templates SET name = ?, system_prompt = ?, user_template = ?, is_default = 0, updated_at = ? WHERE role = ?').run(
      input.name, input.systemPrompt, input.userTemplate, nowIso(), input.role
    )
    return toPrompt(db.prepare('SELECT * FROM prompt_templates WHERE role = ?').get(input.role) as Row)
  }
  db.prepare('INSERT INTO prompt_templates (role, name, system_prompt, user_template, is_default, updated_at) VALUES (?, ?, ?, ?, 0, ?)').run(
    input.role, input.name, input.systemPrompt, input.userTemplate, nowIso()
  )
  return toPrompt(db.prepare('SELECT * FROM prompt_templates WHERE role = ?').get(input.role) as Row)
}
