// OpenAI 兼容接口客户端。一个实现打通 DeepSeek / Kimi / 通义 / 硅基流动 / 本地 vLLM / Ollama。
import { getDb, type Row } from '../db'
import { findModelEntry } from '../../shared/modelCatalog'
import { getProviderSecret, listRoleBindings } from './store'
import { assertAiAllowed } from '../license/state'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface ChatOptions {
  /** models.id；不给则按 role 查绑定，再不给就用第一个可用模型 */
  modelRef?: number | null
  role?: string
  temperature?: number
  maxTokens?: number
  signal?: AbortSignal
  /** 跳过授权检查。只有「测试连接」这种不该被授权影响的操作才用它 */
  bypassLicense?: boolean
}

export interface ResolvedModel {
  modelRef: number
  providerId: number
  providerName: string
  kind: string
  baseUrl: string
  apiKey: string
  modelId: string
  displayName: string
  supportsStream: boolean
}

export interface ChatResult {
  text: string
  promptTokens: number
  completionTokens: number
  model: ResolvedModel
  /** 供应商返回的结束原因。'length' 表示被输出上限截断了 —— 这会让章节突然断掉 */
  finishReason: string | null
}

export function applyTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, key: string) => {
    const v = vars[key]
    return v == null ? '' : String(v)
  })
}

function rowToResolved(r: Row, apiKey: string): ResolvedModel {
  return {
    modelRef: Number(r.id),
    providerId: Number(r.provider_id),
    providerName: String(r.provider_name),
    kind: String(r.kind),
    baseUrl: String(r.base_url),
    apiKey,
    modelId: String(r.model_id),
    displayName: String(r.display_name),
    supportsStream: Number(r.supports_stream) === 1,
  }
}

const JOIN = 'SELECT m.*, p.name AS provider_name, p.kind AS kind, p.base_url AS base_url FROM models m JOIN providers p ON p.id = m.provider_id'

function loadModel(modelRef: number): ResolvedModel | null {
  const r = getDb().prepare(JOIN + ' WHERE m.id = ? AND m.enabled = 1 AND p.enabled = 1').get(modelRef) as Row | undefined
  if (!r) return null
  const secret = getProviderSecret(Number(r.provider_id))
  if (!secret) return null
  return rowToResolved(r, secret.apiKey)
}

export function resolveModel(opts: ChatOptions = {}): ResolvedModel {
  if (opts.modelRef) {
    const m = loadModel(opts.modelRef)
    if (m) return m
  }
  if (opts.role) {
    const binding = listRoleBindings().find((b) => b.role === opts.role)
    if (binding?.modelRef) {
      const m = loadModel(binding.modelRef)
      if (m) return m
    }
  }
  const first = getDb().prepare(JOIN + ' WHERE m.enabled = 1 AND p.enabled = 1 ORDER BY m.id LIMIT 1').get() as Row | undefined
  if (first) {
    const secret = getProviderSecret(Number(first.provider_id))
    if (secret) return rowToResolved(first, secret.apiKey)
  }
  throw new Error('还没有可用的模型，请先到「后台设置」里添加模型供应商与模型')
}

export function defaultParamsFor(role?: string): { temperature: number; maxTokens: number | null } {
  const binding = role ? listRoleBindings().find((b) => b.role === role) : undefined
  return {
    temperature: binding?.temperature ?? 0.8,
    maxTokens: binding?.maxTokens ?? null,
  }
}

function endpoint(model: ResolvedModel, path: string): string {
  return model.baseUrl.replace(/\/+$/, '') + path
}

function headersFor(model: ResolvedModel): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (model.apiKey) h.Authorization = 'Bearer ' + model.apiKey
  return h
}

// 有些模型不接受 temperature：推理模型（deepseek-reasoner、豆包深度思考等）只允许
// temperature = 1，直接报 400 `temperature only 1 is allowed for this model`；
// 还有的网关干脆把这个参数当非法参数。这种情况下整条链路（生成/评审/复盘）都会挂，
// 而用户根本没填过 temperature —— 是我们自己加的。所以这里做两件事：
//   1. 记住哪个模型不吃温度（存进 settings，重启也记得），之后发请求就不带这个字段；
//   2. 第一次撞上 400 时自动去掉温度重发一次，让用户无感。
const TEMP_REJECT_KEY = 'llm_no_temperature_models'
let tempRejectedCache: Set<string> | null = null

