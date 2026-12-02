// 授权码的编码与验签。
//
// 格式：XYUE1.<payload>.<signature>
//   payload   = base64url(紧凑 JSON)，包含到期日、档位、唯一序号
//   signature = base64url(Ed25519 签名)
//
// 为什么这样设计：
//   · 客户端只有公钥 → 任何人都伪造不出授权码，只能改代码绕过（那是另一个问题）
//   · 到期日写在签名里 → 用户改本地时间没用
//   · 不绑机器 → 换电脑只要重新粘贴同一个码
import { createPublicKey, verify as cryptoVerify } from 'node:crypto'
import { LICENSE_PREFIX, LICENSE_PUBLIC_KEY_PEM } from './keys'

export interface LicensePayload {
  /** 授权码唯一序号，对账用 */
  id: string
  /** 到期日 YYYY-MM-DD */
  exp: string
  /** 档位标记，目前只用 std；留着以后区分版本 */
  tier: string
  /** 签发日 YYYY-MM-DD */
  iat: string
  /** 备注（买家标识），不参与判断 */
  note?: string
}

export interface VerifyResult {
  ok: boolean
  payload?: LicensePayload
  reason?: string
}

export function b64uEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function b64uDecode(s: string): Buffer {
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
}

/** 把授权码里的空白和换行去掉 —— 用户从微信/邮件复制时常常带换行。 */
export function normalizeCode(raw: string): string {
  return String(raw).replace(/[\s\u3000]+/g, '')
}

export function verifyLicense(rawCode: string): VerifyResult {
  const code = normalizeCode(rawCode)
  if (!code) return { ok: false, reason: '授权码是空的' }
  const parts = code.split('.')
  if (parts.length !== 3) return { ok: false, reason: '授权码格式不对（应该有三段，用点分隔）' }
  const [prefix, payloadPart, sigPart] = parts
  if (prefix !== LICENSE_PREFIX) {
    return { ok: false, reason: '授权码前缀不对，应该是 ' + LICENSE_PREFIX + ' 开头。可能复制不完整，或者这不是本软件的授权码。' }
  }
  let payload: LicensePayload
  try {
    payload = JSON.parse(b64uDecode(payloadPart).toString('utf8')) as LicensePayload
  } catch {
    return { ok: false, reason: '授权码内容损坏（无法解析）' }
  }
  if (!payload?.id || !payload?.exp) return { ok: false, reason: '授权码内容不完整' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.exp)) return { ok: false, reason: '授权码里的到期日格式不对' }
  let sigOk = false
  try {
    const pub = createPublicKey(LICENSE_PUBLIC_KEY_PEM)
    sigOk = cryptoVerify(null, Buffer.from(payloadPart, 'utf8'), pub, b64uDecode(sigPart))
  } catch {
    sigOk = false
  }
  if (!sigOk) return { ok: false, reason: '授权码签名校验失败 —— 这个码不是官方签发的，或者被改过' }
  return { ok: true, payload }
}

/** 到期日当天 23:59:59 之前都算有效（按本地时区）。 */
export function expiryDate(payload: LicensePayload): Date {
  const [y, m, d] = payload.exp.split('-').map(Number)
  return new Date(y, m - 1, d, 23, 59, 59, 999)
}

export function daysUntil(target: Date, now = new Date()): number {
  return Math.ceil((target.getTime() - now.getTime()) / 86400000)
}
