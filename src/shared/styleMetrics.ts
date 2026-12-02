// 文风指标：把「这章读起来怎么样」变成可以计算的数字。
//
// 为什么要有这个：AI 评审是有成本的、有延迟的、而且自己评自己不可靠。
// 但有一大类问题**根本不需要模型**就能查出来 ——
// 破折号用太多了、句子全长一个样、对话太少、AI 腔词句反复出现、段落太长。
// 这些用几十行代码就能精确统计，零 token 成本，写完立刻能看到。
//
// 这个思路借鉴了几个开源小说工作流项目（inkflow 的「代码层审计」、
// dsh-novel-forge 的「风格目标卡」），但实现全部自己写，代码不来自它们。

export interface StyleMetrics {
  /** 去掉空白后的字数 */
  chars: number
  /** 句数（按。！？；切） */
  sentences: number
  /** 句均长 */
  avgSentenceLen: number
  /** 句长标准差 —— 越小说明句子越"平"，最典型 AI 味 */
  sentenceLenStdDev: number
  /** 短句（≤8 字）占比 0-1 */
  shortSentenceRatio: number
  /** 对话占比 0-1（引号内字数 / 总字数） */
  dialogueRatio: number
  paragraphs: number
  /** 段均长 */
  avgParagraphLen: number
  /** 长段数量（>120 字） */
  longParagraphs: number
  /** 破折号 —— 每千字 */
  dashPerK: number
  /** 省略号 …… 每千字 */
  ellipsisPerK: number
  /** 感叹号 每千字 */
  exclaimPerK: number
  /** AI 腔词句每千字命中数 */
  clichePerK: number
  /** 命中的具体词句（按次数降序，最多 12 条） */
  cliches: { phrase: string; count: number }[]
  /** 段落开头连续重复的最大次数 */
  maxRepeatedOpening: number
}

/** 每个指标怎么读、什么方向算好、默认区间。 */
export interface StyleDimension {
  key: keyof StyleMetrics
  label: string
  unit: string
  /** 数值越大越好 / 越小越好 / 落在区间内最好 */
  better: 'high' | 'low' | 'range'
  /** 蒸馏不出目标时的兜底区间 */
  fallback: [number, number]
  /** 展示时保留几位小数 */
  digits: number
}

export const STYLE_DIMENSIONS: StyleDimension[] = [
  { key: 'avgSentenceLen', label: '句均长', unit: '字', better: 'range', fallback: [14, 28], digits: 1 },
  { key: 'sentenceLenStdDev', label: '句长起伏', unit: '', better: 'high', fallback: [6, 20], digits: 1 },
  { key: 'shortSentenceRatio', label: '短句占比', unit: '%', better: 'range', fallback: [12, 40], digits: 0 },
  { key: 'dialogueRatio', label: '对话占比', unit: '%', better: 'range', fallback: [18, 50], digits: 0 },
  { key: 'avgParagraphLen', label: '段均长', unit: '字', better: 'range', fallback: [30, 90], digits: 0 },
  { key: 'longParagraphs', label: '长段数', unit: '个', better: 'low', fallback: [0, 3], digits: 0 },
  { key: 'dashPerK', label: '破折号', unit: '每千字', better: 'low', fallback: [0, 3], digits: 1 },
  { key: 'ellipsisPerK', label: '省略号', unit: '每千字', better: 'low', fallback: [0, 3], digits: 1 },
  { key: 'clichePerK', label: 'AI 腔词句', unit: '每千字', better: 'low', fallback: [0, 2], digits: 1 },
]

/**
 * AI 腔词句表。不是禁词 —— 而是「一篇文章里出现太多次就不对」的词。
 * 按每千字频率判断，所以偶尔用一次不报警。
 */
export const AI_CLICHE: string[] = [
  '仿佛', '似乎', '宛如', '犹如', '好像',
  '空气凝固', '空气安静', '时间静止', '寂静得', '安静得可怕',
  '深吸一口气', '深吸了一口气', '缓缓', '轻轻地', '淡淡的', '微微一笑',
  '嘴角勾起', '嘴角微微', '眼中闪过', '目光闪', '瞳孔骤缩', '瞳孔一缩',
  '心中一凛', '心中一沉', '心中一动', '心中一紧', '心里一沉', '心头一紧',
  '不由得', '不由自主', '不禁', '下意识', '本能地', '鬼使神差',
  '如同', '像是', '一般无二',
  '涌上心头', '五味杂陈', '难以言喻', '说不出的', '莫名其妙', '莫名',
  '意味深长', '若有所思', '不置可否', '哭笑不得', '如释重负',
  '不寒而栗', '毛骨悚然', '浑身一震', '脸色一变', '倒吸一口凉气',
  '意味深长地', '缓缓地', '深深地', '瞬间', '顿时', '随即',
  '紧接着', '与此同时', '总而言之', '值得一提的是',
  '不难看出', '可以说', '不得不说', '众所周知',
]

