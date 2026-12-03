// 数据库迁移定义。每条迁移只追加、不修改，版本号只增不减。
// 使用 Electron 内置的 node:sqlite，无需任何原生模块。
import { normalizeAllProjects, renumberAllProjects } from './renumber'

export interface Migration {
  version: number
  name: string
  sql: string
  /** 纯 SQL 干不了的数据修复（例如要逐行算章号），拿到连接后自己执行。 */
  run?: (db: import('../db').MigrateDb) => void
}

const M001 = `
-- ---------- 设置与模型 ----------
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE providers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  base_url TEXT NOT NULL,
  api_key_enc BLOB,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE models (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_id INTEGER NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  model_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  context_window INTEGER,
  max_output INTEGER,
  supports_stream INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1,
  UNIQUE (provider_id, model_id)
);

CREATE TABLE role_bindings (
  role TEXT PRIMARY KEY,
  model_ref INTEGER REFERENCES models(id) ON DELETE SET NULL,
  temperature REAL,
  max_tokens INTEGER
);

CREATE TABLE prompt_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL,
  name TEXT NOT NULL,
  system_prompt TEXT NOT NULL,
  user_template TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
`;

const M002 = `
-- ---------- 平台特性库 ----------
CREATE TABLE platform_profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  audience TEXT,
  pay_model TEXT,
  chapter_words_min INTEGER,
  chapter_words_max INTEGER,
  update_rhythm TEXT,
  red_lines TEXT,
  editor_taste TEXT,
  hot_genres TEXT,
  signing_threshold TEXT,
  hooks TEXT,
  pitfalls TEXT,
  is_builtin INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

-- ---------- 作品 ----------
CREATE TABLE projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  platform_code TEXT,
  category TEXT,
  genre TEXT,
  tags TEXT,
  synopsis TEXT,
  intro TEXT,
  cover_prompt TEXT,
  cover_image_path TEXT,
  title_candidates TEXT,
  style_guide TEXT,
  target_words INTEGER,
  planned_volumes INTEGER,
  status TEXT NOT NULL DEFAULT 'setting',
  mode TEXT NOT NULL DEFAULT 'assist',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- ---------- 设定 ----------
CREATE TABLE setting_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  group_type TEXT NOT NULL DEFAULT 'custom',
  description TEXT,
  icon TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE setting_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  category_id INTEGER REFERENCES setting_categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  summary TEXT,
  content TEXT,
  aliases TEXT,
  attributes TEXT,
  importance INTEGER NOT NULL DEFAULT 3,
  locked INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- ---------- 角色 ----------
CREATE TABLE characters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  role_type TEXT NOT NULL DEFAULT 'supporting',
  role_label TEXT,
  name TEXT NOT NULL,
  aliases TEXT,
  gender TEXT,
  age TEXT,
  identity TEXT,
  personality TEXT,
  background TEXT,
  abilities TEXT,
  status TEXT,
  appearance TEXT,
  goal TEXT,
  secret TEXT,
  relations TEXT,
  arc TEXT,
  importance INTEGER NOT NULL DEFAULT 3,
  locked INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- ---------- 成长体系 ----------
CREATE TABLE growth_systems (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'level',
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE growth_tiers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  system_id INTEGER NOT NULL REFERENCES growth_systems(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  tier_index INTEGER NOT NULL,
  description TEXT,
  unlock_condition TEXT,
  created_at TEXT NOT NULL
);

-- ---------- 大纲与正文 ----------
CREATE TABLE volumes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  summary TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE chapters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  volume_id INTEGER REFERENCES volumes(id) ON DELETE SET NULL,
  sort_order INTEGER NOT NULL,
  title TEXT NOT NULL,
  one_line TEXT,
  status TEXT NOT NULL DEFAULT 'outline',
  word_count INTEGER NOT NULL DEFAULT 0,
  content TEXT,
  summary TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE chapter_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  goal TEXT,
  conflict TEXT,
  scenes TEXT,
  characters TEXT,
  foreshadow_plant TEXT,
  foreshadow_payoff TEXT,
  target_words INTEGER,
  notes TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE chapter_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  word_count INTEGER NOT NULL,
  source TEXT NOT NULL,
  label TEXT,
  created_at TEXT NOT NULL
);
`;

