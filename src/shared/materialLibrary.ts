// 写法素材库：把「怎么写」的具体手法做成可检索、可点选、能进提示词的条目。
//
// 为什么不是把参考资料整篇塞进提示词：参考资料是给人看的，动辄几千字；
// 模型需要的是「这一章该用哪一招」。所以这里把资料拆成一条条手法，
// 作者按需勾 1-3 条，只把这几条送进上下文。

export type MaterialCategory = 'hook' | 'open' | 'dialogue' | 'expand' | 'character' | 'chapter' | 'structure'

export interface MaterialEntry {
  code: string
  category: MaterialCategory
  title: string
  /** 什么时候用它 —— 这一行决定作者能不能搜到 */
  use: string
  /** 具体怎么做，1-4 条 */
  how: string[]
  /** 一小段例子（界面上展示，进提示词时只取前 40 字） */
  example?: string
  tags: string[]
}

export const MATERIAL_CATEGORIES: { key: MaterialCategory; label: string; hint: string }[] = [
  { key: 'hook', label: '章末钩子', hint: '这一章结尾怎么写，才让人点下一章' },
  { key: 'open', label: '章首引子', hint: '开头三百字怎么抓住人' },
  { key: 'dialogue', label: '对话', hint: '对白怎么写出潜台词' },
  { key: 'expand', label: '扩写', hint: '字数不够但不想注水' },
  { key: 'character', label: '人物', hint: '让人物立住，不靠形容词' },
  { key: 'chapter', label: '单章结构', hint: '一章之内的起承转合' },
  { key: 'structure', label: '整体结构', hint: '卷与卷、幕与幕怎么推进' },
]

