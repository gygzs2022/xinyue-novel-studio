// 从作品这一侧关联文献。
//
// 为什么要这个：博客/资料库那种「只在文献库里挂到作品上」的单向操作，作者在写作现场
// 想不起来去做。所以把入口放到规划页的「上下文装配」旁边 —— 写到哪一章就在哪一章挂。
//
// 支持两种精度：
//   · 范围：整本书 / 只在某一章（选「某一章」时必须指明是哪一章，否则关联永远不会生效）
//   · 注入：全文 / 只注入摘录（选摘录时逐条勾选）
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ChapterView, ProjectRefView, RefExcerptView, RefView } from '../../../preload'
import { Badge, Button, Input, Select } from './ui'

export interface RefPickerProps {
  open: boolean
  projectId: number
  /** 当前正在写的章节，作为「只在某一章」的默认值 */
  defaultChapterId?: number | null
  onClose: () => void
  onChanged: () => Promise<void> | void
}

const DOC_TYPE_LABEL: Record<string, string> = {
  txt: 'TXT',
  md: 'Markdown',
  docx: 'Word',
  pdf: 'PDF',
  web: '网页',
  paste: '粘贴',
}


/** 从「这一章要写什么」里抠出能拿去检索文献的关键词。 */
function keywordsOf(
  chapter: ChapterView | null,
  constraint: { payload?: { mustHappen?: string[] } } | null,
  plan: { scenes?: { name?: string; location?: string }[]; conflict?: string | null; goal?: string | null } | null
): string[] {
  const raw: string[] = []
  if (chapter?.title) raw.push(chapter.title.replace(/^第[一二三四五六七八九十百千0-9]+章[·\s:：]*/, ''))
  if (chapter?.oneLine) raw.push(chapter.oneLine)
  if (plan?.conflict) raw.push(plan.conflict)
  if (plan?.goal) raw.push(plan.goal)
  for (const s of plan?.scenes ?? []) {
    if (s.name) raw.push(s.name)
    if (s.location) raw.push(s.location)
  }
  for (const m of constraint?.payload?.mustHappen ?? []) raw.push(String(m))
  const out: string[] = []
  for (const s of raw) {
    for (const piece of String(s).split(/[，。、；：！？,.;:!?（）()\[\]「」『』《》〈〉\s—…·]+/)) {
      const t = piece.trim()
      if (t.length >= 2 && t.length <= 14 && !out.includes(t)) out.push(t)
    }
  }
  return out.slice(0, 8)
}

/**
 * 中文长句直接拿去 LIKE 搜不到东西 —— 文献里写的是「尸僵一般在死后…」，
 * 而我们的关键词是「主角去法医那儿问尸僵时间」。
 * 所以把长句切成 2–3 字的片段再去查，命中率才正常。
 */
