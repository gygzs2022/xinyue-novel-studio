import { useCallback, useEffect, useState } from 'react'
import type { ProjectRefView, ProjectView, RefExcerptView, RefView } from '../../../preload'
import { Badge, Button, Card, EmptyHint, Field, Input, Select, Textarea } from '../components/ui'

const DOC_TYPE_LABEL: Record<string, string> = {
  txt: 'TXT',
  md: 'Markdown',
  docx: 'Word',
  pdf: 'PDF',
  web: '网页',
  paste: '粘贴',
}

const SCOPE_LABEL: Record<string, string> = {
  project: '整本书',
  chapter: '指定章节',
  generation: '单次生成',
}

export default function RefsPage() {
  const [items, setItems] = useState<RefView[]>([])
  const [search, setSearch] = useState('')
  const [activeId, setActiveId] = useState<number | null>(null)
  const [detail, setDetail] = useState<RefView | null>(null)
  const [excerpts, setExcerpts] = useState<RefExcerptView[]>([])
  const [projects, setProjects] = useState<ProjectView[]>([])
  const [links, setLinks] = useState<ProjectRefView[]>([])

  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [tagsText, setTagsText] = useState('')
  const [expandBody, setExpandBody] = useState(false)

  const [importTab, setImportTab] = useState<'none' | 'paste' | 'url'>('none')
  const [pasteTitle, setPasteTitle] = useState('')
  const [pasteText, setPasteText] = useState('')
  const [urlText, setUrlText] = useState('')

  const [linkProject, setLinkProject] = useState<number>(0)
  const [linkScope, setLinkScope] = useState('project')
  const [linkMode, setLinkMode] = useState('excerpt')
  const [excerptDraft, setExcerptDraft] = useState<{ label: string; content: string } | null>(null)

  /** 搜索命中的正文片段：refId → 片段 */
  const [snippets, setSnippets] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const flash = (t: string): void => {
    setMsg(t)
    window.setTimeout(() => setMsg(''), 2200)
  }

  const loadList = useCallback(async () => {
    const list = (await window.xinyue?.refsList(search)) ?? []
    setItems(list)
    // 搜索时把命中的正文片段取回来 —— 只显示标题的话，用户不知道正文里哪里匹配上
    if (search.trim()) {
      const hits = (await window.xinyue?.refSearch(0, search.trim(), 50)) ?? []
      const map: Record<number, string> = {}
      for (const h of hits) map[h.refId] = h.snippet
      setSnippets(map)
    } else {
      setSnippets({})
    }
    setActiveId((cur) => (cur != null && list.some((r) => r.id === cur) ? cur : (list[0]?.id ?? null)))
  }, [search])

  useEffect(() => {
    void loadList()
  }, [loadList])

  useEffect(() => {
    void window.xinyue?.projectsList().then((ps) => {
      setProjects(ps ?? [])
      if (ps?.length) setLinkProject((cur) => cur || ps[0].id)
    })
  }, [])

  useEffect(() => {
    if (activeId == null) {
      setDetail(null)
      return
    }
    void (async () => {
      const d = await window.xinyue?.refGet(activeId)
      setDetail(d ?? null)
      setTitle(d?.title ?? '')
      setAuthor(d?.author ?? '')
      setTagsText((d?.tags ?? []).join('、'))
      setExpandBody(false)
      setExcerpts((await window.xinyue?.refExcerpts(activeId)) ?? [])
      if (d) {
        const all = (await window.xinyue?.refLinks(0)) ?? []
        void all
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId])

  useEffect(() => {
    if (!linkProject) return
    void window.xinyue?.refLinks(linkProject).then((l) => setLinks(l ?? []))
  }, [linkProject, activeId])

  const saveMeta = async (): Promise<void> => {
    if (!detail) return
    const updated = await window.xinyue?.refUpdate({
      id: detail.id,
      title,
      author,
      tags: tagsText
        .split(/[、,，\s]+/)
        .map((t) => t.trim())
        .filter(Boolean),
    })
    if (updated) setDetail(updated)
    await loadList()
    flash('已保存')
  }

  const importFiles = async (): Promise<void> => {
    setError('')
    try {
      const created = await window.xinyue?.refPickFile()
      if (created?.length) {
        await loadList()
        setActiveId(created[0].id)
        flash('已导入 ' + created.length + ' 份，正在后台生成摘要…')
        window.setTimeout(() => void loadList(), 7000)
      }
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const importPaste = async (): Promise<void> => {
    if (!pasteText.trim()) {
      setError('粘贴内容不能为空')
      return
    }
    setError('')
    const created = await window.xinyue?.refCreateText({
      title: pasteTitle.trim() || '未命名文献',
      docType: 'paste',
      content: pasteText,
    })
    setImportTab('none')
    setPasteTitle('')
    setPasteText('')
    await loadList()
    if (created) setActiveId(created.id)
    flash('已保存，正在后台生成摘要…')
    window.setTimeout(() => void loadList(), 7000)
  }

  const importUrl = async (): Promise<void> => {
    setError('')
    setBusy(true)
    try {
      const created = await window.xinyue?.refCreateUrl(urlText)
      setImportTab('none')
      setUrlText('')
      await loadList()
      if (created) setActiveId(created.id)
      flash('网页已抓取，正在后台生成摘要…')
      window.setTimeout(() => void loadList(), 7000)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const genSummary = async (): Promise<void> => {
    if (!detail) return
    setError('')
    setBusy(true)
    try {
      const r = await window.xinyue?.refSummary(detail.id)
      if (r) {
        setDetail(r.ref)
        await loadList()
        flash('摘要已生成')
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const removeRef = async (): Promise<void> => {
    if (!detail) return
    if (!window.confirm('删除文献「' + detail.title + '」？关联和摘录也会一起删掉。')) return
    await window.xinyue?.refDelete(detail.id)
    setActiveId(null)
    await loadList()
  }

  const addExcerpt = async (): Promise<void> => {
    if (!detail || !excerptDraft) return
    if (!excerptDraft.content.trim()) return
    await window.xinyue?.refExcerptSave({
      referenceId: detail.id,
      label: excerptDraft.label,
      content: excerptDraft.content,
    })
    setExcerptDraft(null)
    setExcerpts((await window.xinyue?.refExcerpts(detail.id)) ?? [])
    await loadList()
    flash('摘录已添加')
  }

  const link = async (): Promise<void> => {
    if (!detail || !linkProject) return
    await window.xinyue?.refLink({
      projectId: linkProject,
      referenceId: detail.id,
      scope: linkScope,
      injectMode: linkMode,
    })
    setLinks((await window.xinyue?.refLinks(linkProject)) ?? [])
    flash('已关联')
  }

  const unlink = async (id: number): Promise<void> => {
    await window.xinyue?.refUnlink(id)
    setLinks((await window.xinyue?.refLinks(linkProject)) ?? [])
  }

  const myLinks = links.filter((l) => l.referenceId === detail?.id)

  return (
    <div className="grid h-full grid-cols-[300px_1fr]">
      <div className="flex min-h-0 flex-col border-r border-[#242933] bg-[#161920]">
        <div className="flex flex-col gap-2 border-b border-[#242933] p-3">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索标题或正文…"
          />
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => void importFiles()}>
              导入文件
            </Button>
            <Button className="flex-1" onClick={() => setImportTab(importTab === 'paste' ? 'none' : 'paste')}>
              粘贴
            </Button>
            <Button className="flex-1" onClick={() => setImportTab(importTab === 'url' ? 'none' : 'url')}>
              网页
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-2">
          {items.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setActiveId(r.id)}
              className={
                'mb-1 block w-full rounded-md border px-2.5 py-2 text-left ' +
                (activeId === r.id
                  ? 'border-[#4a5570] bg-[#242a36]'
                  : 'border-[#21262f] bg-[#161920] hover:border-[#2c3849]')
              }
            >
              <div className="flex items-center gap-2">
                <span className="truncate text-[13px] text-[#e6e8ec]">{r.title}</span>
                <div className="flex-1" />
                <Badge tone="muted">{DOC_TYPE_LABEL[r.docType] ?? r.docType}</Badge>
              </div>
              {snippets[r.id] ? (
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-5 text-[#8b93a1]">
                  <span className="text-[#e6b96a]">正文命中：</span>
                  {snippets[r.id]}
                </p>
              ) : null}
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#5f6878]">
                <span>{r.wordCount} 字</span>
                {r.excerptCount ? <span>· {r.excerptCount} 条摘录</span> : null}
                {r.summary ? <span className="text-[#7fca9b]">· 有摘要</span> : null}
              </div>
            </button>
          ))}
          {items.length === 0 ? (
            <EmptyHint>{search ? '没有匹配的文献' : '还没有文献，用上面的按钮导入'}</EmptyHint>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 overflow-auto p-4">
        {importTab === 'paste' ? (
          <Card
            title="粘贴文献内容"
            className="mb-4"
            actions={
              <div className="flex gap-2">
                <Button variant="primary" onClick={() => void importPaste()}>
                  保存
                </Button>
                <Button variant="ghost" onClick={() => setImportTab('none')}>
                  取消
                </Button>
              </div>
            }
          >
            <div className="flex flex-col gap-3">
              <Field label="标题">
                <Input value={pasteTitle} onChange={(e) => setPasteTitle(e.target.value)} />
              </Field>
              <Field label="正文">
                <Textarea rows={10} value={pasteText} onChange={(e) => setPasteText(e.target.value)} />
              </Field>
            </div>
          </Card>
        ) : null}

        {importTab === 'url' ? (
          <Card
            title="从网页链接抓取"
            className="mb-4"
            actions={
              <div className="flex gap-2">
                <Button variant="primary" onClick={() => void importUrl()} disabled={busy}>
                  抓取
                </Button>
                <Button variant="ghost" onClick={() => setImportTab('none')}>
                  取消
                </Button>
              </div>
            }
          >
            <Field label="网页地址" hint="只抓静态 HTML，需要登录或靠 JS 渲染的页面抓不到">
              <Input value={urlText} onChange={(e) => setUrlText(e.target.value)} placeholder="https://…" />
            </Field>
          </Card>
        ) : null}

        {error ? <p className="mb-3 text-[12px] text-[#e79aa6]">{error}</p> : null}

        {detail ? (
          <div className="flex flex-col gap-4">
            <Card
              title="文献信息"
              actions={
                <div className="flex items-center gap-2">
                  {msg ? <span className="text-[11px] text-[#7fca9b]">{msg}</span> : null}
                  <Button variant="ghost" onClick={() => void removeRef()}>
                    删除
                  </Button>
                  <Button variant="primary" onClick={() => void saveMeta()}>
                    保存
                  </Button>
                </div>
              }
            >
              <div className="grid grid-cols-3 gap-3">
                <Field label="标题">
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} />
                </Field>
                <Field label="作者 / 来源">
                  <Input value={author} onChange={(e) => setAuthor(e.target.value)} />
                </Field>
                <Field label="标签" hint="用、分隔，检索时会用到">
                  <Input value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
                </Field>
              </div>
              <div className="mt-2 flex items-center gap-3 text-[11px] text-[#5f6878]">
                <Badge tone="muted">{DOC_TYPE_LABEL[detail.docType] ?? detail.docType}</Badge>
                <span>{detail.wordCount} 字</span>
                {detail.sourceUrl ? <span className="truncate">{detail.sourceUrl}</span> : null}
                {detail.sourcePath ? <span className="truncate">原件：{detail.sourcePath}</span> : null}
              </div>
            </Card>

            <Card
              title="摘要与可用要点"
              actions={
                <Button onClick={() => void genSummary()} disabled={busy}>
                  {detail.summary ? '重新生成' : '✦ 生成摘要'}
                </Button>
              }
            >
              {detail.summary ? (
                <p className="whitespace-pre-wrap text-[13px] leading-7 text-[#c3c9d4]">{detail.summary}</p>
              ) : (
                <p className="text-[12px] text-[#5f6878]">
                  还没有摘要。生成后可以在这里快速想起这份文献能用在什么地方。
                </p>
              )}
              {detail.tags.length ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {detail.tags.map((t, i) => (
                    <Badge key={i} tone="muted">
                      {t}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </Card>

            <Card
              title={'摘录 · ' + excerpts.length}
              actions={
                <Button onClick={() => setExcerptDraft({ label: '', content: '' })}>＋ 添加摘录</Button>
              }
            >
              {excerptDraft ? (
                <div className="mb-3 rounded-md border border-[#2c323c] bg-[#14161a] p-3">
                  <div className="flex flex-col gap-2">
                    <Input
                      placeholder="摘录标签，例如 追逐戏节奏"
                      value={excerptDraft.label}
                      onChange={(e) => setExcerptDraft({ ...excerptDraft, label: e.target.value })}
                    />
                    <Textarea
                      rows={4}
                      placeholder="从文献里摘出来的段落"
                      value={excerptDraft.content}
                      onChange={(e) => setExcerptDraft({ ...excerptDraft, content: e.target.value })}
                    />
                    <div className="flex gap-2">
                      <Button variant="primary" onClick={() => void addExcerpt()}>
                        保存摘录
                      </Button>
                      <Button variant="ghost" onClick={() => setExcerptDraft(null)}>
                        取消
                      </Button>
                    </div>
                  </div>
                </div>
              ) : null}

              {excerpts.length === 0 ? (
                <EmptyHint>
                  还没有摘录。摘录比整篇注入更可控 —— 写某一章时只带上相关的那两段。
                </EmptyHint>
              ) : (
                <ul className="flex flex-col gap-2">
                  {excerpts.map((e) => (
                    <li key={e.id} className="rounded-md border border-[#21262f] bg-[#14161a] px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[12px] text-[#c3c9d4]">{e.label || '未命名摘录'}</span>
                        <div className="flex-1" />
                        <Button
                          variant="ghost"
                          onClick={() =>
                            void window.xinyue?.refExcerptDelete(e.id).then(async () => {
                              setExcerpts((await window.xinyue?.refExcerpts(detail.id)) ?? [])
                              await loadList()
                            })
                          }
                        >
                          删除
                        </Button>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-[11px] leading-6 text-[#6d7686]">
                        {e.content.slice(0, 240)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="关联到作品" actions={<Button variant="primary" onClick={() => void link()}>关联</Button>}>
              <div className="grid grid-cols-3 gap-3">
                <Field label="作品">
                  <Select value={linkProject} onChange={(e) => setLinkProject(Number(e.target.value))}>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="关联范围">
                  <Select value={linkScope} onChange={(e) => setLinkScope(e.target.value)}>
                    <option value="project">整本书长期参考</option>
                    <option value="chapter">只在某一章用</option>
                  </Select>
                </Field>
                <Field label="注入方式">
                  <Select value={linkMode} onChange={(e) => setLinkMode(e.target.value)}>
                    <option value="excerpt">只注入摘录（推荐）</option>
                    <option value="full">注入全文</option>
                  </Select>
                </Field>
              </div>

              {myLinks.length ? (
                <ul className="mt-3 flex flex-col gap-2">
                  {myLinks.map((l) => (
                    <li
                      key={l.id}
                      className="flex items-center gap-3 rounded-md border border-[#21262f] bg-[#14161a] px-3 py-2 text-[12px]"
                    >
                      <span className="text-[#c3c9d4]">
                        {projects.find((p) => p.id === l.projectId)?.title ?? '未知作品'}
                      </span>
                      <Badge tone="muted">{SCOPE_LABEL[l.scope] ?? l.scope}</Badge>
                      <Badge tone="muted">{l.injectMode === 'full' ? '全文' : '摘录'}</Badge>
                      {l.enabled ? null : <Badge tone="warn">已停用</Badge>}
                      <div className="flex-1" />
                      <Button variant="ghost" onClick={() => void unlink(l.id)}>
                        取消关联
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-[11px] text-[#5f6878]">
                  关联后，这本书的「规划 → 上下文装配」里就会出现这份文献，可以勾选注入。
                </p>
              )}
            </Card>

            <Card
              title="正文"
              actions={
                <Button variant="ghost" onClick={() => setExpandBody((v) => !v)}>
                  {expandBody ? '收起' : '展开全部'}
                </Button>
              }
            >
              <pre className="whitespace-pre-wrap text-[12px] leading-6 text-[#8b93a1]">
                {expandBody ? detail.contentMd : detail.contentMd.slice(0, 2000)}
                {!expandBody && detail.contentMd.length > 2000 ? '\n…（已截断）' : ''}
              </pre>
            </Card>
          </div>
        ) : (
          <EmptyHint>从左边选一份文献，或者先导入。</EmptyHint>
        )}
      </div>
    </div>
  )
}