export const MATERIALS: MaterialEntry[] = [
  // ---------- 章末钩子：十三式 ----------
  {
    code: 'hook-01', category: 'hook', title: '突然揭示',
    use: '结尾甩出一个改变一切的信息，读者必须知道下文',
    how: ['信息出乎意料，推翻读者已有的理解', '留一个「为什么」的疑问，而不是给结论', '揭示的东西必须和本章发生的事有因果关系'],
    example: '他看死者的手机，最后一条短信来自他自己三天前的号码。',
    tags: ['反转', '信息', '揭秘'],
  },
  {
    code: 'hook-02', category: 'hook', title: '紧急危机',
    use: '需要让下一章一开头就动起来',
    how: ['时间紧迫、威胁明确、后果严重', '危机要落在具体的东西上（裂缝、倒计时、脚步声），不是「危险逼近」'],
    example: '护山大阵最后一道符文开始龟裂，弟子手里已经没有一块灵石。',
    tags: ['危机', '紧迫', '动作'],
  },
  {
    code: 'hook-03', category: 'hook', title: '未完成的动作',
    use: '动作做到一半断掉，读者想知道结果',
    how: ['动作进行中被新变量打断', '结果不确定，或代价不确定', '打断者最好是个具体的人或声音'],
    example: '他举起枪，手指扣在扳机上——「别动！」身后传来一个声音。',
    tags: ['中断', '悬念', '动作'],
  },
  {
    code: 'hook-04', category: 'hook', title: '身份反转',
    use: '某个人的身份被揭开，且不是读者以为的那样',
    how: ['先让读者形成明确的误会，再揭', '揭开的身份要能重新解释他之前的行为动机', '不要在揭穿的同一段里解释全部'],
    example: '他说着完美普通话摘下面具，露出的是她父亲的脸。',
    tags: ['身份', '反转', '人物'],
  },
  {
    code: 'hook-05', category: 'hook', title: '两难选择',
    use: '角色必须在两个坏结果里选一个，而章节停在选择之前',
    how: ['两个选项都有真实代价，不能有一个明显更好', '把选择的时限压到最短', '停在手指悬着的那一刻，不要写他选了哪个'],
    example: '救生艇只能载两个人。丈夫和女儿都在水里，她伸出手——',
    tags: ['选择', '代价', '情感'],
  },
  {
    code: 'hook-06', category: 'hook', title: '神秘物品 / 线索',
    use: '发现一个意义不明的东西，读者会自己追问',
    how: ['物品本身要具体（材质、缺损、字迹）', '意义不明但不能毫无关系，必须勾住主线或人物', '不解释，交给下一章'],
    example: '保险箱里只有一张照片，拍摄于昨天，照片里是熟睡中的她。',
    tags: ['线索', '悬念', '物品'],
  },
  {
    code: 'hook-07', category: 'hook', title: '时间限制',
    use: '给一个截止时间，把节奏绷紧',
    how: ['时限要写死（三分钟、七日、今晚 midnight）', '同时让资源不够——时间与条件只满足一个', '时限内必须发生的事要跟本章冲突绑在一起'],
    example: '定时器显示 03:00，而拆弹包里少了一根红线。',
    tags: ['倒计时', '紧迫', '节奏'],
  },
  {
    code: 'hook-08', category: 'hook', title: '承诺 / 威胁',
    use: '某句话改变了接下来的预期',
    how: ['说话人意图明确，且他做得到', '威胁或承诺要有时间框架', '让读者知道代价而不只是「他会报复」'],
    example: '父亲说：「你别回来了。」挂断后屏幕上是他订好的返乡车票。',
    tags: ['威胁', '关系', '冲突'],
  },
  {
    code: 'hook-09', category: 'hook', title: '离奇消失',
    use: '人或物以不可能的方式不见了',
    how: ['消失要发生在不可能的时间里（转身一秒）', '保留现场的生活痕迹，制造反差', '不解释，先让安全感崩塌'],
    example: '他转身只一秒，再回头，戴着手铐的囚犯不见了。',
    tags: ['失踪', '诡异', '悬念'],
  },
  {
    code: 'hook-10', category: 'hook', title: '言外之意',
    use: '一句话表面正常，但读者听出不对劲',
    how: ['表面信息完全合理，甚至客气', '偷偷塞一个与事实冲突的细节', '不点破，让读者自己发现那一处不对'],
    example: '「和你的姐姐一样优秀。」可她是独生女。',
    tags: ['潜台词', '对话', '细节'],
  },
  {
    code: 'hook-11', category: 'hook', title: '意象钩子',
    use: '用一个反复出现的意象收尾，暗示转折',
    how: ['意象在本章前半段至少出现两次，先立住', '结尾让它发生微妙变化，变化本身就是信号', '不要用文字解释这个变化的含义'],
    example: '枯死三个月的茉莉，突然冒出一个花苞。电话正好在这时响了。',
    tags: ['意象', '氛围', '含蓄'],
  },
  {
    code: 'hook-12', category: 'hook', title: '回声钩子',
    use: '结尾呼应开篇第一句，但关键细节不同',
    how: ['首尾句式高度相似，只改一个关键词', '那个改动要承载信息差（从「会很简单」到「没有什么是简单的」）', '适合卷末、转折章'],
    example: '开篇「她永远不会原谅他」——结尾「她说她永远不原谅他，但手攥得更紧了」。',
    tags: ['首尾呼应', '结构', '转折'],
  },
  {
    code: 'hook-13', category: 'hook', title: '留白钩子',
    use: '有一件大事发生了，但你只写角色的反应',
    how: ['不写事件本身，只写他读完信的表情、手上的动作', '用沉默和停顿制造想象空间', '读者会自己补出最不安的那个答案'],
    example: '他读完信，把信放回桌上，走到窗前，很久没有说话。',
    tags: ['留白', '含蓄', '情绪'],
  },

  // ---------- 章首引子七式 ----------
  {
    code: 'open-01', category: 'open', title: '悬念对话开场',
    use: '第一句就是一句有信息量的对白',
    how: ['不要「你好」「早上好」这类寒暄', '第一句就透露冲突或反常', '不交代说话人是谁，让读者从语气判断'],
    example: '「你把东西放哪了？」她没回头。', tags: ['开头', '对话'],
  },
  {
    code: 'open-02', category: 'open', title: '闪前碎片',
    use: '先给一个未来片段，再回到当下',
    how: ['碎片要短，只给画面不给解释', '碎片与当下之间要有落差', '不要用「他不知道这将改变一切」这种旁白'],
    example: '三天后，这间屋子里会只剩下一只鞋。', tags: ['开头', '时间', '悬念'],
  },
  {
    code: 'open-03', category: 'open', title: '倒计时开场',
    use: '一上来就有个截止时间在走',
    how: ['数字写死，且已经不多', '交代代价（来不及会怎样），不解释前因', '让人物正在做一件跟时间赛跑的事'],
    example: '还剩四十分钟，而火车已经在另一条线上。', tags: ['开头', '紧迫'],
  },
  {
    code: 'open-04', category: 'open', title: '神秘独白',
    use: '用一段不对劲的内心独白开场',
    how: ['语气平静但内容反常', '只给一句，不解释他在说谁', '独白里藏一个与后文冲突的信息'],
    example: '我数过，这面墙一共有两千一百三十七块砖。今天少了一块。', tags: ['开头', '心理'],
  },
  {
    code: 'open-05', category: 'open', title: '反差场景',
    use: '用一个和即将发生的事完全相反的场景开场',
    how: ['先写得越日常越好（吃饭、喂猫、晒被子）', '用一个细节打破这种日常', '反差本身就是悬念'],
    example: '她正在给猫剪指甲，手机响了三次，第四次她才接。', tags: ['开头', '反差'],
  },
  {
    code: 'open-06', category: 'open', title: '未完成动作开场',
    use: '从动作中间切入',
    how: ['省略准备过程，直接写正在做的那一下', '动作要有后果（会疼、会响、会被人看见）', '第一段结束时动作还没完成'],
    example: '刀落下去的前一刻，他听见了门轴的声音。', tags: ['开头', '动作'],
  },
  {
    code: 'open-07', category: 'open', title: '意象伏笔开场',
    use: '用一个物件开场，它会在结尾回来',
    how: ['物件要具体可触摸', '第一次出现时不要强调它的重要性', '结尾让它以另一种方式再出现'],
    example: '桌上有一只没洗的碗，碗底剩着半勺凉透的粥。', tags: ['开头', '伏笔'],
  },

  // ---------- 对话 ----------
  {
    code: 'dlg-01', category: 'dialogue', title: '每句对话都要有目的',
    use: '发现对白像寒暄、像报告，推不动剧情',
    how: ['每句至少完成一件：推动情节 / 揭示人物 / 制造冲突 / 传达信息 / 表达情感 / 制造悬念', '删掉纯礼貌的往返（你好、吃了吗、好的）', '一段对话里至少有一句改变局势'],
    example: '无效：「你好。」「你好。」「吃了吗？」', tags: ['对话', '删改'],
  },
  {
    code: 'dlg-02', category: 'dialogue', title: '简洁，人说话不写论文',
    use: '人物一说就是完整的长句，像在念稿',
    how: ['能两个字说完的不用六个字', '把「我想告诉你的是，我认为我们应该立刻离开」压成「我们得马上走」', '让人物答非所问、说半句、被自己打断'],
    example: '「我非常抱歉，但我真的不知道答案。」→「我不知道。」', tags: ['对话', '节奏'],
  },
  {
    code: 'dlg-03', category: 'dialogue', title: '真实的人不会完整表达',
    use: '对白太顺、太完整、太像结论',
    how: ['加打断、迟疑、话题转移', '该说的不说，只给一半', '沉默和动作也是台词'],
    example: '「我本来想告诉你，但是——」「但是什么？」「算了。」', tags: ['对话', '真实感'],
  },
  {
    code: 'dlg-04', category: 'dialogue', title: '潜台词：四个写法',
    use: '人物在说谎、在试探、在忍着不说',
    how: ['话题转移（问爱不爱，答明天有雨）', '反问代替回答（「你觉得我像会做那种事的人？」）', '说别的事（问想不想我，说我妈昨天打电话来了）', '沉默 + 动作（他把她杯子挪开了一点）'],
    example: '直接版「我很生气」；潜台词版「没事，我挺好的。真的。」', tags: ['对话', '潜台词'],
  },
  {
    code: 'dlg-05', category: 'dialogue', title: '用动作代替对话标签',
    use: '满篇「他愤怒地说」「她高兴地同意」',
    how: ['情绪用身体动作呈现，不用副词', '能认出说话人就省掉「他说」', '动作要和小动作一致（不是随便加一个）'],
    example: '「你骗了我。」他的声音在抖。', tags: ['对话', '呈现'],
  },
  {
    code: 'dlg-06', category: 'dialogue', title: '对话里的权力博弈',
    use: '两个人之间有关系差（上下级、债主、旧情人）',
    how: ['谁先开口、谁打断谁、谁在回避名字，都在说关系', '让弱势一方有一次小小的反击', '用称呼变化（你 / 您 / 全名 / 外号）标记距离'],
    example: '「林工。」他改口叫了职务，气氛立刻变了。', tags: ['对话', '关系', '权力'],
  },

  // ---------- 扩写 ----------
  {
    code: 'exp-01', category: 'expand', title: '先判断：这段该不该扩',
    use: '字数不够，但不知道该加什么',
    how: ['删掉这段扩充，故事会不会变差？不会就别加', '不扩：无关风景、凑数回忆、重复已知信息、冗长过渡、寒暄注水', '该扩的地方：读者正要紧张、正要明白、正要心动的那一下'],
    example: '危险来之前的走廊，值得写三步；走廊走完到家，一句带过。', tags: ['扩写', '注水', '判断'],
  },
  {
    code: 'exp-02', category: 'expand', title: '场景肌理：感官 + 空间 + 情绪',
    use: '场景像白纸，读者进不去',
    how: ['感官层：视/听/触/嗅，至少两种', '空间层：他在哪、离什么多远、怎么移动', '情绪层：环境要映照或反衬他的心理，不是独立描写'],
    example: '不是「房间里很压抑」，而是「十平米，一张床占三分之一」。', tags: ['扩写', '描写', '场景'],
  },
  {
    code: 'exp-03', category: 'expand', title: '关键时刻放慢',
    use: '重要的动作、告白、揭穿一笔带过',
    how: ['把一秒拆成几个动作：手抬起、停住、又落下', '插入一次身体反应（呼吸、耳鸣、手心的汗）', '放慢只用在关键时刻，一章不超过两处'],
    example: '刀落下去——不是「他劈了一刀」，而是刀锋、角度、对方瞳孔里的变化。', tags: ['扩写', '节奏', '细节'],
  },
  {
    code: 'exp-04', category: 'expand', title: '内心世界展开（四种手法）',
    use: '人物只剩下动作，读者不知道他在想什么',
    how: ['自我争辩：同一件事给出两种解释', '身体信号先于认知：先手抖，后明白', '回忆只闪一下（一句），不要整段倒叙', '把想法写成疑问，不写成结论'],
    example: '他不该在这里。可钥匙是他自己配的。', tags: ['扩写', '心理'],
  },
  {
    code: 'exp-05', category: 'expand', title: '次要情节穿插',
    use: '单线太直，故事没有厚度',
    how: ['配角自己的小麻烦（与主线无关但同主题）', '暗线推进：第三方在查同一件事', '伏笔埋设：看似闲笔的物品', '关系微妙变化：师徒、搭档、邻里'],
    example: '主角查案的三天里，搭档一直在给女儿攒学费。', tags: ['扩写', '支线', '结构'],
  },
  {
    code: 'exp-06', category: 'expand', title: '感官叠加清单',
    use: '画面只有「看见」',
    how: ['气味最容易被忽略，也最能定调', '声音写来源（不是「很吵」，是「楼上在拖椅子」）', '触感写温度、湿度、粗糙度', '每场戏挑两种感官，不要六种都堆'],
    example: '空气清新剂混着腐败味，甜得让人反胃。', tags: ['扩写', '感官'],
  },

  // ---------- 人物 ----------
  {
    code: 'chr-01', category: 'character', title: '矛盾创造深度',
    use: '角色像标签集合，读者记不住',
    how: ['给一个与身份相反的小行为（冷血杀手喂流浪猫）', '矛盾必须和人物核心欲望有关，不是随机怪癖', '同一矛盾在不同压力下表现不同'],
    example: '最不信命的人，抽屉里藏着一张求来的护身符。', tags: ['人物', '矛盾'],
  },
  {
    code: 'chr-02', category: 'character', title: '侧面揭示：动作、选择、习惯',
    use: '一写性格就是「他很善良」「她很紧张」',
    how: ['用动作替代标签（捏碎纸杯，碎片扎进掌心也没松手）', '用压力下的选择揭示本质（火灾里他抱走了猫）', '用无意识的小习惯暴露真相（紧张时摸无名指）'],
    example: '「他很孤独」→ 电视永远开着，他从来不看。', tags: ['人物', '呈现'],
  },
  {
    code: 'chr-03', category: 'character', title: '主角必须有明确目标',
    use: '主角在被剧情推着走，没有自己的欲望',
    how: ['一句话说清他想要什么（现在就要）', '目标要有阻力，且阻力来自具体的人', '每章结束，他和目标之间的距离要有变化'],
    example: '不是「他想变强」，是「他要在中秋前拿回那间铺子」。', tags: ['人物', '主角', '目标'],
  },
  {
    code: 'chr-04', category: 'character', title: '反派的动机层次',
    use: '反派只会坏，像工具人',
    how: ['表层：他要什么（钱、位置、人）', '深层：他怕什么（被看见、被抛弃）', '和主角形成镜像：同样的处境，不同的选择'],
    example: '他要的不是那把剑，是让所有人承认当年不是他的错。', tags: ['人物', '反派'],
  },
  {
    code: 'chr-05', category: 'character', title: '人物出场：靠做事被记住',
    use: '新角色出场先写一段外貌',
    how: ['第一次出场给一个动作或一句台词', '外貌只写一个能记住的特征，其余留白', '让在场的人对他有反应，读者借别人的眼睛看他'],
    example: '他进门先看墙角，才看人。', tags: ['人物', '出场'],
  },

  // ---------- 单章结构 ----------
  {
    code: 'chp-01', category: 'chapter', title: '前 20% 决定生死',
    use: '开头写景、回顾、交代背景',
    how: ['前 200-300 字必须有事发生', '不写天气、不写醒来刷牙、不回顾上一章', '第一句就给行动、反常或一句有信息量的对白'],
    example: '「清晨的阳光洒在窗台上」——删掉，从推门开始。', tags: ['结构', '开头', '节奏'],
  },
  {
    code: 'chp-02', category: 'chapter', title: '单章内部结构',
    use: '一章写成了流水账，没有起伏',
    how: ['开头：接上一章钩子 + 抛新问题（300-600 字）', '中段：至少两次局势变化（一次变坏、一次看似变好）', '结尾：钩子，且与本章问题有关'],
    example: '一章只解决一个冲突，不要顺手解决三个。', tags: ['结构', '节奏'],
  },
  {
    code: 'chp-03', category: 'chapter', title: '识别无效章节',
    use: '写完自己都觉得「这章好像没发生什么」',
    how: ['删掉这一章，后面剧情是否照走？照走就是无效章', '无效章要么并进前后章，要么给它一个不可替代的代价', '「过渡章」也可以有一个小爆点'],
    example: '整章在赶路、整章在吃饭、整章在解释设定 —— 都是无效章。', tags: ['结构', '删改'],
  },
  {
    code: 'chp-04', category: 'chapter', title: '章末钩子怎么选',
    use: '每章都用同一种结尾，读者免疫',
    how: ['按本章性质选：爆发章用紧急危机，情感章用留白或言外之意', '不要连续两章用同一式', '不要用「然而他不知道，更大的危机正在逼近」这种预告'],
    example: '喘息章用意象钩子，比硬塞一个追杀更自然。', tags: ['结构', '钩子', '节奏'],
  },

  // ---------- 整体结构 ----------
  {
    code: 'str-01', category: 'structure', title: '三幕式',
    use: '整本书或一整卷没有推进感',
    how: ['第一幕 25%：建立处境与欲望，结尾打破平衡', '第二幕 50%：对抗升级，中点有一次不可逆的转折', '第三幕 25%：代价兑现，解决并留下余韵'],
    example: '卷末的「不可逆」：他做了一件不能回头的事。', tags: ['结构', '卷'],
  },
  {
    code: 'str-02', category: 'structure', title: '悬念分级递进',
    use: '悬念一直同一个强度，读者疲了',
    how: ['每一层比上一层更接近主角本人', '答案引出更大的问题（谁偷了文件 → 同事是卧底 → 卧底知道他的秘密）', '每三章至少升一级'],
    example: '从「东西丢了」到「丢东西的人是他自己」。', tags: ['结构', '悬念'],
  },
  {
    code: 'str-03', category: 'structure', title: '伏笔与呼应',
    use: '想埋伏笔，但怕读者看不出来或看不下去',
    how: ['埋的时候不起眼，且当时有别的用途（当拐杖的枯枝）', '呼应三种：对称场景、重复对话、物品回归', '回收时不要解释「原来这就是当初那根」'],
    example: '第一章随手折的枯枝，最终章露出镇妖剑的真身。', tags: ['结构', '伏笔'],
  },
]

