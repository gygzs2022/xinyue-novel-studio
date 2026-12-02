// AI 味检测（腾讯云 EdgeOne Makers · 朱雀）。
//
// 为什么需要它：软件里有「去 AI 味」润色和一套去 AI 味规则，但**没有任何度量**。
// 润完看着顺眼了，不代表真的更像人写的。朱雀提供逐段置信度，可以：
//   · 给正文一个可比的分数（润色前后对比）
//   · 精确指出哪几段最像 AI，只改那几段
//   · 定稿前兜一道底
//
// 注意：朱雀跟番茄/起点编辑用的不是同一个工具，分数降下来只代表「更像人写的」，
// 不代表平台一定判过。这里不做任何超额承诺。
import { safeStorage } from 'electron'
import { getDb, nowIso, type Row } from '../db'

const NL = String.fromCharCode(10)

export const DEFAULT_ENDPOINT = 'https://ai-gateway.edgeone.link/v1/providers/zhuque-text/classify'
const K_ENDPOINT = 'aidetect_endpoint'
const K_KEY = 'aidetect_key_enc'
const K_THRESHOLD = 'aidetect_threshold'
/** 上次被拒（401/403）的时间。十分钟内不再重试，免得每次定稿都白打一次网络。 */
const K_AUTH_FAIL = 'aidetect_auth_failed_at'
const AUTH_RETRY_MS = 10 * 60 * 1000

export interface AidetectConfig {
  endpoint: string
  hasKey: boolean
  keyHint: string
  /** 超过这个百分比就算 AI 味重，默认 30 */
  threshold: number
}

function readSetting(key: string): string | null {
  const r = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as Row | undefined
  return r ? String(r.value) : null
}

function writeSetting(key: string, value: string | null): void {
  const db = getDb()
  if (value == null) {
    db.prepare('DELETE FROM settings WHERE key = ?').run(key)
    return
  }
  db.prepare(
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  ).run(key, value, nowIso())
}

function encryptKey(plain: string): string {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('当前系统不支持加密存储，无法保存密钥')
  return safeStorage.encryptString(plain).toString('base64')
}

function decryptKey(encoded: string): string {
  return safeStorage.decryptString(Buffer.from(encoded, 'base64'))
}

export function getConfig(): AidetectConfig {
  let hasKey = false
  let keyHint = ''
  const enc = readSetting(K_KEY)
  if (enc) {
    try {
      const plain = decryptKey(enc)
      hasKey = plain.length > 0
      keyHint = plain.length > 8 ? plain.slice(0, 4) + '…' + plain.slice(-4) : '****'
    } catch {
      hasKey = false
    }
  }
  const threshold = Number(readSetting(K_THRESHOLD) ?? '30')
  return {
    endpoint: readSetting(K_ENDPOINT) || DEFAULT_ENDPOINT,
    hasKey,
    keyHint,
    threshold: Number.isFinite(threshold) ? threshold : 30,
  }
}

export function saveConfig(input: { endpoint?: string; apiKey?: string; threshold?: number }): AidetectConfig {
  if (input.endpoint != null) writeSetting(K_ENDPOINT, input.endpoint.trim() || null)
  if (input.threshold != null && Number.isFinite(input.threshold)) {
    writeSetting(K_THRESHOLD, String(Math.max(0, Math.min(100, input.threshold))))
  }
  if (input.apiKey != null) {
    const plain = input.apiKey.trim()
    writeSetting(K_KEY, plain ? encryptKey(plain) : null)
  }
  // 只要作者动过这个面板（换 Key 或改地址），就撤销上次的失败记录，允许立刻重试
  writeSetting(K_AUTH_FAIL, null)
  return getConfig()
}

function secretKey(): string {
  const enc = readSetting(K_KEY)
  if (!enc) throw new Error('还没有填 AI 味检测的 API Key。去「后台设置 → AI 味检测」里填。')
  return decryptKey(enc)
}

/** 原始响应里的分数口径。 */
export interface ScoreParts {
  percent: number
  /** 取的哪个字段，出问题时要靠它排查 */
  field: string
}

