// 把要公开的源码整理到 .pub（可重复执行，保证每次发版上传的都是同一个白名单）
// 用法：node scripts/stage-pub.mjs
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const ROOT = process.cwd()
const OUT = join(ROOT, '.pub')

const DIRS = ['src', 'scripts', 'build', 'tools']
const FILES = [
  'package.json', 'package-lock.json', 'tsconfig.json',
  'electron.vite.config.ts', 'electron-builder.yml',
  'README.md', 'SPEC.md', 'CHANGELOG.md', 'LICENSE', 'license-public.key',
  '.npmrc', '.gitignore',
]

const DENY_NAME = [/\.db$/, /^\.dev/, /\.zip$/, /license-private\.key$/, /^licenses\.json$/, /^mkicon\.py$/]

// 用正则而不是裸子串，避免把 'sk-s'（内部标记）和 'sk-...'（占位符）当成密钥
const DENY_TEXT = [
  { re: /gygzs/i, why: '本机用户名' },
  { re: /AIreport/i, why: '本机项目路径' },
  { re: /C:\\+Users\\+gygzs/i, why: '本机绝对路径' },
  { re: /sk-[A-Za-z0-9]{16,}/, why: '疑似模型密钥' },
  { re: /gh[pousr]_[A-Za-z0-9]{20,}/, why: '疑似 GitHub token' },
  { re: /github_pat_[A-Za-z0-9_]{20,}/, why: '疑似 GitHub token' },
  { re: /BEGIN (RSA |EC )?PRIVATE KEY/, why: '私钥' },
  { re: /127\.0\.0\.1:180\d\d/, why: '本地测试服务地址' },
]

const SKIP_SCAN = ['scripts/stage-pub.mjs']

if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

for (const f of FILES) {
  const src = join(ROOT, f)
  if (!existsSync(src)) { console.log('跳过（不存在）:', f); continue }
  cpSync(src, join(OUT, f))
}
for (const d of DIRS) {
  const src = join(ROOT, d)
  if (!existsSync(src)) continue
  cpSync(src, join(OUT, d), {
    recursive: true,
    filter: (p) => !DENY_NAME.some((re) => re.test(p.split(sep).slice(-1)[0])),
  })
}

const files = []
;(function walk(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name)
    if (e.isDirectory()) walk(p)
    else files.push(p)
  }
})(OUT)

let bytes = 0
const leaks = []
for (const p of files) {
  const st = statSync(p)
  bytes += st.size
  const rel = relative(OUT, p).split(sep).join('/')
  if (st.size > 2 * 1024 * 1024) continue
  if (SKIP_SCAN.includes(rel)) continue
  const text = readFileSync(p, 'utf8')
  for (const rule of DENY_TEXT) {
    if (rule.re.test(text)) leaks.push(rel + ' → ' + rule.why)
  }
}

console.log('文件数:', files.length, '| 体积:', (bytes / 1024 / 1024).toFixed(2), 'MB')
if (leaks.length) {
  console.error('\n脱敏检查未通过，以下文件含敏感字符串：')
  for (const l of leaks) console.error('  ' + l)
  process.exit(1)
}
console.log('脱敏检查通过（' + DENY_TEXT.length + ' 类特征全部 0 命中）')
