// 番茄小说官方标签库。照作者后台「阅读标签」「内容标签」两个弹窗逐条抄录
// （2025-11 版，作者提供 20 张截图）。平台的规则写在界面上，照抄在这里：
//
//   阅读标签：主分类必选且只能选一个（主题 / 角色 / 情节 里选一个维度），
//             主题、角色、情节每个维度最多选两个；签约后不能修改。
//   内容标签：情节、人设最多四个，情感最多两个，世界观最多一个。
//
// 标签必须一字不差地用平台给的说法 —— 作者在番茄后台上架时是从这些词里勾，
// 自己编的词（比如「都市赘婿流」）后台根本选不到，等于白写。

export interface TagGroup {
  /** 稳定 key，用于存状态 */
  key: string
  /** 界面显示名，跟平台完全一致 */
  label: string
  /** 这一组最多能选几个 */
  limit: number
  tags: string[]
}

/** 阅读标签：主分类从这里选一个维度，每个维度最多两个 */
export const FANQIE_READ_GROUPS: TagGroup[] = [
  {
    key: 'theme',
    label: '主题',
    limit: 2,
    tags: [
      '西方奇幻', '东方仙侠', '科幻末世', '男频衍生', '都市高武', '悬疑灵异',
      '悬疑脑洞', '抗战谍战', '历史古代', '历史脑洞', '都市种田', '都市脑洞',
      '都市日常', '玄幻脑洞', '战神赘婿', '动漫衍生', '游戏体育', '传统玄幻',
      '都市修真', '古代权谋', '衍生', '仕途', '综影视', '天灾', '第一人称',
      '赛博朋克', '第四天灾', '规则怪谈', '搞笑轻松', '古代', '悬疑', '克苏鲁',
      '都市异能', '末日求生', '灵气复苏', '高武世界', '异世大陆', '东方玄幻',
      '谋战', '清朝', '宋朝', '断层', '武将', '国运', '综漫', '开局', '架空',
      '奇幻仙侠', '都市', '玄幻', '历史', '体育', '武侠',
    ],
  },
  {
    key: 'role',
    label: '角色',
    limit: 2,
    tags: [
      '多女主', '赘婿', '全能', '大佬', '大小姐', '特工', '游戏主播', '神探',
      '贵族', '皇帝', '单女主', '校花', '无女主', '女帝', '特种兵', '反派',
      '神医', '奶爸', '学霸', '天才', '腹黑', '扮猪吃虎',
    ],
  },
  {
    key: 'plot',
    label: '情节',
    limit: 2,
    tags: [
      '都市江湖', '风水秘术', '斩神衍生', '十日衍生', '西游衍生', '公版衍生',
      '红楼衍生', '甄嬛衍生', '如懿衍生', '惊悚游戏', '卡牌', '山海经', '捉鬼',
      '剑修', '废土', '副本', '黑科技', '无脑爽', '魂穿', '高手下山', '黑化',
      '迪化', '发家致富', '无后宫', '争霸', '1v1', '升级流', '灵魂互换', '科举',
      '封神', '四合院', '电竞', '双重生', '乡村', '同人', '打脸', '破案',
      '囤物资', '钓鱼', '网游', '奥特同人', '求生', '无敌', '民国', '九叔',
      '穿书', '聊天群', '大秦', '龙珠', '漫威', '神奇宝贝', '海贼', '火影',
      '职场', '明朝', '家庭', '三国', '末世', '直播', '无限流', '诸天万界',
      '大唐', '宠物', '外卖', '星际', '美食', '剑道', '盗墓', '灵异', '鉴宝',
      '系统', '神豪', '重生', '穿越', '二次元', '海岛', '娱乐圈', '空间', '推理',
      '洪荒',
    ],
  },
]

