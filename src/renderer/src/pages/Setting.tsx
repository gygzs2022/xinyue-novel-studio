import { useCallback, useEffect, useState } from 'react'
import type { CategoryView, EntryInput, EntryView } from '../../../preload'
import { Badge, Button, Card, EmptyHint, Field, Input, Select, Textarea } from '../components/ui'
import { AiOptimizeButton } from '../components/AiOptimize'
import { useProject } from './ProjectLayout'
import { PipelineNav } from '../components/PipelineNav'
import { usePageGenerate } from '../components/usePageGenerate'
import type { ConsolidatePlan } from '../../../preload'

const GROUP_OPTIONS = [
  { value: 'world', label: '世界观' },
  { value: 'system', label: '体系' },
  { value: 'custom', label: '自定义' },
]

type AttrRow = [string, string]

function recordToRows(rec: Record<string, string>): AttrRow[] {
  return Object.entries(rec).map(([k, v]) => [k, v] as AttrRow)
}

function rowsToRecord(rows: AttrRow[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of rows) {
    if (k.trim()) out[k.trim()] = v
  }
  return out
}

const EMPTY_ENTRY: EntryInput = {
  projectId: 0,
  categoryId: null,
  name: '',
  summary: '',
  content: '',
  aliases: [],
  attributes: {},
  importance: 3,
  locked: false,
}

