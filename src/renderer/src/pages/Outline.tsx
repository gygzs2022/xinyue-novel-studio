import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  ChapterView,
  GeneratedOutline,
  OutlineView,
  VolumeRecommendation,
  VolumeView,
} from '../../../preload'
import { Badge, Button, Card, EmptyHint, Field, Input, Textarea } from '../components/ui'
import { workTypeDef } from '../../../shared/workTypes'
import { AiRewriteDialog } from '../components/AiRewriteDialog'
import { useProject } from './ProjectLayout'
import { PipelineNav } from '../components/PipelineNav'

function ChapterRow(props: {
  chapter: ChapterView
  onSave: (patch: { title: string; oneLine: string }) => void
  onDelete: () => void
}) {
  const [title, setTitle] = useState(props.chapter.title)
  const [oneLine, setOneLine] = useState(props.chapter.oneLine ?? '')
  useEffect(() => {
    setTitle(props.chapter.title)
    setOneLine(props.chapter.oneLine ?? '')
  }, [props.chapter])
  return (
    <div className="mb-1 flex items-center gap-2">
      <Input
        className="w-56 shrink-0"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => props.onSave({ title, oneLine })}
      />
      <Input
        value={oneLine}
        placeholder="一句话梗概"
        onChange={(e) => setOneLine(e.target.value)}
        onBlur={() => props.onSave({ title, oneLine })}
      />
      <Button variant="ghost" onClick={props.onDelete}>
        ✕
      </Button>
    </div>
  )
}

function VolumeRow(props: {
  volume: VolumeView
  active: boolean
  onSelect: () => void
  onSave: (patch: { title: string; summary: string }) => void
  onDelete: () => void
}) {
  const [title, setTitle] = useState(props.volume.title)
  useEffect(() => setTitle(props.volume.title), [props.volume])
  return (
    <div
      className={
        'group mb-1 flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1.5 ' +
        (props.active ? 'border-[#4a5570] bg-[#242a36]' : 'border-[#21262f] bg-[#161920] hover:bg-[#1b1f27]')
      }
      onClick={props.onSelect}
    >
      <span className="w-5 shrink-0 text-[11px] text-[#5f6878]">{props.volume.sortOrder + 1}</span>
      <Input
        className="min-w-0 flex-1"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => props.onSave({ title, summary: props.volume.summary ?? '' })}
        onClick={(e) => e.stopPropagation()}
      />
      <span
        title={
          '已写 ' +
          props.volume.chapters.length +
          ' 章' +
          (props.volume.plannedChapters ? '，计划 ' + props.volume.plannedChapters + ' 章' : '')
        }
        className="shrink-0 whitespace-nowrap text-[11px] text-[#5b646f]"
      >
        {props.volume.chapters.length}
        {props.volume.plannedChapters ? '/' + props.volume.plannedChapters : ''}
      </span>
      <button
        type="button"
        title="删除卷"
        className="shrink-0 text-[11px] text-[#5f6878] opacity-0 transition-opacity hover:text-[#e79aa6] group-hover:opacity-100"
        onClick={(e) => {
          e.stopPropagation()
          props.onDelete()
        }}
      >
        ✕
      </button>
    </div>
  )
}

