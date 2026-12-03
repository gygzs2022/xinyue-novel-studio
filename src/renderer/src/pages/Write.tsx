import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  ChapterDetail,
  ChapterGates,
  ChapterUsage,
  ChapterVersionView,
  ChapterNote,
  CharacterStateView,
  ContinuityResult,
  DetectResult,
  PlanView,
  RecapView,
  WordEstimate,
} from '../../../preload'
import { Badge, Button, Card, EmptyHint, Textarea } from '../components/ui'
import ReviewPanel from '../components/ReviewPanel'
import { AiRewriteDialog } from '../components/AiRewriteDialog'
import { ToolbarMenu } from '../components/ToolbarMenu'
import { StylePanel } from '../components/StylePanel'
import { AuditDialog } from '../components/AuditDialog'
import { MaterialDialog } from '../components/MaterialDialog'
import CompareDialog from '../components/CompareDialog'
import { HardAuditDialog } from '../components/HardAuditDialog'
import { REVIEW_ROLE_KEYS } from '../../../shared/roles'
import { auditDraft } from '../../../shared/draftAudit'
import type { PlatformTaste } from '../../../shared/platformTaste'
import { bindingAdvice, recommendModelFor } from '../../../shared/modelCatalog'
import { useProject } from './ProjectLayout'

const SOURCE_LABEL: Record<string, string> = {
  manual: '手动存档',
  ai_draft: 'AI 生成',
  ai_continue: 'AI 续写',
  ai_rewrite: 'AI 改写',
  restore: '回滚',
  review_adopt: '采纳评审意见',
}

function countWords(text: string): number {
  return text.replace(/\s/g, '').length
}

/** 成本条上的 token 显示：过千用 k，别让作者数零 */
function fmtTokens(n: number): string {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M'
  if (n >= 1000) return (n / 1000).toFixed(1) + 'k'
  return String(n)
}

