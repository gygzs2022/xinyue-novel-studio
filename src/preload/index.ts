import { contextBridge, ipcRenderer } from 'electron'
import type { RoleDef } from '../shared/roles'
import type { PlatformTaste } from '../shared/platformTaste'

// ============================ 类型 ============================

export interface ChapterNote {
  id: number
  chapterId: number
  quote: string
  note: string
  startOffset: number
  endOffset: number
  status: 'open' | 'done'
  createdAt: string
  updatedAt: string
}

export interface ItemView {
  id: number
  projectId: number
  name: string
  owner: string | null
  state: 'held' | 'consumed' | 'lost' | 'destroyed'
  note: string | null
  chapterNo: number | null
  updatedAt: string
}

export interface BoundView {
  id: number
  projectId: number
  character: string
  fact: string
  state: 'known' | 'unknown'
  note: string | null
  updatedAt: string
}

export interface HardAuditIssue {
  code: 'dead_character' | 'resource_use' | 'knowledge_leak'
  severity: 'high' | 'mid'
  message: string
  excerpt: string
  index: number
}

export interface AuditReport {
  chapterId: number
  chapterTitle: string
  issues: HardAuditIssue[]
  stats: {
    characters: number
    deadOrAbsent: number
    items: number
    offBook: number
    bounds: number
    unknown: number
    words: number
  }
}

export interface NameKindDef {
  key: string
  label: string
  store: 'character' | 'setting'
  category?: string
  hint: string
}

export interface NameInventory {
  counts: Record<string, number>
  total: number
  personMax: number
  totalMax: number
  categoryIds: Record<string, number | null>
}

export interface NameCandidate {
  name: string
  note: string
}

export interface NameResult {
  kind: string
  candidates: NameCandidate[]
  dropped: number
  raw: string
}

export interface AdoptResult {
  store: 'character' | 'setting'
  id: number
  category: string | null
}

export interface AppInfo {
  name: string
  version: string
  electron: string
  chrome: string
  node: string
  sqlite: string
  platform: string
  dataDir: string
  dbPath: string
}

export interface DbStats {
  path: string
  sizeBytes: number
  migrations: { version: number; name: string; applied_at: string }[]
  tables: { name: string; rows: number }[]
}

export interface BackupRecord {
  id: number
  file_path: string
  size_bytes: number
  kind: string
  note: string | null
  created_at: string
}

export interface BootstrapConfig {
  dataDir?: string
  backupKeep?: number
  backupIntervalMinutes?: number
}

// ---- 模型接入 ----

export interface ProviderView {
  id: number
  name: string
  kind: string
  baseUrl: string
  hasKey: boolean
  keyHint: string
  enabled: boolean
  createdAt: string
}

export interface ProviderInput {
  id?: number
  name: string
  kind: string
  baseUrl: string
  enabled?: boolean
}

export interface ModelView {
  id: number
  providerId: number
  providerName: string
  modelId: string
  displayName: string
  contextWindow: number | null
  maxOutput: number | null
  supportsStream: boolean
  enabled: boolean
}

export interface ModelInput {
  id?: number
  providerId: number
  modelId: string
  displayName: string
  contextWindow?: number | null
  maxOutput?: number | null
  supportsStream?: boolean
  enabled?: boolean
}

export interface RoleBindingView {
  role: string
  modelRef: number | null
  temperature: number | null
  maxTokens: number | null
}

export interface PromptTemplateView {
  id: number
  role: string
  name: string
  systemPrompt: string
  userTemplate: string
  isDefault: boolean
  updatedAt: string
}

