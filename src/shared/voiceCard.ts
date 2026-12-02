// 口吻卡：把「作者自己怎么说话」算成一组可复述的习惯，并留一段样文。
//
// 跟风格目标卡的分工：风格目标卡管「节奏区间」（句子多长、对话多少、破折号多少），
// 口吻卡管「说法」—— 同一组指标下，有人爱用短句砸、有人爱逗号拖。
// 两者都零 token（纯本地统计），都只在写正文时注入一小段。

export interface VoiceMetrics {
  chars: number
  sentences: number
  avgSentenceLen: number
  shortSentenceRatio: number
  dialogueRatio: number
  paraAvgSentences: number
  dashPerK: number
  ellipsisPerK: number
  questionPerK: number
  dePerK: number
  /** 句末用句号的比例（高=陈述，低=问叹多） */
  periodRatio: number
}

export interface VoiceCard {
  source: string
  sampleChars: number
  sample: string
  metrics: VoiceMetrics
  traits: string[]
  distilledAt: string
}

const ENDERS = ['。', '！', '？', '!', '?', '…']

function countChars(text: string): number {
  return Array.from(String(text ?? '').replace(/\s/g, '')).length
}

function splitSentences(text: string): string[] {
  const out: string[] = []
  let buf = ''
  let depth = 0
  for (const ch of Array.from(String(text ?? ''))) {
    if (ch === '\n') {
      if (buf.trim()) out.push(buf.trim())
      buf = ''
      depth = 0
      continue
    }
    if (ch === '「' || ch === '“') depth++
    buf += ch
    if (ch === '」' || ch === '”') {
      depth = Math.max(0, depth - 1)
      continue
    }
    // 引号里的句号不算断句，「他说：「走吧。」」是完整一句
    if (depth === 0 && ENDERS.includes(ch)) {
      if (buf.trim()) out.push(buf.trim())
      buf = ''
    }
  }
  if (buf.trim()) out.push(buf.trim())
  return out.filter((s) => Array.from(s).length > 1)
}

