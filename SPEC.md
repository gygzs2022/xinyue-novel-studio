# 馨月的小说工坊 · 产品与技术规格说明书

> 版本：v2.7
> 状态：已开发至 v2.7，持续迭代
> 目标平台：Windows 10 / 11 x64

## 0. 一句话定义

面向中文网络小说作者的 **Windows 桌面写作工具**。覆盖「设定 → 大纲 → 规划 → 写章 → 完结」全流程；
内置**多智能体评审团**（读者 / 编辑 / 写作助手 / 一致性）；所有数据本地存储，数据目录可迁移。

## 1. 范围

### 1.1 一期（已完成）

| # | 能力 | 要点 |
|---|---|---|
| 1 | 作品管理 | 多本小说并行，作品卡片、进度、状态机 |
| 2 | 五步流水线 | 作品档案 → 设定 → 角色 → 成长体系 → 大纲 → 规划 → 写章 |
| 3 | 三级结构 | 卷 → 季 → 章，章纲承载场景级信息 |
| 4 | 参考文档 | 全格式导入、作品/章节级关联、摘录注入、关键词检索 |
| 5 | 三种写作模式 | 纯手写 / AI 辅助 / 纯 AI |
| 6 | 评审团 | 四角色独立评分出意见，可各配模型，意见可定位可采纳 |
| 7 | 平台特性库 | 内置平台档案 + 可编辑 + 导入导出 |
| 8 | 开书向导 | 选形态 → 选平台 → 输出该平台写作建议 → 定方向 |
| 9 | 首页 | 开书方向推荐、继续写作、统计概览 |
| 10 | 自动备份 | 定时与关闭时快照，可回滚 |
| 11 | 写作统计 | 日字数、连续天数、累计、时段热力 |
| 12 | 后台设置 | OpenAI 兼容接入、多模型分工、提示词模板、密钥加密 |
| 13 | 通用 AI 优化 | 所有可编辑字段旁的「AI 优化」按钮，弹窗内可填写作者意见 |
| 14 | 作品形态 | 长篇小说 / 短篇小说 / 微头条 |
| 15 | 自动复盘 | 定稿即复盘：逻辑漏洞、伏笔回收、读者喜好、续写方向、章纲迭代 |
| 16 | 迭代重修 | 评审 → 重修 → 复评的闭环，跑到满意或跑满 3 轮 |
| 17 | 文风体检 | 本地零 token 九指标体检 + 目标卡蒸馏 |
| 18 | 授权系统 | 离线 Ed25519 授权码，14 天试用 |

### 1.2 明确不做（一期）

- **RAG 向量检索** → 二期（一期用「手动摘录 + 词元检索」）
- **多设备同步** → 二期（一期用「自动备份 + 手动导出/导入包」）
- **平台数据自动采集** → 已砍（作者明确要求）
- 云服务、账号体系、在线支付、协同

## 2. 技术选型

| 层 | 选型 | 理由 |
|---|---|---|
| 桌面壳 | Electron 44 | 用户本机 Windows 直接安装 |
| 构建 | Vite 7 + electron-vite | 主/渲染进程统一构建 |
| 前端 | React 19 + TypeScript 5.9 | — |
| 样式 | TailwindCSS 4 + 自绘组件 | 便于做沉浸模式与暗色主题 |
| 编辑器 | 原生 textarea（不用 TipTap） | 小说正文是纯文本；AI 输入输出、Markdown 导出、版本 diff 都简单 |
| 状态 | Zustand | 轻量 |
| 数据库 | **Electron 内置 node:sqlite**（SQLite 3.53.4） | 同步 API、单文件、**零原生模块编译**（原计划的 better-sqlite3 需 ABI 重编译） |
| LLM | 自写 fetch + SSE 解析 | 一个实现打通所有 OpenAI 兼容服务 |
| 打包 | electron-builder → zip + PowerShell 安装脚本 | 本机 NSIS 不可用（见风险表） |

## 3. 进程架构与 IPC

