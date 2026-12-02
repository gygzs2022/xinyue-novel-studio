// 文档解析：把各种来源统一变成纯文本。
// 目标是「够用 + 出错时说清楚」，不追求覆盖所有排版。
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { inflateSync } from 'node:zlib'
import { listZipEntries, readZipEntry } from './zip'

export interface ParsedDoc {
  title: string
  text: string
}

const XML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}

export function decodeXmlEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-zA-Z]+);/g, (m, name: string) => XML_ENTITIES[name] ?? m)
}

/** 中文文本文件常见 GBK 编码，先按 UTF-8 严格解码，失败再退回 GBK。 */
export function decodeText(buf: Buffer): string {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString('utf8')
  }
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le')
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    try {
      return new TextDecoder('gbk').decode(buf)
    } catch {
      return buf.toString('latin1')
    }
  }
}

const BLOCK_TAGS = /<\/?(p|div|br|li|tr|h[1-6]|section|article|blockquote|pre)[^>]*>/gi

export function htmlToText(html: string): string {
  let s = html
  s = s.replace(/<script[\s\S]*?<\/script>/gi, '')
  s = s.replace(/<style[\s\S]*?<\/style>/gi, '')
  s = s.replace(/<!--[\s\S]*?-->/g, '')
  s = s.replace(BLOCK_TAGS, '\n')
  s = s.replace(/<[^>]+>/g, '')
  s = decodeXmlEntities(s)
  return s
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function htmlTitle(html: string): string | null {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  return m ? decodeXmlEntities(m[1]).trim() : null
}

/** docx：本质是 zip，取 word/document.xml，按段落抽 <w:t>。 */
export function docxToText(buf: Buffer): string {
  const entries = listZipEntries(buf)
  const doc = entries.find((e) => e.name === 'word/document.xml')
  if (!doc) throw new Error('docx 里找不到 word/document.xml')
  const xml = readZipEntry(buf, doc).toString('utf8')
  return xml
    .split(/<\/w:p>/g)
    .map((para) => {
      const parts: string[] = []
      const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g
      let m: RegExpExecArray | null
      while ((m = re.exec(para)) !== null) parts.push(decodeXmlEntities(m[1]))
      if (!parts.length && /<w:tab\b/.test(para)) parts.push('\t')
      return parts.join('')
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * PDF：尽力而为。只处理文本型 PDF（内容流里带 Tj / TJ 操作符）。
 * 扫描版或者用了自定义编码的 PDF 提不出文字，会明确报错而不是返回乱码。
 */
export function pdfToText(buf: Buffer): string {
  const raw = buf.toString('latin1')
  const streams: string[] = []

  const re = /stream\r?\n/g
  let m: RegExpExecArray | null
  while ((m = re.exec(raw)) !== null) {
    const start = m.index + m[0].length
    const endIdx = raw.indexOf('endstream', start)
    if (endIdx < 0) continue
    const slice = buf.subarray(start, endIdx)
    try {
      streams.push(inflateSync(slice).toString('latin1'))
    } catch {
      // 未压缩的内容流：只在看起来确实像内容流时才收，避免把二进制当文本
      const text = slice.toString('latin1')
      if (/\bTj\b|\bTJ\b|\bTd\b/.test(text)) streams.push(text)
    }
  }

  const out: string[] = []
  for (const content of streams) {
    // 按出现顺序扫描：文本显示操作符输出文字，定位操作符输出换行
    const token = /\[([\s\S]*?)\]\s*TJ|\(((?:\\.|[^\\()])*)\)\s*Tj|<([0-9a-fA-F\s]+)>\s*Tj|(Td|TD|T\*|ET)/g
    let t: RegExpExecArray | null
    while ((t = token.exec(content)) !== null) {
      if (t[4]) {
        out.push('\n')
      } else if (t[1] != null) {
        out.push(extractPdfStrings(t[1]))
      } else if (t[2] != null) {
        out.push(unescapePdfString(t[2]))
      } else if (t[3] != null) {
        const bytes = Buffer.from(t[3].replace(/\s+/g, ''), 'hex')
        if (bytes.length >= 2) out.push(bytes.toString('utf16le').replace(/\uFEFF/g, ''))
      }
    }
    out.push('\n')
  }

  const text = out
    .join('')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  const meaningful = text.replace(/[\s\p{P}]/gu, '').length
  if (meaningful < 20) {
    throw new Error('无法从这份 PDF 提取文字（可能是扫描版，或使用了不支持的字体编码）')
  }
  return text
}
function extractPdfStrings(s: string): string {
  const parts: string[] = []
  const re = /\(((?:\\.|[^\\()])*)\)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s)) !== null) parts.push(unescapePdfString(m[1]))
  // 十六进制字符串 <...>，常见 UTF-16BE
  const hex = /<([0-9a-fA-F\s]+)>/g
  while ((m = hex.exec(s)) !== null) {
    const bytes = Buffer.from(m[1].replace(/\s+/g, ''), 'hex')
    if (bytes.length % 2 === 0 && bytes.length >= 2) {
      parts.push(bytes.toString('utf16le').replace(/\uFEFF/g, ''))
    }
  }
  return parts.join('')
}

function unescapePdfString(s: string): string {
  return s
    .replace(/\\(\d{1,3})/g, (_m, oct: string) => String.fromCharCode(parseInt(oct, 8)))
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\b/g, '\b')
    .replace(/\\f/g, '\f')
    .replace(/\\([()\\])/g, '$1')
}

export function parseTextFile(filePath: string): ParsedDoc {
  const buf = readFileSync(filePath)
  const ext = extname(filePath).toLowerCase()
  const base = filePath.split(/[\\/]/).pop() ?? filePath
  const title = base.replace(/\.[^.]+$/, '')
  if (ext === '.docx') return { title, text: docxToText(buf) }
  if (ext === '.pdf') return { title, text: pdfToText(buf) }
  if (ext === '.html' || ext === '.htm') {
    const html = decodeText(buf)
    return { title: htmlTitle(html) ?? title, text: htmlToText(html) }
  }
  return { title, text: decodeText(buf) }
}