const CACHE = new Map<string, MaterialEntry>()
for (const m of MATERIALS) CACHE.set(m.code, m)

export function materialByCode(code: string): MaterialEntry | undefined {
  return CACHE.get(code)
}

export function categoryLabel(key: MaterialCategory): string {
  const c = MATERIAL_CATEGORIES.find((x) => x.key === key)
  return c ? c.label : key
}

/** 本地检索：标题 > 标签 > 用途 > 做法。零成本，不调模型。 */
export function searchMaterials(query: string, category?: MaterialCategory): MaterialEntry[] {
  const q = String(query ?? '').trim().toLowerCase()
  const pool = category ? MATERIALS.filter((m) => m.category === category) : MATERIALS
  if (!q) return pool
  const scored: { m: MaterialEntry; score: number }[] = []
  for (const m of pool) {
    let score = 0
    if (m.title.toLowerCase().includes(q)) score += 10
    if (m.use.toLowerCase().includes(q)) score += 4
    for (const t of m.tags) if (t.toLowerCase().includes(q)) score += 5
    for (const h of m.how) if (h.toLowerCase().includes(q)) score += 2
    if (m.example && m.example.toLowerCase().includes(q)) score += 1
    // 中文按字拆也算命中：搜「逼问」搜不到「对话」但能搜到含「问」的条目
    if (!score) {
      const chars = Array.from(q).filter((c) => c.trim())
      let hit = 0
      for (const c of chars) {
        if (m.title.includes(c) || m.use.includes(c) || m.how.some((h) => h.includes(c))) hit++
      }
      if (chars.length && hit === chars.length) score += 1
    }
    if (score > 0) scored.push({ m, score })
  }
  scored.sort((a, b) => b.score - a.score)
  return scored.map((s) => s.m)
}

/**
 * 送进提示词的样子：只给「招式名 + 怎么做」，不给例子。
 * 例子留给界面看 —— 提示词里每多 100 字，正文就少 100 字的分量。
 */
export function materialsPrompt(codes: string[]): string {
  const picked = codes.map((c) => CACHE.get(c)).filter((m): m is MaterialEntry => !!m)
  if (!picked.length) return '（本章没有指定手法）'
  const lines: string[] = []
  for (const m of picked.slice(0, 5)) {
    lines.push('· ' + m.title + '：' + m.how.slice(0, 3).join('；'))
  }
  return lines.join('\n')
}

/** 给界面用的完整展开（含例子） */
export function materialDetail(code: string): string {
  const m = CACHE.get(code)
  if (!m) return ''
  const lines = [m.title, '什么时候用：' + m.use, '怎么做：']
  for (const h of m.how) lines.push('  · ' + h)
  if (m.example) lines.push('例：' + m.example)
  return lines.join('\n')
}