```
┌────────────── Electron main (Node) ──────────────┐
│ SQLite(node:sqlite) · 文件系统 · 密钥(safeStorage) │
│ LLM 客户端(流式) · 导出引擎 · 备份                 │
└───────────────────▲──────────────────────────────┘
                    │ IPC（contextBridge 白名单，~150 方法）
┌───────────────────┴──────────────────────────────┐
│ Renderer (React)  UI · 状态 · 编辑器               │
└──────────────────────────────────────────────────┘
```

**安全约束**：API Key 只存主进程，用 Electron `safeStorage`（Windows DPAPI）加密落盘；
渲染进程通过 IPC 间接调用，永远拿不到明文。系统加密不可用时拒绝保存。

主要 IPC 通道：`db:query/exec`（受限封装）、`llm:stream`、`review:run`、`export:run`、
`settings:providers/*`、`ref:*`、`plan:*`、`outline:*`、`chapter:*`、`style:*`。

## 4. 数据存储

```
%APPDATA%\馨月的小说工坊\
  xinyue.db      SQLite 主库（37 张表，迁移版本 1–17）
  refs/          上传的文献原件
  exports/       导出结果
  backups/       自动与手动备份快照（VACUUM INTO）
  config.json    引导配置
```

- 所有时间字段存 ISO8601 文本
- 所有作品相关表带 `project_id` 并级联删除
- WAL 模式 + 外键开启
- 环境变量 `XINYUE_DATA_DIR` 可整体搬迁（便携 / 网盘）

### 4.1 表分组

| 组 | 表 |
|---|---|
| 设置 | `settings` `providers` `models` `role_bindings` `prompt_templates` `licenses` |
| 平台 | `platforms` |
| 作品 | `projects` `project_stats` |
| 设定 | `setting_categories` `setting_entries` `content_revisions` |
| 角色 | `characters` `character_states` |
| 成长 | `growth_systems` `growth_tiers` |
| 结构 | `volumes` `seasons` `chapters` `chapter_plans` `chapter_constraints` |
| 质量 | `reviews` `review_findings` `chapter_recaps` `story_hooks` |
| 文献 | `ref_docs` `ref_excerpts` `project_references` |
| 运行 | `generation_logs` `backups` `style_targets` |

### 4.2 两张关键表

**`chapter_constraints`** —— 每章动笔前的约束清单，作者确认后 `confirmed=1` 才解锁章纲生成。
JSON payload：`mustHappen` / `mustNotHappen` / `characters` / `timeAnchor` / `stopPoint` /
`hookType` / `newDebt` / `wordMin` / `wordMax`。

**`character_states`** —— 角色「此刻」的状态（在哪、知道什么、持有何物），按章节序号存储。
注入正文时取「写这一章**之前**」的最新状态（`listStatesBefore`），界面展示取最新（`listLatestStates`）。

## 5. 核心流程

### 5.1 三级结构

卷（出版单位）→ 季（故事弧，有起势/加压/收束）→ 章（章纲 → 正文）。
规划页按卷生成季，章节按区间自动归属。

### 5.2 硬门控

| 动作 | 前提 | 不满足 |
|---|---|---|
| 生成约束清单 | 本章有梗概或已分季 | 按钮显示原因 |
| 生成章纲 | 约束清单已确认 | 禁用 + 说明 |
| 生成正文 | 有章纲 且 上一章已评审 | 禁用 + 说明 |
| 定稿 | 正文 ≥ 200 字 | 禁用 |

门控实现集中在 `src/main/repo/gate.ts`，前端只负责展示原因。

### 5.3 生成链路

```
作品档案 → 设定 → 角色 → 成长体系 → 卷纲 → 每卷章节 → 约束清单 → 章纲 → 正文 → 复盘
```

每一步都是**独立 AI 调用**，可单独重生成。一键骨架按此顺序串行跑，可收后台。

### 5.4 复盘与迭代

- 定稿自动触发 `recapChapter`，结果写入 `chapter_recaps` 与 `story_hooks`
- 迭代重修：评审 → 综合分 < 80 → 按全部意见重修 → 复评，最多 3 轮
- 每个评审角色是独立请求（执行者必须真的换一个，否则自评无效）

## 6. 提示词工程

### 6.1 预算