/** 内容标签：情节/人设 4 个，情感 2 个，世界观 1 个 */
export const FANQIE_CONTENT_GROUPS: TagGroup[] = [
  {
    key: 'cplot',
    label: '情节',
    limit: 4,
    tags: [
      '互撩', '和亲', '独宠', '攻略反派', '寄人篱下', '冷宫', '恋爱日常', '流放',
      '门派斗争', '男二上位', '女扮男装', '强强', '深情错付', '失忆', '双向奔赴',
      '逃婚', '天作之合', '休夫', '休妻', '修罗场', '选秀入宫', '追妻火葬场',
      '双穿', '随军', '记忆篡改', '觉醒天赋', '时间循环', '封地', '古武传承',
      '争霸', '赶山赶海', '黑科技', '角色扮演', '家人曝光', '财运亨通', '变身',
      '经营建设', '挂机', '无后宫', '修改背景', '百鬼夜行', '抱大腿', '保家卫国',
      '爆装备', '避难所', '抄家', '吃瓜', '抽卡', '带货直播', '代嫁代娶',
      '古董探秘', '打怪升级', '电竞', '第四天灾', '囤物资', '夺嫡', '读心',
      '发育', '捉鬼', '风水秘术', '分家', '复仇', '父凭子贵', '附身', '赶尸',
      '高考', '黑化', '黄昏恋', '欢喜冤家', '化身', '捡漏', '家长里短', '假结婚',
      '锦鲤', '基建', '绝不原谅', '绝症', '科举', '慢穿', '胎穿', '群穿',
      '古穿今', '两界穿梭', '恋综', '聊天群', '灵魂互换', '灵气复苏', '历劫',
      '历史直播', '美食', '民国传奇', '宝物秘境', '密室逃脱', '末世基建',
      '逆袭', '虐渣', '破案', '气运之子', '全民觉醒', '全民领主', '全民转职',
      '权谋', '全球灾变', '全民恶人', '全民火葬场', '驱魔降妖', '入魔', '商战',
      '升学', '收徒', '双修', '双重生', '逃荒', '推理', '无限流', '无限物资',
      '一夜情', '游戏入侵', '越狱', '致富', '转职', '追夫火葬场', '宗门大比',
      '末世种田', '退婚', '直播', '直播穿越', '鉴宝', '荒岛求生', '海洋求生',
      '豪门世家', '群像', '大逃杀', '多宝', '全民神祇', '公路求生', '全员重生',
      '游戏制作', '开局辞退', '旁门左道',
    ],
  },
  {
    key: 'emotion',
    label: '情感',
    limit: 2,
    tags: [
      '追夫', '死对头', '年龄差', '暗恋', '暗恋无果', '宠妻', '祈福联姻',
      '破镜不重圆', '奉子成婚', '破镜重圆', '青梅竹马', '闪婚', '双向暗恋',
      '相爱相杀', '先婚后爱', '隐婚', '一见钟情', '智性恋', '双宠', '年上',
      '老夫少妻', '水仙', '宠夫', '双洁', '救赎', '单箭头', '久别重逢',
      '无固定cp', '无CP', '1v1', '单女主', '无女主', '师徒', '病态依赖',
      '错位爱情', '姐弟恋', '浪子回头', '强取豪夺', '日久生情', '家族联姻',
      '网恋', '人外恋', '替身', '白月光', '初恋', '多CP', '和离', '离婚',
      '虐恋情深', '女追男', '前任', '未婚夫', '未婚妻', '追妻', '道侣',
      '夫管严', '妻管严', '妾室',
    ],
  },
  {
    key: 'persona',
    label: '人设',
    limit: 4,
    tags: [
      '马甲', '女主萌宝', '对照组', '太奶奶', '农女', '商女', '穿成女配',
      '老太太', '灰姑娘', '真假千金', '豪门千金', '金丝雀', '宠妃', '团宠',
      '佛子', '夫郎', '鬼夫', '精灵', '九千岁', '名媛', '王妃', '弃妃', '丫鬟',
      '主母', '总裁', '医妃', '非穿越重生', '皇叔', '位尊权重', '继室', '神豪',
      '勇者', '战神', '赘婿', '高手下山', '奶爸', '神医', '天才', '师尊',
      '娇妻', '真假少爷', '废材', '海后', '海王', '萌宝', '高智商', '富二代',
      '孤儿', '落魄千金', '养女', '暴君', '超凡者', '大魔王', '师兄', '嫡福晋',
      '恶毒女配', '反派', '高智反派', '贵妃', '后妈', '狐妖', '奸臣',
      '间谍特工', '老祖宗', '领主', '满级大佬', '美人鱼', '冥王', '魔尊',
      '女帝', '炮灰', '兽人', '网红', '王爷', '仙尊', '校霸', '邪神', '邪修',
      '修仙者', '吸血鬼', '玄学大佬', '阴妻', '知青', '阎王', '主神', '宗主',
      '双学霸', '学霸', '军嫂', '奶妈', '傻女', '职工', '非人类', '网红雇佣兵',
    ],
  },
  {
    key: 'world',
    label: '世界观',
    limit: 1,
    tags: [
      '女尊', '兽世', '都市江湖', '军旅', '诸天万界', '洪荒', '乡村', '九叔',
      '规则怪谈', '惊悚游戏', '虫族', '仕途', '穿剧', '穿书', '位面', '港圈',
      '截教', '70年代', '80年代', '90年代', '港综', '韩娱', '机甲', '抗战',
      '历史演义', '赛博朋克', '丧尸', '神话复苏', '文娱', '综武', '宋朝',
      '清朝', '大秦', '三国', '大唐', '明朝', '宝可梦', '奥特曼', '火影',
      '西游衍生', '封神', '海贼王', '废土', '山海经', '综漫', '综影视', '星际',
      '四合院', '如懿衍生', '甄嬛衍生', '红楼衍生', '公版衍生', '十日衍生',
      '斩神衍生', '漫威', '龙珠', '龙族', '王者荣耀', '儒道', '末世冰封',
    ],
  },
]