export default function WritePage() {
  const { project, reload } = useProject()
  const projectId = project?.id ?? 0
  const platformCode = project?.platformCode ?? null

  // 平台口味包：写完之后体检要拿它比对，所以进页面就取一次。
  useEffect(() => {
    let alive = true
    void (async () => {
      if (!platformCode) {
        if (alive) setTaste(null)
        return
      }
      const t = await window.xinyue?.tasteGet(platformCode)
      if (alive) setTaste(t ?? null)
    })()
    return () => {
      alive = false
    }
  }, [platformCode])

  const [chapters, setChapters] = useState<ChapterDetail[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const [detail, setDetail] = useState<ChapterDetail | null>(null)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [versions, setVersions] = useState<ChapterVersionView[]>([])
  const [plan, setPlan] = useState<PlanView | null>(null)
  const [summary, setSummary] = useState('')
  const [tab, setTab] = useState<'versions' | 'summary' | 'plan' | 'recap' | 'states' | 'style' | 'notes'>('versions')
  const [gates, setGates] = useState<ChapterGates | null>(null)
  /** 上一章提醒条是本地的「先接着写」忽略开关，切章会重置 */
  const [prevWarnDismissed, setPrevWarnDismissed] = useState(false)
  /** 本章到目前为止的调用与 token —— 最贵的页面必须看得见钱 */
  const [usage, setUsage] = useState<ChapterUsage | null>(null)
  /** 章间接力校验结果：只比对上一章结尾与本章开头 */
  const [continuity, setContinuity] = useState<ContinuityResult | null>(null)
  const [continuityBusy, setContinuityBusy] = useState(false)
  const [states, setStates] = useState<CharacterStateView[]>([])
  const [detect, setDetect] = useState<DetectResult | null>(null)
  const [detectBusy, setDetectBusy] = useState('')
  const [recap, setRecap] = useState<RecapView | null>(null)
  const [pipelineBusy, setPipelineBusy] = useState('')
  const [fullPreview, setFullPreview] = useState<{ label: string; source: string; text: string } | null>(null)
  const [estimate, setEstimate] = useState<WordEstimate | null>(null)
  const [rewriteTarget, setRewriteTarget] = useState<{ title: string; current: string } | null>(null)
  const [humanizeTarget, setHumanizeTarget] = useState<{ title: string; current: string } | null>(null)
  const [iterating, setIterating] = useState(false)
  const [iterLog, setIterLog] = useState<string[]>([])
  const iterStopRef = useRef(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [auditOpen, setAuditOpen] = useState(false)
  const [taste, setTaste] = useState<PlatformTaste | null>(null)
  const [materialOpen, setMaterialOpen] = useState(false)
  const [materialCodes, setMaterialCodes] = useState<string[]>([])
  /** 编辑批注：作者圈一句话写的意见。列表只在右栏「批注」页签里用，开放条数决定按钮徽标 */
  const [notes, setNotes] = useState<ChapterNote[]>([])
  const [noteDraft, setNoteDraft] = useState('')
  const [noteQuote, setNoteQuote] = useState('')
  const [noteSel, setNoteSel] = useState<{ start: number; end: number } | null>(null)
  const [noteBusy, setNoteBusy] = useState(false)
  const [compareOpen, setCompareOpen] = useState(false)
  const [hardOpen, setHardOpen] = useState(false)
  /** 写章这一环现在用的是哪个模型、合不合适 —— 不合适就在页面顶部给一句人话 + 一键换 */
  const [modelNote, setModelNote] = useState<{
    using: string
    short: string
    reason: string
    better: { id: number; displayName: string } | null
  } | null>(null)

  const [busy, setBusy] = useState(false)
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [instruction, setInstruction] = useState('')
  const [rewriteResult, setRewriteResult] = useState('')

  const contentRef = useRef('')
  const saveTimerRef = useRef<number | null>(null)
  const reqRef = useRef('')
  const modeRef = useRef<'full' | 'continue' | 'rewrite'>('full')
  const rewriteRangeRef = useRef<{ start: number; end: number } | null>(null)
  const editorRef = useRef<HTMLTextAreaElement | null>(null)

  const flash = (t: string): void => {
    setMsg(t)
    window.setTimeout(() => setMsg(''), 2000)
  }

  /**
   * 写章这一环现在到底用的是哪个模型。
   *
   * 为什么要在页面上说：模型分工表留空时，所有环节都落到「第一个可用模型」——
   * 那往往是最便宜最快的小模型。作者会以为「软件写得不行」，
   * 其实是拿写作最重的一环去跑了最不该跑它的模型。
   */
  useEffect(() => {
    let alive = true
    void (async () => {
      const models = (await window.xinyue?.modelsList()) ?? []
      const binds = (await window.xinyue?.bindingsList()) ?? []
      if (!alive) return
      const usable = models.filter((m) => m.enabled)
      if (!usable.length) return
      const b = binds.find((x) => x.role === 'draft')
      const using = (b && b.modelRef ? usable.find((m) => m.id === b.modelRef) : undefined) ?? usable[0]
      const advice = bindingAdvice('draft', using.modelId)
      const smallName = /(flash|mini|lite|turbo|nano|small|air|8b|7b)/i.test(using.modelId)
      const weak = advice.level === 'warn' || advice.level === 'bad' || (smallName && advice.level !== 'good')
      const better = recommendModelFor('draft', usable)
      if (!weak || !better || better.id === using.id) {
        setModelNote(null)
        return
      }
      setModelNote({
        using: using.displayName || using.modelId,
        short: advice.level === 'unknown' ? '轻量模型，写正文容易发空' : advice.short,
        reason:
          advice.level === 'unknown'
            ? '这是轻量版模型：快、便宜，但细节和对话容易写成套话。写正文是全书最贵的一环，建议换成更强的对话模型；把它留给摘要、标签这类辅助环节。'
            : advice.reason,
        better: { id: better.id, displayName: better.displayName || better.modelId },
      })
    })()
    return () => {
      alive = false
    }
  }, [projectId])

  const switchDraftModel = async (): Promise<void> => {
    if (!modelNote?.better) return
    const binds = (await window.xinyue?.bindingsList()) ?? []
    const b = binds.find((x) => x.role === 'draft')
    await window.xinyue?.bindingsSave({
      role: 'draft',
      modelRef: modelNote.better.id,
      temperature: b?.temperature ?? null,
      maxTokens: b?.maxTokens ?? null,
    })
    flash('写章已换成「' + modelNote.better.displayName + '」，下一章就用它写')
    setModelNote(null)
  }

  /** 体检单里点一条样本 -> 把正文滚动到那一处并选中。 */
  const jumpToIssue = (index: number, length: number): void => {
    setAuditOpen(false)
    const el = editorRef.current
    if (!el) return
    const total = el.value.length
    const at = Math.max(0, Math.min(index, Math.max(total - 1, 0)))
    const end = Math.min(at + Math.max(length, 1), total)
    el.focus()
    el.setSelectionRange(at, end)
    const ratio = total > 0 ? at / total : 0
    el.scrollTop = Math.max(0, el.scrollHeight * ratio - el.clientHeight / 2)
  }

  const loadChapters = useCallback(async () => {
    if (!projectId) return
    const ol = await window.xinyue?.outlineList(projectId)
    if (!ol) return
    const flat = ol.volumes.flatMap((v) => v.chapters).concat(ol.loose)
    const details: ChapterDetail[] = []
    for (const c of flat) {
      const d = await window.xinyue?.chapterGet(c.id)
      if (d) details.push(d)
    }
    setChapters(details)
    setActiveId((cur) => (cur != null && details.some((d) => d.id === cur) ? cur : (details[0]?.id ?? null)))
  }, [projectId])

  useEffect(() => {
    void loadChapters()
  }, [loadChapters])

  const loadChapter = useCallback(
    async (chapterId: number) => {
      const d = await window.xinyue?.chapterGet(chapterId)
      setDetail(d ?? null)
      setTitle(d?.title ?? '')
      setContent(d?.content ?? '')
      contentRef.current = d?.content ?? ''
      setSummary(d?.summary ?? '')
      setVersions((await window.xinyue?.chapterVersions(chapterId)) ?? [])
      setPlan((await window.xinyue?.planGet(chapterId)) ?? null)
      setNotes((await window.xinyue?.notesList(chapterId)) ?? [])
      setRewriteResult('')
    },
    []
  )

  useEffect(() => {
    if (activeId != null) {
      setPrevWarnDismissed(false)
      setContinuity(null)
      void loadChapter(activeId)
    }
  }, [activeId, loadChapter])

  useEffect(() => {
    if (activeId == null || !projectId) {
      setUsage(null)
      return
    }
    let alive = true
    void window.xinyue?.chapterUsage(projectId, activeId).then((u) => {
      if (alive) setUsage(u ?? null)
    })
    return () => {
      alive = false
    }
  }, [activeId, projectId, busy, iterating])

  useEffect(() => {
    contentRef.current = content
  }, [content])

  // 本章勾了哪几招。只用来在按钮上标条数；真正注入在主进程读库。
  useEffect(() => {
    if (activeId == null) {
      setMaterialCodes([])
      return
    }
    void (async () => {
      try {
        setMaterialCodes((await window.xinyue?.chapterMaterialsGet(activeId)) ?? [])
      } catch {
        setMaterialCodes([])
      }
    })()
  }, [activeId])

  useEffect(() => {
    const off = window.xinyue?.onDelta(({ requestId, delta }) => {
      if (requestId !== reqRef.current) return
      if (modeRef.current === 'rewrite') {
        setRewriteResult((prev) => prev + delta)
        return
      }
      setContent((prev) => prev + delta)
    })
    return () => off?.()
  }, [])

  /** 自动保存：停笔 1.2 秒后落库，不留版本。 */
  const scheduleSave = (next: string): void => {
    if (activeId == null) return
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(() => {
      void window.xinyue?.chapterDraftSave(activeId, next)
      void loadChapters()
    }, 1200)
  }

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
    }
  }, [])

  const onContentChange = (next: string): void => {
    setContent(next)
    contentRef.current = next
    scheduleSave(next)
  }

  const commit = async (source: string, label: string): Promise<void> => {
    if (activeId == null) return
    await window.xinyue?.chapterCommit(activeId, contentRef.current, source, label)
    setVersions((await window.xinyue?.chapterVersions(activeId)) ?? [])
    await loadChapters()
    flash('已存档')
  }

  const run = async (mode: 'full' | 'continue'): Promise<void> => {
    if (activeId == null) return
    const requestId = 'd-' + Date.now()
    reqRef.current = requestId
    modeRef.current = mode
    setError('')
    setBusy(true)
    setStreaming(true)
    if (mode === 'full') {
      setContent('')
      contentRef.current = ''
    }
    try {
      const result = await window.xinyue?.draftGenerate(requestId, {
        projectId,
        chapterId: activeId,
        mode,
        selection: plan?.context ?? null,
        existingText: contentRef.current,
      })
      const text = result?.text ?? ''
      if (result?.truncated) {
        // 被输出上限截断：文本已经流式落在编辑器里，这里只提示原因，不吞掉内容
        setError(
          '⚠ 这一章被模型的输出上限截断了，结尾可能不完整。' +
            '可以：① 去后台「模型分工」把「写章」的最大输出调大；② 点「接着写」让它往下补。'
        )
      }
      if (text) {
        const finalText = mode === 'full' ? text : contentRef.current
        contentRef.current = finalText
        setContent(finalText)
        await window.xinyue?.chapterCommit(
          activeId,
          finalText,
          mode === 'full' ? 'ai_draft' : 'ai_continue',
          mode === 'full' ? 'AI 生成本章' : 'AI 续写'
        )
        setVersions((await window.xinyue?.chapterVersions(activeId)) ?? [])
        await loadChapters()
        await reload()
        flash('已生成并存档')
        // 写完立刻本地体检：一分钱不花，但能把「一眼 AI 味」拦在定稿之前。
        // 阈值定在 2 处硬伤 —— 只有 1 处的话提示一下就行，打断作者会更烦。
        const check = auditDraft(finalText, taste)
        const hard = check.findings.filter((f) => f.level === 'bad').length
        // 硬规则审计也顺手跑一遍：它只跟账本比对（死没死 / 用没用掉 / 知不知道），
        // 0 token、毫秒级。账本是空的就不会报，所以不看阈值，有就推给作者。
        const hardReport = await window.xinyue?.hardAudit(activeId)
        const hardCount = hardReport?.issues.length ?? 0
        if (hardCount > 0) {
          setHardOpen(true)
          setError(
            '这一章写完了，但硬规则审计有 ' +
              hardCount +
              ' 处对不上账的地方（死亡角色出场 / 已用尽的资源又出现 / 越过了信息边界）。单子已经打开，改完再定稿。'
          )
        } else if (hard >= 2) {
          setAuditOpen(true)
          setError(
            '这一章写完了，但本地体检有 ' +
              hard +
              ' 处硬伤（干净度 ' +
              check.score +
              '）。体检单已经打开，照着改完再定稿 —— 现在用的是哪个模型，页面顶上也有提示。'
          )
        }
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
      setStreaming(false)
    }
  }

  const doRewrite = async (): Promise<void> => {
    if (activeId == null) return
    const el = editorRef.current
    if (!el) return
    const start = el.selectionStart
    const end = el.selectionEnd
    if (start === end) {
      setError('先在正文里选中要改写的段落')
      return
    }
    if (!instruction.trim()) {
      setError('请先填写改写要求')
      return
    }
    rewriteRangeRef.current = { start, end }
    const requestId = 'r-' + Date.now()
    reqRef.current = requestId
    modeRef.current = 'rewrite'
    setRewriteResult('')
    setError('')
    setBusy(true)
    setStreaming(true)
    try {
      await window.xinyue?.draftRewrite(requestId, projectId, activeId, content.slice(start, end), instruction)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
      setStreaming(false)
    }
  }

  // ---------------- 写作流水线：复盘 / 去 AI 味 / 按意见重修 / 预估字数 ----------------

  const loadRecap = useCallback(async () => {
    if (activeId == null) {
      setRecap(null)
      return
    }
    setRecap((await window.xinyue?.recapLatest(activeId)) ?? null)
  }, [activeId])

  useEffect(() => {
    setEstimate(null)
    setFullPreview(null)
    void loadRecap()
  }, [activeId, loadRecap])

  useEffect(() => {
    void (async () => {
      if (activeId == null) {
        setGates(null)
        return
      }
      setGates((await window.xinyue?.chapterGates(projectId, activeId)) ?? null)
    })()
  }, [activeId, projectId, detail?.status, content.length > 200])

  const loadStates = useCallback(async () => {
    if (activeId == null) return
    // 展示用最新状态；注入正文用的仍然是「写这一章之前」的状态（在后台处理）
    setStates((await window.xinyue?.charStateListLatest(projectId)) ?? [])
  }, [activeId, chapters, projectId])

  useEffect(() => {
    void loadStates()
  }, [loadStates])

  const runPipeline = async (
    label: string,
    fn: (requestId: string) => Promise<string | { text: string } | null | undefined>,
    previewLabel: string
  ): Promise<void> => {
    if (activeId == null) return
    const requestId = 'pipe-' + Date.now()
    reqRef.current = requestId
    setPipelineBusy(label + '…')
    setError('')
    try {
      const r = await fn(requestId)
      const text = typeof r === 'string' ? r : (r?.text ?? '')
      if (text) setFullPreview({ label: previewLabel, source: label, text })
      flash(label + '完成，先看预览再决定要不要写入')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPipelineBusy('')
    }
  }


  // ---------------- 编辑批注 ----------------
  const openNoteCount = notes.filter((n) => n.status === 'open').length

  const refreshNotes = async (chapterId: number): Promise<void> => {
    setNotes((await window.xinyue?.notesList(chapterId)) ?? [])
  }

  /** 把正文里选中的那句带给批注框。没选就记一条不针对具体句子的整体意见。 */
  const captureSelection = (): void => {
    const el = editorRef.current
    if (!el) return
    const s = el.selectionStart
    const e = el.selectionEnd
    if (e > s) {
      setNoteQuote(contentRef.current.slice(s, e))
      setNoteSel({ start: s, end: e })
      flash('已带上选中的那句')
    } else {
      setNoteQuote('')
      setNoteSel(null)
      setError('先在正文里选中一句，再点「带上选中」；也可以直接写针对全章的意见')
    }
  }

  const addNote = async (): Promise<void> => {
    if (activeId == null) return
    const text = noteDraft.trim()
    if (!text) {
      setError('先写一句批注')
      return
    }
    setNoteBusy(true)
    setError('')
    try {
      const n = await window.xinyue?.notesAdd({
        chapterId: activeId,
        quote: noteQuote.trim(),
        note: text,
        startOffset: noteSel?.start ?? -1,
        endOffset: noteSel?.end ?? -1,
      })
      if (n) setNotes((prev) => [...prev.filter((x) => x.id !== n.id), n])
      setNoteDraft('')
      setNoteQuote('')
      setNoteSel(null)
      flash('批注已记下 —— 重修时会带上它')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setNoteBusy(false)
    }
  }

  const toggleNote = async (n: ChapterNote): Promise<void> => {
    try {
      const next = await window.xinyue?.notesUpdate(n.id, { status: n.status === 'open' ? 'done' : 'open' })
      if (next) setNotes((prev) => prev.map((x) => (x.id === next.id ? next : x)))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const deleteNote = async (n: ChapterNote): Promise<void> => {
    try {
      await window.xinyue?.notesDelete(n.id)
      setNotes((prev) => prev.filter((x) => x.id !== n.id))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  /** 只看不写：把批注条目当「作者补充要求」交给重修。主进程也会自动带上未解决批注，这里只是给一个明确入口。 */
  const fixByNotes = async (): Promise<void> => {
    if (activeId == null) return
    if (openNoteCount === 0) {
      setError('还没有未解决的批注，先写一条')
      return
    }
    await runPipeline('按批注重修', (id) => window.xinyue!.chapterFixByReview(id, activeId, ''), '批注重修稿')
  }

  const runRecap = async (): Promise<void> => {
    if (activeId == null) return
    const requestId = 'recap-' + Date.now()
    reqRef.current = requestId
    setPipelineBusy('正在复盘这一章…')
    setError('')
    try {
      const r = await window.xinyue?.recapRun(requestId, projectId, activeId)
      if (r) setRecap(r.recap)
      // 复盘会写角色「已知/未知」，这里必须刷新，否则面板永远停在挂载时的空状态
      await loadStates()
      setTab('recap')
      flash('复盘完成')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPipelineBusy('')
    }
  }

  const applyFullPreview = async (): Promise<void> => {
    if (!fullPreview || activeId == null) return
    await window.xinyue?.chapterCommit(activeId, fullPreview.text, 'ai_fix', fullPreview.source)
    setFullPreview(null)
    setContent(fullPreview.text)
    contentRef.current = fullPreview.text
    await loadChapter(activeId)
    await loadChapters()
    flash('已写入正文，旧版本保留在版本历史里')
  }

  /** 跑一次 AI 味检测。stage 用来区分「手动检测 / 润色前 / 润色后 / 定稿前」。 */
  const runDetect = async (
    stage: string,
    text?: string,
    opts?: { quiet?: boolean }
  ): Promise<DetectResult | null> => {
    const target = text ?? content
    if (target.replace(/\s/g, '').length < 50) {
      if (!opts?.quiet) setError('正文太短（不足 50 字），检测没有参考价值')
      return null
    }
    setDetectBusy('正在检测 AI 味…')
    if (!opts?.quiet) setError('')
    try {
      const r = await window.xinyue?.aidetectRun(projectId, activeId, stage, target)
      if (r) setDetect(r)
      return r ?? null
    } catch (e) {
      // 检测只是一个可选参考，失败不该冒红字、更不该拦住正文流程。
      const msg = (e as Error).message.split(String.fromCharCode(10))[0]
      if (opts?.quiet) flash('AI 味检测没跑成，已跳过（' + msg + '）')
      else setError((e as Error).message)
      return null
    } finally {
      setDetectBusy('')
    }
  }

  /** 章间接力校验：只跑一次短调用，比对上章结尾与本章开头。 */
  const runContinuity = async (): Promise<void> => {
    if (activeId == null || !projectId) return
    setContinuityBusy(true)
    setError('')
    try {
      const r = await window.xinyue?.chapterContinuity(projectId, activeId)
      setContinuity(r ?? null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setContinuityBusy(false)
    }
  }

  /** 去 AI 味：先测一次，润完再测一次，把前后分数一起亮出来。 */
  const polishWithCompare = async (): Promise<void> => {
    if (activeId == null) return
    const before = await runDetect('polish_before', undefined, { quiet: true })
    const requestId = 'pipe-' + Date.now()
    reqRef.current = requestId
    setPipelineBusy('正在去 AI 味…')
    setError('')
    try {
      const res = await window.xinyue?.chapterPolish(requestId, activeId)
      const text = res?.text ?? ''
      if (!text) return
      const rate = res?.changeRate ?? 1
      if (rate < 0.25) {
        flash('去 AI 味几乎没改动（改动率 ' + Math.round(rate * 100) + '%）—— 这个环节的模型太弱，去「模型分工」换强的')
      }
      const after = await runDetect('polish_after', text, { quiet: true })
      setFullPreview({
        label:
          '润色稿' +
          (before && after ? '（AI 味 ' + before.percent + '% → ' + after.percent + '%）' : ''),
        source: '去 AI 味',
        text,
      })
      if (before && after && after.percent >= before.percent) {
        flash('注意：润色后 AI 味分数没有下降（' + before.percent + '% → ' + after.percent + '%），可能这次润色没起作用')
      } else {
        flash('去 AI 味完成，看预览和分数再决定要不要写入')
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPipelineBusy('')
    }
  }

  const doEstimate = async (): Promise<void> => {
    if (activeId == null) return
    setPipelineBusy('正在预估字数…')
    try {
      setEstimate((await window.xinyue?.chapterEstimateWords(projectId, activeId)) ?? null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPipelineBusy('')
    }
  }

  const plannedWords = (plan?.scenes ?? []).reduce((s, sc) => s + (sc.wordTarget ?? 0), 0)

  const applyRewrite = async (): Promise<void> => {
    const range = rewriteRangeRef.current
    if (!range || !rewriteResult.trim() || activeId == null) return
    const next = content.slice(0, range.start) + rewriteResult + content.slice(range.end)
    onContentChange(next)
    await window.xinyue?.chapterCommit(activeId, next, 'ai_rewrite', 'AI 改写段落')
    setVersions((await window.xinyue?.chapterVersions(activeId)) ?? [])
    setRewriteResult('')
    rewriteRangeRef.current = null
    await loadChapters()
    flash('改写已应用')
  }

  const doSummarize = async (): Promise<void> => {
    if (activeId == null) return
    setBusy(true)
    setError('')
    try {
      const s = await window.xinyue?.draftSummarize(projectId, activeId)
      if (s) {
        setSummary(s)
        await window.xinyue?.chapterSummary(activeId, s)
        flash('摘要已生成')
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const doFinalize = async (): Promise<void> => {
    if (activeId == null) return
    let s = summary
    if (!s.trim()) {
      try {
        s = (await window.xinyue?.draftSummarize(projectId, activeId)) ?? ''
      } catch (e) {
        setError((e as Error).message)
        return
      }
    }
    // 定稿前顺手测一次 AI 味，超阈值给个警告（不拦，只提醒）
    try {
      const r = await runDetect('finalize', undefined, { quiet: true })
      if (r?.isAi) {
        const go = window.confirm(
          '这一章的 AI 味是 ' + r.percent + '%，超过阈值 ' + r.threshold + '%。' +
            '\n\n朱雀跟平台用的不是同一个工具，这只是一个参考。' +
            '\n建议先去「去 AI 味」润一遍。要继续定稿吗？'
        )
        if (!go) return
      }
    } catch {
      // 检测失败不影响定稿
    }
    if (!window.confirm('定稿本章？会打一个存档并标记为已定稿。')) return
    const d = await window.xinyue?.chapterFinalize(activeId, s)
    setDetail(d ?? null)
    setSummary(s)
    setVersions((await window.xinyue?.chapterVersions(activeId)) ?? [])
    await loadChapters()
    await reload()
    flash('本章已定稿，正在自动复盘…')
    // 定稿后自动复盘 —— 这是「每章写完都要自查一次」的落点。
    // 复盘失败不影响定稿结果，所以单独 try 住。
    try {
      const r = await window.xinyue?.recapRun('auto-recap-' + Date.now(), projectId, activeId)
      if (r) {
        setRecap(r.recap)
        await loadStates()
        setTab('recap')
        flash('已定稿，复盘也跑完了')
      }
    } catch (e) {
      setError('定稿成功，但自动复盘失败：' + (e as Error).message)
    }
  }

  /**
   * 迭代重修：评审 → 不达标就按意见重修 → 再评审，循环到满意为止。
   * 每一轮都是独立的模型请求（评审是四个角色各发一次），所以执行者是真的换人，
   * 不会出现「自己写的自己不舍得挑错」那种情况。
   */
  const ITER_TARGET = 80
  const ITER_MAX_ROUNDS = 3

  const pushLog = (line: string): void => setIterLog((prev) => [...prev, line])

  const iterate = async (): Promise<void> => {
    if (activeId == null) return
    iterStopRef.current = false
    setIterating(true)
    setIterLog([])
    setError('')
    const chapterId = activeId
    const stamp = Date.now()
    try {
      for (let round = 1; round <= ITER_MAX_ROUNDS; round += 1) {
        if (iterStopRef.current) {
          pushLog('已手动停止')
          break
        }
        pushLog('第 ' + round + ' 轮 · 评审团正在评审（4 个角色各自独立跑一次）…')
        const started = await window.xinyue?.reviewStart(chapterId, project?.platformCode ?? null)
        if (!started) throw new Error('无法开始评审')
        const settled = await Promise.allSettled(
          REVIEW_ROLE_KEYS.map((role, i) =>
            window.xinyue!.reviewRunRole('it-' + stamp + '-' + round + '-' + i, {
              projectId,
              chapterId,
              sessionId: started.id,
              role,
            })
          )
        )
        const failed = settled.filter((s) => s.status === 'rejected').length
        const reasons = settled
          .map((s, i) =>
            s.status === 'rejected'
              ? REVIEW_ROLE_KEYS[i] + '：' + String((s.reason as Error)?.message ?? s.reason)
              : ''
          )
          .filter(Boolean)
        const finished = await window.xinyue?.reviewFinish(started.id, failed === REVIEW_ROLE_KEYS.length ? 'error' : 'done')
        const score = Math.round(finished?.overallScore ?? 0)
        const issueCount = (finished?.results ?? []).reduce((n, r) => n + r.issues.length, 0)
        pushLog('第 ' + round + ' 轮 · 综合 ' + score + ' 分，共 ' + issueCount + ' 条意见' + (failed ? '（' + failed + ' 个角色失败）' : ''))
        for (const why of reasons) pushLog('  ✗ ' + why)

        if (!(finished?.results ?? []).length) {
          pushLog('第 ' + round + ' 轮 · 评审没有产生任何结果，已停止。可以再点一次重试。')
          break
        }
        if (score >= ITER_TARGET) {
          pushLog('已达到目标 ' + ITER_TARGET + ' 分，停止迭代 ✓')
          break
        }
        if (round === ITER_MAX_ROUNDS) {
          pushLog('已跑满 ' + ITER_MAX_ROUNDS + ' 轮，停止。可以再点一次继续磨。')
          break
        }
        if (iterStopRef.current) {
          pushLog('已手动停止')
          break
        }

        pushLog('第 ' + round + ' 轮 · 按这 ' + issueCount + ' 条意见重修…')
        const fixed = await window.xinyue?.chapterFixByReview('itf-' + stamp + '-' + round, chapterId, '')
        if (!fixed?.text) throw new Error('重修没有返回内容')
        await window.xinyue?.chapterCommit(chapterId, fixed.text, 'ai_fix', '迭代重修 第' + round + '轮')
        await loadChapter(chapterId)
        pushLog('第 ' + round + ' 轮 · 重修稿已写入（处理 ' + fixed.issueCount + ' 条），进入下一轮复评')
      }
      await loadChapters()
      setTab('versions')
    } catch (e) {
      setError((e as Error).message)
      pushLog('出错：' + (e as Error).message)
    } finally {
      setIterating(false)
    }
  }

  const restore = async (v: ChapterVersionView): Promise<void> => {
    if (!window.confirm('回滚到这一版？当前内容会先自动存档。')) return
    const d = await window.xinyue?.chapterRestore(v.id)
    if (d) {
      setDetail(d)
      setContent(d.content)
      contentRef.current = d.content
      setVersions((await window.xinyue?.chapterVersions(d.id)) ?? [])
      await loadChapters()
    }
    flash('已回滚')
  }

  const applyReplace = async (quote: string, replacement: string): Promise<void> => {
    if (activeId == null) return
    const idx = content.indexOf(quote)
    if (idx < 0) {
      setError('原文已改动，找不到这条意见定位的片段')
      return
    }
    const next = content.slice(0, idx) + replacement + content.slice(idx + quote.length)
    onContentChange(next)
    await window.xinyue?.chapterCommit(activeId, next, 'review_adopt', '采纳评审意见')
    setVersions((await window.xinyue?.chapterVersions(activeId)) ?? [])
    await loadChapters()
    setError('')
    flash('已按评审意见替换')
  }

  const words = countWords(content)

  return (
    <div className="grid h-full grid-cols-[220px_1fr_320px]">
      {/* 章节列表 */}
      <div className="flex min-h-0 flex-col border-r border-[#242933] bg-[#161920]">
        <div className="flex items-center gap-2 border-b border-[#242933] px-3 py-2.5">
          <span className="text-[12px] tracking-[0.2em] text-[#6d7686]">章节</span>
          <div className="flex-1" />
          <Badge tone="muted">{chapters.length}</Badge>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-2">
          {chapters.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setActiveId(c.id)}
              className={
                'mb-1 block w-full rounded-md border px-2.5 py-2 text-left ' +
                (activeId === c.id
                  ? 'border-[#4a5570] bg-[#242a36]'
                  : 'border-[#21262f] bg-[#161920] hover:border-[#2c3849]')
              }
            >
              <div className="flex items-center gap-2">
                <span className="truncate text-[13px] text-[#e6e8ec]">{c.title}</span>
                {c.status === 'final' ? <Badge tone="ok">定稿</Badge> : null}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#5f6878]">
                <span>{c.wordCount} 字</span>
                {c.summary ? <span className="text-[#7fca9b]">有摘要</span> : null}
              </div>
            </button>
          ))}
          {chapters.length === 0 ? <EmptyHint>还没有章节，先去「大纲」建。</EmptyHint> : null}
        </div>
      </div>

      {/* 编辑器 */}
      <div className="flex min-h-0 flex-col">
        <div className="shrink-0 border-b border-[#242933] px-4 py-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              if (activeId != null && title !== detail?.title) {
                void window.xinyue
                  ?.chapterSave?.({ id: activeId, projectId, title, volumeId: detail?.volumeId ?? null })
                  .then(() => loadChapters())
              }
            }}
            className="w-full bg-transparent text-[15px] text-[#e6e8ec] outline-none"
          />
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-2">
            <span className="text-[10px] tracking-[0.2em] text-[#4d5666]">写</span>
            <Button
              onClick={() => void run('full')}
              disabled={busy || activeId == null || gates?.draft.ok === false}
              title={gates?.draft.ok === false ? gates.draft.reason : undefined}
            >
              ✦ 生成正文
            </Button>
            <Button
              onClick={() => void run('continue')}
              disabled={busy || activeId == null || !content.trim() || gates?.draft.ok === false}
              title={gates?.draft.ok === false ? gates.draft.reason : undefined}
            >
              ✦ 接着写
            </Button>
            <ToolbarMenu
              label="✦ 改写"
              disabled={busy || activeId == null || !content.trim()}
              items={[
                {
                  label: '改写选中的段落',
                  hint: '只动你选中的那一段，别处不碰',
                  onClick: () => void doRewrite(),
                },
                {
                  label: '整章按指令改写',
                  hint: '改完先看结果，确认写入才替换；旧版本留在版本历史',
                  primary: true,
                  onClick: () => setRewriteTarget({ title: 'AI · ' + (detail?.title ?? '本章正文'), current: content }),
                },
              ]}
            />
            <input
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="改写要求，如：节奏加快、多点对话"
              className="w-52 rounded-md border border-[#2c323c] bg-[#12141a] px-2 py-1.5 text-[12px] text-[#e6e8ec] outline-none placeholder:text-[#4d5666]"
            />

            <span className="mx-1 h-4 w-px bg-[#2c323c]" />
            <span className="text-[10px] tracking-[0.2em] text-[#4d5666]">测</span>
            <Button variant={reviewOpen ? 'primary' : 'default'} onClick={() => setReviewOpen((v) => !v)} disabled={activeId == null}>
              评审团
            </Button>
            <Button
              onClick={() => void runDetect('manual')}
              disabled={busy || activeId == null || !!pipelineBusy || !!detectBusy || content.replace(/\s/g, '').length < 50}
              title="用朱雀检测这一章的 AI 味浓度，并按段落指出最像 AI 的地方"
            >
              {detectBusy ? '检测中…' : 'AI 味检测'}
            </Button>
            <Button
              onClick={() => void runContinuity()}
              disabled={busy || activeId == null || continuityBusy || !content.trim()}
              title="只查一处：上一章结尾抛出的东西，本章开头有没有接住。一次短调用，比评审团便宜得多"
            >
              {continuityBusy ? '校验中…' : '查接力'}
            </Button>
            <Button
              onClick={() => setAuditOpen(true)}
              disabled={activeId == null || content.replace(/\s/g, '').length < 200}
              title="本地体检：开头禁忌、AI 腔词句、四字格堆砌、「的」字密度、对话占比、章末钩子。不花 token，点问题能跳过去"
            >
              本地体检
            </Button>

            <Button
              onClick={() => setHardOpen(true)}
              disabled={activeId == null || content.replace(/\s/g, '').length < 200}
              title="硬规则审计：死了的人有没有出场、用掉的东西有没有再用、不该知道的事有没有说出口。纯本地比对，不花 token"
            >
              硬规则
            </Button>

            <span className="mx-1 h-4 w-px bg-[#2c323c]" />
            <Button
              onClick={() => setCompareOpen(true)}
              disabled={activeId == null}
              title="写法对照台：左边你的正文、右边文献里的参考段落，看一段写一条批注"
            >
              对照台
            </Button>
            <Button
              onClick={() => setMaterialOpen(true)}
              disabled={activeId == null}
              title="本章指定手法：从 44 条写法里勾 1-3 招，只对本章生效（不勾就按常规写）"
            >
              素材{materialCodes.length ? ' ' + materialCodes.length : ''}
            </Button>
            <Button
              onClick={() => setTab('notes')}
              disabled={activeId == null}
              title="编辑批注：圈住一句话写下你的意见，重修时逐条落实"
            >
              批注{openNoteCount ? ' ' + openNoteCount : ''}
            </Button>

            <span className="mx-1 h-4 w-px bg-[#2c323c]" />
            <span className="text-[10px] tracking-[0.2em] text-[#4d5666]">修</span>
            <Button
              variant="primary"
              onClick={() => void iterate()}
              disabled={busy || activeId == null || !!pipelineBusy || iterating || !content.trim()}
              title="评审 → 重修 → 再评审，最多 3 轮，直到 80 分；中途可以停"
            >
              {iterating ? '迭代中…' : '✦ 一键修好'}
            </Button>
            <Button
              onClick={() =>
                void runPipeline('按评审意见重修', (id) => window.xinyue!.chapterFixByReview(id, activeId!, ''), '重修稿')
              }
              disabled={busy || activeId == null || !!pipelineBusy || iterating || !content.trim()}
              title="把评审团的意见逐条处理一遍（单轮），不想跑满 3 轮时用它"
            >
              按评审重修
            </Button>
            <ToolbarMenu
              label="更多修复"
              disabled={busy || activeId == null || !!pipelineBusy || iterating || !content.trim()}
              items={[
                {
                  label: '只去 AI 味',
                  hint: '只改语言不动情节，会给出前后 AI 味分数对比',
                  onClick: () => void polishWithCompare(),
                },
                {
                  label: '两段式去 AI 味',
                  hint: '先脱壳成剧情骨架，再按骨架重写；效果最好，但花两次调用',
                  primary: true,
                  onClick: () => setHumanizeTarget({ title: detail?.title ?? '本章正文', current: content }),
                },
                {
                  label: '✦ 复盘本章',
                  hint: '自查逻辑漏洞与伏笔，顺带更新伏笔账本和角色状态',
                  onClick: () => void runRecap(),
                },
              ]}
            />

            <span className="mx-1 h-4 w-px bg-[#2c323c]" />
            <span className="text-[10px] tracking-[0.2em] text-[#4d5666]">存</span>
            <Button onClick={() => void commit('manual', '手动存档')} disabled={activeId == null}>
              存档
            </Button>
            <ToolbarMenu
              label="更多"
              disabled={activeId == null}
              items={[
                {
                  label: '✦ 生成摘要',
                  hint: '摘要会进下一章的「前情摘要」，定稿时也会自动生成',
                  onClick: () => void doSummarize(),
                },
                {
                  label: '定稿本章',
                  hint: '打存档 + 标记已定稿 + 自动复盘',
                  primary: true,
                  onClick: () => void doFinalize(),
                },
                {
                  label: '恢复版本…',
                  hint: '切到右栏的版本列表，挑一版回滚',
                  onClick: () => setTab('versions'),
                },
              ]}
            />

            <div className="flex-1" />
            {streaming ? (
              <>
                <span className="text-[11px] text-[#a99bff]">生成中…</span>
                <Button variant="ghost" onClick={() => void window.xinyue?.cancelChat(reqRef.current)}>
                  停止
                </Button>
              </>
            ) : null}
            {iterating ? (
              <Button
                variant="ghost"
                onClick={() => {
                  iterStopRef.current = true
                }}
              >
                停止迭代
              </Button>
            ) : null}
          </div>
          {usage && usage.calls > 0 ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5f6878]">
              <span>
                本章已花 <span className="text-[#8b93a1]">{usage.calls}</span> 次调用
              </span>
              <span>
                输入 ≈{fmtTokens(usage.promptTokens)} · 输出 ≈{fmtTokens(usage.completionTokens)} tokens
              </span>
              {usage.failedCalls > 0 ? (
                <span className="text-[#e6b96a]">其中 {usage.failedCalls} 次失败（失败不计入上面的 token）</span>
              ) : null}
            </div>
          ) : null}
          {gates?.draft.ok === false ? (
            <div className="mt-1.5 rounded-md border border-[#6b4a22] bg-[#2a2012] px-3 py-1.5 text-[12px] leading-6 text-[#e6b96a]">
              ⛔ 暂时不能生成正文：{gates.draft.reason}
            </div>
          ) : null}
          {gates?.draft.ok !== false && !prevWarnDismissed && gates?.previous && ((gates.previous.hasText && (!gates.previous.reviewed || !gates.previous.hasSummary)) || !gates.previous.hasText) ? (
            <div className="mt-1.5 rounded-md border border-[#6b4a22] bg-[#2a2012] px-3 py-1.5 text-[12px] leading-6 text-[#e6b96a]">
              {!gates.previous.hasText || !gates.previous.reviewed ? (
                <div>⚠ {gates.draft.hint ?? '上一章还没有评审。可以先连着写，之后再批量补评审。'}</div>
              ) : null}
              {gates.previous.hasText && !gates.previous.hasSummary ? (
                <div>
                  ⚠ 上一章《{gates.previous.title}》还没生成摘要，本章的「前情摘要」会缺这一段，写开头的衔接时注意。
                </div>
              ) : null}
              <div className="mt-1.5 flex items-center gap-2">
                <Button
                  variant="ghost"
                  onClick={() => {
                    const prev = gates.previous
                    if (!prev) return
                    setActiveId(prev.id)
                    setReviewOpen(true)
                  }}
                >
                  去上一章处理
                </Button>
                <Button variant="ghost" onClick={() => setPrevWarnDismissed(true)}>
                  先接着写
                </Button>
              </div>
            </div>
          ) : null}
          {continuity ? (
            <div
              className={
                'mt-1.5 rounded-md border px-3 py-2 text-[12px] leading-6 ' +
                (continuity.pass
                  ? 'border-[#2f4a3a] bg-[#16241c] text-[#8fbfa4]'
                  : 'border-[#6b4a22] bg-[#2a2012] text-[#e6b96a]')
              }
            >
              <div className="flex items-center gap-2">
                <span className={continuity.pass ? 'text-[#7fca9b]' : 'text-[#e6b96a]'}>
                  {continuity.pass ? '✓ 接力没问题' : '⚠ 开头没接住上一章'}
                </span>
                <span className="text-[11px] text-[#6d7686]">
                  {continuity.prevTitle ? '对比《' + continuity.prevTitle + '》的结尾' : '本章是第一章'}
                  {' · '}接力分 {continuity.score}/10
                </span>
                <div className="flex-1" />
                <Button variant="ghost" onClick={() => setContinuity(null)}>
                  收起
                </Button>
              </div>
              {continuity.prevHook ? (
                <div className="mt-1 text-[#8b93a1]">上一章停在：{continuity.prevHook}</div>
              ) : null}
              {continuity.issue ? <div className="mt-1">{continuity.issue}</div> : null}
              {continuity.suggestion ? (
                <div className="mt-0.5 text-[#8b93a1]">改法：{continuity.suggestion}</div>
              ) : null}
            </div>
          ) : null}
          {modelNote ? (
            <div className="mt-1.5 rounded-md border border-[#3a465c] bg-[#1b2230] px-3 py-2 text-[12px] leading-6 text-[#c3c9d4]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[#e6b96a]">
                  ⚠ 写正文现在用的是「{modelNote.using}」—— {modelNote.short}
                </span>
                <div className="flex-1" />
                {modelNote.better ? (
                  <Button
                    variant="primary"
                    className="!px-2 !py-1 !text-[12px]"
                    onClick={() => void switchDraftModel()}
                  >
                    换成 {modelNote.better.displayName}
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  className="!px-2 !py-1 !text-[12px]"
                  onClick={() => setModelNote(null)}
                >
                  我知道了
                </Button>
              </div>
              <div className="mt-1 text-[11px] text-[#8b93a1]">{modelNote.reason}</div>
            </div>
          ) : null}
          {error ? <p className="mt-1.5 text-[12px] text-[#e79aa6]">{error}</p> : null}
          {msg ? <p className="mt-1.5 text-[12px] text-[#7fca9b]">{msg}</p> : null}
        </div>

        {detect ? (
          <div className="shrink-0 border-b border-[#242933] bg-[#171a20] p-3">
            <div className="mb-2 flex items-center gap-2">
              <Badge tone={detect.isAi ? 'warn' : 'ok'}>AI 味 {detect.percent}%</Badge>
              <span className="text-[11px] text-[#6d7686]">
                阈值 {detect.threshold}% · 取字段 {detect.field}
                {detect.usage ? ' · 消耗 ' + detect.usage + ' tokens' : ''}
              </span>
              <div className="flex-1" />
              <Button variant="ghost" onClick={() => setDetect(null)}>
                收起
              </Button>
            </div>

            {detect.isAi ? (
              <p className="text-[12px] text-[#e6b96a]">
                超过阈值。建议点上面的「去 AI 味」润一遍，再回来测一次看分数降没降。
              </p>
            ) : (
              <p className="text-[12px] text-[#7fca9b]">在阈值以内，可以放心。</p>
            )}

            {detect.segments.length ? (
              <div className="mt-2">
                <div className="mb-1 text-[11px] tracking-[0.2em] text-[#5f6878]">
                  最像 AI 的几段（共 {detect.segments.length} 段）
                </div>
                <ul className="flex flex-col gap-1">
                  {[...detect.segments]
                    .sort((a, b) => b.percent - a.percent)
                    .slice(0, 5)
                    .map((s, i) => (
                      <li key={i} className="rounded border border-[#242933] bg-[#14161a] px-2.5 py-1.5">
                        <div className="flex items-center gap-2">
                          <Badge tone={s.percent >= detect.threshold ? 'warn' : 'muted'}>{s.percent}%</Badge>
                          <span className="text-[10px] text-[#4d5666]">第 {s.order} 段</span>
                        </div>
                        <p className="mt-1 text-[11px] leading-5 text-[#8b93a1]">{s.text.slice(0, 120)}</p>
                      </li>
                    ))}
                </ul>
              </div>
            ) : null}

            <details className="mt-2">
              <summary className="cursor-pointer text-[11px] text-[#6d7686]">原始响应（校准分数口径用）</summary>
              <pre className="mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap rounded-md border border-[#242933] bg-[#12141a] p-2 text-[10px] leading-4 text-[#5f6878]">
                {JSON.stringify(detect.raw, null, 1)}
              </pre>
            </details>
          </div>
        ) : null}

        {iterLog.length ? (
          <div className="shrink-0 border-b border-[#242933] bg-[#171a20] p-3">
            <div className="mb-1.5 flex items-center gap-2">
              <Badge tone="warn">迭代重修</Badge>
              <span className="text-[11px] text-[#6d7686]">
                目标 {ITER_TARGET} 分 · 最多 {ITER_MAX_ROUNDS} 轮
              </span>
              <div className="flex-1" />
              {iterating ? null : (
                <Button variant="ghost" onClick={() => setIterLog([])}>收起</Button>
              )}
            </div>
            <ul className="flex flex-col gap-0.5 text-[11px] leading-5 text-[#8b93a1]">
              {iterLog.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {fullPreview ? (
          <div className="shrink-0 border-b border-[#242933] bg-[#171a20] p-3">
            <div className="mb-2 flex items-center gap-2">
              <Badge tone="warn">{fullPreview.label}预览</Badge>
              <span className="text-[11px] text-[#6d7686]">{fullPreview.text.replace(/\s/g, "").length} 字</span>
              <div className="flex-1" />
              <Button variant="primary" onClick={() => void applyFullPreview()}>
                写入正文
              </Button>
              <Button variant="ghost" onClick={() => setFullPreview(null)}>放弃</Button>
            </div>
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap text-[12px] leading-6 text-[#c3c9d4]">
              {fullPreview.text}
            </pre>
          </div>
        ) : null}

        {rewriteResult ? (
          <div className="shrink-0 border-b border-[#242933] bg-[#171a20] p-3">
            <div className="mb-2 flex items-center gap-2">
              <Badge tone="warn">改写预览</Badge>
              <div className="flex-1" />
              <Button variant="primary" onClick={() => void applyRewrite()}>
                替换选中段落
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setRewriteResult('')
                  rewriteRangeRef.current = null
                }}
              >
                放弃
              </Button>
            </div>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap text-[12px] leading-6 text-[#c3c9d4]">
              {rewriteResult}
            </pre>
          </div>
        ) : null}

        <textarea
          ref={editorRef}
          value={content}
          onChange={(e) => onContentChange(e.target.value)}
          placeholder="在这里写正文，或者点上面的「✦ 生成正文」让 AI 按章纲写。"
          className="min-h-0 flex-1 resize-none bg-[#14161a] px-8 py-6 text-[15px] leading-[2] text-[#e6e8ec] outline-none placeholder:text-[#3f4756]"
          style={{ fontFamily: '"Microsoft YaHei UI", "Microsoft YaHei", serif' }}
        />

        {reviewOpen && activeId != null ? (
          <ReviewPanel
            projectId={projectId}
            chapterId={activeId}
            platformCode={project?.platformCode ?? null}
            onApplyReplace={applyReplace}
            onClose={() => setReviewOpen(false)}
          />
        ) : null}

        <div className="flex h-7 shrink-0 items-center gap-4 border-t border-[#242933] px-4 text-[11px] text-[#5f6878]">
          <span>{words} 字</span>
          {estimate ? (
            <span title={estimate.reason}>
              预估 {estimate.estimated} 字 · 完成 {Math.min(999, Math.round((words / Math.max(1, estimate.estimated)) * 100))}%
            </span>
          ) : plannedWords ? (
            <span title="按章纲各场景的目标字数相加">计划 {plannedWords} 字 · 完成 {Math.min(999, Math.round((words / Math.max(1, plannedWords)) * 100))}%</span>
          ) : null}
          <button type="button" onClick={() => void doEstimate()} disabled={activeId == null || !!pipelineBusy} className="hover:text-[#c3c9d4]">
            预估字数
          </button>
          {pipelineBusy ? <span className="text-[#a99bff]">{pipelineBusy}</span> : null}
          <span>{detail?.status === 'final' ? '已定稿' : '草稿'}</span>
          <div className="flex-1" />
          <span>自动保存已开启</span>
        </div>
      </div>

      {/* 右栏 */}
      <div className="flex min-h-0 flex-col border-l border-[#242933] bg-[#171a20]">
        <div className="flex shrink-0 gap-1 border-b border-[#242933] p-1.5">
          {([
            ['versions', '版本'],
            ['summary', '摘要'],
            ['plan', '章纲'],
            ['recap', '复盘'],
            ['states', '角色状态'],
            ['style', '风格'],
            ['notes', '批注'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={
                'rounded px-2.5 py-1 text-[12px] ' +
                (tab === key ? 'bg-[#242a36] text-[#e6e8ec]' : 'text-[#8b93a1] hover:text-[#c3c9d4]')
              }
            >
              {label}
              {key === 'notes' && openNoteCount ? ' ' + openNoteCount : ''}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-3">
          {tab === 'versions' ? (
            versions.length === 0 ? (
              <EmptyHint>还没有存档。AI 生成、手动存档、定稿都会留版本。</EmptyHint>
            ) : (
              <ul className="flex flex-col gap-2">
                {versions.map((v) => (
                  <li key={v.id} className="rounded-md border border-[#242933] bg-[#14161a] px-2.5 py-2">
                    <div className="flex items-center gap-2">
                      <Badge tone="muted">{SOURCE_LABEL[v.source] ?? v.source}</Badge>
                      <span className="text-[11px] text-[#6d7686]">{v.wordCount} 字</span>
                      <div className="flex-1" />
                      <Button variant="ghost" onClick={() => void restore(v)}>
                        回滚
                      </Button>
                    </div>
                    <div className="mt-1 text-[11px] text-[#5f6878]">
                      {v.createdAt.replace('T', ' ').slice(0, 19)}
                      {v.label ? ' · ' + v.label : ''}
                    </div>
                    <p className="mt-1 line-clamp-3 text-[11px] leading-5 text-[#4d5666]">
                      {v.content.slice(0, 120)}
                    </p>
                  </li>
                ))}
              </ul>
            )
          ) : null}

          {tab === 'summary' ? (
            <div className="flex flex-col gap-3">
              <p className="text-[11px] leading-5 text-[#5f6878]">
                摘要会进入后续章节的「前情摘要」，是长篇不崩人设的关键。定稿本章时会自动生成。
              </p>
              <Textarea rows={8} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="本章摘要" />
              <div className="flex items-center gap-2">
                <Button
                  onClick={() => {
                    if (activeId != null) void window.xinyue?.chapterSummary(activeId, summary).then(() => flash('摘要已保存'))
                  }}
                >
                  保存摘要
                </Button>
                <span className="text-[11px] text-[#5f6878]">
                  「生成摘要」和「定稿本章」已移到工具栏的「存 · 更多」里。
                </span>
              </div>
            </div>
          ) : null}

          {tab === 'notes' ? (
            <div className="flex flex-col gap-3">
              <p className="text-[11px] leading-5 text-[#5f6878]">
                读到别扭的地方，圈住那句写下你的意见。批注不会改你的字 ——
                点「按批注重修」时才交给 AI 逐条落实，而且只改你指到的地方。
              </p>
              <div className="rounded-md border border-[#242933] bg-[#14161a] p-2.5">
                <div className="flex items-center gap-2">
                  <Button variant="ghost" onClick={captureSelection} disabled={activeId == null}>
                    带上选中
                  </Button>
                  {noteQuote ? (
                    <span className="line-clamp-1 flex-1 text-[11px] text-[#8b93a1]">「{noteQuote}」</span>
                  ) : (
                    <span className="flex-1 text-[11px] text-[#4d5666]">没选原句也行 —— 那就是针对整章的意见</span>
                  )}
                </div>
                <Textarea
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  rows={3}
                  placeholder="比如：这句太拖，砍成一句动作；他这时候不该知道师父死了"
                  className="mt-2"
                />
                <div className="mt-2 flex items-center gap-2">
                  <Button variant="primary" onClick={() => void addNote()} disabled={noteBusy || activeId == null}>
                    {noteBusy ? '记录中…' : '记下这条批注'}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setNoteDraft('')
                      setNoteQuote('')
                      setNoteSel(null)
                    }}
                  >
                    清空
                  </Button>
                  <div className="flex-1" />
                  <span className="text-[11px] text-[#4d5666]">未解决 {openNoteCount} 条</span>
                </div>
              </div>

              {openNoteCount ? (
                <Button variant="primary" onClick={() => void fixByNotes()} disabled={!!pipelineBusy || !content.trim()}>
                  {pipelineBusy ? '处理中…' : '✦ 按批注重修（' + openNoteCount + ' 条）'}
                </Button>
              ) : null}

              {notes.length === 0 ? (
                <EmptyHint>还没有批注。把「写给自己的嘀咕」记在这里，重修时它会变成具体的修改指令。</EmptyHint>
              ) : (
                <ul className="flex flex-col gap-2">
                  {notes.map((n) => (
                    <li
                      key={n.id}
                      className={
                        'rounded-md border px-2.5 py-2 ' +
                        (n.status === 'open'
                          ? 'border-[#2c323c] bg-[#14161a]'
                          : 'border-[#242933] bg-[#12141a] opacity-60')
                      }
                    >
                      <div className="flex items-start gap-2">
                        <Badge tone={n.status === 'open' ? 'warn' : 'muted'}>
                          {n.status === 'open' ? '未解决' : '已解决'}
                        </Badge>
                        <span className="flex-1 text-[12px] leading-5 text-[#c3c9d4]">{n.note}</span>
                      </div>
                      {n.quote ? (
                        <p className="mt-1 border-l-2 border-[#2c323c] pl-2 text-[11px] leading-5 text-[#6d7686]">
                          「{n.quote}」
                        </p>
                      ) : null}
                      <div className="mt-1 flex items-center gap-2">
                        <Button variant="ghost" onClick={() => void toggleNote(n)}>
                          {n.status === 'open' ? '标为已解决' : '重新打开'}
                        </Button>
                        <Button variant="ghost" onClick={() => void deleteNote(n)}>
                          删除
                        </Button>
                        <div className="flex-1" />
                        <span className="text-[10px] text-[#3f4756]">
                          {n.createdAt.replace('T', ' ').slice(5, 16)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {tab === 'states' ? (
            states.length ? (
              <div className="flex flex-col gap-3">
                <p className="text-[11px] leading-5 text-[#5f6878]">
                  各角色当前的「已知 / 未知」（截至最近一次复盘）。写正文时会注入「写这一章之前」的状态 ——
                  角色此刻不该知道的事，AI 不会让他说出来。每写完一章并复盘后会自动更新。
                </p>
                {states.map((s) => (
                  <div key={s.id} className="rounded-md border border-[#242933] bg-[#14161a] p-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] text-[#e6e8ec]">{s.characterName}</span>
                      {s.location ? <Badge tone="muted">{s.location}</Badge> : null}
                      <div className="flex-1" />
                      <span className="text-[10px] text-[#4d5666]">至第 {s.chapterIndex} 章</span>
                    </div>
                    {s.status ? <p className="mt-1 text-[11px] text-[#8b93a1]">{s.status}</p> : null}
                    {s.knows.length ? (
                      <div className="mt-1.5">
                        <div className="text-[11px] text-[#7fca9b]">已经知道</div>
                        <ul className="list-disc pl-5 text-[11px] leading-5 text-[#8b93a1]">
                          {s.knows.map((k, i) => (
                            <li key={i}>{k}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {s.doesNotKnow.length ? (
                      <div className="mt-1.5">
                        <div className="text-[11px] text-[#e0b98a]">还不知道</div>
                        <ul className="list-disc pl-5 text-[11px] leading-5 text-[#8b93a1]">
                          {s.doesNotKnow.map((k, i) => (
                            <li key={i}>{k}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyHint>还没有角色状态记录。写完一章并复盘之后会自动生成。</EmptyHint>
            )
          ) : null}

          {tab === 'style' ? (
            <StylePanel projectId={projectId} content={content} onFlash={flash} />
          ) : null}

          {tab === 'recap' ? (
            recap ? (
              <div className="flex flex-col gap-3 text-[12px] leading-6">
                <div className="rounded-md border border-[#2c3849] bg-[#1b2230] p-2.5">
                  <div className="flex items-center gap-2">
                    <Badge tone="muted">综合 {recap.overallScore ?? '-'}</Badge>
                    <span className="text-[11px] text-[#6d7686]">
                      读者 {recap.payload.reader?.score ?? '-'} · 节奏 {recap.payload.pace?.score ?? '-'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[#dfe4f5]">{recap.payload.verdict ?? '（无总结）'}</p>
                </div>

                {(recap.payload.logicIssues ?? []).length ? (
                  <div>
                    <h4 className="mb-1.5 text-[11px] tracking-[0.2em] text-[#5f6878]">
                      逻辑漏洞 · {recap.payload.logicIssues?.length}
                    </h4>
                    <ul className="flex flex-col gap-1.5">
                      {(recap.payload.logicIssues ?? []).map((it, i) => (
                        <li key={i} className="rounded border border-[#242933] bg-[#14161a] px-2.5 py-1.5">
                          <Badge tone="muted">{it.severity ?? 'mid'}</Badge>
                          <p className="mt-1 text-[#c3c9d4]">{it.problem}</p>
                          {it.where ? <p className="mt-0.5 text-[11px] text-[#6d7686]">位置：{it.where}</p> : null}
                          {it.fix ? <p className="mt-0.5 text-[11px] text-[#7fca9b]">建议：{it.fix}</p> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {(recap.payload.foreshadow?.overdue ?? []).length ? (
                  <div>
                    <h4 className="mb-1.5 text-[11px] tracking-[0.2em] text-[#5f6878]">拖太久的伏笔</h4>
                    <ul className="list-disc pl-5 text-[11px] text-[#e0b98a]">
                      {(recap.payload.foreshadow?.overdue ?? []).map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {(recap.payload.foreshadow?.advanced ?? []).length || (recap.payload.foreshadow?.opened ?? []).length ? (
                  <div>
                    <h4 className="mb-1.5 text-[11px] tracking-[0.2em] text-[#5f6878]">伏笔变动</h4>
                    <ul className="flex flex-col gap-1 text-[11px] text-[#8b93a1]">
                      {(recap.payload.foreshadow?.advanced ?? []).map((a, i) => (
                        <li key={'a' + i}>
                          推进：{a.text}
                          {a.how ? '（' + a.how + '）' : ''}
                        </li>
                      ))}
                      {(recap.payload.foreshadow?.opened ?? []).map((t, i) => (
                        <li key={'o' + i}>新埋：{t}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {(recap.payload.reader?.drops ?? []).length ? (
                  <div>
                    <h4 className="mb-1.5 text-[11px] tracking-[0.2em] text-[#5f6878]">读者可能弃书的地方</h4>
                    <ul className="list-disc pl-5 text-[11px] text-[#e79aa6]">
                      {(recap.payload.reader?.drops ?? []).map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {(recap.payload.nextDirections ?? []).length ? (
                  <div>
                    <h4 className="mb-1.5 text-[11px] tracking-[0.2em] text-[#5f6878]">续写方向</h4>
                    <ul className="list-disc pl-5 text-[11px] text-[#8b93a1]">
                      {(recap.payload.nextDirections ?? []).map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {(recap.payload.planUpdates ?? []).length ? (
                  <div>
                    <h4 className="mb-1.5 text-[11px] tracking-[0.2em] text-[#5f6878]">章纲迭代建议</h4>
                    <ul className="list-disc pl-5 text-[11px] text-[#8b93a1]">
                      {(recap.payload.planUpdates ?? []).map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <Button
                  variant="primary"
                  onClick={() =>
                    void runPipeline('按评审意见重修', (id) => window.xinyue!.chapterFixByReview(id, activeId!, ''), '重修稿')
                  }
                  disabled={!!pipelineBusy}
                >
                  按以上意见重修这一章
                </Button>
              </div>
            ) : (
              <EmptyHint>
                还没复盘过。点上面的「✦ 复盘本章」，它会通读这一章，自查逻辑漏洞、伏笔回收、爽点和续写方向。
              </EmptyHint>
            )
          ) : null}

          {tab === 'plan' ? (
            plan ? (
              <div className="flex flex-col gap-2 text-[12px] leading-6 text-[#8b93a1]">
                <div>
                  <span className="text-[#5f6878]">目标：</span>
                  {plan.goal}
                </div>
                <div>
                  <span className="text-[#5f6878]">冲突：</span>
                  {plan.conflict}
                </div>
                {plan.scenes.map((s, i) => (
                  <div key={i} className="rounded border border-[#242933] p-2">
                    <div className="text-[#c3c9d4]">
                      {i + 1}. {s.name}
                      {s.location ? ' · ' + s.location : ''}
                    </div>
                    <ul className="mt-1 list-disc pl-5 text-[11px] text-[#6d7686]">
                      {s.beats.map((b, j) => (
                        <li key={j}>{b}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyHint>
                本章还没有章纲。
                <br />
                去「规划」页生成，写起来会顺很多。
              </EmptyHint>
            )
          ) : null}
        </div>
      </div>

      {hardOpen && activeId != null ? (
        <HardAuditDialog chapterId={activeId} projectId={projectId} onClose={() => setHardOpen(false)} />
      ) : null}

      <CompareDialog
        open={compareOpen}
        projectId={projectId}
        text={content}
        onClose={() => setCompareOpen(false)}
        onCreateNote={async (q, n) => {
          if (activeId == null) throw new Error('先选一章再写批注')
          await window.xinyue?.notesAdd({ chapterId: activeId, quote: q, note: n })
          await refreshNotes(activeId)
        }}
      />

      <MaterialDialog
        open={materialOpen}
        chapterId={activeId}
        onClose={() => setMaterialOpen(false)}
        onSaved={(codes) => {
          setMaterialCodes(codes)
          flash(codes.length ? '已指定 ' + codes.length + ' 条手法，下次生成正文会带上' : '已清空本章手法')
        }}
      />

      <AuditDialog
        open={auditOpen}
        text={content}
        taste={taste}
        title={detail?.title}
        onClose={() => setAuditOpen(false)}
        onJump={jumpToIssue}
      />

      <AiRewriteDialog
        open={humanizeTarget != null}
        title={'两段式去 AI 味 · ' + (humanizeTarget?.title ?? '本章正文')}
        kind="humanize"
        chapterId={activeId ?? undefined}
        description="先脱壳、再重写：第一步把正文剥成剧情骨架（只留事件、事实、数字、对话含义），第二步按骨架重写。骨架里没有原句可抄，所以模型只能重新组织叙述，而不是做同义替换——这是去 AI 味的真正机制。代价是两次调用。"
        current={humanizeTarget?.current ?? ''}
        projectId={projectId}
        onClose={() => setHumanizeTarget(null)}
        onApply={async (v) => {
          if (activeId == null) return
          await window.xinyue?.chapterCommit(activeId, v, 'ai_humanize', '两段式去 AI 味')
          setContent(v)
          contentRef.current = v
          await loadChapter(activeId)
          await loadChapters()
        }}
      />

      <AiRewriteDialog
        open={rewriteTarget != null}
        title={rewriteTarget?.title ?? ''}
        description="按你的指令改写整章正文（整章送入模型，不会只改前半截）。改完先给你看结果：确认写入才会替换整章，旧版本保留在版本历史；不确认则原文不动。"
        current={rewriteTarget?.current ?? ''}
        projectId={projectId}
        hint="补充这一章想改的点"
        placeholder="例如：节奏太快了，把审讯那场戏铺开；主角的犹豫写得太久；对话太书面……"
        onClose={() => setRewriteTarget(null)}
        onApply={async (v) => {
          if (activeId == null) return
          await window.xinyue?.chapterCommit(activeId, v, 'ai_rewrite', '指令式 AI 优化')
          setContent(v)
          contentRef.current = v
          await loadChapter(activeId)
          await loadChapters()
        }}
      />
    </div>
  )
}
