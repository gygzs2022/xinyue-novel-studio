// AI 环节定义。主进程与界面共用，保证模型分工、提示词模板、生成记录三处的 key 一致。

export interface RoleDef {
  key: string
  label: string
  group: '生成' | '辅助' | '评审'
  desc: string
}

export const ROLES: RoleDef[] = [
  { key: 'setting_generate', label: '设定生成', group: '生成', desc: '按作品档案生成世界观各分类的设定条目' },
  { key: 'setting_consolidate', label: '设定整理', group: '生成', desc: '把重复的设定条目按语义合并，减少注入提示词时的冗余' },
  { key: 'characters_generate', label: '角色生成', group: '生成', desc: '生成主角/配角/反派等完整角色卡' },
  { key: 'growth_generate', label: '成长体系生成', group: '生成', desc: '生成能力/等级/资源等成长体系与阶位' },
  { key: 'outline_volumes', label: '卷数推荐', group: '生成', desc: '根据题材与目标字数推荐分卷规模' },
  { key: 'outline', label: '大纲生成', group: '生成', desc: '分卷结构与章节一句话梗概' },
  { key: 'outline_chapters', label: '大纲章纲', group: '生成', desc: '把某一卷展开成章节列表（大纲分批生成）' },
  { key: 'constraints', label: '约束清单', group: '生成', desc: '动笔前固定本章必须发生/禁止发生/停笔点，作者确认后才允许生成' },
  { key: 'plan', label: '规划生成', group: '生成', desc: '把章节梗概展开成场景级章纲' },
  { key: 'draft', label: '写章', group: '生成', desc: '正文生成与续写' },
  { key: 'rewrite', label: '改写优化', group: '辅助', desc: '选中段落的改写、润色、换风格' },
  { key: 'polish', label: '去 AI 味润色', group: '辅助', desc: '只改语言不改情节，清掉 AI 腔与万能句' },
  { key: 'humanize_extract', label: '剧情脱壳', group: '辅助', desc: '把已成稿的正文剥成剧情骨架 JSON：只留事件、事实、数字与对话含义，不留原句' },
  { key: 'humanize', label: '脱壳重写去 AI 味', group: '辅助', desc: '按剧情骨架重写整章，事件一条不丢、句子一句不复用' },
  { key: 'fixer', label: '按评审意见重修', group: '生成', desc: '逐条落实评审意见，不自由发挥' },
  { key: 'recap', label: '章节复盘', group: '评审', desc: '每章写完自查逻辑漏洞、伏笔回收、爽点与续写方向' },
  { key: 'continuity', label: '章间接力校验', group: '评审', desc: '只查一处：本章开头有没有接住上一章的结尾（人物/时间/地点/因果不断裂）' },
  { key: 'season_plan', label: '分季规划', group: '生成', desc: '把一卷拆成若干季，每季一个完整故事弧' },
  { key: 'targeted_optimize', label: '指令式优化', group: '辅助', desc: '按作者的具体指令改写大纲/季/正文' },
  { key: 'optimize', label: 'AI 优化', group: '辅助', desc: '全站通用的字段优化（带作者意见）' },
  { key: 'summary', label: '章节摘要', group: '辅助', desc: '定稿后生成摘要，供长篇记忆使用' },
  { key: 'ref_summary', label: '文献摘要', group: '辅助', desc: '给上传的参考文献生成摘要与标签' },
  { key: 'platform_advice', label: '平台写作建议', group: '辅助', desc: '开书向导里按平台给写作建议' },
  { key: 'brief_suggest', label: '开书档案建议', group: '辅助', desc: '由初步想法生成书名候选/题材/标签/卖点/简介/封面提示词/文风' },
  { key: 'recommend', label: '开书推荐', group: '辅助', desc: '首页开书方向推荐' },
  { key: 'finish_check', label: '全书体检', group: '评审', desc: '完结时通读摘要层做全局检查' },
  { key: 'tag_map', label: '标签换词', group: '辅助', desc: '把作者自拟的标签映射到番茄官方词库，只换词不改意思' },
  { key: 'review_reader', label: '读者评审', group: '评审', desc: '以目标平台读者视角评判本章' },
  { key: 'review_editor', label: '编辑评审', group: '评审', desc: '按平台编辑标准审稿' },
  { key: 'review_assistant', label: '写作助手', group: '评审', desc: '技法层面评判' },
  { key: 'review_consistency', label: '一致性审查', group: '评审', desc: '对照设定与前文找矛盾' },
  { key: 'name_forge', label: '取名器', group: '辅助', desc: '按本书题材与世界观的语感，批量出人名/地名/势力/功法/宝物，且不跟已有名字撞' },
  { key: 'outline_reverse', label: '旧书反推大纲', group: '辅助', desc: '从已写成的正文归纳分卷与每章一句话，只归纳不创作' },
]

/** 评审团的四个角色。界面里的「评审团」和「迭代重修」都用这一份，避免两处写岔。 */
export const REVIEW_ROLE_KEYS: string[] = [
  'review_reader',
  'review_editor',
  'review_assistant',
  'review_consistency',
]

/**
 * 常规评审只跑这两个角色：读者看追读、编辑看签约。
 * 关键章（签约章、卷末章、大高潮）再切到全量四个角色 —— 一致性审查最贵，默认不常开。
 */
export const STANDARD_REVIEW_ROLE_KEYS: string[] = ['review_reader', 'review_editor']

export const ROLE_KEYS: string[] = ROLES.map((r) => r.key)

/**
 * 可以用便宜模型的辅助环节。
 * 判断标准：出错也只是白花一次调用，不影响正文本身 —— 摘要、文献摘要、开书建议这类。
 * 写章、规划、大纲、约束、重修、去 AI 味不在里面：这几个直接决定章节能不能看。
 */
export const AUX_ROLE_KEYS: string[] = [
  'setting_consolidate',
  'growth_generate',
  'season_plan',
  'targeted_optimize',
  'optimize',
  'rewrite',
  'recap',
  'summary',
  'ref_summary',
  'platform_advice',
  'brief_suggest',
  'recommend',
  'finish_check',
  'outline_reverse',
  'tag_map',
]

export interface RoutingPreset {
  key: 'save' | 'balanced' | 'best'
  label: string
  /** 这套预设会绑到小模型的环节 */
  auxRoles: string[]
  desc: string
}

/**
 * 分流预设。只动 auxRoles 里列到的环节，其余环节（含作者手调过的）一律不碰。
 * 主模型不用选：没绑定的环节本来就跟随第一个可用模型。
 */
export const ROUTING_PRESETS: RoutingPreset[] = [
  {
    key: 'save',
    label: '省钱',
    auxRoles: [...AUX_ROLE_KEYS, 'review_reader', 'review_editor'],
    desc: '除写章/规划/大纲/约束/重修/去 AI 味之外都走小模型，连评审也走小模型',
  },
  {
    key: 'balanced',
    label: '平衡',
    auxRoles: AUX_ROLE_KEYS,
    desc: '只有设定整理、摘要、开书建议这类纯辅助环节走小模型，评审仍走主模型',
  },
  {
    key: 'best',
    label: '最佳',
    auxRoles: [],
    desc: '清掉上两种分流，所有环节跟随默认模型',
  },
]

/** 预设可能触及的全部环节，用于「最佳」时回滚。 */
export const PRESET_SCOPE_KEYS: string[] = Array.from(new Set(ROUTING_PRESETS.flatMap((p) => p.auxRoles)))


export function roleLabel(key: string): string {
  return ROLES.find((r) => r.key === key)?.label ?? key
}
