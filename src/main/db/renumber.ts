// 全书章节编号归位。
//
// 为什么需要：卷纲是一卷一卷展开的，模型每卷都从「第一章」重新编号
// （第一卷第一章、第二卷又从第一章开始），于是全书出现五套「第一章」，
// 而 sort_order 是全书累加的 —— 章号和它实际所在的位置脱节。
// 后果：写章页把「第二卷的第一章」当成全书第一章，上一章提示指向上一卷末尾；
// 导出、统计、评审里说的「第几章」也全是错的。
//
// 规矩：**章号由代码按 sort_order 统一编号，不信模型**。模型只负责标题文字。
// 只改带「第…章/节/回/集」前缀的标题，不带前缀的（作者自己起的名字）一律不动。

/** node:sqlite 接受的绑定值。用它而不是 unknown，是为了让 DatabaseSync 能直接传进来。 */
type SqlValue = import('node:sqlite').SQLInputValue

export interface RenumberResult {
  changed: number
  total: number
}

interface DBLike {
  prepare: (sql: string) => {
    all: (...args: SqlValue[]) => unknown[]
    run: (...args: SqlValue[]) => unknown
  }
}

const NUM_CHARS = '零〇一二三四五六七八九十百千两'
/** 匹配标题开头的章号前缀，捕获用的是什么汉字与单位（章/节/回/集）。 */
const PREFIX = new RegExp('^\\s*第\\s*([' + NUM_CHARS + '0-9]+)\\s*([章节回集])\\s*[、.．:：]?\\s*')

/** 阿拉伯数字 → 中文数字。章号只到几千，够用。 */
export function toChineseNumber(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '一'
  const digit = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']
  const unit = ['', '十', '百', '千']
  const s = String(Math.floor(n))
  if (s.length > 4) return s
  let out = ''
  let zero = false
  for (let i = 0; i < s.length; i += 1) {
    const d = Number(s[i])
    const u = s.length - 1 - i
    if (d === 0) {
      zero = out.length > 0
      continue
    }
    if (zero) {
      out += '零'
      zero = false
    }
    out += digit[d] + unit[u]
  }
  // 10–19 口语写作「十…」，不写「一十…」
  if (out.startsWith('一十')) out = out.slice(1)
  return out || '一'
}

export interface TitleParts {
  /** 标题用的单位字：章 / 节 / 回 / 集 */
  unit: string
  /** 用阿拉伯数字还是中文数字 */
  arabic: boolean
  /** 去掉编号前缀之后剩下的标题文字 */
  rest: string
}

export function splitChapterTitle(title: string): TitleParts | null {
  const m = PREFIX.exec(title)
  if (!m) return null
  const num = m[1]
  return {
    unit: m[2],
    arabic: /^[0-9]+$/.test(num),
    rest: title.slice(m[0].length).trim(),
  }
}

export function buildChapterTitle(index: number, parts: TitleParts): string {
  const num = parts.arabic ? String(index) : toChineseNumber(index)
  const head = '第' + num + parts.unit
  return parts.rest ? head + ' ' + parts.rest : head
}

/**
 * 给一个作品重排章号。幂等：已经是连续编号时什么都不改。
 * @param onlyNumbered 只动带编号前缀的标题（默认 true）。设 false 时会给所有章节补编号。
 */
export function renumberProjectChapters(db: DBLike, projectId: number, onlyNumbered = true): RenumberResult {
  const rows = db
    .prepare('SELECT id, sort_order, title FROM chapters WHERE project_id = ? ORDER BY sort_order, id')
    .all(projectId) as { id: number; sort_order: number; title: string }[]
  const upd = db.prepare('UPDATE chapters SET title = ? WHERE id = ?')
  let changed = 0
  rows.forEach((r, i) => {
    const title = String(r.title ?? '')
    const parts = splitChapterTitle(title)
    if (!parts && onlyNumbered) return
    const next = parts
      ? buildChapterTitle(i + 1, parts)
      : buildChapterTitle(i + 1, { unit: '章', arabic: false, rest: title.trim() })
    if (next !== title) {
      upd.run(next, Number(r.id))
      changed += 1
    }
  })
  return { changed, total: rows.length }
}

/** 给库里所有作品重排。迁移和「修复数据」按钮共用。 */
export function renumberAllProjects(db: DBLike, onlyNumbered = true): RenumberResult {
  const projects = db.prepare('SELECT id FROM projects ORDER BY id').all() as { id: number }[]
  let changed = 0
  let total = 0
  for (const p of projects) {
    const r = renumberProjectChapters(db, Number(p.id), onlyNumbered)
    changed += r.changed
    total += r.total
  }
  return { changed, total }
}
