// 一键发版：整理源码 → 推送 GitHub → 建 Release → 上传安装包
// 用法：
//   GITHUB_TOKEN=xxx node scripts/publish.mjs --repo VfeelStudio/xinyue-novel-studio --tag v3.6
//   可选：--asset "发布包/馨月的小说工坊-软件包-v3.6.zip"  --no-push  --backfill
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = process.cwd()
const API = 'https://api.github.com'
const UPLOAD = 'https://uploads.github.com'

const argv = process.argv.slice(2)
function arg(name, def) {
  const i = argv.indexOf('--' + name)
  return i >= 0 ? argv[i + 1] : def
}
const has = (name) => argv.includes('--' + name)

const REPO = arg('repo', 'VfeelStudio/xinyue-novel-studio')
let OWNER = REPO.split('/')[0]
const NAME = REPO.split('/')[1]
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))

if (has('dry-run')) {
  console.log(notesFor(arg('tag', 'v' + pkg.version)))
  process.exit(0)
}

const TOKEN = process.env.GITHUB_TOKEN
if (!TOKEN) { console.error('缺少 GITHUB_TOKEN 环境变量（https://github.com/settings/tokens/new?scopes=repo）'); process.exit(1) }

const headers = {
  Authorization: 'Bearer ' + TOKEN,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'xinyue-publisher',
}
async function api(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { json = { raw: text } }
  if (!res.ok) {
    const err = new Error(method + ' ' + path + ' -> ' + res.status + ' ' + (json?.message ?? text.slice(0, 200)))
    err.status = res.status
    err.json = json
    throw err
  }
  return json
}

function notesFor(tag) {
  const md = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8')
  const lines = md.split('\n')
  const start = lines.findIndex((l) => l.startsWith('## ' + tag + ' '))
  if (start < 0) return '## ' + tag + '\n\n详见仓库 CHANGELOG.md'
  const head = lines[start].replace(/^## /, '').trim()
  const body = []
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].startsWith('## v')) break
    if (lines[i].trim() === '---') break
    body.push(lines[i])
  }
  const zip = '馨月的小说工坊-软件包-' + tag + '.zip'
  return '## ' + head + '\n\n' + body.join('\n').trim() + '\n\n---\n\n下载下方 Assets 里的 ' + zip + '，解压后双击 安装.cmd。'
}

async function ensureRepo() {
  // 先确认 token 属于谁：owner 写错时（比如 VfeelStudio 只是署名不是账号），
  // 仓库会建在真实账号下，后续 /repos/<错的 owner>/... 全变 404
  const me = await api('GET', '/user')
  if (me.login.toLowerCase() !== OWNER.toLowerCase()) {
    console.log('提示：token 属于 ' + me.login + '，仓库会建在这个账号下（不是 ' + OWNER + '）')
    OWNER = me.login
  }
  try {
    return await api('GET', '/repos/' + OWNER + '/' + NAME)
  } catch (e) {
    if (e.status !== 404) throw e
  }
  const body = {
    name: NAME,
    description: '馨月的小说工坊 —— 面向中文网文作者的 Windows 桌面 AI 写作工具',
    private: false,
    has_issues: true,
    has_wiki: false,
    has_projects: false,
    auto_init: false,
  }
  try {
    return await api('POST', '/user/repos', body)
  } catch (e) {
    if (e.status !== 422) throw e
    return await api('GET', '/repos/' + OWNER + '/' + NAME)
  }
}