function gramsOf(phrase: string): string[] {
  const clean = phrase.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '')
  if (clean.length < 2) return []
  if (clean.length <= 4) return [clean]
  const stop = '的了是在和与也就都而及或为以我你他她它们这那有没不要会能到去来说把被让给对从自己一个什么怎么时候'
  const out: string[] = []
  for (let n = 2; n <= 3; n += 1) {
    for (let i = 0; i + n <= clean.length; i += 1) {
      const g = clean.slice(i, i + n)
      let allStop = true
      for (const ch of g) {
        if (!stop.includes(ch)) {
          allStop = false
          break
        }
      }
      if (!allStop) out.push(g)
    }
  }
  return out
}
export function RefPicker({ open, projectId, defaultChapterId, onClose, onChanged }: RefPickerProps) {
  const [items, setItems] = useState<RefView[]>([])
  const [links, setLinks] = useState<ProjectRefView[]>([])
  const [chapters, setChapters] = useState<ChapterView[]>([])
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [scope, setScope] = useState('project')
  const [chapterId, setChapterId] = useState<number | null>(null)
  const [mode, setMode] = useState('full')
  /** 已加载的摘录：refId → 摘录列表 */
  const [excerpts, setExcerpts] = useState<Record<number, RefExcerptView[]>>({})
  /** 勾选的摘录：refId → 摘录 id 集合 */
  const [pickedExcerpts, setPickedExcerpts] = useState<Record<number, Set<number>>>({})
  /** 按本章内容推荐的文献 */
  const [recs, setRecs] = useState<{ refId: number; title: string; snippet: string; hits: string[] }[]>([])
  /** 搜索时命中的正文片段：refId → 片段 */
  const [snippets, setSnippets] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    setItems((await window.xinyue?.refsList(search)) ?? [])
    if (search.trim()) {
      const hits = (await window.xinyue?.refSearch(0, search.trim(), 50)) ?? []
      const map: Record<number, string> = {}
      for (const h of hits) map[h.refId] = h.snippet
      setSnippets(map)
    } else {
      setSnippets({})
    }
    setLinks((await window.xinyue?.refLinks(projectId)) ?? [])
    const outline = await window.xinyue?.outlineList(projectId)
    const all: ChapterView[] = []
    for (const v of outline?.volumes ?? []) all.push(...v.chapters)
    if (outline?.loose) all.push(...outline.loose)
    setChapters(all)
    setChapterId((prev) => prev ?? defaultChapterId ?? all[0]?.id ?? null)
  }, [projectId, search, defaultChapterId])

  useEffect(() => {
    if (open) void load()
  }, [open, load])


  // 按「这一章要写什么」反查已关联的文献，把命中的挑出来推荐。
  // 纯本地 LIKE 检索，不调模型、不花 token。
  useEffect(() => {
    let alive = true
    const computeRecs = async (): Promise<void> => {
      if (!open || search.trim() || chapterId == null) {
        setRecs([])
        return
      }
      const ch = chapters.find((c) => c.id === chapterId) ?? null
      const constraint = await window.xinyue?.constraintGet(chapterId)
      const plan = await window.xinyue?.planGet(chapterId)
      const phrases = keywordsOf(ch ?? null, constraint ?? null, plan ?? null)
      const kws = [...new Set(phrases.flatMap(gramsOf))].slice(0, 16)
      if (!kws.length) {
        setRecs([])
        return
      }
      const merged = new Map<number, { refId: number; title: string; snippet: string; hits: string[] }>()
      for (const kw of kws) {
        const hits = (await window.xinyue?.refSearch(projectId, kw, 5)) ?? []
        for (const h of hits) {
          const cur = merged.get(h.refId)
          if (cur) {
            if (!cur.hits.includes(kw)) cur.hits.push(kw)
          } else {
            merged.set(h.refId, { refId: h.refId, title: h.title, snippet: h.snippet, hits: [kw] })
          }
        }
      }
      if (!alive) return
      const linkedIds = new Set(links.map((l) => l.referenceId))
      setRecs(
        [...merged.values()]
          .filter((r) => !linkedIds.has(r.refId))
          .sort((a, b) => b.hits.length - a.hits.length)
          .slice(0, 5)
      )
    }
    void computeRecs()
    return () => {
      alive = false
    }
  }, [open, search, chapterId, chapters, links, projectId])
  useEffect(() => {
    if (!open) {
      setSearch('')
      setPicked(new Set())
      setMsg('')
      setExcerpts({})
      setPickedExcerpts({})
    }
  }, [open])

  const notLinked = useMemo(() => items.filter((r) => !links.some((l) => l.referenceId === r.id)), [items, links])

  if (!open) return null

  const toggle = (id: number): void => {
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
        // 需要按摘录注入时，懒加载这个文献的摘录
        if (mode === 'excerpt' && !excerpts[id]) {
          void window.xinyue?.refExcerpts(id).then((list) => {
            setExcerpts((prev2) => ({ ...prev2, [id]: list ?? [] }))
          })
        }
      }
      return next
    })
  }

  const toggleExcerpt = (refId: number, excerptId: number): void => {
    setPickedExcerpts((prev) => {
      const next = { ...prev }
      const set = new Set(next[refId] ?? [])
      if (set.has(excerptId)) set.delete(excerptId)
      else set.add(excerptId)
      next[refId] = set
      return next
    })
  }

  const link = async (): Promise<void> => {
    if (!picked.size) {
      setMsg('先选几份文献')
      return
    }
    if (scope === 'chapter' && chapterId == null) {
      setMsg('选「只在某一章用」的话，得指明是哪一章')
      return
    }
    setBusy(true)
    setMsg('')
    try {
      for (const referenceId of picked) {
        await window.xinyue?.refLink({
          projectId,
          referenceId,
          scope,
          chapterId: scope === 'chapter' ? chapterId : null,
          injectMode: mode,
          excerptIds: mode === 'excerpt' ? [...(pickedExcerpts[referenceId] ?? [])] : [],
        })
      }
      setPicked(new Set())
      setPickedExcerpts({})
      await load()
      await onChanged()
      setMsg('已关联，回到装配面板就能看到并勾选')
    } catch (e) {
      setMsg('关联失败：' + (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const unlink = async (id: number): Promise<void> => {
    await window.xinyue?.refUnlink(id)
    await load()
    await onChanged()
  }

  const chapterLabel = (id: number | null): string => {
    if (id == null) return '（未指定）'
    const idx = chapters.findIndex((c) => c.id === id)
    const c = chapters[idx]
    return c ? '第 ' + (idx + 1) + ' 章 · ' + c.title : '（已删除）'
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6">
      <div className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#2c323c] bg-[#161920] shadow-2xl">
        <header className="flex shrink-0 items-center gap-3 border-b border-[#242933] px-5 py-3">
          <h3 className="text-[15px] text-[#e6e8ec]">关联文献到这本书</h3>
          <div className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-0.5 text-[18px] leading-none text-[#6d7686] hover:text-[#c3c9d4]"
          >
            ×
          </button>
        </header>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[#242933] px-5 py-2.5">
          <Input className="min-w-[150px] flex-1" value={search} placeholder="搜索文献标题或正文…" onChange={(e) => setSearch(e.target.value)} />
          <Select value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="project">整本书长期参考</option>
            <option value="chapter">只在某一章用</option>
          </Select>
          {scope === 'chapter' ? (
            <Select value={String(chapterId ?? '')} onChange={(e) => setChapterId(Number(e.target.value))}>
              {chapters.map((c, i) => (
                <option key={c.id} value={String(c.id)}>
                  第 {i + 1} 章 · {c.title}
                </option>
              ))}
            </Select>
          ) : null}
          <Select
            value={mode}
            onChange={(e) => {
              const next = e.target.value
              setMode(next)
              // 切到「只注入摘录」时，把已选文献的摘录补加载一遍
              if (next === 'excerpt') {
                for (const id of picked) {
                  if (!excerpts[id]) void window.xinyue?.refExcerpts(id).then((list) => setExcerpts((p) => ({ ...p, [id]: list ?? [] })))
                }
              }
            }}
          >
            <option value="full">注入全文</option>
            <option value="excerpt">只注入摘录</option>
          </Select>
          <Button variant="primary" onClick={() => void link()} disabled={busy || !picked.size}>
            关联 {picked.size ? picked.size + ' 份' : ''}
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-3">
          {recs.length > 0 ? (
            <div className="mb-3 rounded-md border border-[#3d4a63] bg-[#1a1f29] p-2.5">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-[#a99bff]">✦ 按本章内容推荐</span>
                <span className="text-[10px] text-[#4d5666]">命中「{chapterLabel(chapterId)}」的标题、冲突、场景或约束里的关键词</span>
              </div>
              <ul className="flex flex-col gap-1">
                {recs.map((r) => {
                  const on = picked.has(r.refId)
                  return (
                    <li key={r.refId}>
                      <button
                        type="button"
                        onClick={() => toggle(r.refId)}
                        className={
                          'block w-full rounded border px-2 py-1.5 text-left transition-colors ' +
                            (on ? 'border-[#4a5570] bg-[#242a36]' : 'border-[#2a3342] bg-[#12141a] hover:border-[#3d4a63]')
                        }
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="shrink-0 text-[12px] text-[#a99bff]">{on ? "☑" : "☐"}</span>
                          <span className="truncate text-[12px] text-[#e6e8ec]">{r.title}</span>
                          {r.hits.slice(0, 3).map((h) => (
                            <Badge key={h} tone="muted">{h}</Badge>
                          ))}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-5 text-[#8b93a1]">{r.snippet}</p>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : null}

          {items.length === 0 ? (
            <p className="p-4 text-center text-[12px] text-[#5f6878]">
              {search ? '没有匹配的文献' : '文献库还是空的。先去「文献库」导入一些参考资料。'}
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {items.map((r) => {
                const on = picked.has(r.id)
                const linked = links.some((l) => l.referenceId === r.id)
                const ex = excerpts[r.id]
                const chosen = pickedExcerpts[r.id] ?? new Set<number>()
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => toggle(r.id)}
                      className={
                        'block w-full rounded-md border px-3 py-2 text-left transition-colors ' +
                        (on ? 'border-[#4a5570] bg-[#242a36]' : 'border-[#21262f] bg-[#14161a] hover:border-[#2c3849]')
                      }
                    >
                      <div className="flex items-center gap-2">
                        <span className={'shrink-0 text-[12px] ' + (on ? 'text-[#a99bff]' : 'text-[#3f4756]')}>{on ? '☑' : '☐'}</span>
                        <span className="truncate text-[13px] text-[#e6e8ec]">{r.title}</span>
                        <Badge tone="muted">{DOC_TYPE_LABEL[r.docType] ?? r.docType}</Badge>
                        {linked ? <Badge tone="ok">已关联</Badge> : null}
                        <div className="flex-1" />
                        <span className="shrink-0 text-[11px] text-[#5f6878]">{r.wordCount} 字</span>
                      </div>
                      {snippets[r.id] ? (
                        <p className="mt-1 line-clamp-2 text-[11px] leading-5 text-[#8b93a1]">
                          <span className="text-[#e6b96a]">正文命中：</span>
                          {snippets[r.id]}
                        </p>
                      ) : null}
                      {r.summary ? (
                        <p className="mt-1 line-clamp-2 text-[11px] leading-5 text-[#6d7686]">{r.summary}</p>
                      ) : (
                        <p className="mt-1 line-clamp-1 text-[11px] leading-5 text-[#4d5666]">{r.contentMd.slice(0, 90)}</p>
                      )}
                    </button>

                    {on && mode === 'excerpt' ? (
                      <div className="mt-1 rounded-md border border-[#2c3849] bg-[#12141a] p-2">
                        {!ex ? (
                          <p className="text-[11px] text-[#5f6878]">正在读取摘录…</p>
                        ) : ex.length === 0 ? (
                          <p className="text-[11px] text-[#5f6878]">
                            这份文献还没有摘录。不勾的话会注入它的全文；想只留精华，先去文献库给它加几条摘录。
                          </p>
                        ) : (
                          <>
                            <div className="mb-1 text-[11px] text-[#6d7686]">
                              勾选要注入的摘录（{chosen.size} / {ex.length}）
                            </div>
                            <ul className="flex flex-col gap-0.5">
                              {ex.map((e) => (
                                <li key={e.id}>
                                  <button
                                    type="button"
                                    onClick={() => toggleExcerpt(r.id, e.id)}
                                    className="flex w-full items-start gap-2 rounded px-1 py-0.5 text-left hover:bg-[#1d222b]"
                                  >
                                    <span className={'mt-0.5 shrink-0 text-[11px] ' + (chosen.has(e.id) ? 'text-[#a99bff]' : 'text-[#3f4756]')}>
                                      {chosen.has(e.id) ? '☑' : '☐'}
                                    </span>
                                    <span className="line-clamp-2 text-[11px] leading-5 text-[#8b93a1]">{e.label ? e.label + '：' : ''}{e.content}</span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </>
                        )}
                      </div>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}

          {links.length ? (
            <div className="mt-4 border-t border-[#242933] pt-3">
              <h4 className="mb-2 text-[11px] tracking-[0.2em] text-[#5f6878]">这本书已关联的 · {links.length}</h4>
              <ul className="flex flex-col gap-1">
                {links.map((l) => (
                  <li key={l.id} className="flex items-center gap-2 text-[12px]">
                    <span className="truncate text-[#c3c9d4]">{l.refTitle}</span>
                    <Badge tone="muted">{l.scope === 'project' ? '整本书' : chapterLabel(l.chapterId)}</Badge>
                    <Badge tone="muted">{l.injectMode === 'full' ? '全文' : '摘录 ' + (l.excerptIds.length || '全部')}</Badge>
                    <div className="flex-1" />
                    <Button variant="ghost" onClick={() => void unlink(l.id)}>
                      取消关联
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <footer className="flex shrink-0 items-center gap-3 border-t border-[#242933] px-5 py-3">
          <span className="text-[11px] text-[#6d7686]">
            关联之后，回到「上下文装配」把这份文献勾上，生成章纲和正文时就会带上它。
          </span>
          <div className="flex-1" />
          {msg ? <span className="text-[11px] text-[#7fca9b]">{msg}</span> : null}
          <Button onClick={onClose}>关闭</Button>
        </footer>
      </div>
    </div>
  )
}