/** 平台写在弹窗上的规则原文，界面里直接给作者看 */
export const FANQIE_READ_NOTE = '主分类必选且只能选一个，主题、角色、情节最多可选两个，签约后不能修改'
export const FANQIE_CONTENT_NOTE = '情节、人设最多可选四个，情感最多可选两个，世界观最多可选一个'

export interface FanqieTagPlace {
  kind: 'read' | 'content'
  group: TagGroup
}

const PLACES = new Map<string, FanqieTagPlace[]>()
for (const g of FANQIE_READ_GROUPS) {
  for (const t of g.tags) {
    const list = PLACES.get(t) ?? []
    list.push({ kind: 'read', group: g })
    PLACES.set(t, list)
  }
}
for (const g of FANQIE_CONTENT_GROUPS) {
  for (const t of g.tags) {
    const list = PLACES.get(t) ?? []
    // 同一个词可能同时是阅读标签和内容标签（比如「都市江湖」），两处都记
    if (!list.some((p) => p.kind === 'content' && p.group.key === g.key)) {
      list.push({ kind: 'content', group: g })
    }
    PLACES.set(t, list)
  }
}

/** 词在不在番茄官方库里；不在就是作者自拟的，上架前要换掉 */
export function isFanqieTag(tag: string): boolean {
  return PLACES.has(tag)
}

/** 这个词属于哪几组（一个词可能同时是阅读标签和内容标签） */
export function fanqieTagPlaces(tag: string): FanqieTagPlace[] {
  return PLACES.get(tag) ?? []
}

/** 一句话说清这个词在番茄后台的归类，给界面上的 tooltip 用 */
export function fanqieTagWhere(tag: string): string {
  const places = fanqieTagPlaces(tag)
  if (!places.length) return '不在番茄官方标签库里（自拟词，上架时可能选不到）'
  return places
    .map((p) => (p.kind === 'read' ? '阅读标签·' : '内容标签·') + p.group.label)
    .join(' / ')
}

export interface TagOverflow {
  kind: 'read' | 'content'
  label: string
  limit: number
  picked: string[]
}

/** 按平台规则体检：超了哪一组、超了几个 */
export function fanqieOverflow(tags: string[]): TagOverflow[] {
  const out: TagOverflow[] = []
  for (const g of FANQIE_READ_GROUPS) {
    const picked = g.tags.filter((t) => tags.includes(t))
    if (picked.length > g.limit) out.push({ kind: 'read', label: g.label, limit: g.limit, picked })
  }
  for (const g of FANQIE_CONTENT_GROUPS) {
    const picked = g.tags.filter((t) => tags.includes(t))
    if (picked.length > g.limit) out.push({ kind: 'content', label: g.label, limit: g.limit, picked })
  }
  return out
}

/** 标签总数，界面上给作者一个数 */
export function fanqieTagStats(): { read: number; content: number; total: number } {
  const read = FANQIE_READ_GROUPS.reduce((n, g) => n + g.tags.length, 0)
  const content = FANQIE_CONTENT_GROUPS.reduce((n, g) => n + g.tags.length, 0)
  return { read, content, total: PLACES.size }
}

/** 作者选中的标签里，有几个不在官方库 */
export function fanqieUnknownTags(tags: string[]): string[] {
  return tags.filter((t) => t.trim() && !isFanqieTag(t))
}

export type FanqieTagKind = 'read' | 'content'

/** 只体检某一类标签：档案页现在两个字段分开存，各查各的上限，混在一起查会互相误伤 */
export function fanqieOverflowFor(tags: string[], kind: FanqieTagKind): TagOverflow[] {
  const out: TagOverflow[] = []
  for (const g of kind === 'read' ? FANQIE_READ_GROUPS : FANQIE_CONTENT_GROUPS) {
    const picked = g.tags.filter((t) => tags.includes(t))
    if (picked.length > g.limit) out.push({ kind, label: g.label, limit: g.limit, picked })
  }
  return out
}

