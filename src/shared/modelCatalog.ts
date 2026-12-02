// 内置模型知识库：把主流服务方的模型能力、上下文、采样限制、适合的写作环节写进程序，
// 这样「模型分工」能给出建议，「添加模型」也不用先调一次 /models 接口去猜。
//
// 三条原则：
//   1. 这里只是「知识」，不是白名单 —— 没收录的模型照样能用，只是没有建议。
//   2. 采样限制（temperature）优先于模型名：火山方舟的深度思考模型只接受 temperature=1，
//      撞上去就是 HTTP 400 `temperature only 1 is allowed for this model`，所以这里标出来，
//      client.ts 发请求前就会去掉该参数，不用等报错。
//   3. 能力评分是给「写中文网络小说」这个用途打的分，不是通用榜单。
//      同一家模型在代码、数学上可能很强，但正文写得像说明书的，prose 就只有 2 分。

export type TempPolicy = 'any' | 'only-1' | 'ignore'
/** chat 普通对话 / reasoning 深度思考 / coder 代码专用 / agent 智能体专用 / local 本地权重 */
export type ModelKind = 'chat' | 'reasoning' | 'coder' | 'agent' | 'local'

export interface ModelEntry {
  key: string
  vendor: string
  family: string
  /** 模型 ID 里出现这些子串就算命中（小写，取最长命中，越具体越优先） */
  match: string[]
  /** 上下文窗口（token） */
  context: number
  kind: ModelKind
  temp: TempPolicy
  /** 写中文小说正文的能力，1 最差 5 最好 */
  prose: 1 | 2 | 3 | 4 | 5
  /** 逻辑、结构、一致性审查 */
  logic: 1 | 2 | 3 | 4 | 5
  speed: 1 | 2 | 3 | 4 | 5
  /** 价格档，5 最贵 */
  price: 1 | 2 | 3 | 4 | 5
  chinese: 1 | 2 | 3 | 4 | 5
  note: string
  /** coding / agent 订阅套餐专用的模型，拿它写小说要先看套餐条款 */
  plan?: 'coding' | 'agent'
}

function m(
  key: string,
  vendor: string,
  family: string,
  match: string[],
  context: number,
  kind: ModelKind,
  temp: TempPolicy,
  scores: { prose: 1 | 2 | 3 | 4 | 5; logic: 1 | 2 | 3 | 4 | 5; speed: 1 | 2 | 3 | 4 | 5; price: 1 | 2 | 3 | 4 | 5; chinese: 1 | 2 | 3 | 4 | 5 },
  note: string,
  plan?: 'coding' | 'agent'
): ModelEntry {
  return { key, vendor, family, match, context, kind, temp, ...scores, note, plan }
}

