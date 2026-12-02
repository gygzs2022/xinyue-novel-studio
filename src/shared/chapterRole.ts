// 章节角色（chapter role）：一章在整本书的节奏里扮演什么角色。
//
// 为什么要有这个：AI 写长篇最典型的病是「章章都在升级」——每一章都紧张、每一章都有爆点，
// 读者连着看十章的强刺激反而麻木，追读曲线是平的。真人作者会安排喘息、铺垫、余波。
// 这一套配额来自灵枢 4.0 的 chapter_plot_agent：把角色写进章纲，并且强制检查相邻章的关系。

export type ChapterRoleKey = 'breath' | 'setup' | 'escalate' | 'payoff' | 'aftermath'

export interface ChapterRoleDef {
  key: ChapterRoleKey
  label: string
  desc: string
}

export const CHAPTER_ROLES: ChapterRoleDef[] = [
  { key: 'breath', label: '喘息', desc: '冲突之后收一口气：日常、关系、伏笔铺垫；不要升主冲突' },
  { key: 'setup', label: '铺垫', desc: '把下一场冲突的要素先摆出来：新人物、新规则、新线索' },
  { key: 'escalate', label: '升级', desc: '主冲突升一级：目标变难、代价变大、对手变强' },
  { key: 'payoff', label: '爆发', desc: '兑现前面的铺垫：正面冲突、翻盘、大揭露' },
  { key: 'aftermath', label: '余波', desc: '爆发的后果：伤势、损失、关系变化；不要马上开新战场' },
]

export const CHAPTER_ROLE_KEYS: ChapterRoleKey[] = CHAPTER_ROLES.map((r) => r.key)

export function chapterRoleLabel(key?: string | null): string {
  const hit = CHAPTER_ROLES.find((r) => r.key === key)
  return hit ? hit.label : '未定'
}

/** 配额规则写成给模型看的一段话，也直接显示给作者（同一份文本，不会两处说岔）。 */
export const CHAPTER_ROLE_QUOTA_RULES: string[] = [
  '一章只能有一个主冲突走向，不允许同时升级两条线',
  '连续两章不能都是「爆发」',
  '「爆发」的前一章和后一章至少各有一章「喘息」或「余波」',
  '每 10 章里「爆发」不超过 3 章，「升级」不超过一半',
  '「喘息」+「余波」在所有章里不少于三分之一',
  '「铺垫」章必须真的为后面某章服务，不能只是过渡',
]

export function chapterRoleQuotaText(): string {
  return CHAPTER_ROLE_QUOTA_RULES.map((line) => '· ' + line).join(String.fromCharCode(10))
}