export default function SettingPage() {
  const { project, reload } = useProject()
  const projectId = project?.id ?? 0

  const [categories, setCategories] = useState<CategoryView[]>([])
  const [activeCat, setActiveCat] = useState<number | null>(null)
  const [entries, setEntries] = useState<EntryView[]>([])
  const [draft, setDraft] = useState<EntryInput | null>(null)
  const [attrs, setAttrs] = useState<AttrRow[]>([])
  const [aliasesText, setAliasesText] = useState('')
  const [catDraft, setCatDraft] = useState<{ id?: number; name: string; groupType: string } | null>(null)
  const [msg, setMsg] = useState('')

  const flash = (text: string): void => {
    setMsg(text)
    window.setTimeout(() => setMsg(''), 1500)
  }

  const loadCategories = useCallback(async () => {
    if (!projectId) return
    const list = (await window.xinyue?.categoriesList(projectId)) ?? []
    setCategories(list)
    setActiveCat((cur) => (cur != null && list.some((c) => c.id === cur) ? cur : (list[0]?.id ?? null)))
  }, [projectId])

  const loadEntries = useCallback(async (categoryId: number | null) => {
    if (!projectId) return
    setEntries((await window.xinyue?.entriesList(projectId, categoryId)) ?? [])
  }, [projectId])

  useEffect(() => {
    void loadCategories()
  }, [loadCategories])

  useEffect(() => {
    if (activeCat != null) void loadEntries(activeCat)
    else setEntries([])
  }, [activeCat, loadEntries])

  const openEntry = (e: EntryView | null): void => {
    if (!e) {
      setDraft({ ...EMPTY_ENTRY, projectId, categoryId: activeCat })
      setAttrs([])
      setAliasesText('')
      return
    }
    setDraft({
      id: e.id,
      projectId,
      categoryId: e.categoryId,
      name: e.name,
      summary: e.summary,
      content: e.content,
      aliases: e.aliases,
      attributes: e.attributes,
      importance: e.importance,
      locked: e.locked,
    })
    setAttrs(recordToRows(e.attributes))
    setAliasesText(e.aliases.join('、'))
  }

  const aliasesOf = (): string[] =>
    aliasesText
      .split(/[、,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)

  const aiTarget = (field: string, label: string, current: string) => ({
    targetType: 'setting_entry',
    targetId: draft?.id ?? null,
    field,
    fieldLabel: label,
    currentValue: current,
    projectId,
  })

  const applyAi = async (field: string, value: string): Promise<void> => {
    if (!draft) return
    const before = String((draft as unknown as Record<string, unknown>)[field] ?? '')
    const next = { ...draft, [field]: value } as EntryInput
    setDraft(next)
    await window.xinyue?.entriesSave({
      ...next,
      categoryId: next.categoryId ?? activeCat,
      aliases: aliasesOf(),
      attributes: rowsToRecord(attrs),
    })
    if (next.id) {
      await window.xinyue?.revisionsRecord({
        projectId,
        targetType: 'setting_entry',
        targetId: next.id,
        field,
        before,
        after: value,
        source: 'ai_optimize',
      })
    }
    await loadEntries(activeCat)
    flash('已应用 AI 优化')
  }

  const saveEntry = async (): Promise<void> => {
    if (!draft) return
    if (!draft.name.trim()) {
      flash('条目名称不能为空')
      return
    }
    const aliases = aliasesText
      .split(/[、,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    await window.xinyue?.entriesSave({
      ...draft,
      categoryId: draft.categoryId ?? activeCat,
      aliases,
      attributes: rowsToRecord(attrs),
    })
    if (draft.categoryId == null && activeCat != null) {
      // 编辑已有条目时保持原分类
    }
    await loadEntries(activeCat)
    await loadCategories()
    setDraft(null)
    flash('条目已保存')
  }

  const deleteEntry = async (e: EntryView): Promise<void> => {
    if (!window.confirm('删除条目「' + e.name + '」？')) return
    await window.xinyue?.entriesDelete(e.id)
    await loadEntries(activeCat)
    await loadCategories()
    if (draft?.id === e.id) setDraft(null)
  }

  const saveCategory = async (): Promise<void> => {
    if (!catDraft) return
    if (!catDraft.name.trim()) {
      flash('分类名称不能为空')
      return
    }
    await window.xinyue?.categoriesSave({
      id: catDraft.id,
      projectId,
      name: catDraft.name,
      groupType: catDraft.groupType,
    })
    setCatDraft(null)
    await loadCategories()
    flash('分类已保存')
  }

  const deleteCategory = async (c: CategoryView): Promise<void> => {
    if (!window.confirm('删除分类「' + c.name + '」会同时删除它下面的 ' + c.entryCount + ' 个条目，确定吗？')) return
    await window.xinyue?.categoriesDelete(c.id)
    await loadCategories()
  }

  const move = async (index: number, delta: number): Promise<void> => {
    const next = [...categories]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    const tmp = next[index]
    next[index] = next[target]
    next[target] = tmp
    setCategories(next)
    await window.xinyue?.categoriesReorder(next.map((c) => c.id))
  }

  const restoreDefaults = async (): Promise<void> => {
    const added = await window.xinyue?.projectsSeedCategories(projectId)
    await loadCategories()
    await reload()
    flash('已补回 ' + (added ?? 0) + ' 个默认分类')
  }

  // ---- 整理重复设定 ----
  const [consolidating, setConsolidating] = useState(false)
  const [consolidatePlan, setConsolidatePlan] = useState<ConsolidatePlan | null>(null)
  const [consolidateError, setConsolidateError] = useState('')
  const [entryNames, setEntryNames] = useState<Record<number, string>>({})

  const runConsolidate = async (): Promise<void> => {
    setConsolidating(true)
    setConsolidateError('')
    try {
      const all = (await window.xinyue?.entriesList(projectId)) ?? []
      const m: Record<number, string> = {}
      for (const e of all) m[e.id] = e.name
      setEntryNames(m)
      const plan = await window.xinyue?.settingConsolidatePlan('sc-' + Date.now(), projectId)
      setConsolidatePlan(plan ?? null)
      if (!plan?.groups.length) flash('没找到可以合并的重复设定')
    } catch (e) {
      setConsolidateError((e as Error).message)
    } finally {
      setConsolidating(false)
    }
  }

  const applyConsolidate = async (): Promise<void> => {
    if (!consolidatePlan?.groups.length) return
    setConsolidating(true)
    try {
      const r = await window.xinyue?.settingConsolidateApply(projectId, consolidatePlan)
      setConsolidatePlan(null)
      await reload()
      flash('已合并 ' + (r?.removed ?? 0) + ' 条为 ' + (r?.created ?? 0) + ' 条，快照存在 backups 目录')
    } catch (e) {
      setConsolidateError((e as Error).message)
    } finally {
      setConsolidating(false)
    }
  }

  const pageGen = usePageGenerate(
    project?.id ?? 0,
    (rq, pid) => window.xinyue!.settingGenerate(rq, pid),
    async () => { await reload() },
    '设定'
  )
  return (
    <div className="flex h-full flex-col">
      <div className="grid min-h-0 flex-1 grid-cols-[230px_270px_1fr] gap-0">
      {/* 分类 */}
      <div className="flex min-h-0 flex-col border-r border-[#242933] bg-[#161920]">
        <div className="flex items-center gap-2 border-b border-[#242933] px-3 py-2.5">
          <span className="text-[12px] tracking-[0.2em] text-[#6d7686]">世界观分类</span>
          <div className="flex-1" />
          <Button
            variant="ghost"
            onClick={() => setCatDraft({ name: '', groupType: 'world' })}
            title="新增分类"
          >
            ＋
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-2">
          {categories.map((c, i) => (
            <div
              key={c.id}
              className={
                'group mb-0.5 flex items-center gap-1 rounded-md px-2 py-1.5 text-[13px] ' +
                (activeCat === c.id
                  ? 'bg-[#242a36] text-[#e6e8ec]'
                  : 'text-[#8b93a1] hover:bg-[#1d222b]')
              }
            >
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                onClick={() => setActiveCat(c.id)}
              >
                <span className="w-3 text-center text-[11px] text-[#5f6878]">{c.icon ?? '·'}</span>
                <span className="truncate">{c.name}</span>
                <span className="shrink-0 text-[11px] text-[#4d5666]">{c.entryCount}</span>
              </button>
              <button
                type="button"
                title="上移"
                className="hidden text-[11px] text-[#5f6878] hover:text-[#c3c9d4] group-hover:block"
                onClick={() => void move(i, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                title="下移"
                className="hidden text-[11px] text-[#5f6878] hover:text-[#c3c9d4] group-hover:block"
                onClick={() => void move(i, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                title="重命名"
                className="hidden text-[11px] text-[#5f6878] hover:text-[#c3c9d4] group-hover:block"
                onClick={() =>
                  setCatDraft({ id: c.id, name: c.name, groupType: c.groupType })
                }
              >
                ✎
              </button>
              <button
                type="button"
                title="删除"
                className="hidden text-[11px] text-[#5f6878] hover:text-[#e79aa6] group-hover:block"
                onClick={() => void deleteCategory(c)}
              >
                ✕
              </button>
            </div>
          ))}
          {categories.length === 0 ? <EmptyHint>还没有分类</EmptyHint> : null}
        </div>
        <div className="flex flex-col gap-2 border-t border-[#242933] p-2">
          <Button className="w-full" onClick={() => void runConsolidate()} disabled={consolidating}>
            {consolidating ? '整理中…' : '整理重复设定'}
          </Button>
          <Button className="w-full" onClick={() => void restoreDefaults()}>
            恢复默认分类
          </Button>
        </div>
      </div>

      {/* 分类表单 */}
      {catDraft ? (
        <div className="border-r border-[#242933] p-3">
          <Card title={catDraft.id ? '编辑分类' : '新增分类'}>
            <div className="flex flex-col gap-3">
              <Field label="名称">
                <Input
                  autoFocus
                  value={catDraft.name}
                  placeholder="例如 势力分布"
                  onChange={(e) => setCatDraft({ ...catDraft, name: e.target.value })}
                />
              </Field>
              <Field label="分组">
                <Select
                  value={catDraft.groupType}
                  onChange={(e) => setCatDraft({ ...catDraft, groupType: e.target.value })}
                >
                  {GROUP_OPTIONS.map((g) => (
                    <option key={g.value} value={g.value}>
                      {g.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="flex gap-2">
                <Button variant="primary" onClick={() => void saveCategory()}>
                  保存
                </Button>
                <Button variant="ghost" onClick={() => setCatDraft(null)}>
                  取消
                </Button>
              </div>
            </div>
          </Card>
        </div>
      ) : null}

      {/* 条目列表 */}
      <div className={'flex min-h-0 flex-col border-r border-[#242933] ' + (catDraft ? '' : '')}>
        <div className="flex items-center gap-2 border-b border-[#242933] px-3 py-2.5">
          <span className="text-[12px] tracking-[0.2em] text-[#6d7686]">条目</span>
          <div className="flex-1" />
          {msg ? <span className="text-[11px] text-[#7fca9b]">{msg}</span> : null}
          <Button variant="ghost" onClick={() => openEntry(null)} disabled={activeCat == null}>
            ＋
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-2">
          {entries.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => openEntry(e)}
              className={
                'mb-1 block w-full rounded-md border px-2.5 py-2 text-left transition-colors ' +
                (draft?.id === e.id
                  ? 'border-[#4a5570] bg-[#242a36]'
                  : 'border-[#21262f] bg-[#161920] hover:border-[#2c3849]')
              }
            >
              <div className="flex items-center gap-2">
                <span className="truncate text-[13px] text-[#e6e8ec]">{e.name}</span>
                {e.locked ? <Badge tone="warn">锁</Badge> : null}
                <div className="flex-1" />
                <span className="text-[11px] text-[#4d5666]">{'★'.repeat(Math.max(1, e.importance))}</span>
              </div>
              {e.summary ? (
                <p className="mt-1 line-clamp-2 text-[11px] leading-5 text-[#6d7686]">{e.summary}</p>
              ) : null}
            </button>
          ))}
          {activeCat != null && entries.length === 0 ? (
            <EmptyHint>这个分类下还没有条目，点右上角 ＋ 添加。</EmptyHint>
          ) : null}
          {activeCat == null ? <EmptyHint>先选一个分类</EmptyHint> : null}
        </div>
      </div>

      {/* 条目编辑器 */}
      <div className="min-h-0 overflow-auto p-4">
        {draft ? (
          <Card
            title={draft.id ? '编辑条目' : '新增条目'}
            actions={
              <div className="flex items-center gap-2">
                <Button variant="primary" onClick={() => void saveEntry()}>
                  保存
                </Button>
                <Button variant="ghost" onClick={() => setDraft(null)}>
                  取消
                </Button>
                {draft.id ? (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      const e = entries.find((x) => x.id === draft.id)
                      if (e) void deleteEntry(e)
                    }}
                  >
                    删除
                  </Button>
                ) : null}
              </div>
            }
          >
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="名称"
                  action={
                    <AiOptimizeButton
                      target={aiTarget('name', '条目名称', draft.name)}
                      onApply={(v) => applyAi('name', v)}
                    />
                  }
                >
                  <Input
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </Field>
                <Field label="分类">
                  <Select
                    value={draft.categoryId ?? ''}
                    onChange={(e) =>
                      setDraft({ ...draft, categoryId: Number(e.target.value) || null })
                    }
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="别名 / 称谓" hint="用于一致性检查，用、分隔" wide>
                  <Input value={aliasesText} onChange={(e) => setAliasesText(e.target.value)} />
                </Field>
                <Field
                  label="一句话摘要"
                  wide
                  action={
                    <AiOptimizeButton
                      target={aiTarget('summary', '一句话摘要', draft.summary ?? '')}
                      onApply={(v) => applyAi('summary', v)}
                    />
                  }
                >
                  <Input
                    value={draft.summary ?? ''}
                    onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                  />
                </Field>
                <Field
                  label="详情"
                  hint="支持 Markdown"
                  wide
                  action={
                    <AiOptimizeButton
                      target={aiTarget('content', '详情', draft.content ?? '')}
                      onApply={(v) => applyAi('content', v)}
                    />
                  }
                >
                  <Textarea
                    rows={10}
                    value={draft.content ?? ''}
                    onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                  />
                </Field>
                <Field label="重要度" hint="1-5，越高越常驻上下文">
                  <Select
                    value={draft.importance ?? 3}
                    onChange={(e) => setDraft({ ...draft, importance: Number(e.target.value) })}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} ★
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="锁定" hint="锁定后 AI 不得擅改">
                  <Select
                    value={draft.locked ? '1' : '0'}
                    onChange={(e) => setDraft({ ...draft, locked: e.target.value === '1' })}
                  >
                    <option value="0">不锁定</option>
                    <option value="1">锁定</option>
                  </Select>
                </Field>
              </div>

              <div>
                <div className="mb-2 flex items-center gap-2">
                  <span className="text-[12px] text-[#8b93a1]">自定义属性</span>
                  <Button variant="ghost" onClick={() => setAttrs([...attrs, ['', '']])}>
                    ＋ 添加属性
                  </Button>
                </div>
                <div className="flex flex-col gap-2">
                  {attrs.map((pair, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Input
                        className="w-44"
                        placeholder="属性名"
                        value={pair[0]}
                        onChange={(e) => {
                          const next = [...attrs]
                          next[i] = [e.target.value, pair[1]]
                          setAttrs(next)
                        }}
                      />
                      <Input
                        placeholder="属性值"
                        value={pair[1]}
                        onChange={(e) => {
                          const next = [...attrs]
                          next[i] = [pair[0], e.target.value]
                          setAttrs(next)
                        }}
                      />
                      <Button variant="ghost" onClick={() => setAttrs(attrs.filter((_, j) => j !== i))}>
                        删除
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        ) : (
          <EmptyHint>
            从中间选一个条目来编辑，或者点「＋」新建。
            <br />
            左侧分类可以自由增删改、上下排序 —— 每本书的立意不同，分类就该不一样。
          </EmptyHint>
        )}
      </div>
      </div>

      {project ? (
        <PipelineNav
          step="setting"
          project={project}
          status={pageGen.status}
          onGenerate={pageGen.run}
          hint="下一步只保存并跳到角色页；要生成角色就在那里点「✦ AI 生成角色」"
        />
      ) : null}
      {consolidatePlan ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6">
          <div className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#2c323c] bg-[#161920] shadow-2xl">
            <header className="flex shrink-0 items-center gap-3 border-b border-[#242933] px-5 py-3">
              <h3 className="text-[15px] text-[#e6e8ec]">整理重复设定</h3>
              <Badge tone="muted">
                {consolidatePlan.groups.length} 组 · 会合并掉{' '}
                {consolidatePlan.groups.reduce((a, g) => a + g.sourceIds.length - 1, 0)} 条
              </Badge>
              <div className="flex-1" />
              <button
                type="button"
                onClick={() => setConsolidatePlan(null)}
                className="rounded px-2 py-0.5 text-[18px] leading-none text-[#6d7686] hover:text-[#c3c9d4]"
              >
                ×
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-auto p-4">
              <p className="mb-3 text-[12px] leading-6 text-[#8b93a1]">
                下面是 AI 判断的重复组。<span className="text-[#c3c9d4]">点「应用合并」之前不会动任何数据</span>，
                被删掉的条目会在 backups 目录留一份快照，可以人工恢复。
              </p>
              {consolidateError ? (
                <p className="mb-3 rounded-md border border-[#5c2b34] bg-[#2a1418] px-3 py-2 text-[12px] text-[#e79aa6]">
                  {consolidateError}
                </p>
              ) : null}
              {consolidatePlan.groups.length === 0 ? (
                <p className="py-6 text-center text-[12px] text-[#5f6878]">没找到可以合并的重复设定。</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {consolidatePlan.groups.map((g, i) => (
                    <li key={i} className="rounded-md border border-[#242933] bg-[#14161a] px-3 py-2">
                      <div className="flex items-center gap-2">
                        <Badge tone="ok">{g.sourceIds.length} → 1</Badge>
                        <span className="text-[13px] text-[#e6e8ec]">{g.name}</span>
                        {g.category ? <Badge tone="muted">{g.category}</Badge> : null}
                      </div>
                      {g.summary ? <p className="mt-1 text-[11px] leading-5 text-[#8b93a1]">{g.summary}</p> : null}
                      <div className="mt-1.5 text-[11px] leading-5 text-[#5f6878]">
                        合并掉：{g.sourceIds.map((id) => entryNames[id] ?? '#' + id).join('、')}
                      </div>
                      {g.content ? (
                        <details className="mt-1.5">
                          <summary className="cursor-pointer text-[11px] text-[#6d7686]">看合并后的正文（{g.content.length} 字）</summary>
                          <div className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded border border-[#242933] bg-[#12141a] p-2 text-[11px] leading-5 text-[#8b93a1]">
                            {g.content}
                          </div>
                        </details>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <footer className="flex shrink-0 items-center gap-3 border-t border-[#242933] px-5 py-3">
              <span className="text-[11px] text-[#6d7686]">
                合并之后设定更少，注入提示词时占的位置也少 —— 正文更容易写通。
              </span>
              <div className="flex-1" />
              <Button variant="ghost" onClick={() => setConsolidatePlan(null)}>
                取消
              </Button>
              <Button
                variant="primary"
                onClick={() => void applyConsolidate()}
                disabled={consolidating || consolidatePlan.groups.length === 0}
              >
                {consolidating ? '应用中…' : '应用合并'}
              </Button>
            </footer>
          </div>
        </div>
      ) : null}

    </div>
  )
}