export const MODEL_CATALOG: ModelEntry[] = [
  // ---------------- DeepSeek 官方 ----------------
  m('deepseek-reasoner', 'DeepSeek', 'DeepSeek 推理', ['deepseek-reasoner', 'deepseek-r1', 'deepseek-r1-'], 131072, 'reasoning', 'ignore',
    { prose: 3, logic: 5, speed: 3, price: 2, chinese: 5 },
    '便宜的逻辑强项。写正文会忍不住总结、爱讲道理，评审和一致性审查很合适；temperature 传了也无效，不会报错。'),
  m('deepseek-v4-pro', 'DeepSeek', 'DeepSeek V4 Pro', ['deepseek-v4-pro', 'deepseek-v4'], 262144, 'chat', 'any',
    { prose: 5, logic: 4, speed: 3, price: 2, chinese: 5 },
    '目前的旗舰。长文稳定、中文语感在线，最适合写正文与重修；单价高于对话版，别拿它做摘要这类小事。'),
  m('deepseek-v4-flash', 'DeepSeek', 'DeepSeek V4 Flash', ['deepseek-v4-flash', 'deepseek-flash'], 262144, 'chat', 'any',
    { prose: 2, logic: 3, speed: 5, price: 1, chinese: 4 },
    '极便宜的快速档。适合摘要、标签、字数预估、批量整理；写正文会用套话填满篇幅。'),
  m('deepseek-chat', 'DeepSeek', 'DeepSeek 对话', ['deepseek-chat', 'deepseek-v3', 'deepseek-v3.2', 'deepseek-v3-2'], 131072, 'chat', 'any',
    { prose: 4, logic: 4, speed: 4, price: 1, chinese: 5 },
    '性价比首选。中文网文的手感在国产里第一档；官方写作指南建议 temperature 调到 1.3~1.5，默认 0.8 会偏平。'),
  // ---------------- 火山方舟 / 豆包 ----------------
  m('doubao-seed-thinking', '火山方舟', '豆包 Seed 深度思考', ['doubao-seed-1-6-thinking', 'doubao-seed-1.6-thinking', 'doubao-1-5-thinking', 'doubao-seed-thinking'], 262144, 'reasoning', 'only-1',
    { prose: 3, logic: 5, speed: 2, price: 3, chinese: 5 },
    '只接受 temperature=1（改成别的直接 400，就是评审团红字那个报错）；思考链很长，适合一致性审查，不适合写正文。'),
  m('doubao-seed-chat', '火山方舟', '豆包 Seed', ['doubao-seed-1-6-', 'doubao-seed-1.6', 'doubao-seed-1-8', 'doubao-seed-2'], 262144, 'chat', 'any',
    { prose: 4, logic: 4, speed: 4, price: 2, chinese: 5 },
    '中文语感好、便宜、支持长上下文，适合写章与去 AI 味；也有深度思考开关，开思考后同样只吃温度 1。'),
  m('doubao-flash', '火山方舟', '豆包 Flash', ['doubao-seed-1-6-flash', 'doubao-1-5-lite', 'doubao-lite', 'doubao-flash'], 262144, 'chat', 'any',
    { prose: 2, logic: 2, speed: 5, price: 1, chinese: 4 },
    '极便宜极快，只适合摘要、标签、字数预估这类环节；正文别用。'),
  m('doubao-pro', '火山方舟', '豆包 Pro（旧）', ['doubao-1-5-pro', 'doubao-pro'], 32768, 'chat', 'any',
    { prose: 3, logic: 3, speed: 3, price: 2, chinese: 4 },
    '上一代豆包，上下文只有 32K，长篇容易掉前情；建议换到 Seed 系列。'),
  m('doubao-seed-code', '火山方舟', '豆包 Seed-Code', ['doubao-seed-code', 'doubao-code'], 262144, 'coder', 'only-1',
    { prose: 1, logic: 4, speed: 4, price: 2, chinese: 3 },
    '代码专用模型（Coding Plan 套餐主推）。写小说会写成需求文档，别绑任何创作环节。', 'coding'),
  // ---------------- 阿里云百炼 / 通义千问 ----------------
  m('qwen3-max', '阿里云百炼', '千问 3 Max', ['qwen3-max', 'qwen-max-latest'], 262144, 'chat', 'any',
    { prose: 4, logic: 4, speed: 3, price: 3, chinese: 5 },
    '旗舰中文模型，语感稳，长文不易跑偏；单价偏贵，建议只给写章、规划、重修。'),
  m('qwen-plus', '阿里云百炼', '千问 Plus', ['qwen-plus', 'qwen3-235b', 'qwen3-next'], 131072, 'chat', 'any',
    { prose: 4, logic: 3, speed: 4, price: 2, chinese: 5 },
    '写正文本体感最舒服的一档，价格适中；结构能力比 Max 弱一点，评审可以另配。'),
  m('qwen-turbo', '阿里云百炼', '千问 Turbo', ['qwen-turbo', 'qwen-flash'], 131072, 'chat', 'any',
    { prose: 2, logic: 2, speed: 5, price: 1, chinese: 4 },
    '便宜快，适合摘要/标签/预估字数；写正文会明显发空。'),
  m('qwen-long', '阿里云百炼', '千问 Long', ['qwen-long'], 1000000, 'chat', 'any',
    { prose: 3, logic: 3, speed: 3, price: 2, chinese: 4 },
    '百万级上下文，适合「把整本前文一次喂进去」的续写实验；创意一般。'),
  m('qwen3-coder', '阿里云百炼', '千问 3 Coder', ['qwen3-coder', 'qwen-coder'], 262144, 'coder', 'any',
    { prose: 1, logic: 4, speed: 4, price: 2, chinese: 3 },
    '代码专用（Coding Plan 套餐主推），写小说会输出成步骤清单。', 'coding'),
  // ---------------- 腾讯混元 ----------------
  m('hunyuan-turbos', '腾讯云混元', '混元 TurboS', ['hunyuan-turbos', 'hunyuan-turbo'], 32768, 'chat', 'any',
    { prose: 3, logic: 3, speed: 4, price: 1, chinese: 5 },
    '便宜、中文顺，上下文 32K 是硬伤，长篇会掉前情；适合辅助环节。'),
  m('hunyuan-large', '腾讯云混元', '混元 Large', ['hunyuan-large'], 32768, 'chat', 'any',
    { prose: 4, logic: 3, speed: 3, price: 2, chinese: 5 },
    '腾讯的千亿级模型，文笔在国产里靠前，但同样 32K 上下文。'),
  m('hunyuan-t1', '腾讯云混元', '混元 T1', ['hunyuan-t1', 'hunyuan-reasoner'], 32768, 'reasoning', 'any',
    { prose: 3, logic: 4, speed: 2, price: 2, chinese: 5 },
    '慢思考模型，适合改逻辑漏洞；输出带思维链，正文会偏说理。'),
  m('hunyuan-a13b', '腾讯云混元', '混元 A13B', ['hunyuan-a13b'], 32768, 'chat', 'any',
    { prose: 2, logic: 2, speed: 4, price: 1, chinese: 4 },
    '开源小模型，够用但不出彩，适合做分流里的小模型。'),
  // ---------------- 智谱 ----------------
  m('glm-4.6', '智谱 AI', 'GLM-4.6', ['glm-4.6', 'glm-4-6'], 204800, 'chat', 'any',
    { prose: 4, logic: 4, speed: 3, price: 2, chinese: 5 },
    '中文写作扎实、结构化输出稳定（JSON 很少崩），写章和生成设定都合适。'),
  m('glm-4.5-air', '智谱 AI', 'GLM-4.5-Air', ['glm-4.5-air', 'glm-4-5-air'], 131072, 'chat', 'any',
    { prose: 3, logic: 3, speed: 4, price: 1, chinese: 5 },
    '轻量版，性价比高，适合评审和辅助环节。'),
  m('glm-z1', '智谱 AI', 'GLM-Z1', ['glm-z1'], 131072, 'reasoning', 'any',
    { prose: 3, logic: 4, speed: 2, price: 1, chinese: 4 },
    '推理模型，便宜；写正文会过度解释因果。'),
  m('glm-coding', '智谱 AI', 'GLM Coding 套餐', ['glm-coding', 'coding-plan'], 204800, 'coder', 'any',
    { prose: 1, logic: 4, speed: 3, price: 1, chinese: 3 },
    '编程套餐通道，仅用于代码场景，写小说既不合条款也不合模型训练方向。', 'coding'),
  // ---------------- 月之暗面 Kimi ----------------
  m('kimi-k2-thinking', '月之暗面', 'Kimi K2 Thinking', ['kimi-k2-thinking', 'kimi-thinking'], 262144, 'reasoning', 'only-1',
    { prose: 3, logic: 5, speed: 2, price: 2, chinese: 5 },
    '国内最强的长链推理之一，只吃温度 1；适合一致性审查与伏笔盘点，别拿来写正文。'),
  m('kimi-k2', '月之暗面', 'Kimi K2', ['kimi-k2', 'kimi-latest'], 262144, 'chat', 'any',
    { prose: 4, logic: 4, speed: 3, price: 2, chinese: 5 },
    '长上下文 + 中文强，适合写章与整卷规划；速度中等。'),
  m('moonshot-v1', '月之暗面', 'Moonshot v1', ['moonshot-v1'], 131072, 'chat', 'any',
    { prose: 3, logic: 3, speed: 3, price: 2, chinese: 5 },
    '上一代，长文记忆还行，创意偏保守。'),
  // ---------------- 百度文心 ----------------
  m('ernie-x1', '百度千帆', '文心 X1', ['ernie-x1'], 32768, 'reasoning', 'any',
    { prose: 3, logic: 4, speed: 2, price: 2, chinese: 5 },
    '深度思考，中文理解好；正文偏教科书腔。'),
  m('ernie-4.5', '百度千帆', '文心 4.5', ['ernie-4.5', 'ernie-4-5'], 131072, 'chat', 'any',
    { prose: 3, logic: 3, speed: 3, price: 2, chinese: 5 },
    '中规中矩，网文手感一般，胜在稳定。'),
  // ---------------- 其他国产 ----------------
  m('minimax-m2', 'MiniMax', 'MiniMax M2', ['minimax-m2', 'minimax-text'], 204800, 'agent', 'any',
    { prose: 3, logic: 4, speed: 4, price: 2, chinese: 4 },
    '面向智能体与工具调用优化的模型，适合结构化任务，正文偏功能性。'),
  m('abab', 'MiniMax', 'abab', ['abab'], 245760, 'chat', 'any',
    { prose: 3, logic: 3, speed: 3, price: 2, chinese: 4 },
    '老系列，长上下文；现在建议优先用 M2 或别家。'),
  m('step-2', '阶跃星辰', 'Step-2', ['step-2', 'step-1'], 32768, 'chat', 'any',
    { prose: 3, logic: 3, speed: 3, price: 2, chinese: 4 },
    '中文表达可以，生态较小，适合当备用通道。'),
  m('spark', '讯飞星火', '星火', ['spark', 'generalv'], 32768, 'chat', 'any',
    { prose: 3, logic: 3, speed: 3, price: 2, chinese: 5 },
    '中文理解强，创意一般。'),
  // ---------------- 海外 ----------------
  m('gpt-5', 'OpenAI', 'GPT-5 系列', ['gpt-5', 'gpt5'], 400000, 'reasoning', 'only-1',
    { prose: 3, logic: 5, speed: 3, price: 5, chinese: 4 },
    '推理模型只接受 temperature=1（传别的直接 400）；逻辑极强，写中文正文反而不如国产。'),
  m('o3', 'OpenAI', 'o 系列推理', ['o3', 'o4-mini', 'o1'], 200000, 'reasoning', 'only-1',
    { prose: 2, logic: 5, speed: 2, price: 5, chinese: 3 },
    '老推理模型，中文语感差、贵，不建议用于任何创作环节。'),
  m('gpt-4', 'OpenAI', 'GPT-4 系列', ['gpt-4o', 'gpt-4.1', 'gpt-4-turbo', 'gpt-4'], 128000, 'chat', 'any',
    { prose: 3, logic: 4, speed: 4, price: 4, chinese: 3 },
    '结构化输出稳，但中文网文语感生硬（翻译腔），且贵。'),
  m('claude', 'Anthropic', 'Claude', ['claude'], 200000, 'chat', 'any',
    { prose: 4, logic: 4, speed: 3, price: 5, chinese: 3 },
    '英文写作极强，中文正文仍有翻译腔；API 在国内需中转，成本和合规都要考虑。'),
  m('gemini', 'Google', 'Gemini', ['gemini'], 1000000, 'chat', 'any',
    { prose: 3, logic: 4, speed: 4, price: 3, chinese: 3 },
    '超长上下文是优势，中文创意一般。'),
  m('grok', 'xAI', 'Grok', ['grok'], 131072, 'chat', 'any',
    { prose: 3, logic: 3, speed: 4, price: 3, chinese: 2 },
    '中文最弱的一档，国内也不便直连。'),
  // ---------------- 本地 ----------------
  m('local-qwen', '本地部署', 'Qwen 开源权重', ['qwen2.5', 'qwen2-', 'qwen3-8b', 'qwen3-14b', 'qwen3-32b'], 32768, 'local', 'any',
    { prose: 3, logic: 3, speed: 3, price: 1, chinese: 4 },
    '本地跑不花钱，但 7B~32B 档写长篇容易跑偏；适合当摘要素材的兜底。'),
  m('local-llama', '本地部署', 'Llama / Mistral 等', ['llama', 'mistral', 'yi-', 'glm-4-9b'], 32768, 'local', 'any',
    { prose: 2, logic: 2, speed: 3, price: 1, chinese: 2 },
    '开源通用权重，中文网文手感明显弱于国产商用模型。'),
]