export interface TestResult {
  ok: boolean
  latencyMs: number
  message: string
  modelCount?: number
  sample?: string
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface ChatOptions {
  modelRef?: number | null
  role?: string
  temperature?: number
  maxTokens?: number
}

export interface ChatResult {
  text: string
  promptTokens: number
  completionTokens: number
  model: string
}

// ---- 作品与设定 ----

export interface TitleCandidate {
  title: string
  style?: string
  reason?: string
}

export interface ProjectView {
  id: number
  title: string
  workType: string
  platformCode: string | null
  category: string | null
  genre: string | null
  tags: string[]
  tagsContent: string[]
  synopsis: string | null
  intro: string | null
  coverPrompt: string | null
  coverImagePath: string | null
  titleCandidates: TitleCandidate[]
  styleGuide: string | null
  targetWords: number | null
  plannedVolumes: number | null
  status: string
  mode: string
  createdAt: string
  updatedAt: string
  stats: { volumes: number; chapters: number; words: number; categories: number; characters: number }
}

export interface ProjectInput {
  id?: number
  title: string
  workType?: string
  platformCode?: string | null
  category?: string | null
  genre?: string | null
  tags?: string[]
  tagsContent?: string[]
  synopsis?: string | null
  intro?: string | null
  coverPrompt?: string | null
  titleCandidates?: TitleCandidate[]
  styleGuide?: string | null
  targetWords?: number | null
  plannedVolumes?: number | null
  status?: string
  mode?: string
}

export interface CategoryView {
  id: number
  projectId: number
  name: string
  groupType: string
  description: string | null
  icon: string | null
  sortOrder: number
  isDefault: boolean
  entryCount: number
}

export interface CategoryInput {
  id?: number
  projectId: number
  name: string
  groupType?: string
  description?: string | null
  icon?: string | null
}

export interface EntryView {
  id: number
  projectId: number
  categoryId: number | null
  name: string
  summary: string | null
  content: string | null
  aliases: string[]
  attributes: Record<string, string>
  importance: number
  locked: boolean
  sortOrder: number
  updatedAt: string
}

export interface EntryInput {
  id?: number
  projectId: number
  categoryId?: number | null
  name: string
  summary?: string | null
  content?: string | null
  aliases?: string[]
  attributes?: Record<string, string>
  importance?: number
  locked?: boolean
}

export interface CharacterRelation {
  targetId: number | null
  targetName: string
  relation: string
  note?: string
}

export interface CharacterView {
  id: number
  projectId: number
  roleType: string
  roleLabel: string | null
  name: string
  aliases: string[]
  gender: string | null
  age: string | null
  identity: string | null
  personality: string | null
  background: string | null
  abilities: string | null
  status: string | null
  appearance: string | null
  goal: string | null
  secret: string | null
  relations: CharacterRelation[]
  arc: string | null
  importance: number
  lifeState: 'active' | 'dead' | 'absent'
  locked: boolean
  sortOrder: number
  updatedAt: string
}

export interface CharacterInput {
  id?: number
  projectId: number
  name: string
  roleType?: string
  roleLabel?: string | null
  aliases?: string[]
  gender?: string | null
  age?: string | null
  identity?: string | null
  personality?: string | null
  background?: string | null
  abilities?: string | null
  status?: string | null
  appearance?: string | null
  goal?: string | null
  secret?: string | null
  lifeState?: 'active' | 'dead' | 'absent'
  relations?: CharacterRelation[]
  arc?: string | null
  importance?: number
  locked?: boolean
}

export interface GrowthTierView {
  id: number
  systemId: number
  name: string
  tierIndex: number
  description: string | null
  unlockCondition: string | null
}

export interface GrowthSystemView {
  id: number
  projectId: number
  name: string
  kind: string
  description: string | null
  sortOrder: number
  tiers: GrowthTierView[]
}

export interface GrowthSystemInput {
  id?: number
  projectId: number
  name: string
  kind?: string
  description?: string | null
}

export interface GrowthTierInput {
  id?: number
  systemId: number
  name: string
  tierIndex?: number
  description?: string | null
  unlockCondition?: string | null
}

export interface OptimizeInput {
  requestId: string
  targetType: string
  targetId?: number | null
  field: string
  fieldLabel?: string
  currentValue: string
  userInstruction?: string
  quickTags?: string[]
  projectId?: number | null
  platform?: string | null
  modelRef?: number | null
}

export interface OptimizeResult {
  text: string
  promptTokens: number
  completionTokens: number
  model: string
  logId: number
}

export interface RevisionInput {
  projectId: number
  targetType: string
  targetId?: number | null
  field: string
  before: string
  after: string
  source: string
  userInstruction?: string
}

export interface RevisionView {
  id: number
  projectId: number
  targetType: string
  targetId: number | null
  field: string
  before: string | null
  after: string | null
  source: string
  userInstruction: string | null
  createdAt: string
}

// ---- 大纲与规划 ----

export interface ChapterView {
  id: number
  projectId: number
  volumeId: number | null
  seasonId: number | null
  sortOrder: number
  title: string
  oneLine: string | null
  status: string
  wordCount: number
  summary: string | null
  updatedAt: string
}

export interface VolumeView {
  id: number
  projectId: number
  title: string
  summary: string | null
  sortOrder: number
  /** 卷纲里定的计划章数 */
  plannedChapters: number | null
  chapters: ChapterView[]
}

export interface OutlineView {
  volumes: VolumeView[]
  loose: ChapterView[]
}

export interface VolumeInput {
  id?: number
  projectId: number
  title: string
  summary?: string | null
}

export interface ChapterInput {
  id?: number
  projectId: number
  volumeId?: number | null
  title: string
  oneLine?: string | null
  status?: string
}

export interface GeneratedOutline {
  volumes: {
    title: string
    summary?: string
    /** 卷纲阶段给出的计划章数（新格式） */
    chapterCount?: number
    /** 完整大纲阶段直接带的章节（老格式，可能没有） */
    chapters?: { title: string; oneLine?: string }[]
  }[]
}

export interface VolumeRecommendation {
  recommendedVolumes: number
  totalChapters: number
  reason: string
  volumes: { title: string; summary?: string; chapters?: number }[]
}

export interface SceneView {
  name: string
  location: string
  characters: string[]
  beats: string[]
  wordTarget?: number
}

export interface ContextSelectionItem {
  kind: string
  refId: number
}

export interface PlanView {
  id: number
  chapterId: number
  chapterRole: string | null
  goal: string | null
  conflict: string | null
  scenes: SceneView[]
  characters: number[]
  foreshadowPlant: string | null
  foreshadowPayoff: string | null
  targetWords: number | null
  notes: string | null
  context: ContextSelectionItem[]
  updatedAt: string
}

export interface PlanInput {
  chapterId: number
  chapterRole?: string | null
  goal?: string | null
  conflict?: string | null
  scenes?: SceneView[]
  characters?: number[]
  foreshadowPlant?: string | null
  foreshadowPayoff?: string | null
  targetWords?: number | null
  notes?: string | null
  context?: ContextSelectionItem[]
}

export interface ContextCandidate {
  kind: 'setting' | 'character' | 'previous'
  refId: number
  label: string
  sublabel: string
  chars: number
  tokens: number
  recommended: boolean
  /** 设定条目的分类名，界面按它分组 */
  group?: string
}

export interface ContextPreview {
  chapterId: number
  chapter: ChapterView | null
  candidates: ContextCandidate[]
  selected: ContextSelectionItem[]
  totalChars: number
  totalTokens: number
  /** 装配字数预算，超过会被截断 */
  budget: number
  /** 各环节实际使用的预算：章纲与写章不同档 */
  budgets: { plan: number; draft: number }
}

export interface GeneratedPlan {
  chapterRole?: string
  goal?: string
  conflict?: string
  targetWords?: number
  foreshadowPlant?: string
  foreshadowPayoff?: string
  scenes: SceneView[]
}

// ---- 写章 ----

export interface ChapterDetail {
  id: number
  projectId: number
  volumeId: number | null
  sortOrder: number
  title: string
  oneLine: string | null
  status: string
  wordCount: number
  content: string
  summary: string | null
  updatedAt: string
}

export interface ChapterVersionView {
  id: number
  chapterId: number
  content: string
  wordCount: number
  source: string
  label: string | null
  createdAt: string
}

export type DraftMode = 'full' | 'continue'

export interface DraftRequest {
  projectId: number
  chapterId: number
  mode: DraftMode
  selection: ContextSelectionItem[] | null
  existingText?: string
}

export interface WritingStatView {
  day: string
  wordsAdded: number
  minutes: number
  finalized: number
}

export interface StatsOverview {
  todayWords: number
  totalWords: number
  streakDays: number
  activeDays: number
  projectCount: number
  chapterCount: number
}

// ---- 评审团 ----

export interface ReviewDimension {
  name: string
  score?: number
  comment?: string
}

export interface ReviewIssuePayload {
  severity?: string
  category?: string
  quote?: string
  problem?: string
  suggestion?: string
}

export interface ReviewPayload {
  score?: number
  verdict?: string
  dimensions?: ReviewDimension[]
  issues?: ReviewIssuePayload[]
  highlights?: string[]
  extra?: Record<string, unknown>
}

export interface ReviewIssueView {
  id: number
  resultId: number
  severity: string
  category: string | null
  quote: string | null
  charOffset: number | null
  problem: string
  suggestion: string | null
  adopted: boolean
}

export interface ReviewResultView {
  id: number
  sessionId: number
  role: string
  score: number | null
  verdict: string | null
  payload: ReviewPayload
  modelRef: number | null
  createdAt: string
  issues: ReviewIssueView[]
}

export interface ReviewSessionView {
  id: number
  chapterId: number
  versionId: number | null
  platformCode: string | null
  status: string
  overallScore: number | null
  createdAt: string
  results: ReviewResultView[]
}

export interface ReviewRunInput {
  projectId: number
  chapterId: number
  sessionId: number
  role: string
}

// ---- 平台特性库 ----

export interface PlatformView {
  id: number
  code: string
  name: string
  audience: string | null
  payModel: string | null
  chapterWordsMin: number | null
  chapterWordsMax: number | null
  updateRhythm: string | null
  redLines: string | null
  editorTaste: string | null
  hotGenres: string | null
  signingThreshold: string | null
  hooks: string | null
  pitfalls: string | null
  isBuiltin: boolean
  updatedAt: string
}

export interface PlatformInput {
  id?: number
  code: string
  name: string
  audience?: string | null
  payModel?: string | null
  chapterWordsMin?: number | null
  chapterWordsMax?: number | null
  updateRhythm?: string | null
  redLines?: string | null
  editorTaste?: string | null
  hotGenres?: string | null
  signingThreshold?: string | null
  hooks?: string | null
  pitfalls?: string | null
}

export interface BookDirection {
  genre: string
  hook: string
  audience?: string
  opening?: string
  reference?: string
  fit?: string
}

export interface DirectionRecommendation {
  directions: BookDirection[]
}

// ---- 文献库 ----

export interface RefView {
  id: number
  title: string
  author: string | null
  docType: string
  sourcePath: string | null
  sourceUrl: string | null
  contentMd: string
  summary: string | null
  tags: string[]
  wordCount: number
  createdAt: string
  updatedAt: string
  excerptCount: number
}

export interface RefInput {
  title: string
  author?: string | null
  docType: string
  content: string
  sourceUrl?: string | null
  sourcePath?: string | null
  tags?: string[]
}

export interface RefExcerptView {
  id: number
  referenceId: number
  label: string | null
  content: string
  note: string | null
  sortOrder: number
}

export interface ProjectRefView {
  id: number
  projectId: number
  referenceId: number
  refTitle: string
  scope: string
  chapterId: number | null
  excerptIds: number[]
  injectMode: string
  weight: number
  enabled: boolean
}

export interface ProjectRefInput {
  id?: number
  projectId: number
  referenceId: number
  scope?: string
  chapterId?: number | null
  excerptIds?: number[]
  injectMode?: string
  weight?: number
  enabled?: boolean
}

export interface RefSummaryResult {
  summary: string
  tags: string[]
  usablePoints: string[]
}

export interface RefSearchHit {
  refId: number
  title: string
  snippet: string
}

// ---- 导出 / 统计 / 完结 ----

export type ExportFormat = 'txt' | 'md' | 'docx' | 'epub'

export interface ExportOptions {
  projectId: number
  format: ExportFormat
  volumeIds?: number[]
  chapterFrom?: number | null
  chapterTo?: number | null
  includePlan?: boolean
  includeReview?: boolean
  outDir?: string
}

export interface ExportResult {
  path: string
  fileName: string
  chapterCount: number
  wordCount: number
  bytes: number
}

export interface DailyPoint {
  day: string
  words: number
  finalized: number
}

export interface ForeshadowItem {
  chapterId: number | null
  chapterIndex: number
  chapterTitle: string
  text: string
  source: 'ledger' | 'plan'
  status?: string
}

export interface OpenHookItem {
  text: string
  openedIndex: number | null
  advanceCount: number
  importance: number
  overdue: boolean
}

export interface ForeshadowLedger {
  plants: ForeshadowItem[]
  payoffs: ForeshadowItem[]
  open: OpenHookItem[]
  openCount: number
}

export interface BookOverview {
  volumes: number
  chapters: number
  finalized: number
  words: number
  summarized: number
  reviewed: number
  planCount: number
}

export interface SigningItem {
  key: string
  label: string
  ok: boolean
  detail: string
  hint: string
}

export interface SigningCheck {
  platformLabel: string
  wordTarget: number
  passed: number
  total: number
  items: SigningItem[]
  verdict: string
}

export interface ReverseVolume {
  title: string
  summary: string
  fromIndex: number
  toIndex: number
}

export interface ReverseChapter {
  index: number
  title: string
  oneLine: string
}

export interface ReverseOutlineResult {
  volumes: ReverseVolume[]
  chapters: ReverseChapter[]
  notes: string
  readChars: number
}

// ---- 整页批量生成 ----

export interface GenerateResult {
  created: number
  skipped: number
  raw: string
}

// ---- 开书档案建议 ----

export interface BriefSuggestion {
  titles: string[]
  genre: string
  tags: string[]
  tagsContent: string[]
  synopsis: string
  intro: string
  coverPrompt: string
  styleGuide: string
}

// ---- 季 ----

export interface SeasonView {
  id: number
  projectId: number
  volumeId: number
  title: string
  summary: string | null
  mainline: string | null
  startIndex: number | null
  endIndex: number | null
  sortOrder: number
  chapterCount: number
  wordCount: number
}

export interface SeasonInput {
  id?: number
  projectId: number
  volumeId: number
  title: string
  summary?: string | null
  mainline?: string | null
  startIndex?: number | null
  endIndex?: number | null
}

// ---- 伏笔账本 ----

export interface HookView {
  id: number
  projectId: number
  text: string
  kind: string
  status: string
  openedChapterId: number | null
  openedIndex: number | null
  lastTouchedIndex: number | null
  resolvedChapterId: number | null
  advanceCount: number
  importance: number
  note: string | null
  createdAt: string
  updatedAt: string
}

export interface HookInput {
  id?: number
  projectId: number
  text: string
  kind?: string
  status?: string
  openedChapterId?: number | null
  openedIndex?: number | null
  importance?: number
  note?: string | null
}

// ---- 章节复盘 ----

export interface RecapLogicIssue {
  severity?: string
  where?: string
  problem?: string
  fix?: string
}

export interface RecapPayload {
  logicIssues?: RecapLogicIssue[]
  foreshadow?: {
    advanced?: { text?: string; how?: string }[]
    opened?: string[]
    overdue?: string[]
  }
  reader?: { score?: number; likes?: string[]; drops?: string[] }
  pace?: { score?: number; comment?: string }
  nextDirections?: string[]
  planUpdates?: string[]
  verdict?: string
}

export interface RecapView {
  id: number
  projectId: number
  chapterId: number
  payload: RecapPayload
  overallScore: number | null
  createdAt: string
}

export interface WordEstimate {
  estimated: number
  reason: string
}

/** 这一章已花掉的调用与 token（写章页成本条） */
export interface ChapterUsage {
  calls: number
  promptTokens: number
  completionTokens: number
  failedCalls: number
}

/** 章间接力校验结果：只看「上一章结尾 → 本章开头」这一处 */
export interface ContinuityResult {
  pass: boolean
  score: number
  prevHook: string
  openingOk: boolean
  issue: string
  suggestion: string
  prevTitle: string
}

/** 两段式去 AI 味结果：sceneCount=0 表示脱壳失败、退回单段重写 */
export interface HumanizeResult {
  text: string
  sceneCount: number
  fellBack: boolean
}

// ---- 章节约束清单 ----

export interface ChapterConstraint {
  wordRange?: string
  mustHappen?: string[]
  mustNotHappen?: string[]
  cast?: string[]
  timeAnchor?: string
  stopPoint?: string
  newDebt?: string
  hookType?: string
}

export interface ConstraintView {
  id: number
  projectId: number
  chapterId: number
  payload: ChapterConstraint
  confirmed: boolean
  createdAt: string
  updatedAt: string
}

// ---- 角色状态（已知 / 未知）----

export interface CharacterStateView {
  id: number
  projectId: number
  characterId: number
  characterName: string
  chapterId: number | null
  chapterIndex: number | null
  location: string | null
  status: string | null
  knows: string[]
  doesNotKnow: string[]
  note: string | null
  updatedAt: string
}

export interface CharacterStateInput {
  id?: number
  projectId: number
  characterId: number
  chapterId?: number | null
  chapterIndex?: number | null
  location?: string | null
  status?: string | null
  knows?: string[]
  doesNotKnow?: string[]
  note?: string | null
}

// ---- 流程门控 ----

export interface GateState {
  ok: boolean
  reason?: string
  /** 允许继续、但建议先处理的事（不拦人） */
  hint?: string
}

export interface ChapterGates {
  constraints: GateState
  plan: GateState
  draft: GateState
  finalize: GateState
  previous: { id: number; title: string; reviewed: boolean; finalized: boolean; hasSummary: boolean; hasText: boolean } | null
}

// ---- AI 味检测 ----

export interface AidetectConfig {
  endpoint: string
  hasKey: boolean
  keyHint: string
  threshold: number
}

export interface DetectSegment {
  text: string
  percent: number
  order: number
  position: [number, number] | null
}

export interface DetectResult {
  percent: number
  field: string
  threshold: number
  isAi: boolean
  segments: DetectSegment[]
  usage: number | null
  raw: unknown
}

export interface DetectLogRow {
  id: number
  chapterId: number | null
  stage: string
  percent: number
  threshold: number
  isAi: boolean
  createdAt: string
}

// ---- 生成记录 ----

export interface GenLogRow {
  id: number
  projectId: number | null
  chapterId: number | null
  role: string
  roleLabel: string
  modelName: string | null
  promptTokens: number
  completionTokens: number
  durationMs: number
  promptChars: number
  status: string
  error: string | null
  createdAt: string
}

export interface GenLogDetail extends GenLogRow {
  systemPrompt: string
  userPrompt: string
  contextSnapshot: string | null
  output: string
}

export interface GenLogFilter {
  projectId?: number | null
  role?: string | null
  status?: string | null
  limit?: number
}

// ---- 设定整理 ----

export interface ConsolidateGroup {
  name: string
  summary?: string
  content?: string
  category?: string
  importance?: number
  sourceIds: number[]
}

export interface ConsolidatePlan {
  groups: ConsolidateGroup[]
  keepIds: number[]
  raw: string
}

export interface ConsolidateApplyResult {
  created: number
  removed: number
  snapshotPath: string
}

// ---- 标签换词 ----

export interface TagMapItem {
  from: string
  to: string
  reason: string
}

export interface TagMapResult {
  items: TagMapItem[]
  rejected: string[]
  raw: string
}

// ---- 授权 ----

export type LicenseStatus = 'trial' | 'trial_expired' | 'active' | 'expired' | 'none'

export interface LicensePayload {
  id: string
  exp: string
  tier: string
  iat: string
  note?: string
}

export interface LicenseState {
  status: LicenseStatus
  trialDaysLeft: number
  trialStartedAt: string | null
  license: LicensePayload | null
  expiresAt: string | null
  daysLeft: number | null
  aiLocked: boolean
  message: string
}

// ---- 文风目标卡 ----

export interface StyleTarget {
  source: string
  sampleCount: number
  sampleChars: number
  createdAt: string
  ranges: Record<string, [number, number]>
}

// ---- 口吻卡 ----

export interface VoiceMetrics {
  chars: number
  sentences: number
  avgSentenceLen: number
  shortSentenceRatio: number
  dialogueRatio: number
  paraAvgSentences: number
  dashPerK: number
  ellipsisPerK: number
  questionPerK: number
  dePerK: number
  periodRatio: number
}

export interface VoiceCard {
  source: string
  sampleChars: number
  sample: string
  metrics: VoiceMetrics
  traits: string[]
  distilledAt: string
}
// ============================ API ============================

const api = {
  appInfo: (): Promise<AppInfo> => ipcRenderer.invoke('app:info'),
  dbStats: (): Promise<DbStats> => ipcRenderer.invoke('db:stats'),

  backupCreate: (note?: string): Promise<BackupRecord> => ipcRenderer.invoke('backup:create', note),
  backupList: (): Promise<BackupRecord[]> => ipcRenderer.invoke('backup:list'),
  backupRestore: (filePath: string): Promise<DbStats> => ipcRenderer.invoke('backup:restore', filePath),

  configRead: (): Promise<BootstrapConfig> => ipcRenderer.invoke('config:read'),
  configWrite: (patch: BootstrapConfig): Promise<BootstrapConfig> =>
    ipcRenderer.invoke('config:write', patch),

  // ---- 后台设置 ----
  roles: (): Promise<RoleDef[]> => ipcRenderer.invoke('settings:roles'),

  providersList: (): Promise<ProviderView[]> => ipcRenderer.invoke('settings:providers:list'),
  providersSave: (input: ProviderInput): Promise<ProviderView> =>
    ipcRenderer.invoke('settings:providers:save', input),
  providersDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('settings:providers:delete', id),
  providersSetKey: (id: number, key: string | null): Promise<ProviderView> =>
    ipcRenderer.invoke('settings:providers:setKey', id, key),
  providersTest: (input: {
    providerId?: number
    baseUrl?: string
    apiKey?: string
    modelId?: string
  }): Promise<TestResult> => ipcRenderer.invoke('settings:providers:test', input),

  modelsList: (): Promise<ModelView[]> => ipcRenderer.invoke('settings:models:list'),
  modelsSave: (input: ModelInput): Promise<ModelView> =>
    ipcRenderer.invoke('settings:models:save', input),
  modelsDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('settings:models:delete', id),

  bindingsList: (): Promise<RoleBindingView[]> => ipcRenderer.invoke('settings:bindings:list'),
  bindingsSave: (input: RoleBindingView): Promise<RoleBindingView[]> =>
    ipcRenderer.invoke('settings:bindings:save', input),

  promptsList: (): Promise<PromptTemplateView[]> => ipcRenderer.invoke('settings:prompts:list'),
  promptsSave: (input: {
    role: string
    name: string
    systemPrompt: string
    userTemplate: string
  }): Promise<PromptTemplateView> => ipcRenderer.invoke('settings:prompts:save', input),
  promptsReset: (role: string): Promise<PromptTemplateView[]> =>
    ipcRenderer.invoke('settings:prompts:reset', role),

  // ---- 作品与设定 ----
  projectsList: (): Promise<ProjectView[]> => ipcRenderer.invoke('projects:list'),
  projectsGet: (id: number): Promise<ProjectView | null> => ipcRenderer.invoke('projects:get', id),
  projectsCreate: (input: ProjectInput): Promise<ProjectView> =>
    ipcRenderer.invoke('projects:create', input),
  projectsUpdate: (input: ProjectInput & { id: number }): Promise<ProjectView> =>
    ipcRenderer.invoke('projects:update', input),
  projectsPatch: (id: number, patch: Record<string, unknown>): Promise<ProjectView> =>
    ipcRenderer.invoke('projects:patch', id, patch),
  projectsDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('projects:delete', id),
  projectsSeedCategories: (id: number): Promise<number> =>
    ipcRenderer.invoke('projects:seedCategories', id),

  categoriesList: (projectId: number): Promise<CategoryView[]> =>
    ipcRenderer.invoke('setting:categories:list', projectId),
  categoriesSave: (input: CategoryInput): Promise<CategoryView> =>
    ipcRenderer.invoke('setting:categories:save', input),
  categoriesDelete: (id: number): Promise<boolean> =>
    ipcRenderer.invoke('setting:categories:delete', id),
  categoriesReorder: (ids: number[]): Promise<boolean> =>
    ipcRenderer.invoke('setting:categories:reorder', ids),

  entriesList: (projectId: number, categoryId?: number | null): Promise<EntryView[]> =>
    ipcRenderer.invoke('setting:entries:list', projectId, categoryId ?? null),
  entriesSave: (input: EntryInput): Promise<EntryView> =>
    ipcRenderer.invoke('setting:entries:save', input),
  entriesDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('setting:entries:delete', id),

  charactersList: (projectId: number): Promise<CharacterView[]> =>
    ipcRenderer.invoke('characters:list', projectId),
  charactersSave: (input: CharacterInput): Promise<CharacterView> =>
    ipcRenderer.invoke('characters:save', input),
  charactersDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('characters:delete', id),

  growthList: (projectId: number): Promise<GrowthSystemView[]> =>
    ipcRenderer.invoke('growth:list', projectId),
  growthSystemSave: (input: GrowthSystemInput): Promise<GrowthSystemView[]> =>
    ipcRenderer.invoke('growth:system:save', input),
  growthSystemDelete: (id: number): Promise<boolean> =>
    ipcRenderer.invoke('growth:system:delete', id),
  growthTierSave: (input: GrowthTierInput): Promise<GrowthTierView> =>
    ipcRenderer.invoke('growth:tier:save', input),
  growthTierDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('growth:tier:delete', id),

  // ---- 通用 AI 优化 ----
  optimize: (input: OptimizeInput): Promise<OptimizeResult> =>
    ipcRenderer.invoke('llm:optimize', input),
  revisionsRecord: (input: RevisionInput): Promise<RevisionView> =>
    ipcRenderer.invoke('revisions:record', input),
  revisionsList: (projectId: number, targetType?: string, targetId?: number): Promise<RevisionView[]> =>
    ipcRenderer.invoke('revisions:list', projectId, targetType, targetId),

  // ---- 大纲与规划 ----
  outlineList: (projectId: number): Promise<OutlineView> => ipcRenderer.invoke('outline:list', projectId),
  outlineDistributeLoose: (
    projectId: number,
  ): Promise<{ moved: number; perVolume: { volumeId: number; title: string; moved: number }[] }> =>
    ipcRenderer.invoke('outline:distributeLoose', projectId),
  outlineNormalizeOrder: (projectId: number): Promise<{ total: number; moved: number }> =>
    ipcRenderer.invoke('outline:normalizeOrder', projectId),
  outlinePurgeLoose: (projectId: number): Promise<{ removed: number; kept: number }> =>
    ipcRenderer.invoke('outline:purgeLoose', projectId),
  volumeSave: (input: VolumeInput): Promise<VolumeView> =>
    ipcRenderer.invoke('outline:volume:save', input),
  volumeDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('outline:volume:delete', id),
  chapterSave: (input: ChapterInput): Promise<ChapterView> =>
    ipcRenderer.invoke('outline:chapter:save', input),
  chapterDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('outline:chapter:delete', id),
  outlineApply: (projectId: number, generated: GeneratedOutline): Promise<OutlineView> =>
    ipcRenderer.invoke('outline:apply', projectId, generated),
  outlineReverse: (projectId: number): Promise<ReverseOutlineResult> =>
    ipcRenderer.invoke('outline:reverse', projectId),
  outlineRecommend: (requestId: string, projectId: number): Promise<VolumeRecommendation> =>
    ipcRenderer.invoke('outline:recommend', requestId, projectId),
  outlineGenerate: (
    requestId: string,
    projectId: number,
    volumeCount: number,
    volumePlan: { title: string; summary?: string; chapters?: number }[]
  ): Promise<GeneratedOutline> =>
    ipcRenderer.invoke('outline:generate', requestId, projectId, volumeCount, volumePlan),

  planGet: (chapterId: number): Promise<PlanView | null> => ipcRenderer.invoke('plan:get', chapterId),
  planSave: (input: PlanInput): Promise<PlanView> => ipcRenderer.invoke('plan:save', input),
  planContextPreview: (projectId: number, chapterId: number): Promise<ContextPreview> =>
    ipcRenderer.invoke('plan:contextPreview', projectId, chapterId),
  planContextSave: (chapterId: number, context: ContextSelectionItem[]): Promise<PlanView> =>
    ipcRenderer.invoke('plan:contextSave', chapterId, context),
  planGenerate: (
    requestId: string,
    projectId: number,
    chapterId: number,
    selection: ContextSelectionItem[] | null
  ): Promise<GeneratedPlan> =>
    ipcRenderer.invoke('plan:generate', requestId, projectId, chapterId, selection),

  // ---- 写章 ----
  chapterGet: (chapterId: number): Promise<ChapterDetail | null> =>
    ipcRenderer.invoke('chapter:get', chapterId),
  chapterDraftSave: (chapterId: number, content: string): Promise<ChapterDetail> =>
    ipcRenderer.invoke('chapter:draft:save', chapterId, content),
  chapterCommit: (
    chapterId: number,
    content: string,
    source: string,
    label?: string | null
  ): Promise<ChapterDetail> => ipcRenderer.invoke('chapter:commit', chapterId, content, source, label),
  chapterVersions: (chapterId: number): Promise<ChapterVersionView[]> =>
    ipcRenderer.invoke('chapter:versions', chapterId),
  chapterRestore: (versionId: number): Promise<ChapterDetail> =>
    ipcRenderer.invoke('chapter:restore', versionId),
  chapterStatus: (chapterId: number, status: string): Promise<ChapterDetail> =>
    ipcRenderer.invoke('chapter:status', chapterId, status),
  chapterSummary: (chapterId: number, summary: string): Promise<ChapterDetail> =>
    ipcRenderer.invoke('chapter:summary', chapterId, summary),
  chapterFinalize: (chapterId: number, summary: string): Promise<ChapterDetail> =>
    ipcRenderer.invoke('chapter:finalize', chapterId, summary),
  chapterCountWords: (text: string): Promise<number> =>
    ipcRenderer.invoke('chapter:countWords', text),
  statsList: (projectId: number): Promise<WritingStatView[]> =>
    ipcRenderer.invoke('stats:list', projectId),
  statsOverview: (): Promise<StatsOverview> => ipcRenderer.invoke('stats:overview'),

  draftGenerate: (requestId: string, req: DraftRequest): Promise<{ text: string; truncated: boolean }> =>
    ipcRenderer.invoke('draft:generate', requestId, req),
  draftRewrite: (
    requestId: string,
    projectId: number,
    chapterId: number,
    text: string,
    instruction: string
  ): Promise<string> => ipcRenderer.invoke('draft:rewrite', requestId, projectId, chapterId, text, instruction),
  draftSummarize: (projectId: number, chapterId: number): Promise<string> =>
    ipcRenderer.invoke('draft:summarize', projectId, chapterId),

  // ---- 评审团 ----
  reviewStart: (chapterId: number, platformCode: string | null): Promise<ReviewSessionView> =>
    ipcRenderer.invoke('review:start', chapterId, platformCode),
  reviewGet: (sessionId: number): Promise<ReviewSessionView | null> =>
    ipcRenderer.invoke('review:get', sessionId),
  reviewLatest: (chapterId: number): Promise<ReviewSessionView | null> =>
    ipcRenderer.invoke('review:latest', chapterId),
  reviewList: (chapterId: number): Promise<ReviewSessionView[]> =>
    ipcRenderer.invoke('review:list', chapterId),
  reviewFinish: (sessionId: number, status: string): Promise<ReviewSessionView | null> =>
    ipcRenderer.invoke('review:finish', sessionId, status),
  reviewAdopt: (issueId: number, adopted: boolean): Promise<boolean> =>
    ipcRenderer.invoke('review:adopt', issueId, adopted),
  reviewRunRole: (requestId: string, input: ReviewRunInput): Promise<ReviewResultView> =>
    ipcRenderer.invoke('review:runRole', requestId, input),

  // ---- 平台特性库 ----
  platformsList: (): Promise<PlatformView[]> => ipcRenderer.invoke('platform:list'),
  platformGet: (code: string): Promise<PlatformView | null> => ipcRenderer.invoke('platform:get', code),
  platformSave: (input: PlatformInput): Promise<PlatformView> =>
    ipcRenderer.invoke('platform:save', input),
  platformDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('platform:delete', id),
  platformReset: (code: string): Promise<PlatformView | null> =>
    ipcRenderer.invoke('platform:reset', code),
  platformResetAll: (): Promise<number> => ipcRenderer.invoke('platform:resetAll'),
  platformExport: (): Promise<string> => ipcRenderer.invoke('platform:export'),
  platformImport: (json: string): Promise<number> => ipcRenderer.invoke('platform:import', json),
  platformSeed: (): Promise<number> => ipcRenderer.invoke('platform:seed'),
  tasteGet: (code: string): Promise<PlatformTaste> => ipcRenderer.invoke('taste:get', code),
  tasteSave: (code: string, patch: Partial<PlatformTaste>): Promise<PlatformTaste> =>
    ipcRenderer.invoke('taste:save', code, patch),
  tasteReset: (code: string): Promise<PlatformTaste> => ipcRenderer.invoke('taste:reset', code),
  platformAdvice: (requestId: string, platformCode: string, idea: string): Promise<string> =>
    ipcRenderer.invoke('platform:advice', requestId, platformCode, idea),
  recommendDirections: (
    requestId: string,
    platformCode: string,
    category: string,
    preference: string,
    count: number
  ): Promise<DirectionRecommendation> =>
    ipcRenderer.invoke('recommend:directions', requestId, platformCode, category, preference, count),

  // ---- 文献库 ----
  refsList: (search?: string): Promise<RefView[]> => ipcRenderer.invoke('ref:list', search),
  refGet: (id: number): Promise<RefView | null> => ipcRenderer.invoke('ref:get', id),
  refCreateText: (input: RefInput): Promise<RefView> => ipcRenderer.invoke('ref:createText', input),
  refCreateFile: (filePath: string): Promise<RefView> =>
    ipcRenderer.invoke('ref:createFile', filePath),
  refPickFile: (): Promise<RefView[]> => ipcRenderer.invoke('ref:pickFile'),
  refCreateUrl: (url: string): Promise<RefView> => ipcRenderer.invoke('ref:createUrl', url),
  refUpdate: (input: {
    id: number
    title?: string
    author?: string | null
    tags?: string[]
  }): Promise<RefView> => ipcRenderer.invoke('ref:update', input),
  refDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('ref:delete', id),
  refSummary: (id: number): Promise<{ result: RefSummaryResult; ref: RefView }> =>
    ipcRenderer.invoke('ref:summary', id),
  refExcerpts: (refId: number): Promise<RefExcerptView[]> =>
    ipcRenderer.invoke('ref:excerpts', refId),
  refExcerptSave: (input: {
    id?: number
    referenceId: number
    label?: string | null
    content: string
    note?: string | null
  }): Promise<RefExcerptView> => ipcRenderer.invoke('ref:excerpt:save', input),
  refExcerptDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('ref:excerpt:delete', id),
  refSearch: (projectId: number, query: string, limit?: number): Promise<RefSearchHit[]> =>
    ipcRenderer.invoke('ref:search', projectId, query, limit ?? 8),
  refLinks: (projectId: number): Promise<ProjectRefView[]> => ipcRenderer.invoke('ref:links', projectId),
  refLink: (input: ProjectRefInput): Promise<ProjectRefView> => ipcRenderer.invoke('ref:link', input),
  refUnlink: (id: number): Promise<boolean> => ipcRenderer.invoke('ref:unlink', id),

  // ---- 导出 / 统计 / 完结 ----
  exportRun: (options: ExportOptions): Promise<ExportResult> =>
    ipcRenderer.invoke('export:run', options),
  exportReveal: (filePath: string): Promise<boolean> => ipcRenderer.invoke('export:reveal', filePath),
  exportDefaultDir: (): Promise<string> => ipcRenderer.invoke('export:defaultDir'),
  statsDaily: (days?: number): Promise<DailyPoint[]> => ipcRenderer.invoke('stats:daily', days ?? 30),
  finishOverview: (projectId: number): Promise<BookOverview> =>
    ipcRenderer.invoke('finish:overview', projectId),
  finishLedger: (projectId: number): Promise<ForeshadowLedger> =>
    ipcRenderer.invoke('finish:ledger', projectId),
  signingCheck: (projectId: number): Promise<SigningCheck> =>
    ipcRenderer.invoke('signing:check', projectId),
  finishCheck: (requestId: string, projectId: number): Promise<string> =>
    ipcRenderer.invoke('finish:check', requestId, projectId),

  // ---- 整页批量生成 ----
  settingGenerate: (requestId: string, projectId: number): Promise<GenerateResult> =>
    ipcRenderer.invoke('setting:generate', requestId, projectId),
  charactersGenerate: (requestId: string, projectId: number): Promise<GenerateResult> =>
    ipcRenderer.invoke('characters:generate', requestId, projectId),
  growthGenerate: (requestId: string, projectId: number): Promise<GenerateResult> =>
    ipcRenderer.invoke('growth:generate', requestId, projectId),

  // ---- 开书档案建议 ----
  briefSuggest: (
    requestId: string,
    input: { platformCode: string; workType: string; idea: string; advice: string }
  ): Promise<BriefSuggestion> => ipcRenderer.invoke('brief:suggest', requestId, input),

  // ---- 季 ----
  seasonList: (projectId: number, volumeId?: number | null): Promise<SeasonView[]> =>
    ipcRenderer.invoke('season:list', projectId, volumeId ?? null),
  seasonSave: (input: SeasonInput): Promise<SeasonView> => ipcRenderer.invoke('season:save', input),
  seasonDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('season:delete', id),
  seasonAssign: (projectId: number, volumeId: number): Promise<number> =>
    ipcRenderer.invoke('season:assign', projectId, volumeId),
  seasonGenerate: (requestId: string, projectId: number, volumeId: number, count: number): Promise<{ seasons: SeasonView[]; raw: string }> =>
    ipcRenderer.invoke('season:generate', requestId, projectId, volumeId, count),

  // ---- 伏笔账本 ----
  hooksList: (projectId: number, status?: string): Promise<HookView[]> =>
    ipcRenderer.invoke('hooks:list', projectId, status),
  hooksSave: (input: HookInput): Promise<HookView> => ipcRenderer.invoke('hooks:save', input),
  hooksDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('hooks:delete', id),
  hooksResolve: (id: number, chapterId: number | null, index: number | null): Promise<boolean> =>
    ipcRenderer.invoke('hooks:resolve', id, chapterId, index),
  hooksBrief: (projectId: number, index?: number): Promise<string> =>
    ipcRenderer.invoke('hooks:brief', projectId, index),

  // ---- 章节复盘与写作流水线 ----
  recapRun: (requestId: string, projectId: number, chapterId: number): Promise<{ recap: RecapView; payload: RecapPayload }> =>
    ipcRenderer.invoke('recap:run', requestId, projectId, chapterId),
  recapLatest: (chapterId: number): Promise<RecapView | null> => ipcRenderer.invoke('recap:latest', chapterId),
  recapList: (projectId: number): Promise<RecapView[]> => ipcRenderer.invoke('recap:list', projectId),
  recapIssues: (chapterId: number): Promise<string> => ipcRenderer.invoke('recap:issues', chapterId),
  chapterPolish: (requestId: string, chapterId: number): Promise<{ text: string; changeRate: number }> =>
    ipcRenderer.invoke('chapter:polish', requestId, chapterId),
  chapterFixByReview: (
    requestId: string,
    chapterId: number,
    extra: string
  ): Promise<{ text: string; issueCount: number }> =>
    ipcRenderer.invoke('chapter:fixByReview', requestId, chapterId, extra),
  optimizeTargeted: (
    requestId: string,
    input: { projectId: number; targetLabel: string; current: string; instruction: string; deepThink: boolean }
  ): Promise<string> => ipcRenderer.invoke('optimize:targeted', requestId, input),
  chapterHumanize: (
    requestId: string,
    input: { projectId: number; chapterId: number; text: string }
  ): Promise<HumanizeResult> => ipcRenderer.invoke('chapter:humanize', requestId, input),
  chapterEstimateWords: (projectId: number, chapterId: number): Promise<WordEstimate> =>
    ipcRenderer.invoke('chapter:estimateWords', projectId, chapterId),
  chapterUsage: (projectId: number, chapterId: number): Promise<ChapterUsage> =>
    ipcRenderer.invoke('chapter:usage', projectId, chapterId),
  chapterContinuity: (projectId: number, chapterId: number): Promise<ContinuityResult> =>
    ipcRenderer.invoke('chapter:continuity', projectId, chapterId),

  // ---- 章节约束清单 ----
  constraintGet: (chapterId: number): Promise<ConstraintView | null> => ipcRenderer.invoke('constraint:get', chapterId),
  constraintSave: (
    projectId: number,
    chapterId: number,
    payload: ChapterConstraint,
    confirmed: boolean
  ): Promise<ConstraintView> => ipcRenderer.invoke('constraint:save', projectId, chapterId, payload, confirmed),
  constraintConfirm: (chapterId: number): Promise<ConstraintView | null> =>
    ipcRenderer.invoke('constraint:confirm', chapterId),
  constraintDelete: (chapterId: number): Promise<boolean> => ipcRenderer.invoke('constraint:delete', chapterId),
  constraintGenerate: (requestId: string, projectId: number, chapterId: number): Promise<ChapterConstraint> =>
    ipcRenderer.invoke('constraint:generate', requestId, projectId, chapterId),

  // ---- 角色状态 ----
  charStateListAt: (projectId: number, chapterId: number): Promise<CharacterStateView[]> =>
    ipcRenderer.invoke('charState:listAt', projectId, chapterId),
  charStateListBefore: (projectId: number, index: number): Promise<CharacterStateView[]> =>
    ipcRenderer.invoke('charState:listBefore', projectId, index),
  charStateListLatest: (projectId: number): Promise<CharacterStateView[]> =>
    ipcRenderer.invoke('charState:listLatest', projectId),
  charStateSave: (input: CharacterStateInput): Promise<CharacterStateView> =>
    ipcRenderer.invoke('charState:save', input),
  charStateDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('charState:delete', id),

  // ---- 流程门控 ----
  chapterGates: (projectId: number, chapterId: number): Promise<ChapterGates> =>
    ipcRenderer.invoke('chapter:gates', projectId, chapterId),

  // ---- AI 味检测 ----
  aidetectConfig: (): Promise<AidetectConfig> => ipcRenderer.invoke('aidetect:config'),
  aidetectSave: (input: { endpoint?: string; apiKey?: string; threshold?: number }): Promise<AidetectConfig> =>
    ipcRenderer.invoke('aidetect:save', input),
  aidetectTest: (): Promise<{ ok: boolean; message: string; raw?: unknown }> => ipcRenderer.invoke('aidetect:test'),
  aidetectRun: (
    projectId: number,
    chapterId: number | null,
    stage: string,
    text: string
  ): Promise<DetectResult> => ipcRenderer.invoke('aidetect:run', projectId, chapterId, stage, text),
  aidetectLogs: (chapterId: number): Promise<DetectLogRow[]> => ipcRenderer.invoke('aidetect:logs', chapterId),

  // ---- 生成记录 ----
  genlogList: (filter: GenLogFilter): Promise<GenLogRow[]> => ipcRenderer.invoke('genlog:list', filter),
  genlogGet: (id: number): Promise<GenLogDetail | null> => ipcRenderer.invoke('genlog:get', id),
  genlogRoles: (): Promise<string[]> => ipcRenderer.invoke('genlog:roles'),
  genlogClear: (keepDays: number): Promise<number> => ipcRenderer.invoke('genlog:clear', keepDays),

  // ---- 设定整理 ----
  settingConsolidatePlan: (requestId: string, projectId: number): Promise<ConsolidatePlan> =>
    ipcRenderer.invoke('setting:consolidatePlan', requestId, projectId),
  settingConsolidateApply: (projectId: number, plan: ConsolidatePlan): Promise<ConsolidateApplyResult> =>
    ipcRenderer.invoke('setting:consolidateApply', projectId, plan),

  // ---- 标签换词 ----
  tagsMapRun: (projectId: number, tags: string[], kind: 'read' | 'content'): Promise<TagMapResult> =>
    ipcRenderer.invoke('tags:mapRun', projectId, tags, kind),

  // ---- 授权 ----
  licenseState: (): Promise<LicenseState> => ipcRenderer.invoke('license:state'),
  licenseActivate: (code: string): Promise<LicenseState> => ipcRenderer.invoke('license:activate', code),
  licenseDeactivate: (): Promise<LicenseState> => ipcRenderer.invoke('license:deactivate'),

  // ---- 大纲分批 ----
  outlineGenerateChapters: (
    requestId: string,
    input: { projectId: number; volumeId: number }
  ): Promise<{ chapters: { title: string; oneLine?: string }[] }> =>
    ipcRenderer.invoke('outline:generateChapters', requestId, input),
  outlineAppendChapters: (
    projectId: number,
    volumeId: number,
    chapters: { title: string; oneLine?: string }[],
    replaceExisting: boolean
  ): Promise<OutlineView> => ipcRenderer.invoke('outline:appendChapters', projectId, volumeId, chapters, replaceExisting),

  // ---- 文风目标卡 ----
  styleGet: (projectId: number): Promise<StyleTarget | null> => ipcRenderer.invoke('style:get', projectId),
  styleDistillChapters: (projectId: number, onlyFinal: boolean): Promise<StyleTarget> =>
    ipcRenderer.invoke('style:distillChapters', projectId, onlyFinal),
  styleDistillSample: (projectId: number, text: string): Promise<StyleTarget> =>
    ipcRenderer.invoke('style:distillSample', projectId, text),
  styleClear: (projectId: number): Promise<boolean> => ipcRenderer.invoke('style:clear', projectId),

  // ---- 口吻卡 ----
  voiceGet: (projectId: number): Promise<VoiceCard | null> => ipcRenderer.invoke('voice:get', projectId),
  voiceDistillChapters: (projectId: number, onlyFinal: boolean): Promise<VoiceCard> =>
    ipcRenderer.invoke('voice:distillChapters', projectId, onlyFinal),
  voiceDistillSample: (projectId: number, text: string, label?: string): Promise<VoiceCard> =>
    ipcRenderer.invoke('voice:distillSample', projectId, text, label),
  voiceClear: (projectId: number): Promise<boolean> => ipcRenderer.invoke('voice:clear', projectId),

  // ---- 本章指定手法 ----
  chapterMaterialsGet: (chapterId: number): Promise<string[]> => ipcRenderer.invoke('chapterMaterials:get', chapterId),
  chapterMaterialsSet: (chapterId: number, codes: string[]): Promise<string[]> =>
    ipcRenderer.invoke('chapterMaterials:set', chapterId, codes),

  notesList: (chapterId: number, includeDone?: boolean): Promise<ChapterNote[]> =>
    ipcRenderer.invoke('notes:list', chapterId, includeDone !== false),
  notesAdd: (input: { chapterId: number; quote?: string; note: string; startOffset?: number; endOffset?: number }): Promise<ChapterNote> =>
    ipcRenderer.invoke('notes:add', input),
  notesUpdate: (id: number, patch: { note?: string; status?: 'open' | 'done' }): Promise<ChapterNote> =>
    ipcRenderer.invoke('notes:update', id, patch),
  notesDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('notes:delete', id),
  notesClearDone: (chapterId: number): Promise<number> => ipcRenderer.invoke('notes:clearDone', chapterId),

  // ---- 硬规则审计（纯代码）----
  hardItems: (projectId: number): Promise<ItemView[]> => ipcRenderer.invoke('hard:items', projectId),
  hardItemSave: (input: {
    id?: number
    projectId: number
    name: string
    owner?: string | null
    state?: string
    note?: string | null
    chapterNo?: number | null
  }): Promise<ItemView> => ipcRenderer.invoke('hard:item:save', input),
  hardItemDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('hard:item:delete', id),
  hardBounds: (projectId: number): Promise<BoundView[]> => ipcRenderer.invoke('hard:bounds', projectId),
  hardBoundSave: (input: {
    id?: number
    projectId: number
    character: string
    fact: string
    state?: string
    note?: string | null
  }): Promise<BoundView> => ipcRenderer.invoke('hard:bound:save', input),
  hardBoundDelete: (id: number): Promise<boolean> => ipcRenderer.invoke('hard:bound:delete', id),
  hardLife: (characterId: number, state: 'active' | 'dead' | 'absent'): Promise<boolean> =>
    ipcRenderer.invoke('hard:life', characterId, state),
  hardAudit: (chapterId: number): Promise<AuditReport> => ipcRenderer.invoke('hard:audit', chapterId),

  // ---- 取名器 ----
  namesInventory: (projectId: number): Promise<NameInventory> => ipcRenderer.invoke('names:inventory', projectId),
  namesKinds: (): Promise<NameKindDef[]> => ipcRenderer.invoke('names:kinds'),
  namesGenerate: (projectId: number, kind: string, count: number, extra: string): Promise<NameResult> =>
    ipcRenderer.invoke('names:generate', projectId, kind, count, extra),
  namesAdopt: (projectId: number, kind: string, name: string, note: string): Promise<AdoptResult> =>
    ipcRenderer.invoke('names:adopt', projectId, kind, name, note),

  // ---- 模型调用 ----
  chat: (messages: ChatMessage[], opts?: ChatOptions): Promise<ChatResult> =>
    ipcRenderer.invoke('llm:chat', messages, opts ?? {}),
  chatStream: (requestId: string, messages: ChatMessage[], opts?: ChatOptions): Promise<ChatResult> =>
    ipcRenderer.invoke('llm:chatStream', requestId, messages, opts ?? {}),
  cancelChat: (requestId: string): Promise<boolean> => ipcRenderer.invoke('llm:cancel', requestId),
  onDelta: (handler: (payload: { requestId: string; delta: string }) => void): (() => void) => {
    const listener = (_event: unknown, payload: { requestId: string; delta: string }): void =>
      handler(payload)
    ipcRenderer.on('llm:delta', listener)
    return () => {
      ipcRenderer.removeListener('llm:delta', listener)
    }
  },
}

export type XinyueApi = typeof api

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('xinyue', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // 非隔离环境下的降级路径（正常配置不会走到这里）
  window.xinyue = api
}