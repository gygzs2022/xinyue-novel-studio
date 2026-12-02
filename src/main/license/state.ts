// 授权状态机：试用 → 到期 → 激活 → 到期。
//
// 试用防重置：起始时间同时记在两个地方，取最早的，缺一个就补一个。
//   1. 数据库 settings 表
//   2. 数据目录下的一个隐藏文件
// 这样删配置、清数据库都清不干净，改系统时间也没用（记的是已过去的天数，不是当前日期）。
import { existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { getDb, nowIso, type Row } from '../db'
import { resolveRootDir } from '../bootstrap'
import { daysUntil, expiryDate, normalizeCode, verifyLicense, type LicensePayload } from './format'

/** 试用天数 */
export const TRIAL_DAYS = 14

/** 离线宽限：连续联网失败的宽限次数，超过之后才提示需要联网校验。目前不做在线校验，留作扩展。 */
export const OFFLINE_GRACE_DAYS = 30

export type LicenseStatus = 'trial' | 'trial_expired' | 'active' | 'expired' | 'none'

export interface LicenseState {
  status: LicenseStatus
  /** 试用剩余天数（status === 'trial' 时有意义） */
  trialDaysLeft: number
  trialStartedAt: string | null
  /** 已激活的授权码负载 */
  license: LicensePayload | null
  /** 授权到期日 YYYY-MM-DD */
  expiresAt: string | null
  /** 授权剩余天数 */
  daysLeft: number | null
  /** AI 功能是否被锁 */
  aiLocked: boolean
  /** 给用户看的一句话 */
  message: string
}

const K_CODE = 'license_code'
const TRIAL_FILE = '.xinyue-trial'
/** 授权码本地保存（明文可接受：它本身就是公开凭证，谁看到都能用，但改不了到期日） */
const CODE_FILE = '.xinyue-license'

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

function trialFilePath(): string {
  return join(resolveRootDir(), TRIAL_FILE)
}

function codeFilePath(): string {
  return join(resolveRootDir(), CODE_FILE)
}

/**
 * 取试用起始时间：两边取最早的。
 * 为什么要「最早」—— 用户可能只删掉其中一处来重置试用，取最早就重置不了。
 */
function resolveTrialStart(): string | null {
  const fromDb = readSetting('trial_started_at')
  let fromFile: string | null = null
  try {
    if (existsSync(trialFilePath())) {
      const raw = readFileSync(trialFilePath(), 'utf8').trim()
      if (/^\d{4}-\d{2}-\d{2}/.test(raw)) fromFile = raw
    }
  } catch {
    // 读不到就当没有
  }
  if (!fromDb && !fromFile) {
    const now = nowIso()
    writeSetting('trial_started_at', now)
    try {
      writeFileSync(trialFilePath(), now, 'utf8')
    } catch {
      // 写不了文件也不影响主流程
    }
    return now
  }
  const earliest = !fromDb ? fromFile! : !fromFile ? fromDb : fromDb < fromFile ? fromDb : fromFile
  // 把两边补齐，下次删任何一边都还能还原
  if (!fromDb) writeSetting('trial_started_at', earliest)
  if (!fromFile) {
    try {
      writeFileSync(trialFilePath(), earliest, 'utf8')
    } catch {
      // 忽略
    }
  }
  return earliest
}

function readStoredCode(): string | null {
  const fromDb = readSetting(K_CODE)
  if (fromDb) return fromDb
  try {
    if (existsSync(codeFilePath())) {
      const raw = readFileSync(codeFilePath(), 'utf8').trim()
      if (raw) return raw
    }
  } catch {
    // 忽略
  }
  return null
}

function persistCode(code: string | null): void {
  writeSetting(K_CODE, code)
  try {
    if (code) writeFileSync(codeFilePath(), code, 'utf8')
    else if (existsSync(codeFilePath())) rmSync(codeFilePath(), { force: true })
  } catch {
    // 忽略
  }
}

/** 当前状态。所有界面都从这里读，不要各自算。 */
export function getLicenseState(): LicenseState {
  const stored = readStoredCode()
  if (stored) {
    const v = verifyLicense(stored)
    if (v.ok && v.payload) {
      const exp = expiryDate(v.payload)
      const left = daysUntil(exp)
      if (left >= 0) {
        return {
          status: 'active',
          trialDaysLeft: 0,
          trialStartedAt: readSetting('trial_started_at'),
          license: v.payload,
          expiresAt: v.payload.exp,
          daysLeft: left,
          aiLocked: false,
          message: left <= 15 ? '授权还剩 ' + left + ' 天，记得续费' : '已激活，有效期至 ' + v.payload.exp,
        }
      }
      return {
        status: 'expired',
        trialDaysLeft: 0,
        trialStartedAt: readSetting('trial_started_at'),
        license: v.payload,
        expiresAt: v.payload.exp,
        daysLeft: left,
        aiLocked: true,
        message: '授权已于 ' + v.payload.exp + ' 到期。已写的内容和导出不受影响，AI 生成需要续费。',
      }
    }
    // 本地存的码坏了（被手改过），当成没激活
  }

  const startedAt = resolveTrialStart()
  if (startedAt) {
    const started = new Date(startedAt)
    const elapsed = Math.floor((Date.now() - started.getTime()) / 86400000)
    const left = TRIAL_DAYS - elapsed
    if (left > 0) {
      return {
        status: 'trial',
        trialDaysLeft: left,
        trialStartedAt: startedAt,
        license: null,
        expiresAt: null,
        daysLeft: left,
        aiLocked: false,
        message: '试用中，还剩 ' + left + ' 天',
      }
    }
    return {
      status: 'trial_expired',
      trialDaysLeft: 0,
      trialStartedAt: startedAt,
      license: null,
      expiresAt: null,
      daysLeft: 0,
      aiLocked: true,
      message: '14 天试用已结束。已写的内容和导出不受影响，AI 生成需要激活。',
    }
  }
  return {
    status: 'none',
    trialDaysLeft: 0,
    trialStartedAt: null,
    license: null,
    expiresAt: null,
    daysLeft: null,
    aiLocked: true,
    message: '还没有激活',
  }
}

/** 激活。失败抛错，错误信息直接给用户看。 */
export function activateLicense(rawCode: string): LicenseState {
  const code = normalizeCode(rawCode)
  const v = verifyLicense(code)
  if (!v.ok || !v.payload) throw new Error(v.reason ?? '授权码无效')
  const exp = expiryDate(v.payload)
  if (daysUntil(exp) < 0) throw new Error('这个授权码已于 ' + v.payload.exp + ' 到期，不能使用')
  persistCode(code)
  return getLicenseState()
}

/** 取消激活（换码时用）。 */
export function deactivateLicense(): LicenseState {
  persistCode(null)
  return getLicenseState()
}

/** AI 功能门控：试用结束或授权到期就锁。 */
export function assertAiAllowed(): void {
  const s = getLicenseState()
  if (s.aiLocked) {
    throw new Error(
      s.message +
        String.fromCharCode(10) +
        '需要激活：后台设置 → 授权 → 粘贴授权码。已写的内容、导出、手动编辑都不受影响。'
    )
  }
}

export function isAiLocked(): boolean {
  return getLicenseState().aiLocked
}
