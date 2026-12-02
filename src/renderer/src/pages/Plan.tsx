import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChapterGates, ChapterView, ContextPreview, ContextSelectionItem, PlanInput, PlanView, ReverseOutlineResult, SceneView, SeasonView, VolumeView } from '../../../preload'
import { Badge, Button, Card, EmptyHint, Field, Input, Select, Textarea } from '../components/ui'
import { AiOptimizeButton } from '../components/AiOptimize'
import { AiRewriteDialog } from '../components/AiRewriteDialog'
import { RefPicker } from '../components/RefPicker'
import { ConstraintPanel } from '../components/ConstraintPanel'
import { useProject } from './ProjectLayout'
import { CHAPTER_ROLES } from '../../../shared/chapterRole'

const KIND_LABEL: Record<string, string> = {
  setting: '设定',
  character: '角色',
  previous: '前情摘要',
  reference: '文献',
}

function fmtTokens(n: number): string {
  return n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n)
}

export default function PlanPage() {
  const { project } = useProject()
  const projectId = project?.id ?? 0

  const [volumes, setVolumes] = useState<VolumeView[]>([])
  const [activeVolumeId, setActiveVolumeId] = useState<number | null>(null)
  const [seasons, setSeasons] = useState<SeasonView[]>([])
  const [seasonCount, setSeasonCount] = useState('5')
  const [seasonBusy, setSeasonBusy] = useState('')
  /** 一季批量是否正在跑（用它而不是 seasonBusy，结束提示文案不会让「停」按钮残留） */
  const [bulkRunning, setBulkRunning] = useState(false)
  const [activeSeasonId, setActiveSeasonId] = useState<number | null>(null)
  const bulkRef = useRef(false)
  const [editSeason, setEditSeason] = useState<SeasonView | null>(null)
  const [seasonDraft, setSeasonDraft] = useState({ title: '', summary: '', mainline: '', startIndex: '', endIndex: '' })
  const [rewriteTarget, setRewriteTarget] = useState<{ title: string; current: string; apply: (v: string) => Promise<void> } | null>(null)
  const [refPickerOpen, setRefPickerOpen] = useState(false)
  const [settingSearch, setSettingSearch] = useState('')
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set())
  const [gates, setGates] = useState<ChapterGates | null>(null)
  const [chapters, setChapters] = useState<ChapterView[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const [plan, setPlan] = useState<PlanView | null>(null)
  const [chapterRole, setChapterRole] = useState('')
  const [goal, setGoal] = useState('')
  const [conflict, setConflict] = useState('')
  const [targetWords, setTargetWords] = useState('')
  const [plant, setPlant] = useState('')
  const [payoff, setPayoff] = useState('')
  const [notes, setNotes] = useState('')
  const [scenes, setScenes] = useState<SceneView[]>([])

  const [revBusy, setRevBusy] = useState(false)
  const [revResult, setRevResult] = useState<ReverseOutlineResult | null>(null)
  const [revError, setRevError] = useState('')

  const [preview, setPreview] = useState<ContextPreview | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [tokens, setTokens] = useState(0)

  const [streaming, setStreaming] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const reqRef = useRef('')

  const flash = (t: string): void => {
    setMsg(t)
    window.setTimeout(() => setMsg(''), 2000)
  }

  const runReverse = async (): Promise<void> => {
    setRevBusy(true)
    setRevError('')
    try {
      const r = await window.xinyue?.outlineReverse(projectId)
      if (!r) return
      setRevResult(r)
      if (!r.chapters.length) setRevError('模型没给出章纲，可以重试一次')
    } catch (e) {
      setRevError((e as Error).message)
    } finally {
      setRevBusy(false)
    }
  }

  const applyReverse = async (): Promise<void> => {
    if (!revResult) return
    const ol = await window.xinyue?.outlineList(projectId)
    if (!ol) return
    const flat = ol.volumes
      .flatMap((v) => v.chapters)
      .concat(ol.loose)
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
    const byIndex = new Map(revResult.chapters.map((c) => [c.index, c]))
    let done = 0
    for (let i = 0; i < flat.length; i += 1) {
      const hit = byIndex.get(i + 1)
      if (!hit || !hit.oneLine.trim()) continue
      await window.xinyue?.chapterSave({
        id: flat[i].id,
        projectId,
        title: flat[i].title,
        oneLine: hit.oneLine.trim(),
      })
      done += 1
    }
    await loadChapters()
    flash('已补全 ' + done + ' 章的一句话')
  }

  const loadChapters = useCallback(async () => {
    if (!projectId) return
    const ol = await window.xinyue?.outlineList(projectId)
    if (!ol) return
    setVolumes(ol.volumes)
    const flat = ol.volumes.flatMap((v) => v.chapters).concat(ol.loose)
    setChapters(flat)
    setActiveVolumeId((cur) =>
      cur != null && ol.volumes.some((v) => v.id === cur) ? cur : (ol.volumes[0]?.id ?? null)
    )
    setActiveId((cur) => (cur != null && flat.some((c) => c.id === cur) ? cur : (flat[0]?.id ?? null)))
  }, [projectId])

  const loadSeasons = useCallback(
    async (volumeId: number | null) => {
      if (!projectId || volumeId == null) {
        setSeasons([])
        return
      }
      setSeasons((await window.xinyue?.seasonList(projectId, volumeId)) ?? [])
    },
    [projectId]
  )

  useEffect(() => {
    void loadSeasons(activeVolumeId)
  }, [activeVolumeId, loadSeasons])

  useEffect(() => {
    void loadChapters()
  }, [loadChapters])

  const loadPlan = useCallback(
    async (chapterId: number) => {
      const p = await window.xinyue?.planGet(chapterId)
      setPlan(p ?? null)
      setChapterRole(p?.chapterRole ?? '')
      setGoal(p?.goal ?? '')
      setConflict(p?.conflict ?? '')
      setTargetWords(p?.targetWords ? String(p.targetWords) : '')
      setPlant(p?.foreshadowPlant ?? '')
      setPayoff(p?.foreshadowPayoff ?? '')
      setNotes(p?.notes ?? '')
      setScenes(p?.scenes ?? [])
      const cp = await window.xinyue?.planContextPreview(projectId, chapterId)
      setPreview(cp ?? null)
      if (cp) {
        setSelected(new Set(cp.selected.map((s) => s.kind + ':' + s.refId)))
        setTokens(cp.totalTokens)
      }
    },
    [projectId]
  )

  useEffect(() => {
    if (activeId != null) void loadPlan(activeId)
  }, [activeId, loadPlan])

  const loadGates = useCallback(async () => {
    if (activeId == null) {
      setGates(null)
      return
    }
    setGates((await window.xinyue?.chapterGates(projectId, activeId)) ?? null)
  }, [activeId, projectId])

  useEffect(() => {
    void loadGates()
  }, [loadGates])

  useEffect(() => {
    const off = window.xinyue?.onDelta(({ requestId, delta }) => {
      if (requestId !== reqRef.current) return
      setStreaming((prev) => prev + delta)
    })
    return () => off?.()
  }, [])

  const activeChapter = chapters.find((c) => c.id === activeId) ?? null

  const toggle = (key: string, t: number): void => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
        setTokens((v) => Math.max(0, v - t))
      } else {
        next.add(key)
        setTokens((v) => v + t)
      }
      return next
    })
  }

  const saveContext = async (): Promise<void> => {
    if (activeId == null) return
    const list: ContextSelectionItem[] = Array.from(selected).map((k) => {
      const [kind, refId] = k.split(':')
      return { kind, refId: Number(refId) }
    })
    await window.xinyue?.planContextSave(activeId, list)
    flash('装配已保存')
  }

  /**
   * 一键瘦身：按章纲预算自动取消勾选，只留最该留的那几条。
   * 排序：推荐 > 前情 > 角色 > 设定 > 文献；同类里先留短的 —— 同样的预算能多留几条。
   * 相关性已经在 recommended 里算过了，这里只做取舍，不再猜。
   */
  const trimToBudget = async (): Promise<void> => {
    if (!preview || activeId == null) return
    const budget = preview.budgets.plan
    const byKey = new Map(preview.candidates.map((c) => [c.kind + ':' + c.refId, c]))
    const kindRank: Record<string, number> = { previous: 0, character: 1, setting: 2, reference: 3 }
    const ordered = Array.from(selected)
      .filter((k) => byKey.has(k))
      .sort((a, b) => {
        const ca = byKey.get(a) as ContextPreview['candidates'][number]
        const cb = byKey.get(b) as ContextPreview['candidates'][number]
        if (ca.recommended !== cb.recommended) return ca.recommended ? -1 : 1
        const r = (kindRank[ca.kind] ?? 9) - (kindRank[cb.kind] ?? 9)
        if (r !== 0) return r
        return ca.chars - cb.chars
      })
    const keep = new Set<string>()
    let used = 0
    let tok = 0
    let dropped = 0
    for (const k of ordered) {
      const c = byKey.get(k)
      if (!c) continue
      if (used + c.chars <= budget) {
        used += c.chars
        tok += c.tokens
        keep.add(k)
      } else {
        dropped += 1
      }
    }
    setSelected(keep)
    setTokens(tok)
    const list: ContextSelectionItem[] = Array.from(keep).map((k) => {
      const [kind, refId] = k.split(':')
      return { kind, refId: Number(refId) }
    })
    await window.xinyue?.planContextSave(activeId, list)
    // 重新拉一次预览，否则顶部的「xxx 字 · 预算」还是瘦身前的旧数字
    const fresh = await window.xinyue?.planContextPreview(projectId, activeId)
    if (fresh) {
      setPreview(fresh)
      setSelected(new Set(fresh.selected.map((i) => i.kind + ':' + i.refId)))
      setTokens(fresh.totalTokens)
    }
    flash('已瘦身：取消 ' + dropped + ' 条，现在 ' + used + ' 字（章纲预算 ' + budget + '），已保存')
  }

  const savePlan = async (): Promise<void> => {
    if (activeId == null) return
    const input: PlanInput = {
      chapterId: activeId,
      chapterRole: chapterRole || null,
      goal,
      conflict,
      targetWords: targetWords ? Number(targetWords) : null,
      foreshadowPlant: plant,
      foreshadowPayoff: payoff,
      notes,
      scenes,
      context: Array.from(selected).map((k) => {
        const [kind, refId] = k.split(':')
        return { kind, refId: Number(refId) }
      }),
    }
    const p = await window.xinyue?.planSave(input)
    setPlan(p ?? null)
    flash('章纲已保存')
  }

  const applyAi = async (field: string, value: string): Promise<void> => {
    if (activeId == null) return
    const next: PlanInput = {
      chapterId: activeId,
      chapterRole: chapterRole || null,
      goal: field === 'goal' ? value : goal,
      conflict: field === 'conflict' ? value : conflict,
      targetWords: targetWords ? Number(targetWords) : null,
      foreshadowPlant: field === 'foreshadowPlant' ? value : plant,
      foreshadowPayoff: field === 'foreshadowPayoff' ? value : payoff,
      notes: field === 'notes' ? value : notes,
      scenes,
    }
    if (field === 'goal') setGoal(value)
    if (field === 'conflict') setConflict(value)
    if (field === 'foreshadowPlant') setPlant(value)
    if (field === 'foreshadowPayoff') setPayoff(value)
    if (field === 'notes') setNotes(value)
    await window.xinyue?.planSave(next)
    await window.xinyue?.revisionsRecord({
      projectId,
      targetType: 'chapter_plan',
      targetId: activeId,
      field,
      before: '',
      after: value,
      source: 'ai_optimize',
    })
    flash('已应用 AI 优化')
  }

  const doGenerate = async (): Promise<void> => {
    if (activeId == null) return
    const requestId = 'plan-' + Date.now()
    reqRef.current = requestId
    setStreaming('')
    setError('')
    setBusy(true)
    try {
      const list: ContextSelectionItem[] = Array.from(selected).map((k) => {
        const [kind, refId] = k.split(':')
        return { kind, refId: Number(refId) }
      })
      const r = await window.xinyue?.planGenerate(requestId, projectId, activeId, list)
      if (r) {
        setScenes(r.scenes ?? [])
        if (r.chapterRole) setChapterRole(r.chapterRole)
        if (r.goal) setGoal(r.goal)
        if (r.conflict) setConflict(r.conflict)
        if (r.targetWords) setTargetWords(String(r.targetWords))
        if (r.foreshadowPlant) setPlant(r.foreshadowPlant)
        if (r.foreshadowPayoff) setPayoff(r.foreshadowPayoff)
        flash('章纲已生成，确认后点保存')
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const addScene = (): void =>
    setScenes([...scenes, { name: '新场景', location: '', characters: [], beats: [], wordTarget: 800 }])

  const updateScene = (i: number, patch: Partial<SceneView>): void => {
    const next = [...scenes]
    next[i] = { ...next[i], ...patch }
    setScenes(next)
  }

  // ---------------- 季 ----------------

  const volumeChapters = volumes.find((v) => v.id === activeVolumeId)?.chapters ?? []

  const genSeasons = async (): Promise<void> => {
    if (activeVolumeId == null) return
    const n = Math.max(1, Math.min(20, Number(seasonCount) || 5))
    const requestId = 'season-' + Date.now()
    reqRef.current = requestId
    setSeasonBusy('正在把这一卷拆成 ' + n + ' 季…')
    try {
      const r = await window.xinyue?.seasonGenerate(requestId, projectId, activeVolumeId, n)
      await window.xinyue?.seasonAssign(projectId, activeVolumeId)
      await loadSeasons(activeVolumeId)
      await loadChapters()
      setSeasonBusy('已生成 ' + (r?.seasons.length ?? 0) + ' 季')
      window.setTimeout(() => setSeasonBusy(''), 3000)
    } catch (e) {
      setSeasonBusy('生成失败：' + (e as Error).message)
      window.setTimeout(() => setSeasonBusy(''), 9000)
    }
  }

  const activeSeason = seasons.find((s) => s.id === activeSeasonId) ?? null
  const activeSeasonChapters = activeSeason
    ? volumeChapters.filter((c) => c.seasonId === activeSeason.id)
    : []

  const stopBulk = (): void => {
    bulkRef.current = true
    setSeasonBusy('正在停下…')
  }

  /**
   * 一季一键：逐章「生成约束清单 → 自动确认 → 生成章纲 → 保存」。
   *
   * 为什么约束清单不等人点确认：作者点这一下就是「这一季我要全部铺好」，
   * 逐章手动确认会把一次点击变成几十次。清单生成后仍然可以单独改、单独重生成，
   * 界面上也写明了这一步是自动确认的 —— 门控还在，只是把「确认」这一下批量做了。
   */
  const genSeasonAll = async (): Promise<void> => {
    if (!activeSeason) return
    const list = activeSeasonChapters.slice()
    if (!list.length) {
      setSeasonBusy('这一季还没有章节')
      window.setTimeout(() => setSeasonBusy(''), 2500)
      return
    }
    const hasPlan: boolean[] = []
    for (const c of list) hasPlan.push(!!(await window.xinyue?.planGet(c.id)))
    const withPlan = hasPlan.filter(Boolean).length
    const ok = window.confirm(
      '「' + activeSeason.title + '」共 ' + list.length + ' 章。\n\n' +
        '逐章做两件事：\n' +
        '1) 生成「本章约束清单」并自动确认（之后仍可单独改）\n' +
        '2) 按清单生成场景级章纲并保存\n\n' +
        '大约 ' + list.length * 2 + ' 次模型调用，中途可以停。开始吗？'
    )
    if (!ok) return
    setBulkRunning(true)
    let targets = list
    if (withPlan > 0 && withPlan < list.length) {
      const redo = window.confirm(
        '其中 ' + withPlan + ' 章已经有章纲。\n\n' +
          '确定 = 全部重做（覆盖已有章纲）\n' +
          '取消 = 只补还没有章纲的 ' + (list.length - withPlan) + ' 章'
      )
      targets = redo ? list : list.filter((c, i) => !hasPlan[i])
    }
    if (!targets.length) {
      setSeasonBusy('这一季的章纲都已经有了')
      window.setTimeout(() => setSeasonBusy(''), 2500)
      return
    }
    bulkRef.current = false
    const rid = 'bulk-' + Date.now()
    reqRef.current = rid
    const fails: string[] = []
    let done = 0
    for (let i = 0; i < targets.length; i += 1) {
      if (bulkRef.current) break
      const c = targets[i]
      try {
        setSeasonBusy(i + 1 + '/' + targets.length + ' · ' + c.title + ' · 约束清单')
        const have = await window.xinyue?.constraintGet(c.id)
        if (!have || !have.confirmed) {
          const draft = await window.xinyue?.constraintGenerate(rid, projectId, c.id)
          if (draft) await window.xinyue?.constraintSave(projectId, c.id, draft, true)
        }
        if (bulkRef.current) break
        setSeasonBusy(i + 1 + '/' + targets.length + ' · ' + c.title + ' · 章纲')
        const r = await window.xinyue?.planGenerate(rid, projectId, c.id, null)
        if (!r) throw new Error('模型没返回章纲')
        await window.xinyue?.planSave({
          chapterId: c.id,
          chapterRole: r.chapterRole ?? null,
          goal: r.goal ?? '',
          conflict: r.conflict ?? '',
          targetWords: r.targetWords ?? null,
          foreshadowPlant: r.foreshadowPlant ?? '',
          foreshadowPayoff: r.foreshadowPayoff ?? '',
          scenes: r.scenes ?? [],
        })
        done += 1
      } catch (e) {
        fails.push(c.title + '：' + (e as Error).message)
      }
    }
    if (activeId != null) await loadPlan(activeId)
    await loadChapters()
    const tail = fails.length ? '，失败 ' + fails.length + ' 章（' + fails[0] + '）' : ''
    setBulkRunning(false)
    setSeasonBusy(
      (bulkRef.current ? '已停' : '完成') + ' ' + done + '/' + targets.length + ' 章' + tail
    )
    window.setTimeout(() => setSeasonBusy(''), fails.length ? 15000 : 4000)
  }

  const startEditSeason = (s: SeasonView): void => {
    setEditSeason(s)
    setSeasonDraft({
      title: s.title,
      summary: s.summary ?? '',
      mainline: s.mainline ?? '',
      startIndex: s.startIndex == null ? '' : String(s.startIndex),
      endIndex: s.endIndex == null ? '' : String(s.endIndex),
    })
  }

  const addSeason = async (): Promise<void> => {
    if (activeVolumeId == null) return
    const made = await window.xinyue?.seasonSave({
      projectId,
      volumeId: activeVolumeId,
      title: '第' + (seasons.length + 1) + '季',
    })
    await loadSeasons(activeVolumeId)
    if (made) startEditSeason(made)
  }

  const saveSeasonEdit = async (): Promise<void> => {
    if (!editSeason) return
    await window.xinyue?.seasonSave({
      id: editSeason.id,
      projectId,
      volumeId: editSeason.volumeId,
      title: seasonDraft.title,
      summary: seasonDraft.summary,
      mainline: seasonDraft.mainline,
      startIndex: seasonDraft.startIndex ? Number(seasonDraft.startIndex) : null,
      endIndex: seasonDraft.endIndex ? Number(seasonDraft.endIndex) : null,
    })
    if (activeVolumeId != null) {
      await window.xinyue?.seasonAssign(projectId, activeVolumeId)
      await loadSeasons(activeVolumeId)
      await loadChapters()
    }
    setEditSeason(null)
  }

  const removeSeason = async (id: number): Promise<void> => {
    if (!window.confirm('删掉这一季？季里的章节不会被删，只是不再归属任何一季。')) return
    await window.xinyue?.seasonDelete(id)
    if (activeVolumeId != null) {
      await loadSeasons(activeVolumeId)
      await loadChapters()
    }
  }

  const openSeasonRewrite = (s: SeasonView): void => {
    setRewriteTarget({
      title: 'AI · ' + s.title,
      current: '季名：' + s.title + String.fromCharCode(10) + '这一季讲什么：' + (s.summary ?? '') + String.fromCharCode(10) + '主线推进：' + (s.mainline ?? ''),
      apply: async (v: string) => {
        // 模型可能带上「季名：」这类前缀，按行解析，解析不出来就整段当简介
        const lines = v.split(String.fromCharCode(10)).map((x) => x.trim()).filter(Boolean)
        let title = s.title
        let summary = ''
        let mainline = ''
        for (const line of lines) {
          if (/^季名[：:]/.test(line)) title = line.replace(/^季名[：:]\s*/, '')
          else if (/^(这一季讲什么|简介)[：:]/.test(line)) summary = line.replace(/^(这一季讲什么|简介)[：:]\s*/, '')
          else if (/^主线推进[：:]/.test(line)) mainline = line.replace(/^主线推进[：:]\s*/, '')
          else summary += (summary ? String.fromCharCode(10) : '') + line
        }
        await window.xinyue?.seasonSave({
          id: s.id,
          projectId,
          volumeId: s.volumeId,
          title: title || s.title,
          summary: summary || s.summary,
          mainline: mainline || s.mainline,
          startIndex: s.startIndex,
          endIndex: s.endIndex,
        })
        if (activeVolumeId != null) await loadSeasons(activeVolumeId)
      },
    })
  }

  const grouped = ['setting', 'character', 'previous', 'reference'] as const

  return (
    <div className="grid h-full grid-cols-[240px_1fr]">
      <div className="flex min-h-0 flex-col border-r border-[#242933] bg-[#161920]">
        <div className="border-b border-[#242933] p-2.5">
          <div className="mb-2 flex items-center gap-2">
            <span className="text-[11px] tracking-[0.2em] text-[#6d7686]">卷</span>
            <Select
              value={activeVolumeId ?? 0}
              onChange={(e) => setActiveVolumeId(Number(e.target.value) || null)}
            >
              {volumes.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title}（{v.chapters.length} 章）
                </option>
              ))}
            </Select>
          </div>
          <div className="flex items-center gap-1.5">
            <Input
              className="w-14"
              type="number"
              value={seasonCount}
              onChange={(e) => setSeasonCount(e.target.value)}
            />
            <span className="text-[11px] text-[#5f6878]">季</span>
            <Button className="flex-1" onClick={() => void genSeasons()} disabled={activeVolumeId == null || !!seasonBusy}>
              ✦ AI 生成季
            </Button>
            <Button variant="ghost" onClick={() => void addSeason()} disabled={activeVolumeId == null}>
              ＋
            </Button>
          </div>
          {activeSeason ? (
            <div className="mt-2 rounded-md border border-[#3a465c] bg-[#1b2230] p-2">
              <p className="text-[11px] text-[#8b93a1]">
                当前：{activeSeason.title} · {activeSeasonChapters.length} 章
              </p>
              <div className="mt-1.5 flex items-center gap-1.5">
                <Button
                  variant="primary"
                  className="flex-1 !px-2 !py-1 !text-[12px]"
                  disabled={bulkRunning}
                  onClick={() => void genSeasonAll()}
                >
                  ✦ 全季生成章纲
                </Button>
                {bulkRunning ? (
                  <Button variant="ghost" className="!px-2 !py-1 !text-[12px]" onClick={stopBulk}>
                    停
                  </Button>
                ) : null}
              </div>
              <p className="mt-1 text-[10px] leading-4 text-[#5f6878]">
                逐章：生成约束清单（自动确认）→ 生成章纲
              </p>
            </div>
          ) : (
            <p className="mt-2 text-[10px] leading-4 text-[#4d5666]">
              点一季的标题选中它，就能一次把这一季的约束清单和章纲全铺出来。
            </p>
          )}
          {seasonBusy ? <p className="mt-1.5 text-[11px] text-[#8b93a1]">{seasonBusy}</p> : null}
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-2">
          {seasons.map((s) => {
            const inSeason = volumeChapters.filter((c) => c.seasonId === s.id)
            return (
              <div key={s.id} className="mb-2.5">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveSeasonId(s.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setActiveSeasonId(s.id)
                  }}
                  className={
                    'flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1.5 ' +
                    (activeSeasonId === s.id
                      ? 'border-[#4a5570] bg-[#263041]'
                      : 'border-[#2c3849] bg-[#1b2230] hover:border-[#3a465c]')
                  }
                >
                  <span className="truncate text-[12px] text-[#c3c9d4]">{s.title}</span>
                  <Badge tone="muted">{inSeason.length} 章</Badge>
                  <div className="flex-1" />
                  <button
                    type="button"
                    title="AI 优化这一季（改写季名/梗概）"
                    onClick={(e) => {
                      e.stopPropagation()
                      openSeasonRewrite(s)
                    }}
                    className="px-1 text-[12px] text-[#7d8aa3] hover:text-[#a99bff]"
                  >
                    ✦
                  </button>
                  <button
                    type="button"
                    title="编辑"
                    onClick={(e) => {
                      e.stopPropagation()
                      startEditSeason(s)
                    }}
                    className="px-1 text-[11px] text-[#7d8aa3] hover:text-[#c3c9d4]"
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    title="删除这一季"
                    onClick={(e) => {
                      e.stopPropagation()
                      void removeSeason(s.id)
                    }}
                    className="px-1 text-[11px] text-[#7d8aa3] hover:text-[#e79aa6]"
                  >
                    ✕
                  </button>
                </div>
                <div className="mt-1 pl-1">
                  {inSeason.map((c) => {
                    const idx = volumeChapters.findIndex((x) => x.id === c.id) + 1
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setActiveId(c.id)}
                        className={
                          'mb-1 block w-full rounded-md border px-2.5 py-1.5 text-left ' +
                          (activeId === c.id
                            ? 'border-[#4a5570] bg-[#242a36]'
                            : 'border-[#21262f] bg-[#161920] hover:border-[#2c3849]')
                        }
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-[#4d5666]">{idx}</span>
                          <span className="truncate text-[13px] text-[#e6e8ec]">{c.title}</span>
                        </div>
                      </button>
                    )
                  })}
                  {inSeason.length === 0 ? (
                    <p className="px-1 py-1 text-[11px] text-[#4d5666]">这一季还没有章节</p>
                  ) : null}
                </div>
              </div>
            )
          })}
          {chapters.length === 0 ? <EmptyHint>还没有章节，先去「大纲」建。</EmptyHint> : null}
          {chapters.length > 0 && seasons.length === 0 ? (
            <EmptyHint>
              这一卷还没分季。填好季数点「✦ AI 生成季」——
              一季就是一个完整故事弧（起势 → 加压 → 收束）。
            </EmptyHint>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 overflow-auto p-4">
        {editSeason ? (
          <Card
            title={'编辑 · ' + editSeason.title}
            className="mb-4"
            actions={
              <div className="flex items-center gap-2">
                <Button variant="ghost" onClick={() => setEditSeason(null)}>取消</Button>
                <Button variant="primary" onClick={() => void saveSeasonEdit()}>保存这一季</Button>
              </div>
            }
          >
            <div className="grid grid-cols-3 gap-3">
              <Field label="季名"><Input value={seasonDraft.title} onChange={(e) => setSeasonDraft({ ...seasonDraft, title: e.target.value })} /></Field>
              <Field label="起始章"><Input type="number" value={seasonDraft.startIndex} onChange={(e) => setSeasonDraft({ ...seasonDraft, startIndex: e.target.value })} /></Field>
              <Field label="结束章"><Input type="number" value={seasonDraft.endIndex} onChange={(e) => setSeasonDraft({ ...seasonDraft, endIndex: e.target.value })} /></Field>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label="这一季讲什么" hint="60-120 字，一季是一个完整故事弧">
                <Textarea rows={4} value={seasonDraft.summary} onChange={(e) => setSeasonDraft({ ...seasonDraft, summary: e.target.value })} />
              </Field>
              <Field label="主线推进" hint="这一季把主线推到哪里">
                <Textarea rows={4} value={seasonDraft.mainline} onChange={(e) => setSeasonDraft({ ...seasonDraft, mainline: e.target.value })} />
              </Field>
            </div>
            <p className="mt-2 text-[11px] leading-5 text-[#5f6878]">
              改完起止章再点保存，章节会自动重新归属到对应的季。
            </p>
          </Card>
        ) : null}

        {activeChapter ? (
          <div className="flex flex-col gap-4">
            <Card
              title="旧书反推大纲"
              actions={
                <div className="flex items-center gap-2">
                  {revBusy ? <span className="text-[11px] text-[#8b93a1]">归纳中…</span> : null}
                  <Button variant="ghost" onClick={() => void runReverse()} disabled={revBusy}>
                    从已写正文反推
                  </Button>
                  {revResult ? (
                    <Button variant="primary" onClick={() => void applyReverse()}>
                      补全章纲一句话
                    </Button>
                  ) : null}
                </div>
              }
            >
              <p className="text-[11px] leading-6 text-[#5f6878]">
                老书已经有正文、却没有卷纲和章纲时用：模型只归纳已经发生的事，不编造新情节。
                概览够用时点「补全章纲一句话」，会把每章的一句话写进章纲；卷的划分先给你看，觉得对再自己建卷。
              </p>
              {revError ? <p className="mt-2 text-[12px] text-[#e79aa6]">{revError}</p> : null}
              {revResult ? (
                <div className="mt-3 rounded-md border border-[#242933] bg-[#14161a] p-3 text-[12px]">
                  <div className="mb-2 text-[11px] text-[#6d7686]">
                    读了约 {revResult.readChars} 字 · 归纳出 {revResult.volumes.length} 卷 / {revResult.chapters.length} 章一句话
                  </div>
                  {revResult.volumes.map((v, i) => (
                    <div key={i} className="mb-1.5 text-[#c3c9d4]">
                      · {v.title}（{v.fromIndex}–{v.toIndex} 章）：<span className="text-[#8b93a1]">{v.summary}</span>
                    </div>
                  ))}
                  {revResult.notes ? (
                    <p className="mt-2 whitespace-pre-wrap text-[11px] leading-5 text-[#8b93a1]">{revResult.notes}</p>
                  ) : null}
                </div>
              ) : null}
            </Card>

            <Card title={'上下文装配 · ' + activeChapter.title}>
              <div className="mb-3 flex items-center gap-3">
                <Badge tone={tokens > 12000 ? 'warn' : 'ok'}>≈ {fmtTokens(tokens)} tokens</Badge>
                {preview ? (
                  <Badge tone={preview.totalChars > preview.budgets.plan ? 'warn' : 'muted'}>
                    {preview.totalChars} 字 · 章纲预算 {preview.budgets.plan} / 写章 {preview.budgets.draft}
                  </Badge>
                ) : null}
                <span className="text-[11px] text-[#5f6878]">这些内容会和章纲一起喂给模型。</span>
                <div className="flex-1" />
                <Button onClick={() => setRefPickerOpen(true)}>＋ 关联文献</Button>
                <Button onClick={() => void saveContext()}>保存装配</Button>
              </div>
              {preview && preview.totalChars > preview.budgets.plan ? (
                <div className="mb-3 rounded-md border border-[#6b4a22] bg-[#2a2012] px-3 py-2 text-[12px] leading-6 text-[#e6b96a]">
                  ⚠ 你勾了 {preview.totalChars} 字，超出章纲预算 {preview.budgets.plan} 字 —— 生成章纲时超出部分会被自动丢掉（写章预算宽一些，{preview.budgets.draft} 字）。
                  <span className="text-[#c3c9d4]">设定塞太多，模型会被淹没，写出来的正文就成了设定说明书。</span>
                  建议少勾几条不相关的。
                  <div className="mt-2 flex items-center gap-2">
                    <Button onClick={() => void trimToBudget()}>
                      一键瘦身（压到 {preview.budgets.plan} 字）
                    </Button>
                    <span className="text-[11px] text-[#8b93a1]">
                      自动留「推荐」和跟本章最相关的几条，其余取消勾选，并直接保存。
                    </span>
                  </div>
                </div>
              ) : null}
              {/* 设定：按分类折叠 + 搜索 + 推荐 */}
              {(() => {
                const settings = preview?.candidates.filter((c) => c.kind === 'setting') ?? []
                if (!settings.length) return null
                const q = settingSearch.trim().toLowerCase()
                const filtered = q ? settings.filter((c) => (c.label + c.sublabel + (c.group ?? '')).toLowerCase().includes(q)) : settings
                const byGroup = new Map<string, typeof settings>()
                for (const c of filtered) {
                  const g = c.group || '未分类'
                  if (!byGroup.has(g)) byGroup.set(g, [])
                  byGroup.get(g)!.push(c)
                }
                const selCount = settings.filter((c) => selected.has('setting:' + c.refId)).length
                const recommended = settings.filter((c) => c.recommended)
                return (
                  <div className="mb-3">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <h4 className="text-[11px] tracking-[0.2em] text-[#5f6878]">
                        设定 · {settings.length}（已选 {selCount}）
                      </h4>
                      <input
                        value={settingSearch}
                        onChange={(e) => setSettingSearch(e.target.value)}
                        placeholder="搜索设定…"
                        className="w-40 rounded-md border border-[#2c323c] bg-[#12141a] px-2 py-0.5 text-[11px] text-[#e6e8ec] outline-none placeholder:text-[#4d5666]"
                      />
                      <div className="flex-1" />
                      <Button
                        variant="ghost"
                        onClick={() => {
                          const next = new Set(selected)
                          for (const c of recommended) next.add('setting:' + c.refId)
                          setSelected(next)
                          setTokens((t) => t + recommended.filter((c) => !selected.has('setting:' + c.refId)).reduce((a, c) => a + c.tokens, 0))
                        }}
                        title="只勾跟本章剧情相关的那几条，不用全选"
                      >
                        用推荐（{recommended.length}）
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          const next = new Set(selected)
                          let back = 0
                          for (const c of settings) {
                            const k = 'setting:' + c.refId
                            if (next.has(k)) {
                              next.delete(k)
                              back += c.tokens
                            }
                          }
                          setSelected(next)
                          setTokens((t) => Math.max(0, t - back))
                        }}
                      >
                        清空
                      </Button>
                    </div>
                    {[...byGroup.entries()].map(([g, items]) => {
                      const open = openGroups.has(g) || settingSearch.trim().length > 0
                      const gSel = items.filter((c) => selected.has('setting:' + c.refId)).length
                      return (
                        <div key={g} className="mb-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenGroups((prev) => {
                                const n = new Set(prev)
                                if (n.has(g)) n.delete(g)
                                else n.add(g)
                                return n
                              })
                            }
                            className="flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left hover:bg-[#1d222b]"
                          >
                            <span className="text-[10px] text-[#5f6878]">{open ? '▾' : '▸'}</span>
                            <span className="text-[11px] text-[#8b93a1]">{g}</span>
                            <span className="text-[10px] text-[#4d5666]">{items.length}</span>
                            {gSel ? <Badge tone="ok">已选 {gSel}</Badge> : null}
                            <div className="flex-1" />
                          </button>
                          {open ? (
                            <div className="mt-1 flex flex-wrap gap-1.5 pl-4">
                              {items.map((c) => {
                                const key = c.kind + ':' + c.refId
                                const on = selected.has(key)
                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    title={c.sublabel + ' · ' + c.tokens + ' tokens'}
                                    onClick={() => toggle(key, c.tokens)}
                                    className={
                                      'rounded border px-2 py-1 text-[11px] transition-colors ' +
                                      (on
                                        ? 'border-[#4a5570] bg-[#2f3750] text-[#dfe4f5]'
                                        : 'border-[#2c323c] text-[#6d7686] hover:text-[#c3c9d4]')
                                    }
                                  >
                                    {on ? '✓ ' : c.recommended ? '★ ' : ''}
                                    {c.label}
                                    <span className="ml-1 text-[10px] text-[#4d5666]">{c.tokens}</span>
                                  </button>
                                )
                              })}
                            </div>
                          ) : null}
                        </div>
                      )
                    })}
                    {filtered.length === 0 ? <p className="pl-1 text-[11px] text-[#5f6878]">没有匹配的设定</p> : null}
                  </div>
                )
              })()}

              {/* 角色 / 前情 / 文献 */}
              {grouped.filter((k) => k !== 'setting').map((kind) => {
                const items = preview?.candidates.filter((c) => c.kind === kind) ?? []
                if (!items.length) return null
                return (
                  <div key={kind} className="mb-3">
                    <h4 className="mb-1.5 text-[11px] tracking-[0.2em] text-[#5f6878]">
                      {KIND_LABEL[kind]} · {items.length}
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {items.map((c) => {
                        const key = c.kind + ':' + c.refId
                        const on = selected.has(key)
                        return (
                          <button
                            key={key}
                            type="button"
                            title={c.sublabel + ' · ' + c.tokens + ' tokens'}
                            onClick={() => toggle(key, c.tokens)}
                            className={
                              'rounded border px-2 py-1 text-[11px] transition-colors ' +
                              (on
                                ? 'border-[#4a5570] bg-[#2f3750] text-[#dfe4f5]'
                                : 'border-[#2c323c] text-[#6d7686] hover:text-[#c3c9d4]')
                            }
                          >
                            {on ? '✓ ' : c.recommended ? '★ ' : ''}
                            {c.label}
                            <span className="ml-1 text-[10px] text-[#4d5666]">{c.tokens}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
              {preview && preview.candidates.length === 0 ? (
                <EmptyHint>
                  还没有可装配的设定、角色或文献。先去「设定」「角色」里建，或者到「文献库」把参考资料关联到这本书。
                </EmptyHint>
              ) : null}
            </Card>

            <ConstraintPanel projectId={projectId} chapterId={activeChapter.id} onChanged={() => void loadGates()} />

            <Card
              title="章纲"
              actions={
                <div className="flex items-center gap-2">
                  {msg ? <span className="text-[11px] text-[#7fca9b]">{msg}</span> : null}
                  {busy ? (
                    <Button variant="ghost" onClick={() => void window.xinyue?.cancelChat(reqRef.current)}>
                      停止
                    </Button>
                  ) : null}
                  <Button
                    onClick={() => void doGenerate()}
                    disabled={busy || gates?.plan.ok === false}
                    title={gates?.plan.ok === false ? gates.plan.reason : undefined}
                  >
                    ✦ AI 生成章纲
                  </Button>
                  <Button variant="primary" onClick={() => void savePlan()}>
                    保存
                  </Button>
                </div>
              }
            >
              {error ? <p className="mb-3 text-[12px] text-[#e79aa6]">{error}</p> : null}
              {gates?.plan.ok === false ? (
                <div className="mb-3 rounded-md border border-[#6b4a22] bg-[#2a2012] px-3 py-2 text-[12px] leading-6 text-[#e6b96a]">
                  ⛔ {gates.plan.reason}
                </div>
              ) : null}
              {streaming ? (
                <pre className="mb-3 max-h-32 overflow-auto whitespace-pre-wrap rounded-md border border-[#2c323c] bg-[#12141a] p-2 text-[11px] leading-5 text-[#6d7686]">
                  {streaming}
                </pre>
              ) : null}

              <div className="mb-3 rounded-md border border-[#2c323c] bg-[#14161a] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] tracking-[0.2em] text-[#5f6878]">这一章的节奏角色</span>
                  <Select value={chapterRole} onChange={(e) => setChapterRole(e.target.value)} className="w-40">
                    <option value="">未定</option>
                    {CHAPTER_ROLES.map((r) => (
                      <option key={r.key} value={r.key}>
                        {r.label}
                      </option>
                    ))}
                  </Select>
                  <span className="text-[11px] text-[#8b93a1]">
                    {CHAPTER_ROLES.find((r) => r.key === chapterRole)?.desc ?? '选了角色，生成章纲与写正文都会按它控制强度'}
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-6 text-[#5f6878]">
                  配额：连续两章不能都爆发；爆发前后各要一章喘息或余波；每 10 章爆发不超过 3 章；
                  喘息+余波不少于三分之一。章章都在升级，读者会麻木。
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="本章目标"
                  action={
                    <AiOptimizeButton
                      target={{
                        targetType: 'chapter_plan',
                        targetId: activeChapter.id,
                        field: 'goal',
                        fieldLabel: '本章目标',
                        currentValue: goal,
                        projectId,
                        platform: project?.platformCode ?? null,
                      }}
                      onApply={(v) => applyAi('goal', v)}
                    />
                  }
                >
                  <Textarea rows={2} value={goal} onChange={(e) => setGoal(e.target.value)} />
                </Field>
                <Field
                  label="核心冲突"
                  action={
                    <AiOptimizeButton
                      target={{
                        targetType: 'chapter_plan',
                        targetId: activeChapter.id,
                        field: 'conflict',
                        fieldLabel: '核心冲突',
                        currentValue: conflict,
                        projectId,
                        platform: project?.platformCode ?? null,
                      }}
                      onApply={(v) => applyAi('conflict', v)}
                    />
                  }
                >
                  <Textarea rows={2} value={conflict} onChange={(e) => setConflict(e.target.value)} />
                </Field>
                <Field label="目标字数">
                  <Input
                    type="number"
                    value={targetWords}
                    onChange={(e) => setTargetWords(e.target.value)}
                  />
                </Field>
                <Field label="埋设伏笔">
                  <Input value={plant} onChange={(e) => setPlant(e.target.value)} />
                </Field>
                <Field label="回收伏笔">
                  <Input value={payoff} onChange={(e) => setPayoff(e.target.value)} />
                </Field>
                <Field label="备注" wide>
                  <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
                </Field>
              </div>

              <div className="mt-4">
                <div className="mb-2 flex items-center gap-2">
                  <span className="text-[12px] text-[#8b93a1]">场景 · {scenes.length}</span>
                  <div className="flex-1" />
                  <Button variant="ghost" onClick={addScene}>
                    ＋ 添加场景
                  </Button>
                </div>
                {scenes.length === 0 ? (
                  <EmptyHint>还没有场景。点「AI 生成章纲」自动展开，或手动添加。</EmptyHint>
                ) : (
                  <div className="flex flex-col gap-2">
                    {scenes.map((s, i) => (
                      <div key={i} className="rounded-md border border-[#21262f] bg-[#14161a] p-3">
                        <div className="mb-2 flex items-center gap-2">
                          <span className="text-[11px] text-[#5f6878]">场景 {i + 1}</span>
                          <div className="flex-1" />
                          <Button
                            variant="ghost"
                            onClick={() => setScenes(scenes.filter((_, j) => j !== i))}
                          >
                            删除
                          </Button>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <Input
                            placeholder="场景名"
                            value={s.name}
                            onChange={(e) => updateScene(i, { name: e.target.value })}
                          />
                          <Input
                            placeholder="地点"
                            value={s.location}
                            onChange={(e) => updateScene(i, { location: e.target.value })}
                          />
                          <Input
                            type="number"
                            placeholder="字数"
                            value={s.wordTarget ?? ''}
                            onChange={(e) =>
                              updateScene(i, { wordTarget: e.target.value ? Number(e.target.value) : undefined })
                            }
                          />
                          <Input
                            className="col-span-3"
                            placeholder="出场人物，用、分隔"
                            value={s.characters.join('、')}
                            onChange={(e) =>
                              updateScene(i, {
                                characters: e.target.value
                                  .split(/[、,，\s]+/)
                                  .map((x) => x.trim())
                                  .filter(Boolean),
                              })
                            }
                          />
                          <Textarea
                            className="col-span-3"
                            rows={3}
                            placeholder="情节节拍，每行一条"
                            value={s.beats.join('\n')}
                            onChange={(e) =>
                              updateScene(i, {
                                beats: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean),
                              })
                            }
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>
        ) : (
          <EmptyHint>左边选一章开始规划</EmptyHint>
        )}
      </div>

      <RefPicker
        open={refPickerOpen}
        projectId={projectId}
        defaultChapterId={activeId}
        onClose={() => setRefPickerOpen(false)}
        onChanged={async () => {
          if (activeId != null) await loadPlan(activeId)
        }}
      />

      <AiRewriteDialog
        open={rewriteTarget != null}
        title={rewriteTarget?.title ?? ''}
        description="只改这一季的季名、简介和主线。可以补充想改的点，再点分析优化；确认写入才会覆盖。不会删除任何章节。"
        current={rewriteTarget?.current ?? ''}
        projectId={projectId}
        hint="补充这一季想改的点"
        placeholder="例如：主题更拧、主线加压、季末要给出阶段性结果、章数调到 12 章……（可不填，直接点分析优化）"
        onClose={() => setRewriteTarget(null)}
        onApply={async (v) => {
          if (rewriteTarget) await rewriteTarget.apply(v)
        }}
      />
    </div>
  )
}
