// 平台口味包：把各平台「编辑到底想要什么」变成可以判定、可以注入的数字。
//
// 为什么不能只有一段文字：平台档案里的「节奏要快、每章一个爽点」模型读得懂，
// 但作者拿它对照自己的稿子时无从下手。这里换成「每 500 字一个转折」「对话 25-40%」
// 这种能当场量的东西 —— 提示词里给模型，体检里给作者，两边用的是同一套数。

export type HookStrength = 'strong' | 'medium' | 'soft'

export interface PlatformTaste {
  code: string
  name: string
  /** 每隔多少字要有一个转折/刺激点（0 表示不要求）。 */
  beatEvery: number
  /** 单章爽点/爆点的目标个数区间。 */
  beatsPerChapter: [number, number]
  /** 对话占比目标区间（百分比）。 */
  dialogueRatio: [number, number]
  /** 一个自然段最多几行（一行按 20 字算），超了就是「大段描写」。 */
  maxParagraphLines: number
  /** 章末钩子的强度要求。 */
  hook: HookStrength
  /** 开篇三章必须完成的事，一句一条。 */
  openingBeats: string[]
  /** 一句话口味，进提示词。 */
  tasteLine: string
}

const PACKS: PlatformTaste[] = [
  {
    code: 'fanqie',
    name: '番茄小说',
    beatEvery: 500,
    beatsPerChapter: [2, 3],
    dialogueRatio: [25, 40],
    maxParagraphLines: 3,
    hook: 'strong',
    openingBeats: [
      '第一章开头 50 字内出事故或异常，第一章结束前给出第一个大刺激',
      '前两章把主角的处境、缺什么、想要什么讲清楚，不要留到后面补',
      '第三章之前必须有一次明确的当场打脸或翻盘',
    ],
    tasteLine: '免费阅读靠前 10 章留存，节奏能多快就多快，少描写多事件，每 500 字一个小转折。',
  },
  {
    code: 'qidian',
    name: '起点中文网',
    beatEvery: 800,
    beatsPerChapter: [1, 2],
    dialogueRatio: [20, 35],
    maxParagraphLines: 4,
    hook: 'strong',
    openingBeats: [
      '开局 500 字内出现冲突或异常',
      '金手指在前三章讲清规则与代价，不能无限制',
      '前三章至少展示一次主角的判断力，别让他一直被动',
    ],
    tasteLine: '付费订阅看追读曲线，爽点要硬、章末必须留钩，世界观说明拆进事件里。',
  },
  {
    code: 'qimao',
    name: '七猫免费小说',
    beatEvery: 600,
    beatsPerChapter: [2, 3],
    dialogueRatio: [25, 40],
    maxParagraphLines: 3,
    hook: 'strong',
    openingBeats: ['第一章就要冲突', '前两章交代清楚主角最缺的东西', '不要连续两章都没有实质进展'],
    tasteLine: '免费阅读，节奏接近番茄但可以稍微厚一点情绪，章末钩子不能软。',
  },
  {
    code: 'zongheng',
    name: '纵横中文网',
    beatEvery: 800,
    beatsPerChapter: [1, 2],
    dialogueRatio: [20, 35],
    maxParagraphLines: 4,
    hook: 'strong',
    openingBeats: ['开篇三章把主线目标钉死', '主角要有自己的判断，不要被剧情推着走', '每章留一个具体的悬念'],
    tasteLine: '男频长线，重视主线目标与更新稳定，别用大段回忆拖节奏。',
  },
  {
    code: 'qqreader',
    name: 'QQ阅读',
    beatEvery: 700,
    beatsPerChapter: [1, 2],
    dialogueRatio: [22, 38],
    maxParagraphLines: 4,
    hook: 'strong',
    openingBeats: ['前三章给出明确的爽感预期', '主角身上要有一个让人记住的特点', '别在开头塞设定名词'],
    tasteLine: '通用向，爽感与完成度都要，开头别拗口。',
  },
  {
    code: 'jjwxc',
    name: '晋江文学城',
    beatEvery: 1200,
    beatsPerChapter: [0, 1],
    dialogueRatio: [25, 45],
    maxParagraphLines: 5,
    hook: 'medium',
    openingBeats: [
      '第一章要把人物关系的张力立起来，而不是先讲背景',
      '前两章给一次情绪上的拉扯或错位',
      '人物的动机要能被读者理解，哪怕是错的',
    ],
    tasteLine: '看文笔与人物，爽点不是第一位；情绪要层层递进，章末钩子偏向情感悬念。',
  },
  {
    code: 'zhihu',
    name: '知乎盐选',
    beatEvery: 400,
    beatsPerChapter: [2, 3],
    dialogueRatio: [15, 35],
    maxParagraphLines: 4,
    hook: 'strong',
    openingBeats: ['第一句就要有反常识的判断或一个具体的反差事实', '前三段把「为什么值得看」讲完', '每节结尾都要拽一下'],
    tasteLine: '开篇即观点，短句、具体数字、敢下判断；故事类要强反转。',
  },
  {
    code: 'toutiao',
    name: '今日头条（微头条）',
    beatEvery: 200,
    beatsPerChapter: [1, 2],
    dialogueRatio: [10, 30],
    maxParagraphLines: 3,
    hook: 'strong',
    openingBeats: ['第一句给信息量或反差，不要铺垫', '前 3 行必须让读者知道这条在讲什么', '结尾留一句让人想评论的判断'],
    tasteLine: '口语化、短句、具体数字与细节，观点明确，敢下判断。',
  },
  {
    code: 'other',
    name: '未定平台',
    beatEvery: 700,
    beatsPerChapter: [1, 2],
    dialogueRatio: [20, 40],
    maxParagraphLines: 4,
    hook: 'medium',
    openingBeats: ['开头别铺垫', '前三章把主角想要什么讲清楚'],
    tasteLine: '按通用网文节奏处理：开头要快，章末留钩。',
  },
]