function modelKey(model: ResolvedModel): string {
  return model.baseUrl.replace(/\/+$/, '') + '|' + model.modelId
}

function rejectedTempModels(): Set<string> {
  if (tempRejectedCache) return tempRejectedCache
  const set = new Set<string>()
  try {
    const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(TEMP_REJECT_KEY) as Row | undefined
    if (row) {
      const arr = JSON.parse(String(row.value)) as unknown
      if (Array.isArray(arr)) for (const k of arr) set.add(String(k))
    }
  } catch {
    // 没有 settings 表 / 解析失败都不影响主流程，最坏情况是多试一次
  }
  tempRejectedCache = set
  return set
}

function markTempRejected(model: ResolvedModel): void {
  const set = rejectedTempModels()
  const key = modelKey(model)
  if (set.has(key)) return
  set.add(key)
  try {
    getDb()
      .prepare(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
      )
      .run(TEMP_REJECT_KEY, JSON.stringify(Array.from(set)), new Date().toISOString())
  } catch {
    // 存不下去也不影响本次重试
  }
}

function isTemperatureRejection(status: number, detail: string): boolean {
  if (status !== 400 && status !== 422) return false
  return /temperature/i.test(detail)
}

function httpError(status: number, detail: string): Error {
  const trimmed = detail.slice(0, 500)
  if (/temperature/i.test(trimmed)) {
    return new Error(
      '这个模型不接受 temperature 参数（已自动去掉重试仍然失败）。可到「后台设置 → 角色绑定」把它单独绑一个模型，或换一个普通对话模型：HTTP ' +
        status +
        '：' +
        trimmed
    )
  }
  return new Error('请求失败 HTTP ' + status + '：' + trimmed)
}

function buildBody(model: ResolvedModel, messages: ChatMessage[], opts: ChatOptions, stream: boolean, withTemperature: boolean): string {
  const params = defaultParamsFor(opts.role)
  const body: Record<string, unknown> = {
    model: model.modelId,
    messages,
    stream,
  }
  if (withTemperature) body.temperature = opts.temperature ?? params.temperature
  const maxTokens = opts.maxTokens ?? params.maxTokens
  if (maxTokens && maxTokens > 0) body.max_tokens = maxTokens
  return JSON.stringify(body)
}

/** 发一次 chat/completions；撞上「不接受 temperature」自动剥掉参数重发一次 */
async function postChat(model: ResolvedModel, messages: ChatMessage[], opts: ChatOptions, stream: boolean): Promise<Response> {
  const url = endpoint(model, '/chat/completions')
  // 内置知识库已经写明的（火山深度思考、GPT-5 系列等只吃温度 1）就不必先撞一次 400
  const knownOnlyOne = findModelEntry(model.modelId)?.temp === 'only-1'
  let withTemperature = !knownOnlyOne && !rejectedTempModels().has(modelKey(model))
  let res = await fetch(url, {
    method: 'POST',
    headers: headersFor(model),
    body: buildBody(model, messages, opts, stream, withTemperature),
    signal: opts.signal,
  })
  if (!res.ok && withTemperature) {
    const detail = await res.text().catch(() => '')
    if (isTemperatureRejection(res.status, detail)) {
      markTempRejected(model)
      res = await fetch(url, {
        method: 'POST',
        headers: headersFor(model),
        body: buildBody(model, messages, opts, stream, false),
        signal: opts.signal,
      })
      if (!res.ok) throw httpError(res.status, await res.text().catch(() => ''))
      return res
    }
    throw httpError(res.status, detail)
  }
  if (!res.ok) throw httpError(res.status, await res.text().catch(() => ''))
  return res
}

export async function chat(messages: ChatMessage[], opts: ChatOptions = {}): Promise<ChatResult> {
  if (!opts.bypassLicense) assertAiAllowed()
  const model = resolveModel(opts)
  const res = await postChat(model, messages, opts, false)
  const json = (await res.json()) as Record<string, any>
  const text = String(json?.choices?.[0]?.message?.content ?? '')
  const finishReason = json?.choices?.[0]?.finish_reason == null ? null : String(json.choices[0].finish_reason)
  return {
    text,
    promptTokens: Number(json?.usage?.prompt_tokens ?? 0),
    completionTokens: Number(json?.usage?.completion_tokens ?? 0),
    model,
    finishReason,
  }
}