// ---------------------------------------------------------------- 订阅套餐

export interface PlanNote {
  key: 'coding' | 'agent'
  name: string
  vendors: string
  what: string
  warn: string
}

export const PLAN_NOTES: PlanNote[] = [
  {
    key: 'coding',
    name: 'Coding Plan（编程套餐）',
    vendors: '火山方舟 / 阿里云百炼 / 智谱 / 月之暗面 等',
    what: '按月或按额度订阅，主推代码模型（doubao-seed-code、qwen3-coder、GLM coding 等），接口仍是 OpenAI 兼容的 /chat/completions。',
    warn: '三点要注意：① 模型是按代码语料调优的，写小说会输出成需求文档；② 套餐额度通常按请求数或抵扣系数计算，长篇一次写 3000 字很吃额度，比按 token 付费更贵；③ 部分套餐的服务条款限定「编程用途」，拿它跑小说生成属于超范围使用。',
  },
  {
    key: 'agent',
    name: 'Agent Plan（智能体套餐）',
    vendors: '火山方舟 等',
    what: '面向 Agent/工具调用场景的订阅，模型多为工具调用优化版（MiniMax M2 这类），支持多轮 function call。',
    warn: '本软件不需要工具调用能力，通用对话模型更便宜也更好写；只有在「结构化输出老是崩」时，才值得试 Agent 版模型做设定生成这类强 JSON 环节。',
  },
]

