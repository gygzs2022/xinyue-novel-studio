// 新建作品时按这套模板生成世界观分类。用户可任意增删改。

export interface DefaultCategory {
  name: string
  groupType: 'world' | 'system' | 'custom'
  icon: string
  description: string
}

export const DEFAULT_SETTING_CATEGORIES: DefaultCategory[] = [
  { name: '时代背景', groupType: 'world', icon: '◷', description: '年代、时代特征、科技或文明水平' },
  { name: '地理势力', groupType: 'world', icon: '◇', description: '大陆、国家、城市、门派与势力关系' },
  { name: '社会规则', groupType: 'world', icon: '≡', description: '阶层、律法、货币、行业、权力结构' },
  { name: '禁忌与伏笔', groupType: 'world', icon: '▲', description: '不可触碰的禁忌、悬念、待揭开的谜团' },
  { name: '感情线', groupType: 'world', icon: '♡', description: '主要感情线、阶段与关键节点' },
  { name: '金手指设定', groupType: 'world', icon: '✦', description: '主角的特殊能力、系统、外挂及其限制' },
  { name: '经济体系', groupType: 'world', icon: '◈', description: '货币、物价、资源分布' },
  { name: '政治格局', groupType: 'world', icon: '♛', description: '权力结构、派系斗争、对外关系' },
  { name: '历史大事', groupType: 'world', icon: '❖', description: '影响当下的历史事件与时间线' },
  { name: '宗教信仰', groupType: 'world', icon: '☯', description: '信仰体系、教会、神话传说' },
]

export const CATEGORY_GROUP_LABEL: Record<string, string> = {
  world: '世界观',
  system: '体系',
  custom: '自定义',
}