const M003 = `
-- ---------- 参考文献 ----------
CREATE TABLE ref_docs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  author TEXT,
  doc_type TEXT NOT NULL,
  source_path TEXT,
  source_url TEXT,
  content_md TEXT NOT NULL,
  summary TEXT,
  tags TEXT,
  word_count INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE ref_excerpts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference_id INTEGER NOT NULL REFERENCES ref_docs(id) ON DELETE CASCADE,
  label TEXT,
  content TEXT NOT NULL,
  note TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE project_references (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  reference_id INTEGER NOT NULL REFERENCES ref_docs(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'project',
  chapter_id INTEGER REFERENCES chapters(id) ON DELETE CASCADE,
  excerpt_ids TEXT,
  inject_mode TEXT NOT NULL DEFAULT 'excerpt',
  weight INTEGER NOT NULL DEFAULT 3,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- ---------- 生成与评审 ----------
CREATE TABLE generation_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  chapter_id INTEGER REFERENCES chapters(id) ON DELETE SET NULL,
  role TEXT NOT NULL,
  model_ref INTEGER REFERENCES models(id) ON DELETE SET NULL,
  system_prompt TEXT,
  user_prompt TEXT,
  context_snapshot TEXT,
  output TEXT,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  duration_ms INTEGER,
  status TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE review_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  version_id INTEGER REFERENCES chapter_versions(id) ON DELETE SET NULL,
  platform_code TEXT,
  status TEXT NOT NULL DEFAULT 'running',
  overall_score REAL,
  created_at TEXT NOT NULL
);

CREATE TABLE review_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES review_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  score REAL,
  verdict TEXT,
  raw_json TEXT NOT NULL,
  model_ref INTEGER REFERENCES models(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE review_issues (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  result_id INTEGER NOT NULL REFERENCES review_results(id) ON DELETE CASCADE,
  severity TEXT NOT NULL,
  category TEXT,
  quote TEXT,
  char_offset INTEGER,
  problem TEXT NOT NULL,
  suggestion TEXT,
  adopted INTEGER NOT NULL DEFAULT 0
);

-- ---------- 统计、备份、修订 ----------
CREATE TABLE writing_stats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  words_added INTEGER NOT NULL DEFAULT 0,
  minutes INTEGER NOT NULL DEFAULT 0,
  chapters_finalized INTEGER NOT NULL DEFAULT 0,
  UNIQUE (project_id, day)
);

CREATE TABLE backups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_path TEXT NOT NULL,
  size_bytes INTEGER,
  kind TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE content_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,
  target_id INTEGER,
  field TEXT NOT NULL,
  before TEXT,
  after TEXT,
  source TEXT NOT NULL,
  user_instruction TEXT,
  created_at TEXT NOT NULL
);
`;

const M004 = `
CREATE INDEX idx_models_provider ON models (provider_id);
CREATE INDEX idx_prompt_role ON prompt_templates (role);
CREATE INDEX idx_categories_project ON setting_categories (project_id, sort_order);
CREATE INDEX idx_entries_project ON setting_entries (project_id, category_id);
CREATE INDEX idx_characters_project ON characters (project_id, role_type);
CREATE INDEX idx_growth_systems_project ON growth_systems (project_id);
CREATE INDEX idx_growth_tiers_system ON growth_tiers (system_id, tier_index);
CREATE INDEX idx_volumes_project ON volumes (project_id, sort_order);
CREATE INDEX idx_chapters_project ON chapters (project_id, sort_order);
CREATE INDEX idx_chapters_volume ON chapters (volume_id);
CREATE INDEX idx_plans_chapter ON chapter_plans (chapter_id);
CREATE INDEX idx_versions_chapter ON chapter_versions (chapter_id, created_at);
CREATE INDEX idx_project_refs_project ON project_references (project_id, scope);
CREATE INDEX idx_generation_project ON generation_logs (project_id, created_at);
CREATE INDEX idx_generation_chapter ON generation_logs (chapter_id);
CREATE INDEX idx_review_sessions_chapter ON review_sessions (chapter_id);
CREATE INDEX idx_review_results_session ON review_results (session_id);
CREATE INDEX idx_review_issues_result ON review_issues (result_id);
CREATE INDEX idx_revisions_target ON content_revisions (project_id, target_type, target_id);
`;