/**
 * 从响应里取「有多像 AI」的分数（0-100）。
 *
 * 朱雀文档只给了字段名没给方向说明，所以这里按最常见的语义取 softmax_confidence，
 * 并把取的字段名一起返回。原始响应也会入库 ——
 * 第一次拿真实样本跑完如果发现方向反了，改这一个函数就行。
 */
export function scoreOf(payload: Record<string, unknown> | null | undefined): ScoreParts {
  if (!payload) return { percent: 0, field: 'none' }
  const c = Number((payload as Record<string, unknown>).softmax_confidence)
  if (Number.isFinite(c) && c >= 0 && c <= 1) {
    return { percent: Math.round(c * 1000) / 10, field: 'softmax_confidence' }
  }
  const lr = (payload as Record<string, unknown>).labels_ratio as Record<string, unknown> | undefined
  if (lr) {
    const ai = Number(lr['1'] ?? 0) + Number(lr['2'] ?? 0)
    if (Number.isFinite(ai)) return { percent: Math.round(ai * 1000) / 10, field: 'labels_ratio[1+2]' }
  }
  return { percent: 0, field: 'none' }
}

export interface DetectSegment {
  text: string
  percent: number
  order: number
  position: [number, number] | null
}

export interface DetectResult {
  percent: number
  field: string
  threshold: number
  isAi: boolean
  segments: DetectSegment[]
  usage: number | null
  raw: unknown
}

/**
 * 把 HTTP 失败翻译成人看得懂、并且能照做的话。
 *
 * 这里不是「检测失败」而已 —— 它是可选项，失败绝不该吓到作者，
 * 所以每种状态码都写清楚：原因 + 去哪修 + 不影响什么。
 */
export function friendlyError(status: number, body: string): string {
  const snippet = body.replace(/\s+/g, ' ').slice(0, 160)
  if (status === 401 || status === 403) {
    return (
      'AI 味检测的 Key 被拒了（HTTP ' +
      status +
      '）。这一步是可选的，不影响写作 —— 去「后台设置 → AI 味检测」重新填一个朱雀 Key 就恢复。' +
      NL +
      '接口原话：' +
      snippet
    )
  }
  if (status === 429) {
    return (
      'AI 味检测的额度用完了，或者调用太频繁（HTTP 429）。这一步是可选的，不影响写作，过一会儿或换一个 Key 再试。' +
      NL +
      '接口原话：' +
      snippet
    )
  }
  if (status >= 500) {
    return (
      'AI 味检测的服务端出错了（HTTP ' + status + '），多半是对方临时故障，过一会儿再试。这一步是可选的，不影响写作。' + NL +
      '接口原话：' +
      snippet
    )
  }
  if (status === 404) {
    return 'AI 味检测的接口地址不对（HTTP 404）。去「后台设置 → AI 味检测」点「恢复默认地址」试试。' + NL + '接口原话：' + snippet
  }
  return '检测接口返回 HTTP ' + status + '：' + snippet
}

async function callDetect(text: string, perSegment: boolean): Promise<Record<string, unknown>> {
  const cfg = getConfig()
  const key = secretKey()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 60000)
  try {
    const res = await fetch(cfg.endpoint, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text, is_merge: !perSegment }),
      signal: controller.signal,
    })
    const bodyText = await res.text()
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) writeSetting(K_AUTH_FAIL, nowIso())
      throw new Error(friendlyError(res.status, bodyText))
    }
    writeSetting(K_AUTH_FAIL, null)
    try {
      return JSON.parse(bodyText) as Record<string, unknown>
    } catch {
      throw new Error('检测接口返回的不是 JSON：' + bodyText.slice(0, 200))
    }
  } finally {
    clearTimeout(timer)
  }
}