- `CONTEXT_BUDGET = 6000` 字：装配上下文硬性截断，超出丢弃并计数
- 世界设定只给「名 + 一句话」，上限 24 条
- 实测：30,939 字 → 9,332 字（降 70%）

### 6.2 模板

全部存 `prompt_templates` 表，界面可编辑。`PROMPT_SEED_VERSION` 控制默认模板刷新（只刷新 `is_default=1`）。
当前 26 个默认模板。

### 6.3 规则库

`src/shared/writingRules.ts` 按用途分块（开头 / 节奏 / 反 AI 味 / 伏笔 / 角色 / 行文），
`RULES_BY_SCOPE` 决定每个环节注入哪几块 —— 单个规则文件过长会显著降低遵循率。

### 6.4 长度护栏

`assertSameLength(next, before)`：短于原文 50% 或长于 2.5 倍一律拒写。
起因是真实事故：496 字正文被模型改成 16 字并覆盖。

## 7. 评审团

| 角色 | role 值 | 依据 | 核心输出 |
|---|---|---|---|
| 读者评审 | review_reader | 平台读者画像 + 爽点偏好 | 追读意愿分、弃书点定位、爽点密度 |
| 编辑评审 | review_editor | 平台编辑档案 | 红线风险、过审风险、签约视角 |
| 写作助手 | review_assistant | 纯技法 | 文笔、视角一致性、对话、场景描写 |
| 一致性审查 | review_consistency | 设定集 + 前文摘要 | 人设崩塌、时间线冲突、伏笔遗漏 |

- 四角色**并发执行**，各自可绑不同模型
- 结构化 JSON 落库（`reviews` / `review_findings`），意见可定位、可采纳
- 章节状态变为 `reviewed` 时自动触发（可关闭）

## 8. 平台特性库

内置：起点中文网、番茄小说、晋江文学城、七猫免费小说、纵横中文网、QQ 阅读、知乎盐选、今日头条。

字段：受众（男频/女频/通用）、付费模式、章节字数区间、更新节奏、**审核红线**、**编辑口味**、
热门题材、签约门槛、爽点、雷点。

全部可编辑、可导入导出 JSON、可「恢复默认」。

### 8.1 平台标签词表（番茄）

`src/shared/fanqieTags.ts` 内置番茄后台真实词表：阅读标签（主题 51 / 角色 22 / 情节 82）与内容标签（情节 141 / 情感 58 / 人设 95 / 世界观 60），去重后 442 个。

- 组上限照平台规则：阅读标签主分类必选一个维度、每维度 ≤2；内容标签 情节/人设 ≤4、情感 ≤2、世界观 ≤1
- 界面 `TagPicker.tsx` 复刻后台弹窗；`TagField.tsx` 是档案页/向导的标签输入，自造词标 ⚠ 但不拦
- `fanqieTagPoolText()` 只导出主题 + 角色词表给 `brief_suggest` 提示词（约 390 字），避免撑爆预算
- M013 迁移把出厂平台档案里自造的「热门题材」换成平台真实品类，仅在未被作者修改时生效

## 9. 文风体检（本地零 token）

`src/shared/styleMetrics.ts`：

- 九指标：句均长、句长标准差、短句占比、对话占比、段均长、长段数、破折号/千字、省略号/千字、AI 腔词频
- `AI_CLICHE` 60+ 词表
- `distillTarget` 取中位数 ±20% 生成目标区间，存 `style_targets`
- 目标卡**只在手动蒸馏时更新**，与审稿用的实时尺子刻意分开（防「越写越偏、审稿又跟着偏」）

## 10. 文献库

| 层 | 表 | 作用 |
|---|---|---|
| 文档 | `ref_docs` | 原件 + 摘要 + 标签 + 可用要点 |
| 摘录 | `ref_excerpts` | 原文引用 + 定位偏移 |
| 关联 | `project_references` | scope（project/chapter）、inject_mode（full/excerpt）、weight、enabled |

注入走 `src/main/repo/plan.ts` 的 `renderContextText` → `【参考·标题】` + 正文，受 6000 字预算约束。

导入即摘要（正文 < 100 字不生成）；检索支持正文检索并回显命中片段；可按本章内容自动推荐。

## 11. 导出 / 统计 / 完结

