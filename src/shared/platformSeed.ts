// 内置平台档案。首次启动写入 platform_profiles 表，之后作者可自行编辑，
// 「恢复默认」会从这份数据重建，因此这里的内容就是出厂标准。

export interface PlatformSeed {
  code: string
  name: string
  audience: string
  payModel: string
  chapterWordsMin: number
  chapterWordsMax: number
  updateRhythm: string
  redLines: string
  editorTaste: string
  hotGenres: string
  signingThreshold: string
  hooks: string
  pitfalls: string
}

export const PLATFORM_SEEDS: PlatformSeed[] = [
  {
    code: 'toutiao',
    name: '今日头条（微头条）',
    audience: '通用（中青年为主）',
    payModel: '流量分成 + 微头条收益',
    chapterWordsMin: 300,
    chapterWordsMax: 1500,
    updateRhythm: '一天 3-10 条，追热点可加密',
    redLines: '政治敏感与涉政评论；编造新闻事实；医疗养生偏方；投资理财荐股；色情低俗；地域与群体歧视；未经证实的爆料',
    editorTaste: '第一句就要有信息量或反差，不要铺垫；口语化、短句、多用具体数字与细节；观点要明确，敢下判断；配一张好图能显著提升阅读',
    hotGenres: '社会观察、职场见闻、家庭情感、历史轶事、生活经验、热点评论',
    signingThreshold: '无签约门槛，看单条阅读与互动；粉丝量与垂直度影响推荐权重',
    hooks: '反差开头、真实细节、情绪共鸣、反常识结论、追热点角度',
    pitfalls: '开头铺垫太长、无观点、通篇形容词、标题党但与内容不符、抄袭洗稿',
  },
  {
    code: 'qidian',
    name: '起点中文网',
    audience: '男频为主',
    payModel: '付费订阅（按章订阅 + 月票）',
    chapterWordsMin: 2000,
    chapterWordsMax: 3000,
    updateRhythm: '日更 4000-6000 字，尽量固定时间',
    redLines: '政治敏感与真实政治人物；宗教极端内容；露骨性描写；血腥暴力细节；真实品牌商标；涉赌涉毒描写；未成年人不当内容',
    editorTaste: '开局 500 字内必须出现冲突或异常；金手指要在前三章讲清规则与代价；每章至少一个明确爽点；避免大段世界观说明；章末必须有钩子',
    hotGenres: '都市异能、玄幻升级、科幻末世、历史穿越、无限流',
    signingThreshold: '通常要求稳定更新 2 周以上、单章追读率达标、开篇三章能看出核心卖点',
    hooks: '打脸反转、装逼打脸、实力碾压、身份揭露、绝境翻盘',
    pitfalls: '开局慢热、主角被动、配角抢戏、金手指无限制、大段对话没有动作',
  },
  {
    code: 'fanqie',
    name: '番茄小说',
    audience: '通用（男频略多）',
    payModel: '免费阅读 + 广告分成',
    chapterWordsMin: 1500,
    chapterWordsMax: 2500,
    updateRhythm: '日更 6000 字以上，越多越好',
    redLines: '政治敏感；色情低俗；血腥猎奇；封建迷信宣扬；诱导充值；真实机构与人物',
    editorTaste:
      '前三章定生死，第一章必须给出强刺激；节奏要快，一段不超过 3 行；信息密度高，少描写多事件；每 500 字一个小转折。' +
      '上架要选阅读标签（主分类从主题/角色/情节里选一个维度，每个维度最多两个）和内容标签（情节、人设各四个，情感两个，世界观一个），标签选错直接影响推荐',
    hotGenres: '都市高武、都市脑洞、玄幻脑洞、战神赘婿、科幻末世、悬疑脑洞、历史脑洞、东方仙侠、都市修真、抗战谍战',
    signingThreshold: '完读率与追更率是核心指标，通常看前 10 章留存',
    hooks: '身份反转、扮猪吃虎、当场打脸、绝地反击、财富暴涨',
    pitfalls: '开头铺垫过长、描写性段落太多、主角受气太久、更新断档',
  },
  {
    code: 'jjwxc',
    name: '晋江文学城',
    audience: '女频为主',
    payModel: '付费订阅（按字数计费 + 霸王票）',
    chapterWordsMin: 3000,
    chapterWordsMax: 4000,
    updateRhythm: '日更或隔日更，单章 3000 字以上',
    redLines: '露骨性描写；涉政内容；虐待动物；未成年人不当内容；抄袭与过度借鉴',
    editorTaste: '文案（简介）极重要，常常决定点击；文笔与人物塑造权重高于爽点；感情线要有层次和拉扯；细节与情绪渲染到位',
    hotGenres: '古代言情、现代言情、幻想言情、无 CP、悬疑推理',
    signingThreshold: '看文笔、人设新鲜度与文案吸引力，收藏与评论互动权重较高',
    hooks: '双向暗恋、身份错位、宿命感、拉扯与试探、情绪爆发点',
    pitfalls: '人设扁平、感情线突兀、文案与正文不符、标签打错',
  },
  {
    code: 'qimao',
    name: '七猫免费小说',
    audience: '通用',
    payModel: '免费阅读 + 广告分成',
    chapterWordsMin: 1500,
    chapterWordsMax: 2500,
    updateRhythm: '日更 6000 字以上',
    redLines: '政治敏感；色情低俗；暴力血腥；迷信邪教；诱导行为',
    editorTaste: '强调强冲突与情绪浓度；章节短平快；每章结尾必须有悬念；避免复杂支线',
    hotGenres: '都市情感、年代生活、悬疑、家庭伦理、重生',
    signingThreshold: '看前三章完读率与整体追读曲线',
    hooks: '婆媳冲突、打脸亲戚、逆袭翻身、真相揭露',
    pitfalls: '节奏拖沓、支线过多、情绪不到位、主角憋屈太久',
  },
  {
    code: 'zongheng',
    name: '纵横中文网',
    audience: '男频',
    payModel: '付费订阅 + 全勤',
    chapterWordsMin: 2000,
    chapterWordsMax: 3000,
    updateRhythm: '日更 4000-6000 字',
    redLines: '政治敏感；露骨描写；暴力细节；违法内容',
    editorTaste: '重视升级体系与长线爽感；世界构建要有逻辑；战斗描写要清晰；主角成长曲线明确',
    hotGenres: '玄幻、仙侠、历史、军事、游戏竞技',
    signingThreshold: '看更新稳定性与长线大纲完整度',
    hooks: '境界突破、越级战斗、宗门斗争、机缘获取',
    pitfalls: '体系混乱、战力崩坏、日常占比过高、主线模糊',
  },
  {
    code: 'qqreader',
    name: 'QQ阅读',
    audience: '通用',
    payModel: '付费订阅 + 免费专区',
    chapterWordsMin: 2000,
    chapterWordsMax: 3000,
    updateRhythm: '日更 4000-6000 字',
    redLines: '政治敏感；色情低俗；暴力猎奇；违法内容',
    editorTaste: '题材宽容度高，但要求开篇抓人；IP 改编潜力是加分项；人物要有记忆点',
    hotGenres: '都市、玄幻、悬疑、历史、二次元',
    signingThreshold: '综合看题材新鲜度、开篇完成度与作者更新能力',
    hooks: '强设定、悬念前置、人设立体、反转',
    pitfalls: '同质化严重、开篇无辨识度、更新不稳定',
  },
  {
    code: 'zhihu',
    name: '知乎盐选',
    audience: '通用',
    payModel: '会员订阅分成',
    chapterWordsMin: 3000,
    chapterWordsMax: 6000,
    updateRhythm: '整篇或分节发布，节奏偏短篇',
    redLines: '违法违规；色情低俗；真实人物影射；医疗与法律误导',
    editorTaste: '首段必须制造强烈好奇；第一人称代入感强；短篇结构，反转要密；语言要利落，忌注水',
    hotGenres: '悬疑推理、脑洞、情感故事、职场、家庭伦理',
    signingThreshold: '看开篇吸引力与完读率，篇幅通常几千到几万字',
    hooks: '开篇悬念、中段反转、结尾余味、细思极恐',
    pitfalls: '节奏过慢、结尾泄气、套路明显、中段注水',
  },
]
