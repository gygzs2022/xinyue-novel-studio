#!/usr/bin/env node
// 授权码签发工具 —— 只在你自己电脑上跑，私钥不要外传。
//
// 用法：
//   node tools/license.mjs keygen                    生成一对新密钥（有旧密钥会拒绝，防手滑）
//   node tools/license.mjs issue --months 12         签发 12 个月
//   node tools/license.mjs issue --days 30 --note 张三
//   node tools/license.mjs issue --until 2027-12-31
//   node tools/license.mjs verify XYUE1.xxx.yyy      检查某个码
//   node tools/license.mjs list                      看已签发记录
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign as cryptoSign, verify as cryptoVerify } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const PRIV = join(ROOT, 'license-private.key')
const PUB = join(ROOT, 'license-public.key')
const LEDGER = join(ROOT, 'licenses.json')
const PREFIX = 'XYUE1'

function b64uEncode(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function b64uDecode(s) {
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
}
function ymd(d) {
  const p = (n) => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}
function today() { return ymd(new Date()) }
function addDays(days) { return ymd(new Date(Date.now() + days * 86400000)) }
function readLedger() {
  if (!existsSync(LEDGER)) return []
  try { return JSON.parse(readFileSync(LEDGER, 'utf8')) } catch { return [] }
}

const cmd = process.argv[2]

if (cmd === 'keygen') {
  if (existsSync(PRIV)) {
    console.error('已存在 license-private.key。')
    console.error('覆盖它会让【所有已发出的授权码全部失效】。')
    console.error('确定要换密钥，请先手动备份再删掉那个文件。')
    process.exit(1)
  }
  const kp = generateKeyPairSync('ed25519')
  writeFileSync(PRIV, kp.privateKey.export({ type: 'pkcs8', format: 'pem' }), 'utf8')
  const pubPem = kp.publicKey.export({ type: 'spki', format: 'pem' })
  writeFileSync(PUB, pubPem, 'utf8')
  console.log('已生成 license-private.key（保密）和 license-public.key')
  console.log('把公钥贴进 src/main/license/keys.ts：')
  console.log(pubPem)
  process.exit(0)
}

if (cmd === 'issue') {
  if (!existsSync(PRIV)) {
    console.error('找不到 license-private.key，先跑：node tools/license.mjs keygen')
    process.exit(1)
  }
  const args = process.argv.slice(3)
  const getArg = (name) => {
    const i = args.indexOf('--' + name)
    return i >= 0 ? args[i + 1] : undefined
  }
  const months = Number(getArg('months') || 0)
  const days = Number(getArg('days') || 0)
  const until = getArg('until')
  const note = getArg('note')
  let exp = until
  if (!exp) exp = days > 0 ? addDays(days) : addDays((months > 0 ? months : 12) * 30)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) {
    console.error('到期日格式不对，应该像 2027-12-31')
    process.exit(1)
  }
  const payload = { id: randomBytes(4).toString('hex').toUpperCase(), exp: exp, tier: 'std', iat: today() }
  if (note) payload.note = note
  const payloadPart = b64uEncode(Buffer.from(JSON.stringify(payload), 'utf8'))
  const priv = createPrivateKey(readFileSync(PRIV, 'utf8'))
  const code = PREFIX + '.' + payloadPart + '.' + b64uEncode(cryptoSign(null, Buffer.from(payloadPart, 'utf8'), priv))
  const rows = readLedger()
  rows.push(Object.assign({}, payload, { code: code }))
  writeFileSync(LEDGER, JSON.stringify(rows, null, 2), 'utf8')
  const left = Math.ceil((new Date(exp + 'T23:59:59').getTime() - Date.now()) / 86400000)
  console.log('')
  console.log('  序号：' + payload.id)
  console.log('  到期：' + exp + '（还有 ' + left + ' 天）')
  if (note) console.log('  备注：' + note)
  console.log('')
  console.log('  授权码（完整复制发给买家）：')
  console.log('')
  console.log('  ' + code)
  console.log('')
  process.exit(0)
}
if (cmd === 'verify') {
  const raw = (process.argv[3] || '').replace(/[\s\u3000]+/g, '')
  if (!raw) { console.error('用法：node tools/license.mjs verify 授权码'); process.exit(1) }
  const parts = raw.split('.')
  if (parts.length !== 3 || parts[0] !== PREFIX) { console.error('格式不对'); process.exit(1) }
  let payload
  try { payload = JSON.parse(b64uDecode(parts[1]).toString('utf8')) } catch { console.error('内容解析失败'); process.exit(1) }
  if (!existsSync(PUB)) { console.error('找不到 license-public.key'); process.exit(1) }
  let ok = false
  try { ok = cryptoVerify(null, Buffer.from(parts[1], 'utf8'), createPublicKey(readFileSync(PUB, 'utf8')), b64uDecode(parts[2])) } catch { ok = false }
  console.log(ok ? '签名有效' : '签名无效（不是官方签发或已被改动）')
  console.log('  序号：' + payload.id + '  到期：' + payload.exp + '  签发：' + payload.iat + (payload.note ? '  备注：' + payload.note : ''))
  const left = Math.ceil((new Date(payload.exp + 'T23:59:59').getTime() - Date.now()) / 86400000)
  console.log(left >= 0 ? '  距今还有 ' + left + ' 天' : '  已过期 ' + (-left) + ' 天')
  process.exit(ok ? 0 : 1)
}

if (cmd === 'list') {
  const rows = readLedger()
  if (!rows.length) { console.log('还没有签发过授权码'); process.exit(0) }
  console.log('共 ' + rows.length + ' 个：')
  for (const r of rows) {
    const left = Math.ceil((new Date(r.exp + 'T23:59:59').getTime() - Date.now()) / 86400000)
    console.log('  ' + r.id + '  到期 ' + r.exp + '  ' + (left < 0 ? '已过期' : '剩 ' + left + ' 天') + (r.note ? '  备注：' + r.note : ''))
  }
  process.exit(0)
}

console.log('用法：')
console.log('  node tools/license.mjs keygen')
console.log('  node tools/license.mjs issue --months 12 [--note 张三]')
console.log('  node tools/license.mjs issue --days 30')
console.log('  node tools/license.mjs issue --until 2027-12-31')
console.log('  node tools/license.mjs verify 授权码')
console.log('  node tools/license.mjs list')
