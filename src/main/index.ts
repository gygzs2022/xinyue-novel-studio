import { app, dialog, ipcMain, shell, BrowserWindow } from 'electron'
import { join } from 'path'

// 买家要的是「双击 exe 就能开」。但有些机器上 Chromium 的沙箱初始化会让进程直接退出，
// 一声不响（老显卡驱动、组策略、无交互桌面都会这样）。以前靠启动脚本设
// ELECTRON_DISABLE_SANDBOX 绕开，现在把它挪进程序本身，双击 exe 与走脚本等价。
// 这个开关只影响渲染进程的隔离级别；本软件是纯本地写作工具，不加载任何远程页面。
app.commandLine.appendSwitch('no-sandbox')
app.commandLine.appendSwitch('disable-gpu-sandbox')
// 老机器/虚拟机里 GPU 合成常把首屏搞白，禁掉硬件加速后走软件渲染，慢一点但稳。
app.disableHardwareAcceleration()
import {
  dataDirCandidates,
  ensureDirFor,
  readBootstrap,
  resolveRootDir,
  writeBootstrap,
  type BootstrapConfig,
} from './bootstrap'
import { logStartup, startupLogPath } from './startupLog'
import { closeDb, dbStats, getDbPath, getJournalMode, initDatabase } from './db'
import { createBackup, listBackups, restoreBackup } from './db/backup'
import { resetPromptTemplate, seedDefaults } from './db/seed'
import { ROLES } from '../shared/roles'
import { chat, chatStream, testConnection, type ChatMessage, type ChatOptions } from './llm/client'
import {
  listRevisions,
  recordRevision,
  runOptimize,
  type OptimizeInput,
  type RevisionInput,
} from './llm/optimize'
import {
  deleteModel,
  deleteProvider,
  getProviderSecret,
  listModels,
  listPromptTemplates,
  listProviders,
  listRoleBindings,
  saveModel,
  savePromptTemplate,
  saveProvider,
  saveRoleBinding,
  setProviderKey,
  type ModelInput,
  type ProviderInput,
  type RoleBindingView,
} from './llm/store'
import * as projects from './repo/projects'
import * as settingRepo from './repo/setting'
import * as characters from './repo/characters'
import * as growth from './repo/growth'
import * as outline from './repo/outline'
import * as plan from './repo/plan'
import * as notesRepo from './repo/notes'
import { generateChapterOutline, generateOutline, generatePlan, recommendVolumes } from './llm/actions'
import { countWords, finalizeChapter } from './repo/chapter'
import * as chapterRepo from './repo/chapter'
import { generateDraft, rewriteText, summarizeChapter, type DraftRequest } from './llm/draft'
import { checkContinuity } from './llm/continuity'
import * as reviewRepo from './repo/review'
import { runReviewRole, type ReviewRunInput } from './llm/review'
import * as platformRepo from './repo/platform'
import { platformAdvice, recommendDirections } from './llm/actions'
import * as refRepo from './repo/reference'
import { summarizeReference } from './llm/reference'
import * as finishRepo from './repo/finish'
import * as signingCheck from './repo/signingCheck'
import * as reverseOutline from './llm/reverseOutline'
import { runFinishCheck } from './llm/finish'
import { exportBook, type ExportOptions } from './export'
import { generateCharacters, generateGrowth, generateSetting } from './llm/generate'
import { suggestBrief } from './llm/brief'
import * as seasonRepo from './repo/season'
import * as hooksRepo from './repo/hooks'
import * as recapRepo from './repo/recap'
import { estimateChapterWords, fixChapterByReview, generateSeasons, humanizeChapter, optimizeTargeted, polishChapter, recapChapter } from './llm/writing'
import * as constraintRepo from './repo/constraints'
import * as charStateRepo from './repo/characterState'
import { chapterGates } from './repo/gate'
import { generateConstraints } from './llm/actions'
import * as aidetect from './llm/aidetect'
import * as genlog from './repo/genlog'
import * as styleTargetRepo from './repo/styleTarget'
import * as voiceRepo from './repo/voice'
import * as materialRepo from './repo/materials'
import * as hardRepo from './repo/hard'
import * as namesRepo from './llm/names'
import { activateLicense, deactivateLicense, getLicenseState } from './license/state'
import { applyConsolidate, planConsolidate } from './llm/consolidate'
import { mapTagsToPlatform } from './llm/tagmap'

// 统一根目录：开发模式默认会落到 %APPDATA%\Electron，与打包后不一致，
// 且缓存建不起来时 Chromium 会反复报错。这里统一成应用自己的目录。
// 也可用 XINYUE_DATA_DIR 环境变量整体搬迁（便携模式 / 放到网盘）。
try {
  app.setPath('userData', resolveRootDir())
} catch (error) {
  console.error('[boot] 设置 userData 失败:', (error as Error).message)
}

const isDev = !app.isPackaged