const M005 = `
-- 章纲增加「上下文装配」选择（勾选了哪些设定/角色/前文/文献），供生成正文时复用
ALTER TABLE chapter_plans ADD COLUMN context_json TEXT;
`;

const M006 = `
-- 作品形态：长篇 / 短篇 / 微头条。一级属性，决定流程形态与默认字数。
ALTER TABLE projects ADD COLUMN work_type TEXT NOT NULL DEFAULT 'long';
`;

const M007 = `
-- 三级结构：卷 → 季 → 章。「季」是一个完整故事弧（起势/加压/收束）。
CREATE TABLE seasons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  volume_id INTEGER NOT NULL REFERENCES volumes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  summary TEXT,
  mainline TEXT,
  start_index INTEGER,
  end_index INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_seasons_volume ON seasons(volume_id);
ALTER TABLE chapters ADD COLUMN season_id INTEGER;

-- 伏笔账本：全生命周期（open → advance → escalate → resolved）。
CREATE TABLE story_hooks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'foreshadow',
  status TEXT NOT NULL DEFAULT 'open',
  opened_chapter_id INTEGER,
  opened_index INTEGER,
  last_touched_index INTEGER,
  resolved_chapter_id INTEGER,
  advance_count INTEGER NOT NULL DEFAULT 0,
  importance INTEGER NOT NULL DEFAULT 3,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_hooks_project ON story_hooks(project_id, status);

-- 章节复盘记录（每章写完自动跑）。
CREATE TABLE chapter_recaps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  payload TEXT NOT NULL,
  overall_score REAL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_recaps_chapter ON chapter_recaps(chapter_id);
`;

const M008 = `
-- 章节约束清单：动笔前先把「必须发生/禁止发生/字数范围/停笔点」固定下来，作者确认后才允许生成。
CREATE TABLE chapter_constraints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  payload TEXT NOT NULL,
  confirmed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_constraints_chapter ON chapter_constraints(chapter_id);

-- 角色状态：按章记录「到这一章结束时，这个角色知道什么、不知道什么」。
-- 与 character 表里的稳定设定分开 —— 设定是「他是谁」，状态是「他现在在哪、知道到什么程度」。
CREATE TABLE character_states (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  chapter_id INTEGER REFERENCES chapters(id) ON DELETE CASCADE,
  chapter_index INTEGER,
  location TEXT,
  status TEXT,
  knows TEXT,
  does_not_know TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_char_states ON character_states(project_id, character_id, chapter_index);
`;

const M009 = `
-- AI 味检测记录（朱雀）。存下每一阶段的分数与原始响应，
-- 原始响应必须留着：朱雀文档没写清 softmax_confidence 的方向，
-- 拿到真实样本后要靠这些记录校准分数口径。
CREATE TABLE ai_detect_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  chapter_id INTEGER REFERENCES chapters(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  percent REAL NOT NULL,
  threshold REAL NOT NULL,
  is_ai INTEGER NOT NULL DEFAULT 0,
  segments TEXT,
  raw TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_aidetect_chapter ON ai_detect_logs(chapter_id, stage);
`;

const M010 = `
-- 卷的计划章数。大纲分批生成时，卷纲只出「这一卷大约多少章」，
-- 章纲再按这个数字展开。以前没有这个字段，只能整本一次生成完。
ALTER TABLE volumes ADD COLUMN planned_chapters INTEGER;
`;

