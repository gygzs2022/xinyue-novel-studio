// 作品形态：决定走哪套流程、默认字数、以及给 AI 的写作指引。

export type WorkType = 'long' | 'short' | 'micro'

export interface WorkTypeDef {
  value: WorkType
  label: string
  desc: string
  /** 默认目标字数 */
  defaultTargetWords: number
  /** 单章/单篇建议字数区间 */
  unitWordsMin: number
  unitWordsMax: number
  /** 是否需要分卷 */
  hasVolumes: boolean
  /** 单篇的叫法：章 / 篇 / 条 */
  unitLabel: string
  /** 注入提示词的写作指引 */
  promptHint: string
}

export const WORK_TYPES: WorkTypeDef[] = [
  {
    value: 'long',
    label: '长篇小说',
    desc: '分卷分章，几十万到几百万字，需要长线大纲与伏笔管理',
    defaultTargetWords: 1000000,
    unitWordsMin: 2000,
    unitWordsMax: 3000,
    hasVolumes: true,
    unitLabel: '章',
    promptHint: '这是长篇小说的一章。按章纲推进，不要跳步，也不要把后面章节的情节提前写掉。',
  },
  {
    value: 'short',
    label: '短篇小说',
    desc: '单篇或几篇，几千到几万字，讲完一个完整故事',
    defaultTargetWords: 20000,
    unitWordsMin: 3000,
    unitWordsMax: 8000,
    hasVolumes: false,
    unitLabel: '篇',
    promptHint:
      '这是短篇小说的一篇。要求结构完整：开篇立刻进入情境，中段有一次转折，结尾要有回响。不要留长篇式的钩子，也不要铺开支线。',
  },
  {
    value: 'micro',
    label: '微头条',
    desc: '几百到两千字的短内容，一次一发，靠开头抓人',
    defaultTargetWords: 800,
    unitWordsMin: 300,
    unitWordsMax: 1500,
    hasVolumes: false,
    unitLabel: '条',
    promptHint:
      '这是微头条体裁的短文。要求：第一句就要有信息量或反差，不要铺垫；全文口语化、短句为主，段落之间可以空行；结尾可以留一句观点或反问。不要写成分章连载。',
  },
]

/**
 * 一次最多连续生成几章。
 * 调研里多个长篇写作框架都建议一次 1-2 章 —— 批量越大，模型对上游设定的遵循度下降越明显，
 * 写到第 5 章时前面几章已经跑偏了，返工成本比一章一章写高得多。
 */
export const MAX_BATCH_CHAPTERS = 2

export function workTypeDef(value: string | null | undefined): WorkTypeDef {
  return WORK_TYPES.find((w) => w.value === value) ?? WORK_TYPES[0]
}

export function workTypeLabel(value: string | null | undefined): string {
  return workTypeDef(value).label
}
