// 导出调度：先把作品整理成统一的中间结构，再交给各格式渲染。
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getDb, type Row } from '../db'
import { listOutline } from '../repo/outline'
import { getChapterDetail } from '../repo/chapter'
import { getPlan } from '../repo/plan'
import { latestSession } from '../repo/review'
import { buildDocx, type DocxBlock } from './docx'
import { buildEpub, type EpubChapter } from './epub'

export type ExportFormat = 'txt' | 'md' | 'docx' | 'epub'

export interface ExportOptions {
  projectId: number
  format: ExportFormat
  volumeIds?: number[]
  chapterFrom?: number | null
  chapterTo?: number | null
  includePlan?: boolean
  includeReview?: boolean
  outDir: string
}

export interface ExportResult {
  path: string
  fileName: string
  chapterCount: number
  wordCount: number
  bytes: number
}

interface ExportChapter {
  index: number
  title: string
  content: string
  planText: string
  reviewText: string
}

interface ExportBook {
  title: string
  intro: string
  volumes: { title: string; summary: string | null; chapters: ExportChapter[] }[]
  chapters: ExportChapter[]
}

const NL = String.fromCharCode(10)

function planToText(chapterId: number): string {
  const plan = getPlan(chapterId)
  if (!plan) return ''
  const lines: string[] = []
  if (plan.goal) lines.push('本章目标：' + plan.goal)
  if (plan.conflict) lines.push('核心冲突：' + plan.conflict)
  if (plan.foreshadowPlant) lines.push('埋设伏笔：' + plan.foreshadowPlant)
  if (plan.foreshadowPayoff) lines.push('回收伏笔：' + plan.foreshadowPayoff)
  plan.scenes.forEach((s, i) => {
    lines.push('场景' + (i + 1) + '：' + s.name + (s.location ? '（' + s.location + '）' : ''))
    for (const b of s.beats ?? []) lines.push('  · ' + b)
  })
  return lines.join(NL)
}

function reviewToText(chapterId: number): string {
  const session = latestSession(chapterId)
  if (!session || !session.results.length) return ''
  const lines: string[] = []
  if (session.overallScore != null) lines.push('综合评分：' + Math.round(session.overallScore))
  for (const r of session.results) {
    lines.push('【' + r.role.replace('review_', '') + '】' + (r.score != null ? Math.round(r.score) : '-') + ' 分')
    if (r.verdict) lines.push('  ' + r.verdict)
    for (const issue of r.issues) {
      lines.push('  · [' + issue.severity + '] ' + issue.problem + (issue.suggestion ? ' → ' + issue.suggestion : ''))
    }
  }
  return lines.join(NL)
}

function gather(opts: ExportOptions): ExportBook {
  const db = getDb()
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(opts.projectId) as Row | undefined
  if (!project) throw new Error('作品不存在')
  const outline = listOutline(opts.projectId)

  const wantsVolume = (volumeId: number): boolean =>
    !opts.volumeIds || opts.volumeIds.length === 0 || opts.volumeIds.includes(volumeId)

  let seq = 0
  const volumes: ExportBook['volumes'] = []
  const loose: ExportChapter[] = []

  const pick = (title: string, id: number): ExportChapter | null => {
    seq += 1
    if (opts.chapterFrom != null && seq < opts.chapterFrom) return null
    if (opts.chapterTo != null && seq > opts.chapterTo) return null
    const detail = getChapterDetail(id)
    return {
      index: seq,
      title,
      content: detail?.content ?? '',
      planText: opts.includePlan ? planToText(id) : '',
      reviewText: opts.includeReview ? reviewToText(id) : '',
    }
  }

  for (const v of outline.volumes) {
    if (!wantsVolume(v.id)) {
      seq += v.chapters.length
      continue
    }
    const chapters: ExportChapter[] = []
    for (const c of v.chapters) {
      const made = pick(c.title, c.id)
      if (made) chapters.push(made)
    }
    volumes.push({ title: v.title, summary: v.summary, chapters })
  }
  for (const c of outline.loose) {
    const made = pick(c.title, c.id)
    if (made) loose.push(made)
  }
  if (loose.length) volumes.push({ title: '未分卷', summary: null, chapters: loose })

  const chapters = volumes.flatMap((v) => v.chapters)
  if (!chapters.length) throw new Error('没有可导出的章节（检查一下选的卷或区间）')

  return {
    title: String(project.title),
    intro: [project.synopsis, project.intro].filter(Boolean).join(NL + NL),
    volumes,
    chapters,
  }
}

