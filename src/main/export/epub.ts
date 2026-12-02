// 最小 EPUB 3 生成器。
import { buildZip, type ZipInput } from './zip'
import { escapeXml } from './docx'

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>'

export interface EpubChapter {
  id: string
  title: string
  html: string
}

export interface EpubInput {
  title: string
  author: string
  language: string
  chapters: EpubChapter[]
}

const CSS = [
  'body { font-family: "Source Han Serif SC", "Noto Serif CJK SC", serif; line-height: 1.8; margin: 0 5%; }',
  'h1 { font-size: 1.4em; margin: 1.6em 0 1em; }',
  'h2 { font-size: 1.1em; margin: 1.4em 0 0.8em; }',
  'p { text-indent: 2em; margin: 0 0 0.6em; }',
  'blockquote { margin: 1em 1.5em; opacity: 0.8; font-size: 0.9em; }',
  'hr { border: none; border-top: 1px solid #999; margin: 2em 0; }',
].join('\n')

function uuid(): string {
  const bytes = Buffer.alloc(16)
  for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

const CONTAINER =
  XML_HEAD +
  '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">' +
  '<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>' +
  '</container>'

function xhtml(title: string, body: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<!DOCTYPE html>' +
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN">' +
    '<head><meta charset="utf-8"/><title>' + escapeXml(title) + '</title>' +
    '<link rel="stylesheet" type="text/css" href="style.css"/></head>' +
    '<body>' + body + '</body></html>'
  )
}

export function buildEpub(input: EpubInput): Buffer {
  const bookId = 'urn:uuid:' + uuid()
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z')

  const navList = input.chapters
    .map((c) => '<li><a href="' + c.id + '.xhtml">' + escapeXml(c.title) + '</a></li>')
    .join('')
  const nav = xhtml(
    '目录',
    '<nav epub:type="toc" id="toc"><h1>目录</h1><ol>' + navList + '</ol></nav>'
  )

  const manifest = input.chapters
    .map((c) => '<item id="' + c.id + '" href="' + c.id + '.xhtml" media-type="application/xhtml+xml"/>')
    .join('')
  const spine = input.chapters.map((c) => '<itemref idref="' + c.id + '"/>').join('')

  const opf =
    XML_HEAD +
    '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="zh-CN">' +
    '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">' +
    '<dc:identifier id="bookid">' + bookId + '</dc:identifier>' +
    '<dc:title>' + escapeXml(input.title) + '</dc:title>' +
    '<dc:language>' + input.language + '</dc:language>' +
    (input.author ? '<dc:creator>' + escapeXml(input.author) + '</dc:creator>' : '') +
    '<meta property="dcterms:modified">' + modified + '</meta>' +
    '</metadata>' +
    '<manifest>' +
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>' +
    '<item id="css" href="style.css" media-type="text/css"/>' +
    manifest +
    '</manifest>' +
    '<spine>' + spine + '</spine>' +
    '</package>'

  const files: ZipInput[] = [
    // mimetype 必须是第一个条目且不压缩
    { name: 'mimetype', data: Buffer.from('application/epub+zip', 'ascii'), store: true },
    { name: 'META-INF/container.xml', data: Buffer.from(CONTAINER, 'utf8') },
    { name: 'OEBPS/content.opf', data: Buffer.from(opf, 'utf8') },
    { name: 'OEBPS/nav.xhtml', data: Buffer.from(nav, 'utf8') },
    { name: 'OEBPS/style.css', data: Buffer.from(CSS, 'utf8') },
  ]
  for (const c of input.chapters) {
    files.push({
      name: 'OEBPS/' + c.id + '.xhtml',
      data: Buffer.from(xhtml(c.title, c.html), 'utf8'),
    })
  }
  return buildZip(files)
}