/** 检测一段文本。默认按段落返回，便于精确定位。 */
export async function detectAi(text: string, opts?: { perSegment?: boolean }): Promise<DetectResult> {
  const plain = text.replace(/\s/g, '')
  if (plain.length < 50) throw new Error('文本太短（不足 50 字），检测结果没有参考价值')
  // 朱雀是按 token 计费的，超长文本截断，避免一次烧掉大量额度
  const MAX = 12000
  const clipped = text.length > MAX ? text.slice(0, MAX) : text
  const cfg = getConfig()
  const failedAt = readSetting(K_AUTH_FAIL)
  if (failedAt) {
    const since = Date.now() - Date.parse(failedAt)
    if (Number.isFinite(since) && since >= 0 && since < AUTH_RETRY_MS) {
      const mins = Math.max(1, Math.round((AUTH_RETRY_MS - since) / 60000))
      throw new Error(
        'AI 味检测的 Key 仍然无效（刚失败过，' + mins + ' 分钟后再自动重试；换 Key 会立刻重试）。这一步是可选的，不影响写作。'
      )
    }
    writeSetting(K_AUTH_FAIL, null)
  }
  const raw = await callDetect(clipped, opts?.perSegment !== false)
  const score = scoreOf(raw)
  const segs = Array.isArray(raw.segment_labels)
    ? (raw.segment_labels as Record<string, unknown>[])
        .map((s) => {
          const p = scoreOf({ softmax_confidence: s.conf })
          const pos = Array.isArray(s.position) ? s.position : null
          return {
            text: String(s.text ?? ''),
            percent: p.percent,
            order: Number(s.order ?? 0),
            position: pos && pos.length === 2 ? ([Number(pos[0]), Number(pos[1])] as [number, number]) : null,
          }
        })
        .filter((s) => s.text.trim())
        .sort((a, b) => a.order - b.order)
    : []
  const usage = Number((raw.usage as Record<string, unknown> | undefined)?.total_tokens ?? 0) || null
  return {
    percent: score.percent,
    field: score.field,
    threshold: cfg.threshold,
    isAi: score.percent >= cfg.threshold,
    segments: segs,
    usage,
    raw,
  }
}

export function logDetect(
  projectId: number | null,
  chapterId: number | null,
  stage: string,
  result: DetectResult
): void {
  getDb()
    .prepare(
      'INSERT INTO ai_detect_logs (project_id, chapter_id, stage, percent, threshold, is_ai, segments, raw, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      projectId,
      chapterId,
      stage,
      result.percent,
      result.threshold,
      result.isAi ? 1 : 0,
      JSON.stringify(result.segments),
      JSON.stringify(result.raw),
      nowIso()
    )
}

export interface DetectLogRow {
  id: number
  chapterId: number | null
  stage: string
  percent: number
  threshold: number
  isAi: boolean
  createdAt: string
}

export function listDetectLogs(chapterId: number): DetectLogRow[] {
  return (getDb().prepare('SELECT * FROM ai_detect_logs WHERE chapter_id = ? ORDER BY id DESC LIMIT 20').all(chapterId) as Row[]).map(
    (r) => ({
      id: Number(r.id),
      chapterId: r.chapter_id == null ? null : Number(r.chapter_id),
      stage: String(r.stage),
      percent: Number(r.percent),
      threshold: Number(r.threshold),
      isAi: Number(r.is_ai) === 1,
      createdAt: String(r.created_at),
    })
  )
}

/** 测试连接：用一段固定文本打一次，确认 Key 和地址都通。 */
export async function testConnection(): Promise<{ ok: boolean; message: string; raw?: unknown }> {
  try {
    const cfg = getConfig()
    const raw = await callDetect('这是一段用于测试连接的文本，用来确认接口地址与密钥是否可用。', true)
    const score = scoreOf(raw)
    logDetect(null, null, 'test', {
      percent: score.percent,
      field: score.field,
      threshold: cfg.threshold,
      isAi: score.percent >= cfg.threshold,
      segments: [],
      usage: null,
      raw,
    })
    return {
      ok: true,
      message: '连接成功。测试文本判定为 ' + score.percent + '%（字段 ' + score.field + '）',
      raw,
    }
  } catch (e) {
    return { ok: false, message: (e as Error).message }
  }
}