export async function chatStream(
  messages: ChatMessage[],
  opts: ChatOptions,
  onDelta: (delta: string) => void
): Promise<ChatResult> {
  if (!opts.bypassLicense) assertAiAllowed()
  const model = resolveModel(opts)
  const res = await postChat(model, messages, opts, true)
  if (!res.body) throw new Error('响应没有可读流')

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let rawAll = ''
  let sawSse = false
  let text = ''
  let promptTokens = 0
  let completionTokens = 0
  let finishReason: string | null = null

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const chunk = decoder.decode(value, { stream: true })
    rawAll += chunk
    buffer += chunk
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const raw of lines) {
      const line = raw.trim()
      if (!line.startsWith('data:')) continue
      sawSse = true
      const payload = line.slice(5).trim()
      if (!payload || payload === '[DONE]') continue
      let parsed: any
      try {
        parsed = JSON.parse(payload)
      } catch {
        continue
      }
      const delta = parsed?.choices?.[0]?.delta?.content
      if (typeof delta === 'string' && delta) {
        text += delta
        onDelta(delta)
      }
      const fr = parsed?.choices?.[0]?.finish_reason
      if (typeof fr === 'string' && fr) finishReason = fr
      if (parsed?.usage) {
        promptTokens = Number(parsed.usage.prompt_tokens ?? promptTokens)
        completionTokens = Number(parsed.usage.completion_tokens ?? completionTokens)
      }
    }
  }
  // 有些网关即使请求 stream:true 也会直接返回一个普通 JSON。这时按非流式结果兜底，
  // 否则会静默返回空字符串，让上层以为是模型没输出。
  if (!sawSse && !text) {
    try {
      const json = JSON.parse(rawAll) as Record<string, any>
      const fallback = String(json?.choices?.[0]?.message?.content ?? '')
      if (fallback) {
        text = fallback
        onDelta(fallback)
        promptTokens = Number(json?.usage?.prompt_tokens ?? 0)
        completionTokens = Number(json?.usage?.completion_tokens ?? 0)
      }
    } catch {
      // 不是 JSON 就算了
    }
  }
  return { text, promptTokens, completionTokens, model, finishReason }
}

export interface TestResult {
  ok: boolean
  latencyMs: number
  message: string
  modelCount?: number
  sample?: string
}

/** 连接测试：先试 GET /models，不行再用一次极小的 chat 调用兜底。 */
export async function testConnection(input: {
  baseUrl: string
  apiKey: string
  modelId?: string
  kind?: string
}): Promise<TestResult> {
  const base = input.baseUrl.trim().replace(/\/+$/, '')
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (input.apiKey) headers.Authorization = 'Bearer ' + input.apiKey
  const started = Date.now()

  try {
    const res = await fetch(base + '/models', { headers, signal: AbortSignal.timeout(20000) })
    if (res.ok) {
      const json = (await res.json()) as { data?: unknown[] }
      const n = Array.isArray(json.data) ? json.data.length : 0
      return { ok: true, latencyMs: Date.now() - started, message: '连接成功（/models 可用）', modelCount: n }
    }
  } catch {
    // 忽略，走下面的 chat 兜底
  }

  if (!input.modelId) {
    return { ok: false, latencyMs: Date.now() - started, message: '无法连接：/models 不可用，且未指定模型无法进一步测试' }
  }

  try {
    const res = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: input.modelId,
        messages: [{ role: 'user', content: '请只回复两个字：连接' }],
        max_tokens: 16,
        stream: false,
      }),
      signal: AbortSignal.timeout(40000),
    })
    const body = await res.text()
    if (!res.ok) return { ok: false, latencyMs: Date.now() - started, message: 'HTTP ' + res.status + '：' + body.slice(0, 300) }
    const json = JSON.parse(body) as Record<string, any>
    return {
      ok: true,
      latencyMs: Date.now() - started,
      message: '连接成功（对话接口可用）',
      sample: String(json?.choices?.[0]?.message?.content ?? '').slice(0, 80),
    }
  } catch (error) {
    return { ok: false, latencyMs: Date.now() - started, message: '请求异常：' + (error as Error).message }
  }
}