/** 句末标点 */
const SENT_SPLIT = /[。！？；]/
const DIALOGUE = /[“”"'「」『』]/g

function round(n: number, digits: number): number {
  const p = Math.pow(10, digits)
  return Math.round(n * p) / p
}

function safeDiv(a: number, b: number): number {
  return b > 0 ? a / b : 0
}

/** 分析一段正文，返回全部风格指标。纯本地计算，不调模型。 */
export function analyzeStyle(text: string): StyleMetrics {
  const raw = String(text ?? '')
  const plain = raw.replace(/\s/g, '')
  const chars = plain.length

  // 句子
  const sentences = raw
    .split(SENT_SPLIT)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
  const lens = sentences.map((s) => s.replace(/\s/g, '').length).filter((n) => n > 0)
  const sentenceCount = lens.length || 1
  const avgSentenceLen = safeDiv(lens.reduce((a, b) => a + b, 0), sentenceCount)
  const variance = safeDiv(lens.reduce((a, b) => a + (b - avgSentenceLen) ** 2, 0), sentenceCount)
  const sentenceLenStdDev = Math.sqrt(variance)
  const shortCount = lens.filter((n) => n <= 8).length

  // 段落
  const paragraphs = raw
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
  const pLens = paragraphs.map((s) => s.replace(/\s/g, '').length)
  const avgParagraphLen = safeDiv(pLens.reduce((a, b) => a + b, 0), pLens.length || 1)
  const longParagraphs = pLens.filter((n) => n > 120).length

  // 对话：引号之间的字数
  let dialogueChars = 0
  let inQuote = false
  for (const ch of raw) {
    if (DIALOGUE.test(ch)) {
      inQuote = !inQuote
      DIALOGUE.lastIndex = 0
      continue
    }
    if (inQuote && !/s/.test(ch)) dialogueChars += 1
  }

  // 标点与 AI 腔
  const dash = (raw.match(/——/g) ?? []).length
  const ellipsis = (raw.match(/……/g) ?? []).length + (raw.match(/\.\.\./g) ?? []).length
  const exclaim = (raw.match(/[！!]/g) ?? []).length
  const perK = (n: number): number => round(safeDiv(n * 1000, chars || 1), 2)

  const cliches: { phrase: string; count: number }[] = []
  for (const phrase of AI_CLICHE) {
    let count = 0
    let idx = raw.indexOf(phrase)
    while (idx >= 0) {
      count += 1
      idx = raw.indexOf(phrase, idx + phrase.length)
    }
    if (count > 0) cliches.push({ phrase, count })
  }
  cliches.sort((a, b) => b.count - a.count)
  const clicheTotal = cliches.reduce((a, b) => a + b.count, 0)

  // 段落开头重复：连续几段都同一个字开头，读起来非常假
  let maxRun = 0
  let run = 1
  for (let i = 1; i < paragraphs.length; i += 1) {
    const a = paragraphs[i - 1].replace(/^[“"「『]/, '')[0]
    const b = paragraphs[i].replace(/^[“"「『]/, '')[0]
    if (a && a === b) {
      run += 1
      maxRun = Math.max(maxRun, run)
    } else {
      run = 1
    }
  }

  return {
    chars,
    sentences: lens.length,
    avgSentenceLen: round(avgSentenceLen, 1),
    sentenceLenStdDev: round(sentenceLenStdDev, 1),
    shortSentenceRatio: round(safeDiv(shortCount, sentenceCount) * 100, 0),
    dialogueRatio: round(safeDiv(dialogueChars, chars) * 100, 0),
    paragraphs: paragraphs.length,
    avgParagraphLen: round(avgParagraphLen, 0),
    longParagraphs,
    dashPerK: perK(dash),
    ellipsisPerK: perK(ellipsis),
    exclaimPerK: perK(exclaim),
    clichePerK: perK(clicheTotal),
    cliches: cliches.slice(0, 12),
    maxRepeatedOpening: maxRun,
  }
}

/** 风格目标卡：每个维度的可接受区间。 */
export interface StyleTarget {
  /** 蒸馏来源说明 */
  source: string
  /** 用了多少章/多少字蒸馏出来的 */
  sampleCount: number
  sampleChars: number
  createdAt: string
  ranges: Record<string, [number, number]>
}

export interface StyleIssue {
  key: string
  label: string
  value: number
  unit: string
  range: [number, number]
  /** 超标方向 */
  direction: 'high' | 'low'
  /** 一句话建议 */
  advice: string
}

function adviceFor(dim: StyleDimension, direction: 'high' | 'low', value: number, range: [number, number]): string {
  const hi = direction === 'high'
  switch (dim.key) {
    case 'avgSentenceLen':
      return hi ? '句子偏长，拆一些短句进来' : '句子偏短，适当用长句铺一下场景'
    case 'sentenceLenStdDev':
      return '句长太均匀了 —— 长句后面跟一句短的，读起来才有节奏'
    case 'shortSentenceRatio':
      return hi ? '短句太多，会显得碎' : '短句太少，缺少"顿"的感觉'
    case 'dialogueRatio':
      return hi ? '对话偏多，补一些动作和场景' : '对话太少，连续叙述容易闷，加几句人物说话'
    case 'avgParagraphLen':
      return hi ? '段落太长，手机屏幕上超过 4 行没人看' : '段落偏短，推进太碎'
    case 'longParagraphs':
      return '有 ' + value + ' 个超长段（>120 字），拆开'
    case 'dashPerK':
      return '破折号太多（' + value + ' 个/千字），换成句号或动作'
    case 'ellipsisPerK':
      return '省略号太多（' + value + ' 个/千字），显得拖'
    case 'clichePerK':
      return 'AI 腔词句偏多（' + value + ' 次/千字），见下面明细'
    default:
      return ''
  }
}

/** 拿实测指标和目标卡比，返回超标项。目标卡为空时用默认区间。 */
export function compareToTarget(m: StyleMetrics, target: StyleTarget | null): StyleIssue[] {
  const issues: StyleIssue[] = []
  for (const dim of STYLE_DIMENSIONS) {
    const range = target?.ranges?.[dim.key] ?? dim.fallback
    const value = Number(m[dim.key])
    if (!Number.isFinite(value)) continue
    // 目标卡太小时跳过（比如字数太少统计没意义）
    const [lo, hi] = range
    if (value > hi) {
      issues.push({ key: dim.key, label: dim.label, value, unit: dim.unit, range, direction: 'high', advice: adviceFor(dim, 'high', value, range) })
    } else if (value < lo) {
      issues.push({ key: dim.key, label: dim.label, value, unit: dim.unit, range, direction: 'low', advice: adviceFor(dim, 'low', value, range) })
    }
  }
  return issues
}

/**
 * 从若干章正文蒸馏出风格目标卡：每个维度取中位数，区间 = 中位数 ±20%（至少留一点余量）。
 * 为什么要用中位数而不是平均数：一两章写飞了不该把标准带偏。
 */
export function distillTarget(texts: string[], source: string, now: string): StyleTarget {
  const valid = texts.filter((t) => String(t ?? '').replace(/\s/g, '').length >= 200)
  const metrics = valid.map((t) => analyzeStyle(t))
  const ranges: Record<string, [number, number]> = {}
  for (const dim of STYLE_DIMENSIONS) {
    if (!metrics.length) {
      ranges[dim.key] = dim.fallback
      continue
    }
    const vals = metrics.map((m) => Number(m[dim.key])).filter((n) => Number.isFinite(n)).sort((a, b) => a - b)
    const median = vals[Math.floor(vals.length / 2)] ?? dim.fallback[0]
    const pad = Math.max(median * 0.2, dim.key === 'longParagraphs' || dim.key === 'dashPerK' || dim.key === 'ellipsisPerK' || dim.key === 'clichePerK' ? 1 : 0.5)
    ranges[dim.key] = [round(Math.max(0, median - pad), dim.digits), round(median + pad, dim.digits)]
  }
  return {
    source,
    sampleCount: valid.length,
    sampleChars: metrics.reduce((a, m) => a + m.chars, 0),
    createdAt: now,
    ranges,
  }
}

/** 把目标卡渲染成一段给模型看的提示词。 */
export function styleTargetPrompt(target: StyleTarget | null): string {
  if (!target) return '（还没有风格目标。写几章之后点「蒸馏风格目标」，之后每次生成都会按你自己的写法定风格。）'
  const lines: string[] = []
  for (const dim of STYLE_DIMENSIONS) {
    const r = target.ranges?.[dim.key]
    if (!r) continue
    const unit = dim.unit ? ' ' + dim.unit : ''
    lines.push('- ' + dim.label + '：' + r[0] + '–' + r[1] + unit)
  }
  return (
    '（来源：' + target.source + '，样本 ' + target.sampleCount + ' 章 / ' + target.sampleChars + ' 字）' +
    String.fromCharCode(10) +
    lines.join(String.fromCharCode(10)) +
    String.fromCharCode(10) +
    '这些是作者自己写出来的真实指标，照着这个节奏写，不要跑偏。'
  )
}
