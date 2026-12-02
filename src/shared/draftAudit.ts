// 本地体检：不花一分钱、不调一次模型，把「AI 味」和「读不下去」的硬伤逐条指出来。
//
// 为什么要有它：风格卡（styleMetrics）只给整章的聚合指标，作者看完仍然不知道该改哪一句。
// 这里改的是**能定位到字**的问题 —— 每条都带原文片段和字符位置，点一下能跳过去。
// 规则来源：chinese-novelist 技能包的章节指南（前 20% 决定生死 / 十种开头 / AI 痕迹清除 /
// 「的」字密度 / 悬念十三式 / 内容扩充防注水），见 SPEC 附录。

import { analyzeStyle, AI_CLICHE } from './styleMetrics'
import type { PlatformTaste } from './platformTaste'

export type AuditLevel = 'bad' | 'warn' | 'ok'

export interface AuditSample {
  text: string
  index: number
}

export interface AuditFinding {
  key: string
  label: string
  level: AuditLevel
  count: number
  detail: string
  advice: string
  samples: AuditSample[]
}

export interface DraftAudit {
  chars: number
  score: number
  findings: AuditFinding[]
  stats: { dialogueRatio: number; aiWords: number; vagueWords: number; deRuns: number; sameSubjectRuns: number; idiomRuns: number }
}

/** AI 爱用、但真人也用的词。只有频次过高才算问题。 */
const VAGUE_WORDS = ['一些', '某种', '大概', '似乎', '仿佛', '好像', '或许', '可能', '某种程度上', '或多或少', '隐约', '莫名']

/** 高频四字格（成语/套话）。连续出现两个以上就算堆砌。 */
const IDIOMS = [
  '不知不觉', '不由自主', '情不自禁', '不由自主', '恍然大悟', '如释重负', '若有所思',
  '意味深长', '不置可否', '哭笑不得', '心潮澎湃', '热血沸腾', '五味杂陈', '难以言喻',
  '毛骨悚然', '不寒而栗', '目瞪口呆', '张口结舌', '哑口无言', '如坐针毡', '坐立不安',
  '风平浪静', '波澜不惊', '云淡风轻', '岁月静好', '光阴似箭', '日月如梭', '斗转星移',
  '气势磅礴', '蔚为壮观', '美轮美奂', '金碧辉煌', '雕梁画栋', '古色古香', '鸟语花香',
  '万籁俱寂', '鸦雀无声', '人山人海', '熙熙攘攘', '川流不息', '络绎不绝', '摩肩接踵',
  '心照不宣', '心领神会', '一目了然', '显而易见', '毋庸置疑', '不言而喻', '理所当然',
]

/** 开头禁忌：前 200 字出现这些，基本就是在劝退读者。 */
const OPENING_SINS: { key: string; label: string; re: RegExp }[] = [
  { key: 'weather', label: '天气开场', re: /(天气|阳光|晨曦|朝阳|夕阳|月色|乌云|大雨|细雨|雪花)/ },
  { key: 'routine', label: '日常流程开场', re: /(醒来|起床|刷牙|洗脸|吃早|洗漱|睁开眼|伸了个懒腰)/ },
  { key: 'recap', label: '回顾上章', re: /(上一章|前文说到|上回说到|话说|书接上回|前面提到)/ },
  { key: 'scenery', label: '纯风景铺垫', re: /(这座城市|这座城|放眼望去|远处是|街道两旁|群山连绵)/ },
  { key: 'explain', label: '背景说明书', re: /(这个世界的|在这个时代|所谓|也就是说|众所周知)/ },
]

const HOOK_SIGNALS = /[？?…]|突然|竟|却|没想到|就在这时|然而|难道|不可能|谁也没/

function clean(s: string): string {
  return String(s ?? '').replace(/\s/g, '')
}

function splitSentences(raw: string): { text: string; index: number }[] {
  const out: { text: string; index: number }[] = []
  const re = /[^。！？；\n]+[。！？；]?/g
  let m: RegExpExecArray | null
  while ((m = re.exec(raw)) !== null) {
    const t = m[0].trim()
    if (t) out.push({ text: t, index: m.index })
  }
  return out
}

function findAll(text: string, needle: string, cap = 20): AuditSample[] {
  const out: AuditSample[] = []
  if (!needle) return out
  let from = 0
  while (out.length < cap) {
    const i = text.indexOf(needle, from)
    if (i < 0) break
    out.push({ text: needle, index: i })
    from = i + needle.length
  }
  return out
}

/**
 * 扫描词表命中：同一位置优先匹配更长的词，命中后跳过，避免「缓缓地」被算成「缓缓」+「缓缓地」两次。
 * 返回的 index 一定落在原文里，UI 可以据此跳转。
 */