/** 某一类里不认识的标签。同一个词可能两类都有，只在其中一类里算认识 */
export function fanqieUnknownTagsFor(tags: string[], kind: FanqieTagKind): string[] {
  return tags.filter((t) => t.trim() && !fanqieTagPlaces(t).some((p) => p.kind === kind))
}

/**
 * 把模型给的一串标签按平台两套词表拆开。
 * 两类都有的词（比如「都市江湖」）优先算阅读标签 —— 阅读标签是签约前定死的主分类，先占位更稳。
 * 两边都不认识的（AI 自造词）放阅读标签，界面上会标 ⚠，作者一眼能看见。
 */
export function splitTagsByKind(tags: string[]): { read: string[]; content: string[]; unknown: string[] } {
  const read: string[] = []
  const content: string[] = []
  const unknown: string[] = []
  for (const raw of tags) {
    const t = raw.trim()
    if (!t) continue
    const places = fanqieTagPlaces(t)
    if (places.some((p) => p.kind === 'read')) read.push(t)
    else if (places.some((p) => p.kind === 'content')) content.push(t)
    else {
      read.push(t)
      unknown.push(t)
    }
  }
  return { read, content, unknown }
}

/** 平台标签 → 提示词里的候选池。只取主题组就够，全量塞进去会把提示词灌爆 */
export function fanqieTagPoolText(): string {
  const theme = FANQIE_READ_GROUPS.find((g) => g.key === 'theme')
  const role = FANQIE_READ_GROUPS.find((g) => g.key === 'role')
  const lines = [
    '番茄小说的标签是平台固定词表，作者上架时只能从这里勾，自造词选不到。平台把标签分成两套，分开勾：',
    '【阅读标签】主题、角色、情节三个维度，每个维度最多 2 个，签约后不能改。',
    '可选主题标签：' + (theme ? theme.tags.join('、') : ''),
    '可选角色标签：' + (role ? role.tags.join('、') : ''),
    '【内容标签】情节、人设各最多 4 个，情感最多 2 个，世界观最多 1 个。',
    '可选情节标签：' + (FANQIE_CONTENT_GROUPS.find((g) => g.key === 'cplot')?.tags.slice(0, 40).join('、') ?? ''),
    '可选人设标签：' + (FANQIE_CONTENT_GROUPS.find((g) => g.key === 'persona')?.tags.slice(0, 40).join('、') ?? ''),
    '请分别给出：阅读标签最多 2 个主题 + 2 个角色，内容标签按上面各维度的上限挑。',
  ]
  return lines.join(String.fromCharCode(10))
}

/** 某一类标签的全部平台词（去重，按分组顺序）。换词对话框的候选池用它 */
export function fanqiePoolFor(kind: FanqieTagKind): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const g of kind === 'read' ? FANQIE_READ_GROUPS : FANQIE_CONTENT_GROUPS) {
    for (const t of g.tags) {
      if (seen.has(t)) continue
      seen.add(t)
      out.push(t)
    }
  }
  return out
}

/**
 * 离线候选：跟这个词字面最接近的平台词。
 * 只靠字面，所以不准 —— 它只负责在对话框里给个默认值，AI 配不上的时候作者还能手动挑。
 * 真正的语义换词交给 tag_map 环节（让模型看着作品档案挑）。
 */
export function nearbyPlatformTags(tag: string, kind: FanqieTagKind, limit = 5): string[] {
  const word = tag.trim()
  if (!word) return []
  const pool = fanqiePoolFor(kind)
  const grams: string[] = []
  if (word.length >= 2) for (let i = 0; i < word.length - 1; i++) grams.push(word.slice(i, i + 2))
  const scored = pool
    .map((cand) => {
      let score = 0
      if (cand === word) score += 1000
      if (cand.includes(word)) score += 260 + word.length * 4
      if (word.includes(cand)) score += 220 + cand.length * 4
      let hit = 0
      for (const g of grams) if (cand.includes(g)) hit += 1
      score += hit * 36
      if (hit && grams.length) score += Math.round((hit / grams.length) * 40)
      if (cand[0] === word[0]) score += 8
      return { cand, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.cand.length - b.cand.length)
  return scored.slice(0, limit).map((x) => x.cand)
}

/** 「都市异能、复仇」这种文本 → 数组，逗号顿号空格都当分隔符 */
export function splitTagText(text: string): string[] {
  return text
    .split(/[、,，;；\n\r\t]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
}

export function joinTagText(tags: string[]): string {
  return tags.join('、')
}