- 导出：TXT / Markdown / DOCX / EPUB；范围：整本 / 指定卷 / 指定章节区间
- DOCX 自研生成（`<w:docDefaults>` 保证样式不丢）；EPUB 自研 ZIP 写入器
- 统计：日字数、连续天数、累计、时段热力（按本地时区 key，不用 toISOString）
- 完结：全书一致性体检、伏笔回收清单、导出

## 12. 授权

- Ed25519 签名，客户端只带公钥
- 14 天试用，到期只锁 AI 功能，已写内容与导出不受影响
- 不绑机器
- `tools/license.mjs`：`issue` / `verify`
- **私钥必须备份**：泄露则他人可自签，丢失则无法续签

## 13. 里程碑

| 里程碑 | 内容 | 状态 |
|---|---|---|
| M0 | 脚手架 | ✅ |
| M1 | 数据层（迁移、备份、WAL） | ✅ |
| M2 | 后台设置（供应商/模型/绑定/加密） | ✅ |
| M3 | 作品档案 + 设定 + 角色 + 成长 | ✅ |
| M3.5 | 通用 AI 优化组件 | ✅ |
| M4 | 大纲 + 规划 + 上下文装配 | ✅ |
| M5 | 写章编辑器 + 流式生成 + 版本历史 | ✅ |
| M6 | 评审团四角色 | ✅ |
| M7 | 平台特性库 + 开书向导 + 首页推荐 | ✅ |
| M8 | 文献库 + 关联 + 摘录注入 | ✅ |
| M9 | 导出 / 统计 / 完结 | ✅ |
| M10 | 打包分发（zip + PowerShell 安装） | ✅ |
| M11 | 三级结构 + 约束门控 + 复盘 + 迭代重修 | ✅ |
| M12 | 质量体系（AI 味检测 + 行文规则 + 长度护栏） | ✅ |
| M12.5 | 设定去重 + 装配重排 + 授权系统 | ✅ |
| M12.6 | 建档加速（生成量减半 + 一键骨架 + 大纲两段） | ✅ |
| M12.7 | 文风体检 + 风格目标卡 | ✅ |
| M12.8 | 文献检索与推荐（命中片段 / 自动推荐 / 导入即摘要） | ✅ |
| M12.9 | 番茄标签库（442 词表 + 选择器 + 词表进提示词） | ✅ |
| M12.10 | AI 味检测容错（401 说人话 / 不拦定稿 / 十分钟冷却） | ✅ |
| M12.11 | 双标签（阅读标签 / 内容标签两列分开存、各自按番茄上限体检、两套词表与上限进 brief_suggest 与全部生成） | ✅ |
| M12.12 | 标签换词（tag_map 环节：自拟标签 → 番茄官方词库，逐条确认后替换；词库外输出硬丢弃） | ✅ |
| M12.13 | 本地体检（`src/shared/draftAudit.ts` 零 token 10 项硬规则扫描 + `AuditDialog` 问题定位跳转；规则同步进 `writingRules.ts` 与 draft 提示词） | ✅ |
| M12.14 | 温度兼容（`client.ts` 的 `postChat`：遇到 400 且报文含 temperature 就剥掉该参数重发一次，成功后写入 settings `llm_no_temperature_models` 按模型记忆；`chat` 与 `chatStream` 统一走这条路径） | ✅ |
| M12.18 | 口吻卡 + 场景素材库（`src/shared/voiceCard.ts`：`analyzeVoice`/`voiceTraits`/`pickSample`（按整句拼窗）/`distillVoice`/`voicePrompt`；`src/shared/materialLibrary.ts`：44 条写法条目 7 类 + `searchMaterials`/`materialsPrompt`；迁移 015 建 `voice_cards`、`chapter_materials`；`repo/voice.ts`、`repo/materials.ts`；`draft.ts` 注入 `{{voice}}`/`{{materials}}`，draft 模板加【作者口吻样本】【本章指定手法】；`StylePanel` 口吻卡卡片、`MaterialDialog` 与写章页「素材 N」按钮） | ✅ |
| M12.19 | 写法对照台 + 编辑批注（迁移 016 chapter_notes / repo/notes.ts / 写章页批注页签 / 对照台 CompareDialog / fixer 注入作者批注） | ✅ |
| M12.20 | 平台口味包（shared/platformTaste.ts 九套出厂值 / 迁移 017 taste_json / repo/platform.getTaste|saveTaste|resetTaste / 平台库口味包编辑器 / draft 提示词 {{platformTaste}} / draftAudit(text, taste) 三项平台体检） | ✅ |
| M12.17 | 一季批量与正文质量兜底（`Plan.tsx`：`activeSeasonId`/`genSeasonAll()` — 逐章 `constraintGenerate`+`constraintSave(confirmed)` → `planGenerate` → `planSave`，`bulkRef` 可中断，失败逐章记名；`Write.tsx`：`modelNote` 读 `bindingsList()` 判断写章绑的是不是轻量模型（`bindingAdvice` + `modelId` 正则），横幅一键 `bindingsSave`；`run()` 生成后 `auditDraft(finalText)`，`level==='bad'` ≥2 自动开体检单；`repo/hooks.ts` 的 `hooksBrief` 去重 + 按 stagnancy 排序 + 只取 8 条 + 「另有 N 条」汇总） | ✅ |
| M12.16 | 分卷操作上移 + 未分卷可分摊（`Outline.tsx`：`VolumeRow` 去掉行内 `✦章`/`✦` 两个小按钮，整行只负责选中；选中后侧栏顶部出现当前卷面板「✦ 生成本卷章节」「✦ 优化卷」，`openVolumeRewrite` 抽成独立函数；右侧空章节态加生成按钮；行内计数改成 `已写/计划` 并带 title 说明；`outline:distributeLoose` → `repo/outline.ts` 的 `distributeLooseChapters` 按各卷 planned_chapters 依次分摊未分卷章节，只 UPDATE volume_id） | ✅ |
| M12.15 | 模型分工建议（`src/shared/modelCatalog.ts`：37 条模型条目 + 32 个环节画像 + `bindingAdvice` / `recommendAll`；`client.ts` 用知识库预判温度策略；设置页「模型」页签的目录挑选与「已识别」卡、「模型分工」页签的行内建议与一键分配、新增「模型知识库」页签） | ✅ |