let dataDir = ''
let autoBackupTimer: ReturnType<typeof setInterval> | null = null
const activeRequests = new Map<string, AbortController>()

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#14161a',
    title: '馨月的小说工坊',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  win.on('ready-to-show', () => win.show())

  // 外链一律交给系统浏览器，不在应用内打开
  win.webContents.setWindowOpenHandler((details) => {
    void shell.openExternal(details.url)
    return { action: 'deny' }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (isDev && devUrl) {
    void win.loadURL(devUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function setupAutoBackup(): void {
  const cfg = readBootstrap()
  if (autoBackupTimer) clearInterval(autoBackupTimer)
  if (!cfg.backupIntervalMinutes || cfg.backupIntervalMinutes <= 0) return
  autoBackupTimer = setInterval(
    () => {
      try {
        const rec = createBackup('auto')
        console.log('[backup] 自动备份 ->', rec.file_path)
      } catch (error) {
        console.error('[backup] 自动备份失败:', (error as Error).message)
      }
    },
    cfg.backupIntervalMinutes * 60 * 1000
  )
}

function registerIpc(): void {
  ipcMain.handle('app:info', () => ({
    name: '馨月的小说工坊',
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    sqlite: process.versions.sqlite ?? '',
    platform: process.platform,
    dataDir,
    dbPath: getDbPath(),
  }))

  ipcMain.handle('db:stats', () => dbStats())

  ipcMain.handle('backup:create', (_event, note?: string) => createBackup('manual', note))
  ipcMain.handle('backup:list', () => listBackups())
  ipcMain.handle('backup:restore', (_event, filePath: string) => {
    restoreBackup(filePath, dataDir)
    return dbStats()
  })

  ipcMain.handle('config:read', () => readBootstrap())
  ipcMain.handle('config:write', (_event, patch: BootstrapConfig) => {
    const next = writeBootstrap(patch)
    setupAutoBackup()
    return next
  })
  // ---------- M2 后台设置 ----------
  ipcMain.handle('settings:roles', () => ROLES)

  ipcMain.handle('settings:providers:list', () => listProviders())
  ipcMain.handle('settings:providers:save', (_event, input: ProviderInput) => saveProvider(input))
  ipcMain.handle('settings:providers:delete', (_event, id: number) => {
    deleteProvider(id)
    return true
  })
  ipcMain.handle('settings:providers:setKey', (_event, id: number, key: string | null) =>
    setProviderKey(id, key)
  )
  ipcMain.handle(
    'settings:providers:test',
    async (
      _event,
      input: { providerId?: number; baseUrl?: string; apiKey?: string; modelId?: string }
    ) => {
      let baseUrl = input.baseUrl ?? ''
      let apiKey = input.apiKey ?? ''
      if (input.providerId) {
        const secret = getProviderSecret(input.providerId)
        if (!secret) return { ok: false, latencyMs: 0, message: '供应商不存在' }
        baseUrl = baseUrl || secret.baseUrl
        if (!apiKey) apiKey = secret.apiKey
      }
      if (!baseUrl) return { ok: false, latencyMs: 0, message: '缺少接口地址' }
      return testConnection({ baseUrl, apiKey, modelId: input.modelId })
    }
  )

  ipcMain.handle('settings:models:list', () => listModels())
  ipcMain.handle('settings:models:save', (_event, input: ModelInput) => saveModel(input))
  ipcMain.handle('settings:models:delete', (_event, id: number) => {
    deleteModel(id)
    return true
  })

  ipcMain.handle('settings:bindings:list', () => listRoleBindings())
  ipcMain.handle('settings:bindings:save', (_event, input: RoleBindingView) => {
    saveRoleBinding(input)
    return listRoleBindings()
  })

  ipcMain.handle('settings:prompts:list', () => listPromptTemplates())
  ipcMain.handle(
    'settings:prompts:save',
    (_event, input: { role: string; name: string; systemPrompt: string; userTemplate: string }) =>
      savePromptTemplate(input)
  )
  ipcMain.handle('settings:prompts:reset', (_event, role: string) => {
    resetPromptTemplate(role)
    return listPromptTemplates()
  })

  // ---------- 模型调用 ----------
  ipcMain.handle('llm:chat', async (_event, messages: ChatMessage[], opts: ChatOptions) => {
    const r = await chat(messages, opts)
    return {
      text: r.text,
      promptTokens: r.promptTokens,
      completionTokens: r.completionTokens,
      model: r.model.displayName,
    }
  })

  ipcMain.handle(
    'llm:chatStream',
    async (event, requestId: string, messages: ChatMessage[], opts: Omit<ChatOptions, 'signal'>) => {
      const controller = new AbortController()
      activeRequests.set(requestId, controller)
      try {
        const r = await chatStream(messages, { ...opts, signal: controller.signal }, (delta) => {
          if (!event.sender.isDestroyed()) event.sender.send('llm:delta', { requestId, delta })
        })
        return {
          text: r.text,
          promptTokens: r.promptTokens,
          completionTokens: r.completionTokens,
          model: r.model.displayName,
        }
      } finally {
        activeRequests.delete(requestId)
      }
    }
  )

  ipcMain.handle('llm:cancel', (_event, requestId: string) => {
    activeRequests.get(requestId)?.abort()
    return true
  })
  // ---------- M3 作品与设定 ----------
  ipcMain.handle('projects:list', () => projects.listProjects())
  ipcMain.handle('projects:get', (_event, id: number) => projects.getProject(id))
  ipcMain.handle('projects:create', (_event, input: projects.ProjectInput) => projects.createProject(input))
  ipcMain.handle('projects:update', (_event, input: projects.ProjectInput & { id: number }) =>
    projects.updateProject(input)
  )
  ipcMain.handle('projects:patch', (_event, id: number, patch: Record<string, unknown>) =>
    projects.patchProject(id, patch)
  )
  ipcMain.handle('projects:delete', (_event, id: number) => {
    projects.deleteProject(id)
    return true
  })
  ipcMain.handle('projects:seedCategories', (_event, id: number) => projects.seedCategories(id))

  ipcMain.handle('setting:categories:list', (_event, projectId: number) =>
    settingRepo.listCategories(projectId)
  )
  ipcMain.handle('setting:categories:save', (_event, input: settingRepo.CategoryInput) =>
    settingRepo.saveCategory(input)
  )
  ipcMain.handle('setting:categories:delete', (_event, id: number) => {
    settingRepo.deleteCategory(id)
    return true
  })
  ipcMain.handle('setting:categories:reorder', (_event, ids: number[]) => {
    settingRepo.reorderCategories(ids)
    return true
  })
  ipcMain.handle('setting:entries:list', (_event, projectId: number, categoryId?: number | null) =>
    settingRepo.listEntries(projectId, categoryId)
  )
  ipcMain.handle('setting:entries:save', (_event, input: settingRepo.EntryInput) =>
    settingRepo.saveEntry(input)
  )
  ipcMain.handle('setting:entries:delete', (_event, id: number) => {
    settingRepo.deleteEntry(id)
    return true
  })

  ipcMain.handle('characters:list', (_event, projectId: number) => characters.listCharacters(projectId))
  ipcMain.handle('characters:save', (_event, input: characters.CharacterInput) =>
    characters.saveCharacter(input)
  )
  ipcMain.handle('characters:delete', (_event, id: number) => {
    characters.deleteCharacter(id)
    return true
  })

  ipcMain.handle('growth:list', (_event, projectId: number) => growth.listGrowthSystems(projectId))
  ipcMain.handle('growth:system:save', (_event, input: growth.GrowthSystemInput) =>
    growth.saveGrowthSystem(input)
  )
  ipcMain.handle('growth:system:delete', (_event, id: number) => {
    growth.deleteGrowthSystem(id)
    return true
  })
  ipcMain.handle('growth:tier:save', (_event, input: growth.GrowthTierInput) =>
    growth.saveGrowthTier(input)
  )
  ipcMain.handle('growth:tier:delete', (_event, id: number) => {
    growth.deleteGrowthTier(id)
    return true
  })
  // ---------- M3.5 通用 AI 优化 ----------
  ipcMain.handle('llm:optimize', async (event, input: OptimizeInput) => {
    const controller = new AbortController()
    activeRequests.set(input.requestId, controller)
    try {
      return await runOptimize(input, (delta) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('llm:delta', { requestId: input.requestId, delta })
        }
      })
    } finally {
      activeRequests.delete(input.requestId)
    }
  })

  ipcMain.handle('revisions:record', (_event, input: RevisionInput) => recordRevision(input))
  ipcMain.handle('revisions:list', (_event, projectId: number, targetType?: string, targetId?: number) =>
    listRevisions(projectId, targetType, targetId)
  )
  // ---------- M4 大纲与规划 ----------
  ipcMain.handle('outline:list', (_event, projectId: number) => outline.listOutline(projectId))
  ipcMain.handle('outline:distributeLoose', (_event, projectId: number) => outline.distributeLooseChapters(projectId))
  ipcMain.handle('outline:normalizeOrder', (_event, projectId: number) => outline.normalizeChapterOrder(projectId))
  ipcMain.handle('outline:purgeLoose', (_event, projectId: number) => outline.purgeLooseChapters(projectId))
  ipcMain.handle('outline:volume:save', (_event, input: outline.VolumeInput) => outline.saveVolume(input))
  ipcMain.handle('outline:volume:delete', (_event, id: number) => {
    outline.deleteVolume(id)
    return true
  })
  ipcMain.handle('outline:chapter:save', (_event, input: outline.ChapterInput) => outline.saveChapter(input))
  ipcMain.handle('outline:chapter:delete', (_event, id: number) => {
    outline.deleteChapter(id)
    return true
  })
  ipcMain.handle('outline:apply', (_event, projectId: number, generated: outline.GeneratedOutline) =>
    outline.replaceOutline(projectId, generated)
  )
  ipcMain.handle('outline:reverse', (_event, projectId: number) => reverseOutline.reverseOutline(projectId))

  ipcMain.handle('outline:recommend', async (event, requestId: string, projectId: number) => {
    const controller = new AbortController()
    activeRequests.set(requestId, controller)
    const onDelta = (delta: string): void => {
      if (!event.sender.isDestroyed()) event.sender.send('llm:delta', { requestId, delta })
    }
    try {
      return await recommendVolumes(projectId, onDelta)
    } finally {
      activeRequests.delete(requestId)
    }
  })

  ipcMain.handle('outline:generate', async (event, requestId: string, projectId: number, volumeCount: number, volumePlan: { title: string; summary?: string; chapters?: number }[]) => {
    const controller = new AbortController()
    activeRequests.set(requestId, controller)
    const onDelta = (delta: string): void => {
      if (!event.sender.isDestroyed()) event.sender.send('llm:delta', { requestId, delta })
    }
    try {
      return await generateOutline(projectId, volumeCount, volumePlan, onDelta)
    } finally {
      activeRequests.delete(requestId)
    }
  })


  ipcMain.handle('plan:get', (_event, chapterId: number) => plan.getPlan(chapterId))
  ipcMain.handle('plan:save', (_event, input: plan.PlanInput) => plan.savePlan(input))
  ipcMain.handle('plan:contextPreview', (_event, projectId: number, chapterId: number) =>
    plan.buildContextPreview(projectId, chapterId)
  )
  ipcMain.handle('plan:contextSave', (_event, chapterId: number, context: plan.ContextSelectionItem[]) =>
    plan.savePlan({ chapterId, context })
  )
  ipcMain.handle('plan:generate', async (event, requestId: string, projectId: number, chapterId: number, selection: plan.ContextSelectionItem[] | null) => {
    const controller = new AbortController()
    activeRequests.set(requestId, controller)
    const onDelta = (delta: string): void => {
      if (!event.sender.isDestroyed()) event.sender.send('llm:delta', { requestId, delta })
    }
    try {
      return await generatePlan(projectId, chapterId, selection, onDelta)
    } finally {
      activeRequests.delete(requestId)
    }
  })

  // ---------- M5 写章 ----------
  ipcMain.handle('chapter:get', (_event, chapterId: number) => chapterRepo.getChapterDetail(chapterId))
  ipcMain.handle('chapter:draft:save', (_event, chapterId: number, content: string) =>
    chapterRepo.saveDraft(chapterId, content)
  )
  ipcMain.handle(
    'chapter:commit',
    (_event, chapterId: number, content: string, source: string, label?: string | null) =>
      chapterRepo.commitVersion(chapterId, content, source, label)
  )
  ipcMain.handle('chapter:versions', (_event, chapterId: number) => chapterRepo.listVersions(chapterId))
  ipcMain.handle('chapter:restore', (_event, versionId: number) => chapterRepo.restoreVersion(versionId))
  ipcMain.handle('chapter:status', (_event, chapterId: number, status: string) =>
    chapterRepo.setChapterStatus(chapterId, status)
  )
  ipcMain.handle('chapter:summary', (_event, chapterId: number, summary: string) =>
    chapterRepo.setChapterSummary(chapterId, summary)
  )
  ipcMain.handle('chapter:finalize', (_event, chapterId: number, summary: string) =>
    finalizeChapter(chapterId, summary)
  )
  ipcMain.handle('chapter:countWords', (_event, text: string) => countWords(text))
  ipcMain.handle('stats:list', (_event, projectId: number) => chapterRepo.listWritingStats(projectId))
  ipcMain.handle('stats:overview', () => chapterRepo.statsOverview())

  ipcMain.handle('draft:generate', async (event, requestId: string, req: DraftRequest) => {
    const controller = new AbortController()
    activeRequests.set(requestId, controller)
    const onDelta = (delta: string): void => {
      if (!event.sender.isDestroyed()) event.sender.send('llm:delta', { requestId, delta })
    }
    try {
      return await generateDraft(req, onDelta)
    } finally {
      activeRequests.delete(requestId)
    }
  })

  ipcMain.handle(
    'draft:rewrite',
    async (event, requestId: string, projectId: number, chapterId: number, text: string, instruction: string) => {
      const controller = new AbortController()
      activeRequests.set(requestId, controller)
      const onDelta = (delta: string): void => {
        if (!event.sender.isDestroyed()) event.sender.send('llm:delta', { requestId, delta })
      }
      try {
        return await rewriteText(projectId, chapterId, text, instruction, onDelta)
      } finally {
        activeRequests.delete(requestId)
      }
    }
  )

  ipcMain.handle('draft:summarize', (_event, projectId: number, chapterId: number) =>
    summarizeChapter(projectId, chapterId)
  )


  // ---------- M6 评审团 ----------
  ipcMain.handle('review:start', (_event, chapterId: number, platformCode: string | null) =>
    reviewRepo.startSession(chapterId, platformCode)
  )
  ipcMain.handle('review:get', (_event, sessionId: number) => reviewRepo.getSession(sessionId))
  ipcMain.handle('review:latest', (_event, chapterId: number) => reviewRepo.latestSession(chapterId))
  ipcMain.handle('review:list', (_event, chapterId: number) => reviewRepo.listSessions(chapterId))
  ipcMain.handle('review:finish', (_event, sessionId: number, status: string) =>
    reviewRepo.finishSession(sessionId, status)
  )
  ipcMain.handle('review:adopt', (_event, issueId: number, adopted: boolean) =>
    reviewRepo.setIssueAdopted(issueId, adopted)
  )
  ipcMain.handle('review:runRole', async (event, requestId: string, input: ReviewRunInput) => {
    const controller = new AbortController()
    activeRequests.set(requestId, controller)
    const onDelta = (delta: string): void => {
      if (!event.sender.isDestroyed()) event.sender.send('llm:delta', { requestId, delta })
    }
    try {
      return await runReviewRole(input, onDelta)
    } finally {
      activeRequests.delete(requestId)
    }
  })


  // ---------- M7 平台特性库 / 开书向导 / 首页推荐 ----------
  ipcMain.handle('platform:list', () => platformRepo.listPlatforms())
  ipcMain.handle('platform:get', (_event, code: string) => platformRepo.getPlatformByCode(code))
  ipcMain.handle('platform:save', (_event, input: platformRepo.PlatformInput) =>
    platformRepo.savePlatform(input)
  )
  ipcMain.handle('platform:delete', (_event, id: number) => {
    platformRepo.deletePlatform(id)
    return true
  })
  ipcMain.handle('platform:reset', (_event, code: string) => platformRepo.resetPlatform(code))
  ipcMain.handle('platform:resetAll', () => platformRepo.resetAllPlatforms())
  ipcMain.handle('platform:export', () => platformRepo.exportPlatforms())
  ipcMain.handle('platform:import', (_event, json: string) => platformRepo.importPlatforms(json))
  ipcMain.handle('platform:seed', () => platformRepo.seedPlatforms())
  ipcMain.handle('taste:get', (_event, code: string) => platformRepo.getTaste(code))
  ipcMain.handle('taste:save', (_event, code: string, patch: Record<string, unknown>) =>
    platformRepo.saveTaste(code, patch as never)
  )
  ipcMain.handle('taste:reset', (_event, code: string) => platformRepo.resetTaste(code))

  ipcMain.handle('platform:advice', async (event, requestId: string, platformCode: string, idea: string) => {
    const controller = new AbortController()
    activeRequests.set(requestId, controller)
    const onDelta = (delta: string): void => {
      if (!event.sender.isDestroyed()) event.sender.send('llm:delta', { requestId, delta })
    }
    try {
      return await platformAdvice(platformCode, idea, onDelta)
    } finally {
      activeRequests.delete(requestId)
    }
  })

  ipcMain.handle(
    'recommend:directions',
    async (event, requestId: string, platformCode: string, category: string, preference: string, count: number) => {
      const controller = new AbortController()
      activeRequests.set(requestId, controller)
      const onDelta = (delta: string): void => {
        if (!event.sender.isDestroyed()) event.sender.send('llm:delta', { requestId, delta })
      }
      try {
        return await recommendDirections(platformCode, category, preference, count, onDelta)
      } finally {
        activeRequests.delete(requestId)
      }
    }
  )


  // ---------- M8 文献库 ----------
  ipcMain.handle('ref:list', (_event, search?: string) => refRepo.listRefs(search))
  ipcMain.handle('ref:get', (_event, id: number) => refRepo.getRef(id))
  ipcMain.handle('ref:createText', async (_event, input: refRepo.RefInput) => {
    const ref = refRepo.createRefFromText(input)
    // 导入完成就顺手把摘要跑掉：不 await，失败也不影响导入本身（没配模型/试用到期时安静跳过）
    void summarizeReference(ref.id).catch(() => undefined)
    return ref
  })
  ipcMain.handle('ref:createFile', async (_event, filePath: string) => {
    const ref = refRepo.createRefFromFile(dataDir, filePath)
    void summarizeReference(ref.id).catch(() => undefined)
    return ref
  })
  ipcMain.handle('ref:pickFile', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择参考文献',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '文档', extensions: ['txt', 'md', 'markdown', 'docx', 'pdf', 'html', 'htm'] },
        { name: '全部文件', extensions: ['*'] },
      ],
    })
    if (result.canceled || !result.filePaths.length) return []
    const created: refRepo.RefView[] = []
    const failed: string[] = []
    for (const filePath of result.filePaths) {
      try {
        const one = refRepo.createRefFromFile(dataDir, filePath)
        created.push(one)
        void summarizeReference(one.id).catch(() => undefined)
      } catch (error) {
        failed.push(filePath.split(/[\\/]/).pop() + '：' + (error as Error).message)
      }
    }
    if (failed.length) throw new Error('部分文件导入失败 —— ' + failed.join('；'))
    return created
  })
  ipcMain.handle('ref:createUrl', async (_event, url: string) => {
    const ref = await refRepo.createRefFromUrl(url)
    void summarizeReference(ref.id).catch(() => undefined)
    return ref
  })
  ipcMain.handle('ref:update', (_event, input: { id: number; title?: string; author?: string | null; tags?: string[] }) =>
    refRepo.updateRef(input)
  )
  ipcMain.handle('ref:delete', (_event, id: number) => {
    refRepo.deleteRef(id)
    return true
  })
  ipcMain.handle('ref:summary', (_event, id: number) => summarizeReference(id))
  ipcMain.handle('ref:excerpts', (_event, refId: number) => refRepo.listExcerpts(refId))
  ipcMain.handle('ref:excerpt:save', (_event, input: { id?: number; referenceId: number; label?: string | null; content: string; note?: string | null }) =>
    refRepo.saveExcerpt(input)
  )
  ipcMain.handle('ref:excerpt:delete', (_event, id: number) => {
    refRepo.deleteExcerpt(id)
    return true
  })
  ipcMain.handle('ref:search', (_event, projectId: number, query: string, limit?: number) =>
    refRepo.searchRefs(projectId, query, limit ?? 8)
  )
  ipcMain.handle('ref:links', (_event, projectId: number) => refRepo.listProjectRefs(projectId))
  ipcMain.handle('ref:link', (_event, input: refRepo.ProjectRefInput) => refRepo.linkRef(input))
  ipcMain.handle('ref:unlink', (_event, id: number) => {
    refRepo.unlinkRef(id)
    return true
  })


  // ---------- M9 导出 / 统计 / 完结 ----------
  ipcMain.handle(
    'export:run',
    (_event, options: Omit<ExportOptions, 'outDir'> & { outDir?: string }) => {
      const outDir = options.outDir || join(dataDir, 'exports')
      return exportBook({ ...options, outDir })
    }
  )
  ipcMain.handle('export:reveal', (_event, filePath: string) => {
    shell.showItemInFolder(filePath)
    return true
  })
  ipcMain.handle('export:defaultDir', () => join(dataDir, 'exports'))

  ipcMain.handle('stats:daily', (_event, days?: number) => chapterRepo.dailySeries(days ?? 30))
  ipcMain.handle('finish:overview', (_event, projectId: number) => finishRepo.bookOverview(projectId))
  ipcMain.handle('finish:ledger', (_event, projectId: number) => finishRepo.foreshadowLedger(projectId))
  ipcMain.handle('signing:check', (_event, projectId: number) => signingCheck.signingCheck(projectId))
  ipcMain.handle('finish:check', async (event, requestId: string, projectId: number) => {
    const controller = new AbortController()
    activeRequests.set(requestId, controller)
    const onDelta = (delta: string): void => {
      if (!event.sender.isDestroyed()) event.sender.send('llm:delta', { requestId, delta })
    }
    try {
      return await runFinishCheck(projectId, onDelta)
    } finally {
      activeRequests.delete(requestId)
    }
  })


  // ---------- 整页批量生成（设定 / 角色 / 成长体系）----------
  const streaming = <T,>(
    channel: string,
    run: (projectId: number, onDelta: (d: string) => void) => Promise<T>
  ): void => {
    ipcMain.handle(channel, async (event, requestId: string, projectId: number) => {
      const controller = new AbortController()
      activeRequests.set(requestId, controller)
      const onDelta = (delta: string): void => {
        if (!event.sender.isDestroyed()) event.sender.send('llm:delta', { requestId, delta })
      }
      try {
        return await run(projectId, onDelta)
      } finally {
        activeRequests.delete(requestId)
      }
    })
  }

  ipcMain.handle(
    'brief:suggest',
    async (event, requestId: string, input: { platformCode: string; workType: string; idea: string; advice: string }) => {
      const controller = new AbortController()
      activeRequests.set(requestId, controller)
      const onDelta = (delta: string): void => {
        if (!event.sender.isDestroyed()) event.sender.send('llm:delta', { requestId, delta })
      }
      try {
        return await suggestBrief(input, onDelta)
      } finally {
        activeRequests.delete(requestId)
      }
    }
  )

  streaming('setting:generate', (projectId, onDelta) => generateSetting(projectId, onDelta))
  streaming('characters:generate', (projectId, onDelta) => generateCharacters(projectId, onDelta))
  streaming('growth:generate', (projectId, onDelta) => generateGrowth(projectId, onDelta))


  // ---------- 季 / 伏笔账本 / 复盘 / 写作流水线 ----------
  /** 统一的流式处理器：最后一个参数固定是 onDelta。 */
  const streamHandle = <T,>(channel: string, run: (...args: never[]) => Promise<T>): void => {
    ipcMain.handle(channel, async (event, requestId: string, ...rest: unknown[]) => {
      const controller = new AbortController()
      activeRequests.set(requestId, controller)
      const onDelta = (delta: string): void => {
        if (!event.sender.isDestroyed()) event.sender.send('llm:delta', { requestId, delta })
      }
      try {
        return await run(...([...rest, onDelta] as never[]))
      } finally {
        activeRequests.delete(requestId)
      }
    })
  }

  ipcMain.handle('season:list', (_event, projectId: number, volumeId?: number | null) =>
    seasonRepo.listSeasons(projectId, volumeId ?? null)
  )
  ipcMain.handle('season:save', (_event, input: seasonRepo.SeasonInput) => seasonRepo.saveSeason(input))
  ipcMain.handle('season:delete', (_event, id: number) => {
    seasonRepo.deleteSeason(id)
    return true
  })
  ipcMain.handle('season:assign', (_event, projectId: number, volumeId: number) =>
    seasonRepo.assignChaptersToSeasons(projectId, volumeId)
  )
  streamHandle('season:generate', (projectId: number, volumeId: number, count: number, onDelta: (d: string) => void) =>
    generateSeasons(projectId, volumeId, count, onDelta)
  )

  ipcMain.handle('hooks:list', (_event, projectId: number, status?: string) => hooksRepo.listHooks(projectId, status))
  ipcMain.handle('hooks:save', (_event, input: hooksRepo.HookInput) => hooksRepo.saveHook(input))
  ipcMain.handle('hooks:delete', (_event, id: number) => {
    hooksRepo.deleteHook(id)
    return true
  })
  ipcMain.handle('hooks:resolve', (_event, id: number, chapterId: number | null, index: number | null) => {
    hooksRepo.resolveHook(id, chapterId, index)
    return true
  })
  ipcMain.handle('hooks:brief', (_event, projectId: number, index?: number) => hooksRepo.hooksBrief(projectId, index))

  streamHandle('recap:run', (projectId: number, chapterId: number, onDelta: (d: string) => void) =>
    recapChapter(projectId, chapterId, onDelta)
  )
  ipcMain.handle('recap:latest', (_event, chapterId: number) => recapRepo.latestRecap(chapterId))
  ipcMain.handle('recap:list', (_event, projectId: number) => recapRepo.listRecaps(projectId))
  ipcMain.handle('recap:issues', (_event, chapterId: number) =>
    recapRepo.recapIssuesText(recapRepo.latestRecap(chapterId))
  )

  streamHandle('chapter:polish', (chapterId: number, onDelta: (d: string) => void) => polishChapter(chapterId, onDelta))
  streamHandle('chapter:fixByReview', (chapterId: number, extra: string, onDelta: (d: string) => void) =>
    fixChapterByReview(chapterId, extra, onDelta)
  )
  streamHandle('optimize:targeted', (input: { projectId: number; targetLabel: string; current: string; instruction: string; deepThink: boolean }, onDelta: (d: string) => void) =>
    optimizeTargeted(input, onDelta)
  )
  streamHandle('chapter:humanize', (input: { projectId: number; chapterId: number; text: string }, onDelta: (d: string) => void) =>
    humanizeChapter(input, onDelta)
  )
  ipcMain.handle('chapter:estimateWords', (_event, projectId: number, chapterId: number) =>
    estimateChapterWords(projectId, chapterId)
  )
  ipcMain.handle('chapter:usage', (_event, projectId: number, chapterId: number) =>
    genlog.chapterUsage(projectId, chapterId)
  )
  ipcMain.handle('chapter:continuity', (_event, projectId: number, chapterId: number) =>
    checkContinuity(projectId, chapterId)
  )


  // ---------- 约束清单 / 角色状态 / 流程门控 ----------
  ipcMain.handle('constraint:get', (_event, chapterId: number) => constraintRepo.getConstraint(chapterId))
  ipcMain.handle('constraint:save', (_event, projectId: number, chapterId: number, payload: constraintRepo.ChapterConstraint, confirmed: boolean) =>
    constraintRepo.saveConstraint(projectId, chapterId, payload, confirmed)
  )
  ipcMain.handle('constraint:confirm', (_event, chapterId: number) => constraintRepo.confirmConstraint(chapterId))
  ipcMain.handle('constraint:delete', (_event, chapterId: number) => {
    constraintRepo.deleteConstraint(chapterId)
    return true
  })
  streamHandle('constraint:generate', (projectId: number, chapterId: number, onDelta: (d: string) => void) =>
    generateConstraints(projectId, chapterId, onDelta)
  )

  ipcMain.handle('charState:listAt', (_event, projectId: number, chapterId: number) =>
    charStateRepo.listStatesAtChapter(projectId, chapterId)
  )
  ipcMain.handle('charState:listBefore', (_event, projectId: number, index: number) =>
    charStateRepo.listStatesBefore(projectId, index)
  )
  ipcMain.handle('charState:listLatest', (_event, projectId: number) => charStateRepo.listLatestStates(projectId))
  ipcMain.handle('charState:save', (_event, input: charStateRepo.CharacterStateInput) => charStateRepo.saveState(input))
  ipcMain.handle('charState:delete', (_event, id: number) => {
    charStateRepo.deleteState(id)
    return true
  })

  ipcMain.handle('chapter:gates', (_event, projectId: number, chapterId: number) => chapterGates(projectId, chapterId))


  // ---------- AI 味检测（朱雀）----------
  ipcMain.handle('aidetect:config', () => aidetect.getConfig())
  ipcMain.handle('aidetect:save', (_event, input: { endpoint?: string; apiKey?: string; threshold?: number }) =>
    aidetect.saveConfig(input)
  )
  ipcMain.handle('aidetect:test', () => aidetect.testConnection())
  ipcMain.handle('aidetect:logs', (_event, chapterId: number) => aidetect.listDetectLogs(chapterId))
  ipcMain.handle(
    'aidetect:run',
    async (_event, projectId: number, chapterId: number | null, stage: string, text: string) => {
      const result = await aidetect.detectAi(text)
      aidetect.logDetect(projectId, chapterId, stage, result)
      return result
    }
  )


  // ---------- 生成记录 ----------
  ipcMain.handle('genlog:list', (_event, filter: genlog.GenLogFilter) => genlog.listGenLogs(filter))
  ipcMain.handle('genlog:get', (_event, id: number) => genlog.getGenLog(id))
  ipcMain.handle('genlog:roles', () => genlog.genLogRoles())
  ipcMain.handle('genlog:clear', (_event, keepDays: number) => genlog.clearGenLogs(keepDays))


  // ---------- 设定整理 ----------
  streamHandle('setting:consolidatePlan', (projectId: number, onDelta: (d: string) => void) => planConsolidate(projectId, onDelta))
  ipcMain.handle('setting:consolidateApply', (_event, projectId: number, plan: Parameters<typeof applyConsolidate>[1]) =>
    applyConsolidate(projectId, plan)
  )


  // ---------- 标签换词 ----------
  ipcMain.handle('tags:mapRun', (_event, projectId: number, tags: string[], kind: 'read' | 'content') =>
    mapTagsToPlatform(projectId, tags, kind)
  )

  // ---------- 授权 ----------
  ipcMain.handle('license:state', () => getLicenseState())
  ipcMain.handle('license:activate', (_event, code: string) => activateLicense(code))
  ipcMain.handle('license:deactivate', () => deactivateLicense())


  // ---------- 大纲分批（卷 → 章）----------
  streamHandle('outline:generateChapters', (input: { projectId: number; volumeId: number }, onDelta: (d: string) => void) =>
    generateChapterOutline(input, onDelta)
  )
  ipcMain.handle(
    'outline:appendChapters',
    (_event, projectId: number, volumeId: number, chapters: { title: string; oneLine?: string }[], replaceExisting: boolean) => {
      outline.appendChaptersToVolume(projectId, volumeId, chapters, replaceExisting)
      return outline.listOutline(projectId)
    }
  )


  // ---------- 文风目标卡 ----------
  ipcMain.handle('style:get', (_event, projectId: number) => styleTargetRepo.getStyleTarget(projectId))
  ipcMain.handle('style:distillChapters', (_event, projectId: number, onlyFinal: boolean) =>
    styleTargetRepo.distillFromChapters(projectId, onlyFinal)
  )
  ipcMain.handle('style:distillSample', (_event, projectId: number, text: string) =>
    styleTargetRepo.distillFromSample(projectId, text)
  )
  ipcMain.handle('style:clear', (_event, projectId: number) => {
    styleTargetRepo.clearStyleTarget(projectId)
    return true
  })

  // ---------- 口吻卡（作者自己的语感）----------
  ipcMain.handle('voice:get', (_event, projectId: number) => voiceRepo.getVoice(projectId))
  ipcMain.handle('voice:distillChapters', (_event, projectId: number, onlyFinal: boolean) =>
    voiceRepo.distillVoiceFromChapters(projectId, onlyFinal)
  )
  ipcMain.handle('voice:distillSample', (_event, projectId: number, text: string, label?: string) =>
    voiceRepo.distillVoiceFromSample(projectId, text, label || '粘贴样文')
  )
  ipcMain.handle('voice:clear', (_event, projectId: number) => {
    voiceRepo.clearVoice(projectId)
    return true
  })

  // ---------- 本章指定手法 ----------
  ipcMain.handle('chapterMaterials:get', (_event, chapterId: number) => materialRepo.listChapterMaterials(chapterId))
  ipcMain.handle('chapterMaterials:set', (_event, chapterId: number, codes: string[]) =>
    materialRepo.setChapterMaterials(chapterId, codes)
  )

  // ---------- 编辑批注 ----------
  ipcMain.handle('notes:list', (_event, chapterId: number, includeDone?: boolean) =>
    notesRepo.listNotes(chapterId, includeDone !== false)
  )
  ipcMain.handle('notes:add', (_event, input: notesRepo.NoteInput) => notesRepo.addNote(input))
  ipcMain.handle('notes:update', (_event, id: number, patch: { note?: string; status?: 'open' | 'done' }) =>
    notesRepo.updateNote(id, patch)
  )
  ipcMain.handle('notes:delete', (_event, id: number) => notesRepo.deleteNote(id))
  ipcMain.handle('notes:clearDone', (_event, chapterId: number) => notesRepo.clearDoneNotes(chapterId))

  // ---------- 硬规则审计（纯代码，不花 token）----------
  ipcMain.handle('hard:items', (_event, projectId: number) => hardRepo.listItems(projectId))
  ipcMain.handle('hard:item:save', (_event, input: Parameters<typeof hardRepo.saveItem>[0]) =>
    hardRepo.saveItem(input)
  )
  ipcMain.handle('hard:item:delete', (_event, id: number) => {
    hardRepo.deleteItem(id)
    return true
  })
  ipcMain.handle('hard:bounds', (_event, projectId: number) => hardRepo.listBounds(projectId))
  ipcMain.handle('hard:bound:save', (_event, input: Parameters<typeof hardRepo.saveBound>[0]) =>
    hardRepo.saveBound(input)
  )
  ipcMain.handle('hard:bound:delete', (_event, id: number) => {
    hardRepo.deleteBound(id)
    return true
  })
  ipcMain.handle('hard:life', (_event, characterId: number, state: string) => {
    hardRepo.setLifeState(characterId, state)
    return true
  })
  ipcMain.handle('hard:audit', (_event, chapterId: number) => hardRepo.auditChapter(chapterId))

  // ---------- 取名器 ----------
  ipcMain.handle('names:inventory', (_event, projectId: number) => namesRepo.namesInventory(projectId))
  ipcMain.handle('names:kinds', () => namesRepo.NAME_KINDS)
  ipcMain.handle(
    'names:generate',
    (_event, projectId: number, kind: string, count: number, extra: string) =>
      namesRepo.generateNames(projectId, kind, count, extra ?? '', () => undefined)
  )
  ipcMain.handle(
    'names:adopt',
    (_event, projectId: number, kind: string, name: string, note: string) =>
      namesRepo.adoptName(projectId, kind, name, note ?? '')
  )

}