const M011 = `
-- 文风目标卡：把作者已定稿章节的写法固化成确定性指标区间，注入每一次正文生成。
-- 与「审稿用的自适应尺子」分开存 —— 目标卡只在作者点蒸馏时变，
-- 避免「越写越偏、审稿又跟着偏」的棘轮效应。
CREATE TABLE style_targets (
  project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  payload TEXT NOT NULL,
  source TEXT NOT NULL,
  sample_count INTEGER NOT NULL DEFAULT 0,
  sample_chars INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

const M012 = `
-- 章节角色：一章在整本书节奏里的位置（喘息/铺垫/升级/爆发/余波）。
-- 加列而不另开表：角色是章纲的附属属性，一章节纲只有一行，多一张表只多一次 join。
ALTER TABLE chapter_plans ADD COLUMN chapter_role TEXT;
`;


const M013 = `
-- 番茄的标签体系跟真人对不上：以前档案里写的是「战神归来、都市赘婿」这类自造说法，
-- 平台上架时根本选不到。这里把出厂值换成平台真实品类（都市高武、都市脑洞、玄幻脑洞…），
-- 并补一句标签怎么选。用原文精确匹配做守卫：作者改过的档案不动。
UPDATE platform_profiles
   SET hot_genres = '都市高武、都市脑洞、玄幻脑洞、战神赘婿、科幻末世、悬疑脑洞、历史脑洞、东方仙侠、都市修真、抗战谍战'
 WHERE code = 'fanqie'
   AND hot_genres = '战神归来、都市赘婿、重生逆袭、系统流、年代文、脑洞文';

UPDATE platform_profiles
   SET editor_taste = '前三章定生死，第一章必须给出强刺激；节奏要快，一段不超过 3 行；信息密度高，少描写多事件；每 500 字一个小转折。上架要选阅读标签（主分类从主题/角色/情节里选一个维度，每个维度最多两个）和内容标签（情节、人设各四个，情感两个，世界观一个），标签选错直接影响推荐'
 WHERE code = 'fanqie'
   AND editor_taste = '前三章定生死，第一章必须给出强刺激；节奏要快，一段不超过 3 行；信息密度高，少描写多事件；每 500 字一个小转折';
`;

const M014 = `
-- 番茄后台是「阅读标签」「内容标签」两个独立入口，规则也不一样（阅读每个维度最多 2 个；
-- 内容里情节/人设各 4 个、情感 2 个、世界观 1 个）。以前档案只有一个 tags 字段，
-- 两套词混在一起，作者上架时还得自己再分一遍，经常分错。
-- 老数据一律留在 tags（历史标签本来就是题材/关键词，属于阅读那一侧），内容标签从现在起单独存。
ALTER TABLE projects ADD COLUMN tags_content TEXT;
`;


const M015 = `
-- 口吻卡：作者自己写过的文字蒸馏出的「语感」（样文 + 句子长短/对话占比/标点习惯）。
-- 一个作品一张卡，跟 style_targets 一样是 project 级；分开存是因为两者更新的时机不同：
-- 风格卡可以随章节重蒸，口吻卡是作者认定的「这就是我的写法」，不该被自动覆盖。
CREATE TABLE IF NOT EXISTS voice_cards (
  project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  payload TEXT NOT NULL,
  source TEXT NOT NULL,
  sample_chars INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 本章指定手法：作者从素材库勾中的条目（hook-03、dlg-04 之类），只对这一章生效。
-- 存 code 而不是文案：素材库改版时老章节不会留下一堆过时文本。
CREATE TABLE IF NOT EXISTS chapter_materials (
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (chapter_id, code)
);
`;
export const M016 = `
-- 编辑批注：作者在正文里圈一句话（quote）、写一句意见（note）。
-- 为什么按 quote 存而不是按段落序号：作者改字、插段之后序号全变，quote 至少还能找回来。
-- start_offset/end_offset 是「写批注那一刻」的位置，用来定位与高亮，允许失效（比如正文被清零）。
CREATE TABLE IF NOT EXISTS chapter_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  quote TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL,
  start_offset INTEGER NOT NULL DEFAULT -1,
  end_offset INTEGER NOT NULL DEFAULT -1,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chapter_notes_chapter ON chapter_notes(chapter_id, status);
`;


export const M017 = `
-- 平台口味包：把「编辑想要什么」落成可判定的数字（爆点间隔、对话占比、段落长度、钩子强度）。
-- 存成 JSON 一整列，不做九列：字段还会继续加，改表比改 JSON 贵。
ALTER TABLE platform_profiles ADD COLUMN taste_json TEXT;
`;

export const M018 = `
-- 全书章节编号归位（数据修复，逻辑在 run 里）。
-- 以前每卷生成章纲时模型都从「第一章」重新编号，全书出现好几套第一章，
-- 章号和实际位置脱节。这里把带「第…章」前缀的标题按 sort_order 重排一遍。
`;

export const M019 = `
-- 孤儿章节归位：章节的 season_id / volume_id 指向已经被删掉的季或卷时，界面无法归组，
-- 这些章会从大纲和规划页里「消失」（只剩 2206 这种总数对不上）。这里把悬空引用清成 NULL，
-- 让它们老老实实落在「未分卷章节」里，由作者决定并入哪一卷。不动正文、不动顺序、不动章号。
UPDATE chapters SET season_id = NULL WHERE season_id IS NOT NULL AND season_id NOT IN (SELECT id FROM seasons);
UPDATE chapters SET volume_id = NULL WHERE volume_id IS NOT NULL AND volume_id NOT IN (SELECT id FROM volumes);
`;


export const M020 = `
-- 硬规则审计（零 token）需要的三张底账：
-- 1) 角色生死：以前只有 status 一段自由文本，代码没法判断「已死」。
-- 2) 资源账本：东西什么时候得到、什么时候用掉，得能查，否则正文里会出现已经烧掉的符。
-- 3) 信息边界：谁在第几章之前不该知道什么，是穿帮投诉最多的一类。
ALTER TABLE characters ADD COLUMN life_state TEXT NOT NULL DEFAULT 'active';

