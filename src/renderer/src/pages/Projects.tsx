import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { ProjectInput, ProjectView } from '../../../preload'
import { PLATFORMS, PROJECT_STATUS, WRITING_MODES, platformName } from '../../../shared/platforms'
import { WORK_TYPES, workTypeDef } from '../../../shared/workTypes'
import { Badge, Button, Card, EmptyHint, Field, Input, Select, Textarea } from '../components/ui'

const EMPTY: ProjectInput = {
  title: '',
  workType: 'long',
  platformCode: 'fanqie',
  category: '男频',
  genre: '',
  synopsis: '',
  targetWords: 1000000,
  plannedVolumes: null,
  mode: 'assist',
}

function ProjectForm(props: {
  draft: ProjectInput
  onChange: (d: ProjectInput) => void
  onSubmit: () => void
  onCancel: () => void
  busy: boolean
  error: string
}) {
  const d = props.draft
  const set = (patch: Partial<ProjectInput>): void => props.onChange({ ...d, ...patch })
  return (
    <Card
      title={d.id ? '编辑作品' : '新建作品'}
      actions={
        <div className="flex items-center gap-2">
          <Button variant="primary" onClick={props.onSubmit} disabled={props.busy}>
            保存
          </Button>
          <Button variant="ghost" onClick={props.onCancel}>
            取消
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="书名">
          <Input value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="例如 长夜将明" />
        </Field>
        <Field label="目标平台" hint="影响后续的写作建议与编辑评审标准">
          <Select value={d.platformCode ?? ''} onChange={(e) => set({ platformCode: e.target.value })}>
            {PLATFORMS.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="读者向">
          <Select value={d.category ?? ''} onChange={(e) => set({ category: e.target.value })}>
            <option value="男频">男频</option>
            <option value="女频">女频</option>
            <option value="通用">通用</option>
          </Select>
        </Field>
        <Field label="题材" hint="例如 都市异能 / 玄幻升级 / 悬疑推理">
          <Input value={d.genre ?? ''} onChange={(e) => set({ genre: e.target.value })} />
        </Field>
        <Field label="作品形态">
          <Select
            value={d.workType ?? 'long'}
            onChange={(e) => {
              const t = workTypeDef(e.target.value)
              set({ workType: t.value, targetWords: t.defaultTargetWords })
            }}
          >
            {WORK_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label} —— {t.desc}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="写作模式">
          <Select value={d.mode ?? 'assist'} onChange={(e) => set({ mode: e.target.value })}>
            {WRITING_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label} —— {m.desc}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="目标字数">
          <Input
            type="number"
            value={d.targetWords ?? ''}
            onChange={(e) => set({ targetWords: e.target.value ? Number(e.target.value) : null })}
          />
        </Field>
        <Field label="一句话卖点" wide>
          <Textarea
            rows={3}
            value={d.synopsis ?? ''}
            onChange={(e) => set({ synopsis: e.target.value })}
            placeholder="先用一句话说清楚这本书讲什么、凭什么好看"
          />
        </Field>
      </div>
      {props.error ? <p className="mt-3 text-[13px] text-[#e79aa6]">{props.error}</p> : null}
      <p className="mt-3 text-[12px] leading-6 text-[#5f6878]">
        保存后会自动生成 10 个默认世界观分类（时代背景、地理势力、社会规则……），可随意增删改。
      </p>
    </Card>
  )
}

export default function ProjectsPage() {
  const navigate = useNavigate()
  const [items, setItems] = useState<ProjectView[]>([])
  const [draft, setDraft] = useState<ProjectInput | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    setItems((await window.xinyue?.projectsList()) ?? [])
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const submit = async (): Promise<void> => {
    if (!draft) return
    if (!draft.title.trim()) {
      setError('书名不能为空')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (draft.id) await window.xinyue?.projectsUpdate({ ...draft, id: draft.id })
      else await window.xinyue?.projectsCreate(draft)
      setDraft(null)
      await refresh()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (p: ProjectView): Promise<void> => {
    if (!window.confirm('删除《' + p.title + '》？该作品的所有设定、角色、章节都会一起删除，且不可恢复。')) return
    await window.xinyue?.projectsDelete(p.id)
    await refresh()
  }

  return (
    <div className="flex h-full flex-col gap-4 overflow-auto p-6">
      <header className="flex items-center gap-3">
        <h1 className="text-xl font-medium">作品</h1>
        <Badge tone="muted">{items.length} 本</Badge>
        <div className="flex-1" />
        <Button variant="primary" onClick={() => { setDraft({ ...EMPTY }); setError('') }}>
          ＋ 新建作品
        </Button>
      </header>

      {draft ? (
        <ProjectForm
          draft={draft}
          onChange={setDraft}
          onSubmit={() => void submit()}
          onCancel={() => setDraft(null)}
          busy={busy}
          error={error}
        />
      ) : null}

      {items.length === 0 && !draft ? (
        <Card>
          <EmptyHint>还没有作品。点右上角「新建作品」开始第一本。</EmptyHint>
        </Card>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {items.map((p) => (
            <Card key={p.id} className="transition-colors hover:border-[#33405a]">
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/p/' + p.id + '/brief')}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[15px] text-[#e6e8ec]">{p.title}</span>
                    <Badge tone="muted">{PROJECT_STATUS[p.status] ?? p.status}</Badge>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-[#6d7686]">
                    <span>{platformName(p.platformCode)}</span>
                    {p.category ? <span>· {p.category}</span> : null}
                    {p.genre ? <span>· {p.genre}</span> : null}
                  </div>
                  <div className="mt-3 flex items-center gap-4 text-[12px] text-[#8b93a1]">
                    <span>设定分类 {p.stats.categories}</span>
                    <span>角色 {p.stats.characters}</span>
                    <span>章节 {p.stats.chapters}</span>
                    <span>{(p.stats.words / 10000).toFixed(1)} 万字</span>
                  </div>
                </button>
                <div className="flex shrink-0 flex-col gap-1">
                  <Button variant="ghost" onClick={() => { setDraft({ ...p }); setError('') }}>
                    编辑
                  </Button>
                  <Button variant="ghost" onClick={() => void remove(p)}>
                    删除
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