app.whenReady().then(() => {
  logStartup(
    '— 启动 ' +
      app.getVersion() +
      ' | ' +
      process.platform +
      ' | 用户=' +
      (process.env['USERNAME'] ?? '?') +
      ' | APPDATA=' +
      (process.env['APPDATA'] ?? '?') +
      ' | exe=' +
      process.execPath
  )
  const attempts: string[] = []
  let started = false
  for (const candidate of dataDirCandidates()) {
    try {
      dataDir = ensureDirFor(candidate.dir)
      const { applied } = initDatabase(dataDir)
      logStartup(
        '数据目录确定：' +
          candidate.label +
          ' → ' +
          dataDir +
          '（迁移 ' +
          applied +
          ' 条，日志模式 ' +
          getJournalMode() +
          '）'
      )
      try {
        writeBootstrap({ dataDir: candidate.dir })
      } catch (error) {
        logStartup('记住数据目录失败（不影响本次使用）: ' + (error as Error).message)
      }
      try {
        const seeded = seedDefaults()
        console.log(
          '[db] ' +
            getDbPath() +
            '（迁移 ' +
            applied +
            ' 条，提示词新增 ' +
            seeded.inserted +
            '、刷新 ' +
            seeded.refreshed +
            '）'
        )
      } catch (error) {
        // 提示词播种失败不该挡住整个应用：库能读就还能写。
        // 常见于数据库被别的进程占着、或所在目录临时不可写 —— 下次启动会再试一遍。
        logStartup('提示词播种失败（继续启动）: ' + (error as Error).message)
        console.error('[db] 提示词播种失败（继续启动，模板保持原样）:', (error as Error).message)
      }
      started = true
      break
    } catch (error) {
      const reason = (error as Error).message
      attempts.push('· ' + candidate.label + '（' + candidate.dir + '）：' + reason)
      logStartup('数据目录不可用：' + candidate.label + ' → ' + candidate.dir + '：' + reason)
    }
  }

  if (!started) {
    const detail =
      '试过这些位置都失败了：\n' +
      attempts.join('\n') +
      '\n\n请这样做（一般第一步就够）：\n' +
      '1. 把压缩包解压到 D:\\ 下的普通文件夹（别在压缩包里直接双击 exe），再运行「启动-馨月的小说工坊.cmd」；\n' +
      '2. 杀毒软件里把本程序加入信任 / 白名单（有些会拦程序在 AppData 里建数据库）；\n' +
      '3. 还不行，把下面这个文件发给作者（就在程序旁边）：\n' +
      startupLogPath()
    logStartup('全部候选目录失败，退出。')
    dialog.showErrorBox('数据库初始化失败', detail)
    app.quit()
    return
  }

  registerIpc()
  setupAutoBackup()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  if (autoBackupTimer) {
    clearInterval(autoBackupTimer)
    autoBackupTimer = null
  }
  try {
    createBackup('auto', '退出时备份')
  } catch (error) {
    console.error('[backup] 退出备份失败:', (error as Error).message)
  }
  closeDb()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})