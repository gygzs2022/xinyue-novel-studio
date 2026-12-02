// 平台简表。M7 会在此基础上建立完整的「平台特性库」（审核红线、编辑口味等）。

export interface PlatformBrief {
  code: string
  name: string
  audience: string
}

export const PLATFORMS: PlatformBrief[] = [
  { code: 'qidian', name: '起点中文网', audience: '男频' },
  { code: 'fanqie', name: '番茄小说', audience: '通用' },
  { code: 'jjwxc', name: '晋江文学城', audience: '女频' },
  { code: 'qimao', name: '七猫免费小说', audience: '通用' },
  { code: 'zongheng', name: '纵横中文网', audience: '男频' },
  { code: 'qqreader', name: 'QQ阅读', audience: '通用' },
  { code: 'zhihu', name: '知乎盐选', audience: '通用' },
  { code: 'other', name: '其他 / 暂不确定', audience: '通用' },
]

export function platformName(code: string | null): string {
  if (!code) return '未选平台'
  return PLATFORMS.find((p) => p.code === code)?.name ?? code
}

export const WRITING_MODES = [
  { value: 'manual', label: '纯手写', desc: 'AI 面板全部隐藏，只当写作工具用' },
  { value: 'assist', label: 'AI 辅助', desc: '每个环节的 AI 都由你主动触发（默认）' },
  { value: 'auto', label: '纯 AI', desc: '从设定到完结一键跑通，你只做终审' },
]

export const PROJECT_STATUS: Record<string, string> = {
  setting: '设定中',
  outline: '大纲中',
  planning: '规划中',
  writing: '写作中',
  finished: '已完结',
  archived: '已归档',
}