CREATE TABLE item_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  owner TEXT,
  state TEXT NOT NULL DEFAULT 'held',
  note TEXT,
  chapter_no INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_item_ledger_project ON item_ledger (project_id);

CREATE TABLE knowledge_bounds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  character_name TEXT NOT NULL,
  fact TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'unknown',
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_knowledge_bounds_project ON knowledge_bounds (project_id);
`;

export const M021 = `
-- 章序与章号对齐（数据修复，逻辑在 run 里）。
-- 卷纲是一卷一卷生成的，新卷的章节被追加到全书末尾，而未分卷的旧章节正排在前面，
-- 于是卷一的第一章拿到「第一千五百零二章」这种章号。这里按「卷序 → 季序 → 章原序」
-- 重排 sort_order（未分卷一律排最后）并重排章号；不动正文、不动归属。
`;

export const MIGRATIONS: Migration[] = [
  { version: 1, name: 'settings_and_models', sql: M001 },
  { version: 2, name: 'platform_projects_setting', sql: M002 },
  { version: 3, name: 'refs_generation_review', sql: M003 },
  { version: 4, name: 'indexes', sql: M004 },
  { version: 5, name: 'chapter_plan_context', sql: M005 },
  { version: 6, name: 'project_work_type', sql: M006 },
  { version: 7, name: 'seasons_hooks_recaps', sql: M007 },
  { version: 8, name: 'constraints_and_character_states', sql: M008 },
  { version: 9, name: 'ai_detect_logs', sql: M009 },
  { version: 10, name: 'volume_planned_chapters', sql: M010 },
  { version: 11, name: 'style_targets', sql: M011 },
  { version: 12, name: 'chapter_role', sql: M012 },
  { version: 13, name: 'fanqie_real_tags', sql: M013 },
  { version: 14, name: 'project_content_tags', sql: M014 },
  { version: 15, name: 'voice_and_materials', sql: M015 },
  { version: 16, name: 'chapter_notes', sql: M016 },
  { version: 17, name: 'platform_taste', sql: M017 },
  {
    version: 18,
    name: 'chapter_renumber',
    sql: M018,
    run: (db) => {
      renumberAllProjects(db)
    },
  },
  { version: 19, name: 'orphan_chapter_repair', sql: M019 },
  { version: 20, name: 'hard_audit_ledgers', sql: M020 },
  {
    version: 21,
    name: 'chapter_order_canonical',
    sql: M021,
    run: (db) => {
      normalizeAllProjects(db)
    },
  },
]