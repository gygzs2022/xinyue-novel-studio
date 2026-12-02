// 最小 DOCX 生成器：不依赖任何库，输出可被 Word / WPS / python-docx 正常打开的文件。
import { buildZip, type ZipInput } from './zip'

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
}

export interface DocxBlock {
  text: string
  style?: 'Title' | 'Heading1' | 'Heading2' | 'Normal' | 'Quote'
}

function paragraph(block: DocxBlock): string {
  const style = block.style && block.style !== 'Normal' ? '<w:pPr><w:pStyle w:val="' + block.style + '"/></w:pPr>' : ''
  const runs = block.text
    .split('\n')
    .map((line) => '<w:r><w:t xml:space="preserve">' + escapeXml(line) + '</w:t></w:r>')
    .join('<w:r><w:br/></w:r>')
  return '<w:p>' + style + runs + '</w:p>'
}

const CONTENT_TYPES =
  XML_HEAD +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
  '</Types>'

const ROOT_RELS =
  XML_HEAD +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  '</Relationships>'

const DOC_RELS =
  XML_HEAD +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
  '</Relationships>'

function styleDef(
  id: string,
  name: string,
  size: number,
  bold: boolean,
  outline?: number,
  isDefault?: boolean
): string {
  return (
    '<w:style w:type="paragraph"' + (isDefault ? ' w:default="1"' : '') + ' w:styleId="' + id + '">' +
    '<w:name w:val="' + name + '"/>' +
    (outline != null ? '<w:pPr><w:outlineLvl w:val="' + outline + '"/></w:pPr>' : '') +
    '<w:rPr>' +
    (bold ? '<w:b/>' : '') +
    '<w:sz w:val="' + size + '"/><w:szCs w:val="' + size + '"/>' +
    '<w:rFonts w:ascii="Times New Roman" w:eastAsia="宋体" w:hAnsi="Times New Roman"/>' +
    '</w:rPr>' +
    '</w:style>'
  )
}

const STYLES =
  XML_HEAD +
  '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
  '<w:docDefaults><w:rPrDefault><w:rPr>' +
  '<w:rFonts w:ascii="Times New Roman" w:eastAsia="宋体" w:hAnsi="Times New Roman"/>' +
  '<w:sz w:val="24"/><w:szCs w:val="24"/>' +
  '</w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults>' +
  styleDef('Normal', 'Normal', 24, false, undefined, true) +
  styleDef('Title', 'Title', 44, true, 0) +
  styleDef('Heading1', 'heading 1', 36, true, 1) +
  styleDef('Heading2', 'heading 2', 30, true, 2) +
  styleDef('Quote', 'Quote', 24, false) +
  '</w:styles>'

export function buildDocx(blocks: DocxBlock[]): Buffer {
  const body = blocks.map(paragraph).join('')
  const document =
    XML_HEAD +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:body>' +
    body +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>' +
    '</w:body></w:document>'

  const files: ZipInput[] = [
    { name: '[Content_Types].xml', data: Buffer.from(CONTENT_TYPES, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(ROOT_RELS, 'utf8') },
    { name: 'word/document.xml', data: Buffer.from(document, 'utf8') },
    { name: 'word/styles.xml', data: Buffer.from(STYLES, 'utf8') },
    { name: 'word/_rels/document.xml.rels', data: Buffer.from(DOC_RELS, 'utf8') },
  ]
  return buildZip(files)
}