// ---------------------------------------------------------------- 环节画像

/** prose 要文笔 / logic 要逻辑 / fast 要便宜快 / structured 要稳定 JSON */
export type RoleNeed = 'prose' | 'logic' | 'fast' | 'structured'

export interface RoleProfile {
  need: RoleNeed
  hint: string
}

const P = (need: RoleNeed, hint: string): RoleProfile => ({ need, hint })

export const ROLE_PROFILES: Record<string, RoleProfile> = {
  draft: P('prose', '全流程最贵的一步，直接用最强的那一档'),
  polish: P('prose', '只改语言不改情节，同样要强模型'),
  humanize: P('prose', '按骨架重写整章，文笔要求等同写章'),
  rewrite: P('prose', '段落改写，文笔优先'),
  targeted_optimize: P('prose', '按指令改写，既要听话也要写得像人'),
  fixer: P('prose', '落实评审意见，改写量最大'),
  plan: P('logic', '把一句话扩成场景级章纲，结构感优先'),
  constraints: P('logic', '定死本章必须发生/禁止发生，逻辑优先'),
  season_plan: P('logic', '一卷拆成几季，要能看出故事弧'),
  outline: P('logic', '分卷结构与章节梗概'),
  outline_chapters: P('logic', '按卷展开章节列表'),
  outline_volumes: P('fast', '只推荐卷数，短任务'),
  outline_reverse: P('logic', '从正文反推结构，只归纳不创作'),
  recap: P('logic', '找逻辑漏洞与伏笔回收，逻辑比文笔重要'),
  continuity: P('logic', '只查章间衔接，一个判断'),
  finish_check: P('logic', '全书通读体检'),
  review_reader: P('logic', '读者视角判断追读，要能挑刺'),
  review_editor: P('logic', '编辑视角判断签约'),
  review_assistant: P('logic', '技法层面挑问题'),
  review_consistency: P('logic', '对照设定找矛盾，最吃上下文与逻辑'),
  setting_generate: P('structured', '一次输出 JSON 条目数组，格式必须稳'),
  setting_consolidate: P('fast', '合并重复条目'),
  characters_generate: P('structured', '输出角色卡 JSON 数组'),
  growth_generate: P('structured', '输出体系与阶位 JSON'),
  summary: P('fast', '压缩本章要点，短任务'),
  ref_summary: P('fast', '给文献写摘要与标签'),
  platform_advice: P('fast', '按平台档案给建议'),
  brief_suggest: P('structured', '一次给出书名/标签/简介 JSON'),
  recommend: P('structured', '开书方向 JSON 数组'),
  tag_map: P('fast', '逐条映射标签，短任务'),
  optimize: P('structured', '按作者意见改字段，输出短'),
  humanize_extract: P('structured', '把正文剥成事件骨架 JSON'),
}