function scanWords(raw: string, words: string[]): { word: string; index: number }[] {
  const sorted = words.filter((w) => !!w).sort((a, b) => b.length - a.length)
  const hits: { word: string; index: number }[] = []
  let i = 0
  while (i < raw.length) {
    let matched = ''
    for (const w of sorted) {
      if (raw.startsWith(w, i)) { matched = w; break }
    }
    if (matched) {
      hits.push({ word: matched, index: i })
      i += matched.length
    } else {
      i += 1
    }
  }
  return hits
}

function countOf(text: string, needle: string): number {
  if (!needle) return 0
  let n = 0
  let from = 0
  while (true) {
    const i = text.indexOf(needle, from)
    if (i < 0) break
    n++
    from = i + needle.length
  }
  return n
}

function ratio(a: number, b: number): number {
  return b > 0 ? a / b : 0
}

/** 主入口：正文 -> 体检单。纯本地，毫秒级。 */
export function auditDraft(text: string, taste?: PlatformTaste | null): DraftAudit {
  const raw = String(text ?? '')
  const plain = clean(raw)
  const chars = plain.length
  const style = analyzeStyle(raw)
  const findings: AuditFinding[] = []

  // 1. 开头：前 20% 决定生死
  const head = raw.slice(0, 220)
  const headPlain = clean(head)
  const sin = OPENING_SINS.filter((s) => s.re.test(headPlain))
  if (sin.length) {
    findings.push({
      key: 'opening',
      label: '开头犯忌：' + sin.map((s) => s.label).join('、'),
      level: 'bad',
      count: sin.length,
      detail: '前 220 字里出现了「' + sin.map((s) => headPlain.match(s.re)?.[0] ?? s.label).join('」「') + '」。读者在前 20% 就决定要不要看下去，天气、起床、回顾上章、纯风景、背景说明书都会把人劝走。',
      advice: '把第一段换成「行动中开场」：人物正在做一件有后果的事，第一句就出事。参照十种强力开头：行动中开场、反常情境、震撼对话、倒计时、重大发现、危机时刻、谜团、背叛、重大选择、结局预告。',
      samples: [{ text: raw.slice(0, 40), index: 0 }],
    })
  }
  if (chars > 400) {
    const headDialogue = /[“「『]/.test(head)
    const headAction = /[走跑抓拉推扔摔撞握抬转站坐蹲跳打开关捡砍刺劈]/ .test(headPlain)
    if (!headDialogue && !headAction) {
      findings.push({
        key: 'opening_static',
        label: '开头没有对话也没有动作',
        level: 'warn',
        count: 1,
        detail: '前 220 字既没有一句对白，也没有一个具体动作，全是在交代和描述。',
        advice: '让第一个出场人物先动起来或者说一句话，环境信息嵌进动作里带出来。',
        samples: [{ text: raw.slice(0, 40), index: 0 }],
      })
    }
  }

  // 2. AI 腔词句
  const aiScan = scanWords(raw, AI_CLICHE)
  const aiMap = new Map<string, AuditSample[]>()
  for (const h of aiScan) {
    const arr = aiMap.get(h.word) ?? []
    arr.push({ text: h.word, index: h.index })
    aiMap.set(h.word, arr)
  }
  const aiHits = Array.from(aiMap.entries())
    .map(([word, samples]) => ({ word, n: samples.length, samples: samples.slice(0, 2) }))
    .sort((a, b) => b.n - a.n)
  const aiTotal = aiHits.reduce((s, h) => s + h.n, 0)
  const aiPerK = chars > 0 ? (aiTotal * 1000) / chars : 0
  if (aiTotal > 0 && aiPerK > 3) {
    findings.push({
      key: 'ai_words',
      label: 'AI 腔词句偏多（' + aiTotal + ' 处，每千字 ' + aiPerK.toFixed(1) + '）',
      level: aiPerK > 6 ? 'bad' : 'warn',
      count: aiTotal,
      detail: '最密的几个：' + aiHits.slice(0, 6).map((h) => h.word + '×' + h.n).join('、') + '。单个词不算错，密度高了就是模型的腔调。',
      advice: '把「缓缓地／轻轻地／仿佛／不由得／心中一动」换成具体动作或直接删掉。一句里最多留一个这类词。',
      samples: (() => {
        const out: AuditSample[] = []
        for (const h of aiHits) {
          if (out.length >= 6) break
          if (h.samples[0]) out.push(h.samples[0])
        }
        return out
      })(),
    })
  }

  // 3. 模糊词
  const vagueHits: AuditSample[] = scanWords(raw, VAGUE_WORDS).map((h) => ({ text: h.word, index: h.index }))
  if (vagueHits.length >= 6 && chars > 500) {
    findings.push({
      key: 'vague',
      label: '模糊词太多（' + vagueHits.length + ' 处）',
      level: vagueHits.length > 14 ? 'bad' : 'warn',
      count: vagueHits.length,
      detail: '「似乎、仿佛、大概、某种」这类词是在替读者打圆场 —— 说明你自己也没想清楚那是什么。',
      advice: '要么写实（到底是什么），要么删掉。刻意的不确定才用它。',
      samples: (() => {
        const seen = new Set<string>()
        const out: AuditSample[] = []
        for (const v of vagueHits) {
          if (seen.has(v.text)) continue
          seen.add(v.text)
          out.push(v)
          if (out.length >= 6) break
        }
        return out
      })(),
    })
  }

  // 4. 四字格连用
  const idiomRuns: AuditFinding[] = []
  for (let i = 0; i < IDIOMS.length; i++) {
    const first = IDIOMS[i]
    const f = findAll(raw, first, 10)
    for (const s of f) {
      const after = raw.slice(s.index + first.length, s.index + first.length + 8)
      const second = IDIOMS.find((w) => w !== first && after.startsWith(w))
      if (second) {
        idiomRuns.push({
          key: 'idiom',
          label: '四字成语连用：' + first + ' + ' + second,
          level: 'warn',
          count: 1,
          detail: '连续两个四字格是 AI 最典型的排比习惯，读起来像总结陈词。',
          advice: '留一个，另一个换成口语或具体动作。',
          samples: [{ text: first + second, index: s.index }],
        })
      }
    }
  }
  if (idiomRuns.length) findings.push(idiomRuns[0])

  // 5. 「的」字密度
  const sentences = splitSentences(raw)
  const deRuns = sentences.filter((s) => countOf(s.text, '的') >= 3).slice(0, 10)
  if (deRuns.length >= 2 && sentences.length >= 8) {
    const bad = deRuns.length >= 3 && deRuns.length / Math.max(sentences.length, 1) > 0.08
    findings.push({
      key: 'de',
      label: '「的」字密度过高（' + deRuns.length + ' 句超 3 个）',
      level: bad ? 'bad' : 'warn',
      count: deRuns.length,
      detail: '一句话里三个以上的「的」，读起来会拖 —— 修饰语叠太多了。',
      advice: '「他的红色的漂亮的大衣」→「他那件红大衣」。一句最多两个「的」。',
      samples: deRuns.slice(0, 5).map((s) => ({ text: s.text.slice(0, 40), index: s.index })),
    })
  }

  // 6. 连续同主语短句
  const pron = /^(他|她|它|我|你|他们|她们)(?![们])/
  let runStart = -1
  let runLen = 0
  let worst = { start: -1, len: 0, pron: '' }
  for (let i = 0; i < sentences.length; i++) {
    const m = sentences[i].text.match(pron)
    if (m) {
      if (runStart < 0) { runStart = i; runLen = 0 }
      runLen++
      if (runLen > worst.len) worst = { start: runStart, len: runLen, pron: m[1] }
    } else {
      runStart = -1
      runLen = 0
    }
  }
  if (worst.len >= 4) {
    findings.push({
      key: 'same_subject',
      label: '连续 ' + worst.len + ' 句都是「' + worst.pron + '」开头',
      level: 'warn',
      count: worst.len,
      detail: '句式重复，读者会感到机械。',
      advice: '合并、省略主语、或改从句式（先写动作结果，再交代是谁做的）。',
      samples: sentences.slice(worst.start, worst.start + worst.len).map((s) => ({ text: s.text.slice(0, 40), index: s.index })),
    })
  }

  // 7. 对话占比
  const dRatio = ratio(style.dialogueRatio, 100)
  if (chars > 800 && dRatio < 0.15) {
    findings.push({
      key: 'dialogue',
      label: '对话太少（' + Math.round(dRatio * 100) + '%）',
      level: dRatio < 0.08 ? 'bad' : 'warn',
      count: Math.round(dRatio * 100),
      detail: '整章几乎都是叙述，没有让角色开口。读者会觉得闷。',
      advice: '把一段转述改成对话（尤其是信息交代和冲突的地方），参考 30% 的经验值。每段对白要有目的：争、试探、掩饰、交换。',
      samples: [],
    })
  }

  // 8. 段落等长
  const paras = raw.split(/\n+/).map((s) => clean(s)).filter((s) => s.length > 0)
  if (paras.length >= 6) {
    const lens = paras.map((p) => p.length)
    const mean = lens.reduce((a, b) => a + b, 0) / lens.length
    const variance = lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length
    const cv = mean > 0 ? Math.sqrt(variance) / mean : 0
    if (cv < 0.18) {
      findings.push({
        key: 'paragraph_uniform',
        label: '段落长度太均匀（波动 ' + Math.round(cv * 100) + '%）',
        level: 'warn',
        count: paras.length,
        detail: '每段都差不多长，是模型分段习惯的典型特征，读起来像节拍器。',
        advice: '该一句话成段就一句话成段；情绪爆发处用短段，铺陈处才用长段。',
        samples: [],
      })
    }
  }

  // 9. 结尾钩子
  const tail = raw.slice(-200)
  if (chars > 800 && !HOOK_SIGNALS.test(tail)) {
    findings.push({
      key: 'hook',
      label: '结尾没有钩子',
      level: 'warn',
      count: 1,
      detail: '最后 200 字里没有问句、省略、转折或意外。读者没有理由点下一章。',
      advice: '章末钩子十三式里挑一式：突然揭示、紧急危机、未完成的动作、身份反转、两难选择、神秘线索、时间限制、承诺/威胁、离奇消失、言外之意、意象钩子、回声钩子、留白钩子。',
      samples: [],
    })
  }

  // 10. 标点习惯
  if (style.dashPerK > 8) {
    findings.push({
      key: 'dash',
      label: '破折号过密（每千字 ' + style.dashPerK + ' 个）',
      level: 'warn',
      count: Math.round(style.dashPerK),
      detail: '破折号是 AI 用来「补充解释」的拐杖，用多了句子会变碎。',
      advice: '能断句就断句，能删就删；一章留三五个足够。',
      samples: findAll(raw, '——', 4),
    })
  }

  // 11. 平台口味：作者在上面调的那套数字，这里拿来当场对一遍
  if (taste && chars > 500) {
    const dr = Math.round(dRatio * 100)
    const lo = taste.dialogueRatio[0]
    const hi = taste.dialogueRatio[1]
    if (dr < lo) {
      findings.push({
        key: 'platform_dialogue',
        label: '对话占比 ' + dr + '%，低于' + taste.name + '的 ' + lo + '-' + hi + '%',
        level: dr < lo - 10 ? 'bad' : 'warn',
        count: dr,
        detail: '这个平台读者习惯靠对话推进，整章都是叙述会被划走。',
        advice: '挑两处信息交代或冲突，改成对话；每段对白要有目的：争、试探、掩饰、交换。',
        samples: [],
      })
    }
    const overLong = paras.filter((p) => p.length > taste.maxParagraphLines * 20)
    if (overLong.length >= 2) {
      findings.push({
        key: 'platform_paragraph',
        label: '有 ' + overLong.length + ' 段超过 ' + taste.maxParagraphLines + ' 行',
        level: 'warn',
        count: overLong.length,
        detail: '「' + taste.name + '」口味包要求单段不超过 ' + taste.maxParagraphLines + ' 行（约 ' + taste.maxParagraphLines * 20 + ' 字），手机屏幕上大段文字最容易被划走。',
        advice: '在动作切换、说话人变化的地方断开；一段只做一件事。',
        samples: overLong.slice(0, 3).map((p) => ({ text: p.slice(0, 40), index: Math.max(0, raw.indexOf(p)) })),
      })
    }
    if (taste.hook === 'strong' && chars > 800 && !HOOK_SIGNALS.test(raw.slice(-200))) {
      findings.push({
        key: 'platform_hook',
        label: '章末钩子不够硬（' + taste.name + '要硬钩）',
        level: 'bad',
        count: 1,
        detail: '这个平台的读者是「看完这章点下一章」的节奏，结尾平着落会直接掉追读。',
        advice: '最后一句换成：没做完的动作、没说出口的话、突然出现的第三个人，或者一个具体的时间点。',
        samples: [],
      })
    }
  }

  // 计分：bad 扣 18，warn 扣 8；开头和结尾问题加权
  let score = 100
  for (const f of findings) score -= f.level === 'bad' ? 18 : 8
  if (score < 0) score = 0

  return {
    chars,
    score,
    findings,
    stats: {
      dialogueRatio: Math.round(dRatio * 100),
      aiWords: aiTotal,
      vagueWords: vagueHits.length,
      deRuns: deRuns.length,
      sameSubjectRuns: worst.len,
      idiomRuns: idiomRuns.length,
    },
  }
}

/** 给作者看的一句话结论。 */
export function auditVerdict(a: DraftAudit): string {
  if (a.chars < 200) return '太短了，先写够字数再体检。'
  if (a.score >= 90) return '干净。可以直接定稿。'
  if (a.score >= 75) return '基本没问题，挑几条看看就够。'
  if (a.score >= 55) return '有硬伤，改完再定稿。'
  return '问题比较多，建议先跑一次「两段式去 AI 味」，再回来体检。'
}