async function pushCode(tag) {
  const DIR = join(ROOT, '.pub')
  if (!existsSync(DIR)) throw new Error('.pub 不存在，先跑 node scripts/stage-pub.mjs')
  const files = []
  ;(function walk(d) {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name)
      if (e.isDirectory()) walk(p)
      else files.push({ abs: p, rel: relative(DIR, p).split(sep).join('/') })
    }
  })(DIR)
  console.log('推送源码:', files.length, '个文件')
  const blobs = []
  const queue = files.slice()
  let done = 0
  async function worker() {
    while (queue.length) {
      const f = queue.shift()
      const content = readFileSync(f.abs).toString('base64')
      const b = await api('POST', '/repos/' + OWNER + '/' + NAME + '/git/blobs', { content, encoding: 'base64' })
      blobs.push({ path: f.rel, mode: '100644', type: 'blob', sha: b.sha })
      done++
      if (done % 25 === 0) console.log('  blob', done + '/' + files.length)
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  const tree = await api('POST', '/repos/' + OWNER + '/' + NAME + '/git/trees', { tree: blobs })
  const parents = []
  try {
    const head = await api('GET', '/repos/' + OWNER + '/' + NAME + '/git/ref/heads/main')
    parents.push(head.object.sha)
  } catch {}
  const commit = await api('POST', '/repos/' + OWNER + '/' + NAME + '/git/commits', {
    message: tag + ' · ' + notesFor(tag).split('\n')[0].replace('## ', ''),
    tree: tree.sha,
    parents,
  })
  if (parents.length) {
    await api('PATCH', '/repos/' + OWNER + '/' + NAME + '/git/refs/heads/main', { sha: commit.sha, force: true })
  } else {
    await api('POST', '/repos/' + OWNER + '/' + NAME + '/git/refs', { ref: 'refs/heads/main', sha: commit.sha })
    try { await api('PATCH', '/repos/' + OWNER + '/' + NAME, { default_branch: 'main' }) } catch {}
  }
  console.log('提交:', commit.sha.slice(0, 8))
}

async function ensureRelease(tag, body) {
  let rel = null
  try {
    rel = await api('GET', '/repos/' + OWNER + '/' + NAME + '/releases/tags/' + tag)
    const title = body.split('\n')[0].replace('## ', '')
    rel = await api('PATCH', '/repos/' + OWNER + '/' + NAME + '/releases/' + rel.id, { body, name: title })
    console.log('Release 已存在，说明已更新:', tag)
  } catch (e) {
    if (e.status !== 404) throw e
    const title = body.split('\n')[0].replace('## ', '')
    rel = await api('POST', '/repos/' + OWNER + '/' + NAME + '/releases', {
      tag_name: tag, name: title, body, draft: false, prerelease: false,
    })
    console.log('Release 已创建:', tag)
  }
  return rel
}

async function uploadAsset(rel, file) {
  const name = file.split(/[\\/]/).pop()
  const existing = await api('GET', '/repos/' + OWNER + '/' + NAME + '/releases/' + rel.id + '/assets')
  for (const a of existing) {
    if (a.name === name) {
      await api('DELETE', '/repos/' + OWNER + '/' + NAME + '/releases/assets/' + a.id)
      console.log('  删除同名旧附件:', name)
    }
  }
  const buf = readFileSync(file)
  const res = await fetch(UPLOAD + '/repos/' + OWNER + '/' + NAME + '/releases/' + rel.id + '/assets?name=' + encodeURIComponent(name), {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/zip', 'Content-Length': String(buf.length) },
    body: buf,
  })
  if (!res.ok) throw new Error('上传附件失败 ' + res.status + ' ' + (await res.text()).slice(0, 300))
  const j = await res.json()
  console.log('  附件已上传:', j.name, (j.size / 1024 / 1024).toFixed(1) + ' MB')
}

const repo = await ensureRepo()
console.log('仓库:', repo.full_name, '|', repo.private ? '私有' : '公开')

if (has('backfill')) {
  const dir = join(ROOT, '发布包')
  const zips = readdirSync(dir).filter((f) => /^馨月的小说工坊-软件包-v[\d.]+\.zip$/.test(f))
  for (const z of zips) {
    const tag = z.match(/v[\d.]+/)[0]
    const rel = await ensureRelease(tag, notesFor(tag))
    await uploadAsset(rel, join(dir, z))
  }
  console.log('\n历史版本回填完成')
  process.exit(0)
}

if (!has('no-stage')) {
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'stage-pub.mjs')], { stdio: 'inherit' })
}
const tag = arg('tag', 'v' + pkg.version)
const asset = arg('asset', join(ROOT, '发布包', '馨月的小说工坊-软件包-' + tag + '.zip'))
if (!has('no-push')) await pushCode(tag)
const rel = await ensureRelease(tag, notesFor(tag))
if (asset && existsSync(asset)) await uploadAsset(rel, asset)
else console.log('（没有找到安装包，跳过附件：' + asset + '）')
console.log('\nhttps://github.com/' + OWNER + '/' + NAME + '/releases/tag/' + tag)