## 14. 风险与对策

| 风险 | 对策 |
|---|---|
| GitHub 不通导致 Electron 装不上 | 配置 npmmirror 镜像 |
| 长篇上下文超窗口 | 三层记忆：结构化事实 + 章节摘要 + 词元检索（二期上 RAG） |
| 评审团 token 成本高 | 角色分模型 + 可选角色 + 字数阈值分段 |
| 超长章节编辑器卡顿 | 章节级拆加载、虚拟滚动、超 2 万字提示拆章 |
| API Key 泄露 | 仅主进程持有 + safeStorage(DPAPI) + 界面只显示尾 4 位 |
| SQLite 单文件损坏 | 定时快照 + WAL + 备份可回滚 |
| QQ 拼音往进程目录写垃圾文件 | 已查明成因；开发期 .gitignore，运行期数据目录在 %APPDATA% |
| 平台规则随版本变化 | 平台档案全部可编辑 + 导入导出 + 恢复默认 |
| 环境注入 ELECTRON_RUN_AS_NODE=1 | 启动包装器 `scripts/run.mjs` 删除该变量 |
| 本机 Chromium 沙箱初始化失败（0x80000003） | **实测 `appendSwitch` 无效**，只能 CLI `--no-sandbox`；安装快捷方式与便携 .cmd 都带 |
| 模型把「润色/重修」做成缩写版覆盖正文 | 长度护栏：短于原文 50% 或长于 2.5 倍一律拒写 |
| 本机 NSIS 安装器退出码 2 / 临时文件错误 | 3 行最小脚本复现，确认环境层面拦截 → 改用 PowerShell 安装脚本 |
| PowerShell 5.1 报「无法将"?#"识别为 cmdlet」 | .ps1 里有两个 BOM；写 UTF-8 with BOM 时必须先剥掉已有 BOM |
| `npm run build` 报 esbuild 临时文件 Access denied | TEMP/TMP 指到工作区内目录 |