export const TASTE_PACKS = PACKS

export function defaultTaste(code: string | null | undefined): PlatformTaste {
  const hit = PACKS.find((p) => p.code === code)
  return hit ? { ...hit } : { ...PACKS[PACKS.length - 1] }
}

/** 作者改过的口味包和默认值合并。 */
export function mergeTaste(code: string | null | undefined, patch: Partial<PlatformTaste> | null | undefined): PlatformTaste {
  const base = defaultTaste(code)
  if (!patch) return base
  const out: PlatformTaste = { ...base }
  if (typeof patch.beatEvery === 'number' && patch.beatEvery >= 0) out.beatEvery = Math.round(patch.beatEvery)
  if (Array.isArray(patch.beatsPerChapter) && patch.beatsPerChapter.length === 2) {
    out.beatsPerChapter = [Number(patch.beatsPerChapter[0]) || 0, Number(patch.beatsPerChapter[1]) || 0]
  }
  if (Array.isArray(patch.dialogueRatio) && patch.dialogueRatio.length === 2) {
    out.dialogueRatio = [Number(patch.dialogueRatio[0]) || 0, Number(patch.dialogueRatio[1]) || 0]
  }
  if (typeof patch.maxParagraphLines === 'number' && patch.maxParagraphLines > 0) {
    out.maxParagraphLines = Math.round(patch.maxParagraphLines)
  }
  if (patch.hook === 'strong' || patch.hook === 'medium' || patch.hook === 'soft') out.hook = patch.hook
  if (Array.isArray(patch.openingBeats) && patch.openingBeats.length) {
    out.openingBeats = patch.openingBeats.map((s) => String(s)).filter(Boolean)
  }
  if (typeof patch.tasteLine === 'string' && patch.tasteLine.trim()) out.tasteLine = patch.tasteLine.trim()
  return out
}

export const HOOK_LABEL: Record<HookStrength, string> = {
  strong: '硬钩（必须有事发生，读者非翻下一章不可）',
  medium: '软钩（情绪或疑问悬着）',
  soft: '轻钩（点到为止）',
}

/** 进提示词的口味包。只放数字和硬要求，不放例子。 */
export function tastePrompt(taste: PlatformTaste): string {
  const lines: string[] = []
  lines.push('平台：' + taste.name)
  lines.push('口味：' + taste.tasteLine)
  if (taste.beatEvery > 0) lines.push('节奏：平均每 ' + taste.beatEvery + ' 字要有一个转折、信息翻转或小冲突，不能连续 ' + taste.beatEvery + ' 字都是铺垫。')
  lines.push('爆点：本章至少要有 ' + taste.beatsPerChapter[0] + '-' + taste.beatsPerChapter[1] + ' 个能让读者「哦」一下的点（打脸、揭露、翻盘、意外收获都算）。')
  lines.push('对话：对话占比目标 ' + taste.dialogueRatio[0] + '-' + taste.dialogueRatio[1] + '%，全是叙述读者会闷。')
  lines.push('段落：单个自然段不要超过 ' + taste.maxParagraphLines + ' 行（约 ' + taste.maxParagraphLines * 20 + ' 字），长了就切开。')
  lines.push('章末：' + HOOK_LABEL[taste.hook] + '。')
  if (taste.openingBeats.length) {
    lines.push('开篇额外要求：')
    for (const b of taste.openingBeats) lines.push('· ' + b)
  }
  return lines.join('\n')
}