function dialogueChars(text: string): number {
  let n = 0
  for (const m of String(text ?? '').matchAll(/[「“\"]([^」”\"]{1,400})[」”\"]/g)) {
    n += countChars(m[1])
  }
  return n
}

function perK(count: number, total: number): number {
  if (!total) return 0
  return Math.round((count / total) * 1000 * 10) / 10
}

export function analyzeVoice(texts: string[]): VoiceMetrics {
  const text = texts.join('\n')
  const chars = countChars(text)
  const sentences = splitSentences(text)
  const lens = sentences.map((s) => Array.from(s.replace(/[「」“”\"']/g, '')).length)
  const avg = lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 0
  const short = lens.filter((n) => n <= 10).length
  const paras = String(text).split(/\n+/).filter((p) => p.trim())
  const paraSent = paras.length ? sentences.length / paras.length : 0
  const body = text.replace(/\s/g, '')
  // 句末是句号的句子占比（引号里的句号不算句末）
  const periodCount = sentences.filter((s) => /[。.]$/.test(s.replace(/[」”\s]+$/, '。')) || /。」$/.test(s)).length
  return {
    chars,
    sentences: sentences.length,
    avgSentenceLen: Math.round(avg * 10) / 10,
    shortSentenceRatio: sentences.length ? Math.round((short / sentences.length) * 100) / 100 : 0,
    dialogueRatio: chars ? Math.round((dialogueChars(text) / chars) * 100) / 100 : 0,
    paraAvgSentences: Math.round(paraSent * 10) / 10,
    dashPerK: perK((body.match(/—/g) ?? []).length, chars),
    ellipsisPerK: perK((body.match(/…/g) ?? []).length, chars),
    questionPerK: perK((body.match(/[？?]/g) ?? []).length, chars),
    dePerK: perK((body.match(/的/g) ?? []).length, chars),
    periodRatio: sentences.length ? Math.round((periodCount / sentences.length) * 100) / 100 : 0,
  }
}

export function voiceTraits(m: VoiceMetrics): string[] {
  const t: string[] = []
  t.push('句子平均 ' + m.avgSentenceLen + ' 字' + (m.avgSentenceLen <= 16 ? '，偏短促' : m.avgSentenceLen >= 26 ? '，偏长' : ''))
  if (m.shortSentenceRatio >= 0.35) t.push('接近四成的句子在 10 字以内（短句砸下来）')
  if (m.dialogueRatio >= 0.25) t.push('对话约占 ' + Math.round(m.dialogueRatio * 100) + '%')
  else if (m.dialogueRatio <= 0.08) t.push('几乎不用对话，靠叙述推进')
  t.push('段落平均 ' + m.paraAvgSentences + ' 句')
  if (m.ellipsisPerK >= 3) t.push('每千字约 ' + Math.round(m.ellipsisPerK) + ' 处省略号（常用停顿）')
  if (m.dashPerK >= 4) t.push('爱用破折号插话')
  if (m.questionPerK >= 5) t.push('问句多（每千字约 ' + Math.round(m.questionPerK) + ' 个）')
  if (m.dePerK <= 28) t.push('「的」用得克制')
  else if (m.dePerK >= 55) t.push('「的」偏多，注意别写成翻译腔')
  return t
}

/** 从样文里挑一段最能代表口吻的（含对话、句子长短有起伏、标点有变化）。
 *  按整句拼，不从半句话开始 —— 样文是给模型看语感的，断在半句会教坏它。 */
export function pickSample(texts: string[], size = 200): string {
  const text = texts.join('\n').replace(/[ \t]+/g, ' ')
  const body = text.replace(/\n{2,}/g, '\n')
  if (countChars(body) <= size) return body.trim()
  const flat = body.replace(/\n/g, '').replace(/\s+/g, '')
  const spans: { s: string; start: number }[] = []
  let pos = 0
  for (const s of splitSentences(flat)) {
    const idx = flat.indexOf(s, pos)
    if (idx < 0) continue
    spans.push({ s, start: idx })
    pos = idx + s.length
  }
  const min = Math.round(size * 0.75)
  let best = ''
  let bestScore = -1
  for (let i = 0; i < spans.length; i++) {
    let buf = ''
    let j = i
    while (j < spans.length && countChars(buf) < min) {
      buf += spans[j].s
      j++
    }
    if (j < spans.length && countChars(buf) < size) buf += spans[j].s
    if (countChars(buf) < 60) continue
    const sents = splitSentences(buf)
    const lens = sents.map((s) => Array.from(s).length)
    const avg = lens.reduce((a, b) => a + b, 0) / lens.length
    const variance = lens.reduce((a, b) => a + (b - avg) * (b - avg), 0) / lens.length
    const dia = dialogueChars(buf) / countChars(buf)
    const punch = (buf.match(/[。！？…—]/g) ?? []).length / countChars(buf)
    const score = variance * 0.5 + dia * 60 + punch * 40
    if (score > bestScore) {
      bestScore = score
      best = buf
    }
  }
  return (best || flat.slice(0, size)).trim()
}

export function distillVoice(texts: string[], source: string, now: string): VoiceCard {
  const metrics = analyzeVoice(texts)
  return {
    source,
    sampleChars: metrics.chars,
    sample: pickSample(texts),
    metrics,
    traits: voiceTraits(metrics),
    distilledAt: now,
  }
}

/** 写进正文提示词的那一段。没有口吻卡时给一句提示，不留空。 */
export function voicePrompt(card: VoiceCard | null): string {
  if (!card || !card.sample) {
    return '（还没有口吻卡。到写章页「风格」页签导入一段作者自己写的文字，之后每次写正文都会照着它写。）'
  }
  const lines = [
     '这不是范例内容，是作者的语感：句子长短、说话方式、标点习惯照它来，写的事情照章纲来。',
    card.sample,
    '习惯：' + card.traits.slice(0, 4).join('；') + '。',
  ]
  return lines.join('\n')
}