export default function OutlinePage() {
  const { project, reload } = useProject()
  const projectId = project?.id ?? 0

  const [outline, setOutline] = useState<OutlineView>({ volumes: [], loose: [] })
  const [activeVol, setActiveVol] = useState<number | null>(null)
  const [rec, setRec] = useState<VolumeRecommendation | null>(null)
  const [volumeCount, setVolumeCount] = useState(3)
  const [genChapterVol, setGenChapterVol] = useState<number | null>(null)
  const [showLoose, setShowLoose] = useState(false)
  const [preview, setPreview] = useState<GeneratedOutline | null>(null)
  const [streaming, setStreaming] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [rewriteTarget, setRewriteTarget] = useState<{
    title: string
    current: string
    apply: (v: string) => Promise<void>
  } | null>(null)
  const [msg, setMsg] = useState('')
  const reqRef = useRef('')

  const flash = (t: string): void => {
    setMsg(t)
    window.setTimeout(() => setMsg(''), 2000)
  }

  const load = useCallback(async () => {
    if (!projectId) return
    const next = await window.xinyue?.outlineList(projectId)
    if (next) {
      setOutline(next)
      setActiveVol((cur) =>
        cur != null && next.volumes.some((v) => v.id === cur) ? cur : (next.volumes[0]?.id ?? null)
      )
    }
  }, [projectId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const off = window.xinyue?.onDelta(({ requestId, delta }) => {
      if (requestId !== reqRef.current) return
      setStreaming((prev) => prev + delta)
    })
    return () => off?.()
  }, [])

  const wt = workTypeDef(project?.workType)
  const flatChapters = outline.volumes.flatMap((v) => v.chapters).concat(outline.loose)
  const implicitVolumeId = outline.volumes[0]?.id ?? null
  const activeVolume = outline.volumes.find((v) => v.id === activeVol) ?? null

  const doNormalize = async (): Promise<void> => {
    if (!projectId) return
    const ok = window.confirm(
      '把全书的章节顺序按「卷序 → 卷内季序 → 章原来的顺序」重排一遍，然后重新编号。\n\n' +
        '只动顺序和章号，不动正文、不动每章属于哪一卷哪一季。\n' +
        '当前 ' +
        flatChapters.length +
        ' 章。要整理吗？'
    )
    if (!ok) return
    setError('')
    try {
      const r = await window.xinyue?.outlineNormalizeOrder(projectId)
      await load()
      if (r) flash('章序已整理：' + r.total + ' 章，移动 ' + r.moved + ' 章')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const doPurgeLoose = async (): Promise<void> => {
    if (!projectId) return
    const n = outline.loose.length
    const ok = window.confirm(
      '清理「未分卷」里的历史残章：共 ' + n + ' 章。\n\n' +
        '只删没有正文、没有章纲、没有复盘记录的（这些是反复重新生成卷纲留下的旧条目）；\n' +
        '写过字的、有章纲的、有复盘的一律保留。删掉的章无法恢复。\n\n' +
        '确定要清理吗？'
    )
    if (!ok) return
    setError('')
    setBusy(true)
    try {
      const r = await window.xinyue?.outlinePurgeLoose(projectId)
      await load()
      if (r) flash('已清理 ' + r.removed + ' 章残章，保留 ' + r.kept + ' 章（有正文或有记录）')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const doRecommend = async (): Promise<void> => {
    const requestId = 'rec-' + Date.now()
    reqRef.current = requestId
    setStreaming('')
    setError('')
    setBusy(true)
    try {
      const r = await window.xinyue?.outlineRecommend(requestId, projectId)
      if (r) {
        setRec(r)
        setVolumeCount(r.recommendedVolumes)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const doGenerate = async (): Promise<void> => {
    const requestId = 'gen-' + Date.now()
    reqRef.current = requestId
    setStreaming('')
    setError('')
    setPreview(null)
    setBusy(true)
    try {
      const r = await window.xinyue?.outlineGenerate(requestId, projectId, wt.hasVolumes ? volumeCount : 1, wt.hasVolumes ? (rec?.volumes ?? []) : [])
      if (r) setPreview(r)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  /** 大纲分批：只展开某一卷的章节。 */
  const doGenChapters = async (v: VolumeView): Promise<void> => {
    const replaceExisting = v.chapters.length > 0
    if (replaceExisting && !window.confirm('这一卷已经有 ' + v.chapters.length + ' 章。重新生成会覆盖这些章节（已有正文不会丢失，但章节会重建），确定吗？')) return
    const requestId = 'och-' + Date.now()
    reqRef.current = requestId
    setError('')
    setGenChapterVol(v.id)
    setBusy(true)
    try {
      const r = await window.xinyue?.outlineGenerateChapters(requestId, { projectId, volumeId: v.id })
      if (!r?.chapters?.length) {
        setError('模型没有返回章节')
        return
      }
      const next = await window.xinyue?.outlineAppendChapters(projectId, v.id, r.chapters, replaceExisting)
      if (next) setOutline(next)
      flash('已生成 ' + r.chapters.length + ' 章')
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setGenChapterVol(null)
      setBusy(false)
    }
  }

  const applyPreview = async (): Promise<void> => {
    if (!preview) return
    if (!window.confirm('应用后会按新卷纲重建分卷。\n\n已有章节不会被删除：卷名对得上的会挂到新卷上，对不上的会变成「未分卷」。\n\n应用之后，选中某一卷，点左上角的「✦ 生成本卷章节」逐步展开。确定吗？')) return
    await window.xinyue?.outlineApply(projectId, preview)
    setPreview(null)
    setStreaming('')
    await load()
    await reload()
    flash('大纲已应用')
  }

  const openVolumeRewrite = (v: VolumeView): void => {
    setRewriteTarget({
      title: 'AI · ' + v.title,
      current:
        '卷名：' +
        v.title +
        String.fromCharCode(10) +
        '本卷梗概：' +
        (v.summary ?? '（没写梗概）') +
        String.fromCharCode(10) +
        '结构：' +
        v.chapters.length +
        ' 章',
      apply: async (next: string) => {
        const lines = next
          .split(String.fromCharCode(10))
          .map((x) => x.trim())
          .filter(Boolean)
        let title = v.title
        const rest: string[] = []
        for (const line of lines) {
          if (/^(卷名|书名)[：:]/.test(line)) {
            title = line.replace(/^(卷名|书名)[：:]\s*/, '')
          } else {
            rest.push(line.replace(/^(本卷梗概|梗概|简介)[：:]\s*/, ''))
          }
        }
        await saveVolume(v, {
          title: title || v.title,
          summary: rest.join(String.fromCharCode(10)) || (v.summary ?? ''),
        })
        await load()
      },
    })
  }

  const addVolume = async (): Promise<void> => {
    await window.xinyue?.volumeSave({ projectId, title: '新卷' })
    await load()
  }

  const saveVolume = async (v: VolumeView, patch: { title: string; summary: string }): Promise<void> => {
    if (patch.title === v.title && patch.summary === (v.summary ?? '')) return
    await window.xinyue?.volumeSave({ id: v.id, projectId, title: patch.title, summary: patch.summary })
    await load()
  }

  const deleteVolume = async (v: VolumeView): Promise<void> => {
    if (!window.confirm('删除卷「' + v.title + '」？卷下章节会变成未分卷，不会被删除。')) return
    await window.xinyue?.volumeDelete(v.id)
    await load()
    await reload()
  }

  const moveToActiveVolume = async (c: ChapterView): Promise<void> => {
    if (!activeVolume) return
    await window.xinyue?.chapterSave({
      id: c.id,
      projectId,
      volumeId: activeVolume.id,
      title: c.title,
      oneLine: c.oneLine ?? '',
      status: c.status,
    })
    await load()
    await reload()
  }

  const moveAllLoose = async (): Promise<void> => {
    if (!activeVolume) return
    const n = outline.loose.length
    if (!n) return
    if (
      !window.confirm(
        '把未分卷的 ' + n + ' 章全部并入「第 ' + (activeVolume.sortOrder + 1) + ' 卷 · ' + activeVolume.title + '」？\n\n只改归属，不删任何章节；并在列表末尾追加。',
      )
    )
      return
    for (const c of outline.loose) {
      await window.xinyue?.chapterSave({
        id: c.id,
        projectId,
        volumeId: activeVolume.id,
        title: c.title,
        oneLine: c.oneLine ?? '',
        status: c.status,
      })
    }
    await load()
    await reload()
    setShowLoose(false)
    flash('已并入 ' + n + ' 章')
  }

  const autoDistributeLoose = async (): Promise<void> => {
    const n = outline.loose.length
    if (!n) return
    if (
      !window.confirm(
        '把 ' +
          n +
          ' 章未分卷的章节，按各卷「计划章数」依次摊进各卷？\n\n只改归属，不删章节、不改正文；每卷已有的章节不动，只补到计划章数为止。摊不下的会继续留在「未分卷」。',
      )
    )
      return
    setBusy(true)
    try {
      const res = await window.xinyue?.outlineDistributeLoose(projectId)
      await load()
      await reload()
      setShowLoose(false)
      const parts = (res?.perVolume ?? []).filter((x) => x.moved > 0).map((x) => x.title + ' +' + x.moved)
      flash('已分摊 ' + (res?.moved ?? 0) + ' 章' + (parts.length ? '（' + parts.join('，') + '）' : ''))
    } finally {
      setBusy(false)
    }
  }

  const addChapter = async (): Promise<void> => {
    await window.xinyue?.chapterSave({ projectId, volumeId: wt.hasVolumes ? activeVol : implicitVolumeId, title: '新章节', oneLine: '' })
    await load()
    await reload()
  }

  const saveChapter = async (c: ChapterView, patch: { title: string; oneLine: string }): Promise<void> => {
    if (patch.title === c.title && patch.oneLine === (c.oneLine ?? '')) return
    await window.xinyue?.chapterSave({
      id: c.id,
      projectId,
      volumeId: c.volumeId,
      title: patch.title,
      oneLine: patch.oneLine,
      status: c.status,
    })
    await load()
  }

  const deleteChapter = async (c: ChapterView): Promise<void> => {
    if (!window.confirm('删除章节「' + c.title + '」？')) return
    await window.xinyue?.chapterDelete(c.id)
    await load()
    await reload()
  }

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b border-[#242933] px-6 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {wt.hasVolumes ? (
            <>
              <Button onClick={() => void doRecommend()} disabled={busy}>
                ✦ AI 推荐卷数
              </Button>
              <span className="text-[12px] text-[#6d7686]">生成</span>
              <Input
                className="w-16"
                type="number"
                value={volumeCount}
                onChange={(e) => setVolumeCount(Math.max(1, Number(e.target.value) || 1))}
              />
              <span className="text-[12px] text-[#6d7686]">卷</span>
            </>
          ) : (
            <Badge tone="muted">{wt.label}</Badge>
          )}
          <Button variant="primary" onClick={() => void doGenerate()} disabled={busy}>
            ✦ 生成卷纲
          </Button>
          <div className="flex-1" />
          {msg ? <span className="text-[11px] text-[#7fca9b]">{msg}</span> : null}
          {busy ? (
            <Button variant="ghost" onClick={() => void window.xinyue?.cancelChat(reqRef.current)}>
              停止
            </Button>
          ) : null}
          {flatChapters.length > 0 ? (
            <Button variant="ghost" onClick={() => void doNormalize()} disabled={busy}>
              整理章序
            </Button>
          ) : null}
          <Badge tone="muted">{flatChapters.length} 章</Badge>
        </div>

        {error ? <p className="mt-2 text-[12px] text-[#e79aa6]">{error}</p> : null}

        {rec && !preview ? (
          <div className="mt-3 rounded-md border border-[#2c323c] bg-[#171a20] p-3">
            <div className="flex items-center gap-3">
              <Badge tone="ok">推荐 {rec.recommendedVolumes} 卷</Badge>
              {rec.totalChapters ? <Badge tone="muted">共约 {rec.totalChapters} 章</Badge> : null}
              <span className="text-[12px] text-[#8b93a1]">{rec.reason}</span>
            </div>
            {rec.volumes?.length ? (
              <ul className="mt-2 flex flex-col gap-1">
                {rec.volumes.map((v, i) => (
                  <li key={i} className="text-[12px] text-[#6d7686]">
                    {i + 1}. {v.title}
                    {v.chapters ? ' · 约 ' + v.chapters + ' 章' : ''}
                    {v.summary ? ' —— ' + v.summary : ''}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {streaming && !preview ? (
          <pre className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap rounded-md border border-[#2c323c] bg-[#12141a] p-3 text-[11px] leading-5 text-[#6d7686]">
            {streaming}
          </pre>
        ) : null}

        {preview ? (
          <div className="mt-3 rounded-md border border-[#4a5570] bg-[#171a20] p-3">
            <div className="flex items-center gap-3">
              <Badge tone="ok">卷纲已生成</Badge>
              <span className="text-[12px] text-[#c3c9d4]">
                {preview.volumes.length} 卷 / 计划约{' '}
                {preview.volumes.reduce((sum, v) => sum + (v.chapterCount ?? v.chapters?.length ?? 0), 0)} 章
              </span>
              <div className="flex-1" />
              <Button variant="primary" onClick={() => void applyPreview()}>
                应用这份卷纲
              </Button>
              <Button variant="ghost" onClick={() => setPreview(null)}>
                放弃
              </Button>
            </div>
            <p className="mt-1.5 text-[11px] leading-5 text-[#6d7686]">
              应用之后，再去每卷点「✦章」展开具体章节。
              <span className="text-[#5f6878]">已有章节不会被删除。</span>
            </p>
            <div className="mt-2 max-h-56 overflow-auto">
              {preview.volumes.map((v, i) => {
                // 保险起见：老格式带 chapters，新格式只有 chapterCount，两种都要能显示
                const chapters = v.chapters ?? []
                const total = v.chapterCount ?? chapters.length
                return (
                  <div key={i} className="mb-2">
                    <div className="text-[12px] text-[#c3c9d4]">
                      {v.title} <span className="text-[#5f6878]">（计划约 {total} 章）</span>
                    </div>
                    {v.summary ? <div className="text-[11px] text-[#6d7686]">{v.summary}</div> : null}
                    {chapters.length ? (
                      <ul className="mt-1 flex flex-col gap-0.5">
                        {chapters.slice(0, 8).map((c, j) => (
                          <li key={j} className="text-[11px] text-[#5f6878]">
                            {c.title}
                            {c.oneLine ? ' —— ' + c.oneLine : ''}
                          </li>
                        ))}
                        {chapters.length > 8 ? (
                          <li className="text-[11px] text-[#4d5666]">… 还有 {chapters.length - 8} 章</li>
                        ) : null}
                      </ul>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}
      </div>

      <div className={'grid min-h-0 flex-1 ' + (wt.hasVolumes ? 'grid-cols-[300px_1fr]' : 'grid-cols-1')}>
        {wt.hasVolumes ? (
        <div className="flex min-h-0 flex-col border-r border-[#242933] bg-[#161920]">
          <div className="flex items-center gap-2 border-b border-[#242933] px-3 py-2.5">
            <span className="text-[12px] tracking-[0.2em] text-[#6d7686]">分卷</span>
            <div className="flex-1" />
            <Button variant="ghost" title="新增一卷" onClick={() => void addVolume()}>
              ＋
            </Button>
          </div>

          {activeVolume ? (
            <div className="border-b border-[#242933] px-2 py-2">
              <div className="rounded-md border border-[#2c323c] bg-[#12141a] p-2">
                <div className="mb-2 truncate text-[11px] text-[#8b93a1]" title={activeVolume.title}>
                  当前：第 {activeVolume.sortOrder + 1} 卷 · {activeVolume.title}
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    className="flex-1 !px-2 !py-1 !text-[12px]"
                    disabled={genChapterVol === activeVolume.id}
                    title={
                      activeVolume.chapters.length
                        ? '重新生成本卷章节（覆盖本卷已有章节，正文不会被删）'
                        : '按卷梗概展开成本卷的章节目录'
                    }
                    onClick={() => void doGenChapters(activeVolume)}
                  >
                    {genChapterVol === activeVolume.id ? '生成中…' : '✦ 生成本卷章节'}
                  </Button>
                  <Button
                    className="!px-2 !py-1 !text-[12px]"
                    title="AI 优化这一卷的卷名与梗概"
                    onClick={() => openVolumeRewrite(activeVolume)}
                  >
                    ✦ 优化卷
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
          <div className="min-h-0 flex-1 overflow-auto p-2">
            {outline.volumes.map((v) => (
              <VolumeRow
                key={v.id}
                volume={v}
                active={activeVol === v.id}
                onSelect={() => setActiveVol(v.id)}
                onSave={(patch) => void saveVolume(v, patch)}
                onDelete={() => void deleteVolume(v)}
              />
            ))}
            {outline.volumes.length === 0 ? <EmptyHint>还没有分卷</EmptyHint> : null}
          </div>
          {outline.loose.length ? (
            <div className="flex items-center gap-2 border-t border-[#242933] px-3 py-2">
              <button
                type="button"
                className={
                  'text-[11px] underline-offset-2 hover:underline ' +
                  (showLoose ? 'text-[#9aa3b2]' : 'text-[#6d7686]')
                }
                title="这些章节没有挂在任何一卷上（比如重新应用卷纲后卷名对不上的）。点开可以逐章并入当前卷。"
                onClick={() => setShowLoose(!showLoose)}
              >
                未分卷章节：{outline.loose.length}
                {showLoose ? '（收起）' : '（查看）'}
              </button>
            </div>
          ) : null}
        </div>

        ) : null}

        <div className="flex min-h-0 flex-col">
          <div className="flex items-center gap-2 border-b border-[#242933] px-4 py-2.5">
            <span className="text-[12px] tracking-[0.2em] text-[#6d7686]">
              {showLoose
                ? '未分卷章节 · 共 ' + outline.loose.length
                : wt.hasVolumes
                  ? activeVolume
                    ? activeVolume.title + ' · 章节'
                    : '章节'
                  : wt.label + ' · 全部'}
            </span>
            <div className="flex-1" />
            {showLoose ? (
              <>
                <Button variant="ghost" onClick={() => setShowLoose(false)}>
                  返回本卷
                </Button>
                <Button onClick={() => void autoDistributeLoose()} disabled={busy || !outline.volumes.length}>
                  按计划章数分摊
                </Button>
                <Button onClick={() => void moveAllLoose()} disabled={!activeVolume}>
                  全部并入当前卷
                </Button>
                <Button variant="ghost" onClick={() => void doPurgeLoose()} disabled={busy}>
                  清理残章
                </Button>
              </>
            ) : (
              <Button variant="ghost" onClick={() => void addChapter()} disabled={!activeVol}>
                ＋ 新增章节
              </Button>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-4">
            {showLoose ? (
              outline.loose.length ? (
                outline.loose.map((c) => (
                  <div key={c.id} className="flex items-center gap-2 border-b border-[#1e222a] py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] text-[#c8cedb]">{c.title}</div>
                      {c.oneLine ? (
                        <div className="truncate text-[11px] text-[#6d7686]">{c.oneLine}</div>
                      ) : null}
                    </div>
                    <Button
                      variant="ghost"
                      className="!px-2 !py-1 !text-[12px]"
                      disabled={!activeVolume}
                      title={activeVolume ? '并入「' + activeVolume.title + '」' : '先在左边选一卷'}
                      onClick={() => void moveToActiveVolume(c)}
                    >
                      并入本卷
                    </Button>
                  </div>
                ))
              ) : (
                <EmptyHint>没有未分卷的章节</EmptyHint>
              )
            ) : (wt.hasVolumes ? activeVolume : { chapters: flatChapters, title: wt.label }) ? (
              (wt.hasVolumes ? activeVolume?.chapters ?? [] : flatChapters).length ? (
                (wt.hasVolumes ? activeVolume?.chapters ?? [] : flatChapters).map((c) => (
                  <ChapterRow
                    key={c.id}
                    chapter={c}
                    onSave={(patch) => void saveChapter(c, patch)}
                    onDelete={() => void deleteChapter(c)}
                  />
                ))
              ) : (
                <div className="flex flex-col items-start gap-3">
                  <EmptyHint>这一卷还没有章节</EmptyHint>
                  {activeVolume ? (
                    <Button
                      variant="primary"
                      disabled={genChapterVol === activeVolume.id}
                      onClick={() => void doGenChapters(activeVolume)}
                    >
                      {genChapterVol === activeVolume.id ? '生成中…' : '✦ 按这一卷的梗概生成章节'}
                    </Button>
                  ) : null}
                </div>
              )
            ) : (
              <EmptyHint>
                还没有分卷。
                <br />
                可以先点「AI 推荐卷数」看看建议，或者直接「＋」手动建卷。
              </EmptyHint>
            )}
          </div>
        </div>
      </div>

      {project ? (
        <PipelineNav
          step="outline"
          project={project}
          hint="大纲定了就可以去规划页分季、再去写章"
        />
      ) : null}

      <AiRewriteDialog
        open={rewriteTarget != null}
        title={rewriteTarget?.title ?? ''}
        description="只改这一卷的卷名和梗概。可以补充想改的点，再点分析优化；确认写入才会覆盖。章节结构不会被改动。"
        current={rewriteTarget?.current ?? ''}
        projectId={projectId}
        hint="补充这一卷想改的点"
        placeholder="例如：这一卷结尾要留更大的悬念、把主角的转折提前、梗概写得更像作品简介……"
        onClose={() => setRewriteTarget(null)}
        onApply={async (v) => {
          if (rewriteTarget) await rewriteTarget.apply(v)
        }}
      />
    </div>
  )
}