export function roleNeedLabel(need: RoleNeed): string {
  if (need === 'prose') return '要文笔'
  if (need === 'logic') return '要逻辑'
  if (need === 'fast') return '要便宜快'
  return '要稳定 JSON'
}

// ---------------------------------------------------------------- 匹配与建议

export function normalizeModelId(modelId: string): string {
  return String(modelId || '')
    .trim()
    .toLowerCase()
    .replace(/^.*\//, '')
}

export function findModelEntry(modelId: string): ModelEntry | null {
  const id = normalizeModelId(modelId)
  if (!id) return null
  let best: ModelEntry | null = null
  let bestLen = 0
  for (const entry of MODEL_CATALOG) {
    for (const needle of entry.match) {
      if (needle.length > bestLen && id.includes(needle)) {
        best = entry
        bestLen = needle.length
      }
    }
  }
  return best
}

/** 知识库里没这个模型时的兜底判断：按名字猜它是不是代码/推理模型 */
function guessKind(modelId: string): ModelKind | null {
  const id = normalizeModelId(modelId)
  if (/(coder|code|devstral|starcoder)/.test(id)) return 'coder'
  if (/(reasoner|thinking|-r1|reasoning|o1|o3)/.test(id)) return 'reasoning'
  return null
}

export interface BindingAdvice {
  level: 'good' | 'ok' | 'warn' | 'bad' | 'unknown'
  /** 一行结论，放在环节名下面 */
  short: string
  /** 完整原因，鼠标悬停看 */
  reason: string
}

export function scoreForRole(role: string, modelId: string): number {
  const entry = findModelEntry(modelId)
  const profile = ROLE_PROFILES[role]
  // 知识库里没有的模型给低分（而不是中位数）：否则「按推荐分配」会在一堆未收录模型里
  // 永远挑中第一个 —— 那恰恰是掉进便宜小模型的原因。全部未收录时它们同分，仍取第一个。
  if (!entry || !profile) return 25
  const base =
    profile.need === 'prose'
      ? entry.prose * 18 + entry.chinese * 4 - entry.price * 2
      : profile.need === 'logic'
        ? entry.logic * 18 + entry.chinese * 3 - entry.price * 2
        : profile.need === 'fast'
          ? entry.speed * 14 + (6 - entry.price) * 6 + entry.chinese * 2
          : entry.logic * 12 + entry.chinese * 5 + entry.speed * 3 - entry.price * 2
  let penalty = 0
  if (entry.kind === 'coder') penalty += profile.need === 'prose' ? 60 : 25
  if (profile.need === 'prose' && entry.kind === 'reasoning') penalty += 22
  return Math.max(0, Math.min(100, base - penalty))
}

export function bindingAdvice(role: string, modelId: string): BindingAdvice {
  const profile = ROLE_PROFILES[role]
  if (!profile) return { level: 'unknown', short: '未收录环节', reason: '这个环节没有画像，按通用能力判断即可。' }
  const entry = findModelEntry(modelId)
  const guessed = entry ? null : guessKind(modelId)
  const kind = entry ? entry.kind : guessed
  const name = entry ? entry.vendor + ' · ' + entry.family : modelId
  if (!entry && !guessed) {
    return {
      level: 'unknown',
      short: '未收录，按通用能力用',
      reason: '知识库里没有「' + modelId + '」。它可能是新模型或私有部署，软件不做判断，建议先拿「去 AI 味」和一章正文试一下手感。',
    }
  }
  const tempNote =
    entry?.temp === 'only-1'
      ? '（该模型只接受 temperature=1，软件会自动去掉这个参数，不用你改）'
      : entry?.temp === 'ignore'
        ? '（该模型忽略 temperature 设置）'
        : ''
  if (kind === 'coder') {
    return {
      level: profile.need === 'prose' ? 'bad' : 'warn',
      short: '代码模型，不适合这里',
      reason: name + ' 是按代码语料调优的，写小说会输出成步骤清单或需求文档' + tempNote + '。',
    };
  }
  if (profile.need === 'prose') {
    if (kind === 'reasoning') {
      return {
        level: 'warn',
        short: '推理模型，正文会发干',
        reason: name + ' 会先想再写，成文爱总结、爱解释因果，读起来像说明文' + tempNote + '。建议改用对话模型写正文，把它留给一致性审查。',
      };
    }
    const prose = entry!.prose;
    if (prose >= 4) return { level: 'good', short: '合适', reason: name + ' 的中文正文手感在这一档里靠前' + tempNote + '。' };
    if (prose === 3) return { level: 'ok', short: '能用但不占优', reason: name + ' 能写，但文笔不是它的强项' + tempNote + '；追求成稿质量建议再上一档。' };
    return { level: 'warn', short: '文笔偏弱', reason: name + ' 写出来的正文容易发空、套话多' + tempNote + '，这个环节建议换更强的模型。' };
  }
  if (profile.need === 'logic') {
    if (kind === 'reasoning' || entry!.logic >= 4) {
      return { level: 'good', short: '合适', reason: name + ' 的逻辑与结构能力够用，正适合挑毛病' + tempNote + '。' };
    }
    if (entry!.logic === 3) return { level: 'ok', short: '够用', reason: name + ' 能看出明显问题，细碎的伏笔可能漏' + tempNote + '。' };
    return { level: 'warn', short: '逻辑偏弱', reason: name + ' 容易给出空泛评语（比如「节奏尚可」），起不到挑刺作用' + tempNote + '。' };
  }
  if (profile.need === 'fast') {
    if (entry!.price >= 4) {
      return { level: 'warn', short: '这个环节用旗舰是浪费', reason: name + ' 单价高，而这一步出错也只是白花一次调用' + tempNote + '；换成便宜模型更划算。' };
    }
    if (entry!.speed >= 4) return { level: 'good', short: '合适（省钱）', reason: name + ' 快且便宜，正适合这种短任务' + tempNote + '。' };
    return { level: 'ok', short: '能用', reason: name + ' 可以胜任，只是不算最省' + tempNote + '。' };
  }
  // structured
  if (entry!.logic >= 4) return { level: 'good', short: '合适', reason: name + ' 结构化输出稳定，JSON 不容易崩' + tempNote + '。' };
  if (entry!.logic === 3) return { level: 'ok', short: '基本可用', reason: name + ' 偶尔会漏字段或包一层说明，失败重试一次通常就好' + tempNote + '。' };
  return { level: 'warn', short: 'JSON 容易崩', reason: name + ' 输出结构化 JSON 不太稳，这个环节建议换逻辑强一点的模型' + tempNote + '。' };
}

export interface ModelOption {
  id: number
  modelId: string
  displayName: string
}

/** 给某个环节挑最合适的模型（只在本机已添加的模型里挑） */
export function recommendModelFor(role: string, models: ModelOption[]): ModelOption | null {
  let best: ModelOption | null = null
  let bestScore = -1
  for (const model of models) {
    const score = scoreForRole(role, model.modelId)
    if (score > bestScore) {
      bestScore = score
      best = model
    }
  }
  return best
}

export function recommendAll(roles: string[], models: ModelOption[]): { role: string; model: ModelOption; score: number }[] {
  const out: { role: string; model: ModelOption; score: number }[] = []
  for (const role of roles) {
    const model = recommendModelFor(role, models)
    if (model) out.push({ role, model, score: scoreForRole(role, model.modelId) })
  }
  return out
}

export const TEMP_POLICY_LABEL: Record<TempPolicy, string> = {
  any: '温度可调',
  'only-1': '只接受温度 1',
  ignore: '忽略温度',
}