function safeName(s: string): string {
  return s.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80)
}

function paragraphs(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
}

function renderTxt(book: ExportBook): string {
  const out: string[] = [book.title, '']
  if (book.intro) out.push(book.intro, '')
  for (const v of book.volumes) {
    if (!v.chapters.length) continue
    out.push('', '=== ' + v.title + ' ===', '')
    for (const c of v.chapters) {
      out.push(c.title, '')
      if (c.planText) out.push('【章纲】', c.planText, '')
      for (const p of paragraphs(c.content)) out.push('　　' + p, '')
      if (c.reviewText) out.push('【评审】', c.reviewText, '')
      out.push('')
    }
  }
  return out.join(NL)
}

function renderMd(book: ExportBook): string {
  const fence = String.fromCharCode(96).repeat(3)
  const out: string[] = ['# ' + book.title, '']
  if (book.intro) out.push(book.intro, '')
  for (const v of book.volumes) {
    if (!v.chapters.length) continue
    out.push('## ' + v.title, '')
    if (v.summary) out.push('> ' + v.summary, '')
    for (const c of v.chapters) {
      out.push('### ' + c.title, '')
      if (c.planText) out.push('> **章纲**', '>' + NL + '> ' + c.planText.split(NL).join(NL + '> '), '')
      for (const p of paragraphs(c.content)) out.push(p, '')
      if (c.reviewText) {
        out.push('<details><summary>评审记录</summary>', '', fence, c.reviewText, fence, '', '</details>', '')
      }
    }
  }
  return out.join(NL)
}

function docxBlocks(book: ExportBook): DocxBlock[] {
  const blocks: DocxBlock[] = [{ text: book.title, style: 'Title' }]
  if (book.intro) blocks.push({ text: book.intro, style: 'Quote' })
  for (const v of book.volumes) {
    if (!v.chapters.length) continue
    blocks.push({ text: v.title, style: 'Heading1' })
    for (const c of v.chapters) {
      blocks.push({ text: c.title, style: 'Heading2' })
      if (c.planText) blocks.push({ text: '【章纲】', style: 'Quote' }, { text: c.planText, style: 'Quote' })
      for (const p of paragraphs(c.content)) blocks.push({ text: p })
      if (c.reviewText) blocks.push({ text: '【评审记录】', style: 'Quote' }, { text: c.reviewText, style: 'Quote' })
    }
  }
  return blocks
}

function epubChapters(book: ExportBook): EpubChapter[] {
  const out: EpubChapter[] = []
  let n = 0
  for (const v of book.volumes) {
    if (!v.chapters.length) continue
    for (const c of v.chapters) {
      n += 1
      const parts: string[] = ['<h1>' + c.title + '</h1>']
      if (c.planText) parts.push('<blockquote>章纲：' + c.planText.split(NL).join('<br/>') + '</blockquote>')
      for (const p of paragraphs(c.content)) parts.push('<p>' + p.split(NL).join('<br/>') + '</p>')
      if (c.reviewText) parts.push('<hr/>', '<blockquote>' + c.reviewText.split(NL).join('<br/>') + '</blockquote>')
      out.push({ id: 'ch' + n, title: c.title, html: parts.join(NL) })
    }
  }
  return out
}

function timestamp(): string {
  const d = new Date()
  const p = (n: number, w = 2): string => String(n).padStart(w, '0')
  return (
    String(d.getFullYear()) + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds())
  )
}

export function exportBook(opts: ExportOptions): ExportResult {
  const book = gather(opts)
  const base = safeName(book.title) + '-' + timestamp()
  if (!existsSync(opts.outDir)) mkdirSync(opts.outDir, { recursive: true })
  const target = join(opts.outDir, base + '.' + opts.format)

  let data: Buffer
  if (opts.format === 'txt') data = Buffer.from('\ufeff' + renderTxt(book), 'utf8')
  else if (opts.format === 'md') data = Buffer.from(renderMd(book), 'utf8')
  else if (opts.format === 'docx') data = buildDocx(docxBlocks(book))
  else
    data = buildEpub({
      title: book.title,
      author: '',
      language: 'zh-CN',
      chapters: epubChapters(book),
    })

  writeFileSync(target, data)
  return {
    path: target,
    fileName: base + '.' + opts.format,
    chapterCount: book.chapters.length,
    wordCount: book.chapters.reduce((sum, c) => sum + c.content.replace(/\s/g, '').length, 0),
    bytes: data.length,
  }
}
