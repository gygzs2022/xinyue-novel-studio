// 全书章节编号归位 + 章序对齐。
//
// 为什么需要：卷纲是一卷一卷展开的，模型每卷都从「第一章」重新编号；
// 新卷的章节又被追加到全书末尾，而「未分卷」的历史章节正排在前面 ——
// 三者一叠加，卷一的第一章会拿到「第一千五百零二章」这种章号。
//
// 规矩：
//   1) 章号由代码算，不信模型。只改带「第…章/节/回/集」前缀的标题，
//      作者自己起的名字（没有前缀的）一律不动。
//   2) 阅读顺序 = 卷序 → 卷内季序 → 章原序；**未分卷的章节永远排在全书最后**
//      （它们要么是重新生成大纲时留下的旧章，要么是还没并卷的散章，都不该插在正文中间）。
//   3) 没有卷的书（短篇 / 微头条）按原 sort_order 排，行为跟以前完全一样。
//   4) 幂等：顺序和章号都对的时候一行都不写。

/** node:sqlite 接受的绑定值。用它而不是 unknown，是为了让 DatabaseSync 能直接传进来。 */
type SqlValue = import('node:sqlite').SQLInputValue

interface DBLike {
  prepare: (sql: string) => {
    all: (...args: SqlValue[]) => unknown[]
    run: (...args: SqlValue[]) => unknown
  }
}

export interface RenumberResult {
  changed: number
  total: number
}

export interface NormalizeResult {
  /** 全书章节数 */
  total: number
  /** sort_order 被改动的章节数 */
  moved: number
  /** 章号（标题）被改动的章节数 */
  changed: number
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

interface ChapterRow {
  id: number
  volume_id: number | null
  season_id: number | null
  sort_order: number
  title: string
}

const num = (v: unknown): number | null => (v == null ? null : Number(v))

/**
 * 阅读顺序：卷序 → 卷内季序 → 章原序。未分卷（或卷已丢失）的一律排在最后。
 * 没有卷的书返回 null，调用方退化成「按 sort_order」。
 */
function readingOrder(db: DBLike, projectId: number, rows: ChapterRow[]): ChapterRow[] | null {
  const vols = db.prepare('SELECT id, sort_order FROM volumes WHERE project_id = ?').all(projectId) as {
    id: SqlValue
    sort_order: SqlValue
  }[]
  if (!vols.length) return null
  const volOrder = new Map<number, number>()
  for (const v of vols) volOrder.set(Number(v.id), Number(v.sort_order))

  const seasons = db
    .prepare('SELECT id, volume_id, sort_order FROM seasons WHERE project_id = ?')
    .all(projectId) as { id: SqlValue; volume_id: SqlValue; sort_order: SqlValue }[]
  const seasonOrder = new Map<number, number>()
  const seasonVol = new Map<number, number | null>()
  for (const s of seasons) {
    seasonOrder.set(Number(s.id), Number(s.sort_order))
    seasonVol.set(Number(s.id), num(s.volume_id))
  }

  const keyed = rows.map((r) => {
    const seasonId = num(r.season_id)
    const volId = num(r.volume_id) ?? (seasonId != null ? seasonVol.get(seasonId) ?? null : null)
    return {
      row: r,
      // 9999 = 没卷（排在最后）；9998 = 卷在库里找不到（数据脏了，也靠后）
      k1: volId == null ? 9999 : volOrder.get(volId) ?? 9998,
      k2: seasonId == null ? 9999 : seasonOrder.get(seasonId) ?? 9998,
    }
  })
  keyed.sort(
    (a, b) =>
      a.k1 - b.k1 ||
      a.k2 - b.k2 ||
      Number(a.row.sort_order) - Number(b.row.sort_order) ||
      Number(a.row.id) - Number(b.row.id)
  )
  return keyed.map((k) => k.row)
}

/**
 * 对齐章序 + 重排章号。返回改动了多少章。
 * 顺序与章号都正确时是空操作（幂等），可以每次保存都调。
 */
export function normalizeProjectChapters(db: DBLike, projectId: number): NormalizeResult {
  const rows = db
    .prepare('SELECT id, volume_id, season_id, sort_order, title FROM chapters WHERE project_id = ?')
    .all(projectId) as ChapterRow[]
  if (!rows.length) return { total: 0, moved: 0, changed: 0 }

  const canonical = readingOrder(db, projectId, rows)
  const ordered =
    canonical ??
    rows
      .slice()
      .sort((a, b) => Number(a.sort_order) - Number(b.sort_order) || Number(a.id) - Number(b.id))

  const updOrder = db.prepare('UPDATE chapters SET sort_order = ? WHERE id = ?')
  let moved = 0
  ordered.forEach((r, i) => {
    if (Number(r.sort_order) !== i) {
      updOrder.run(i, Number(r.id))
      moved += 1
    }
  })

  const updTitle = db.prepare('UPDATE chapters SET title = ? WHERE id = ?')
  let changed = 0
  ordered.forEach((r, i) => {
    const title = String(r.title ?? '')
    const parts = splitChapterTitle(title)
    const next = parts
      ? buildChapterTitle(i + 1, parts)
      : title // 作者自己起的名字，不加编号
    if (next !== title) {
      updTitle.run(next, Number(r.id))
      changed += 1
    }
  })
  return { total: ordered.length, moved, changed }
}

/**
 * 给一个作品重排章号。保留旧名字（历史调用点在用）。
 * @param onlyNumbered 仅作兼容保留：现在**只动带编号前缀的标题**，无前缀的一律不碰。
 */
export function renumberProjectChapters(db: DBLike, projectId: number, onlyNumbered = true): RenumberResult {
  void onlyNumbered
  const r = normalizeProjectChapters(db, projectId)
  return { changed: r.changed, total: r.total }
}

/** 给库里所有作品对齐（迁移和「修复数据」按钮共用）。 */
export function normalizeAllProjects(db: DBLike): NormalizeResult {
  const projects = db.prepare('SELECT id FROM projects ORDER BY id').all() as { id: SqlValue }[]
  let total = 0
  let moved = 0
  let changed = 0
  for (const p of projects) {
    const r = normalizeProjectChapters(db, Number(p.id))
    total += r.total
    moved += r.moved
    changed += r.changed
  }
  return { total, moved, changed }
}

export function renumberAllProjects(db: DBLike, onlyNumbered = true): RenumberResult {
  void onlyNumbered
  const r = normalizeAllProjects(db)
  return { changed: r.changed, total: r.total }
}
