import { useCallback, useEffect, useState } from 'react'
import type { GrowthSystemView, GrowthTierView } from '../../../preload'
import { Badge, Button, Card, EmptyHint, Field, Input, Select, Textarea } from '../components/ui'
import { AiOptimizeButton } from '../components/AiOptimize'
import { useProject } from './ProjectLayout'
import { PipelineNav } from '../components/PipelineNav'
import { usePageGenerate } from '../components/usePageGenerate'

const KINDS = [
  { value: 'level', label: '境界 / 等级' },
  { value: 'skill', label: '技能' },
  { value: 'item', label: '装备 / 道具' },
  { value: 'resource', label: '资源' },
  { value: 'other', label: '其他' },
]

export default function GrowthPage() {
  const { project, reload } = useProject()
  const projectId = project?.id ?? 0

  const [systems, setSystems] = useState<GrowthSystemView[]>([])
  const [active, setActive] = useState<number | null>(null)
  const [sysDraft, setSysDraft] = useState<{ id?: number; name: string; kind: string; description: string } | null>(null)
  const [tierDraft, setTierDraft] = useState<{ id?: number; name: string; description: string; unlockCondition: string } | null>(null)
  const [msg, setMsg] = useState('')

  const flash = (t: string): void => {
    setMsg(t)
    window.setTimeout(() => setMsg(''), 1500)
  }

  const load = useCallback(async () => {
    if (!projectId) return
    const list = (await window.xinyue?.growthList(projectId)) ?? []
    setSystems(list)
    setActive((cur) => (cur != null && list.some((s) => s.id === cur) ? cur : (list[0]?.id ?? null)))
  }, [projectId])

  useEffect(() => {
    void load()
  }, [load])

  const current = systems.find((s) => s.id === active) ?? null

  const applySysAi = async (value: string): Promise<void> => {
    if (!sysDraft) return
    const before = sysDraft.description
    setSysDraft({ ...sysDraft, description: value })
    const list = await window.xinyue?.growthSystemSave({
      id: sysDraft.id,
      projectId,
      name: sysDraft.name,
      kind: sysDraft.kind,
      description: value,
    })
    setSystems(list ?? [])
    if (sysDraft.id) {
      await window.xinyue?.revisionsRecord({
        projectId,
        targetType: 'growth_system',
        targetId: sysDraft.id,
        field: 'description',
        before,
        after: value,
        source: 'ai_optimize',
      })
    }
    flash('已应用 AI 优化')
  }

  const applyTierAi = async (value: string): Promise<void> => {
    if (!tierDraft || active == null) return
    const before = tierDraft.description
    setTierDraft({ ...tierDraft, description: value })
    await window.xinyue?.growthTierSave({
      id: tierDraft.id,
      systemId: active,
      name: tierDraft.name,
      description: value,
      unlockCondition: tierDraft.unlockCondition,
    })
    if (tierDraft.id) {
      await window.xinyue?.revisionsRecord({
        projectId,
        targetType: 'growth_tier',
        targetId: tierDraft.id,
        field: 'description',
        before,
        after: value,
        source: 'ai_optimize',
      })
    }
    await load()
    flash('已应用 AI 优化')
  }

  const saveSystem = async (): Promise<void> => {
    if (!sysDraft) return
    if (!sysDraft.name.trim()) {
      flash('体系名称不能为空')
      return
    }
    const list = await window.xinyue?.growthSystemSave({
      id: sysDraft.id,
      projectId,
      name: sysDraft.name,
      kind: sysDraft.kind,
      description: sysDraft.description,
    })
    setSystems(list ?? [])
    setSysDraft(null)
    flash('体系已保存')
  }

  const removeSystem = async (s: GrowthSystemView): Promise<void> => {
    if (!window.confirm('删除体系「' + s.name + '」及其 ' + s.tiers.length + ' 个层级？')) return
    await window.xinyue?.growthSystemDelete(s.id)
    await load()
  }

  const saveTier = async (): Promise<void> => {
    if (!tierDraft || active == null) return
    if (!tierDraft.name.trim()) {
      flash('层级名称不能为空')
      return
    }
    await window.xinyue?.growthTierSave({
      id: tierDraft.id,
      systemId: active,
      name: tierDraft.name,
      description: tierDraft.description,
      unlockCondition: tierDraft.unlockCondition,
    })
    setTierDraft(null)
    await load()
    flash('层级已保存')
  }

  const editTier = (t: GrowthTierView): void =>
    setTierDraft({
      id: t.id,
      name: t.name,
      description: t.description ?? '',
      unlockCondition: t.unlockCondition ?? '',
    })

  const removeTier = async (t: GrowthTierView): Promise<void> => {
    await window.xinyue?.growthTierDelete(t.id)
    await load()
  }

  const pageGen = usePageGenerate(
    project?.id ?? 0,
    (rq, pid) => window.xinyue!.growthGenerate(rq, pid),
    async () => { await reload() },
    '成长体系'
  )
  return (
    <div className="flex h-full flex-col">
      <div className="grid min-h-0 flex-1 grid-cols-[240px_1fr] gap-0">
      <div className="flex min-h-0 flex-col border-r border-[#242933] bg-[#161920]">
        <div className="flex items-center gap-2 border-b border-[#242933] px-3 py-2.5">
          <span className="text-[12px] tracking-[0.2em] text-[#6d7686]">成长体系</span>
          <div className="flex-1" />
          <Button variant="ghost" onClick={() => setSysDraft({ name: '', kind: 'level', description: '' })}>
            ＋
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-2">
          {systems.map((s) => (
            <div
              key={s.id}
              className={
                'group mb-1 flex items-center gap-2 rounded-md border px-2.5 py-2 ' +
                (active === s.id
                  ? 'border-[#4a5570] bg-[#242a36]'
                  : 'border-[#21262f] bg-[#161920] hover:border-[#2c3849]')
              }
            >
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setActive(s.id)}>
                <div className="truncate text-[13px] text-[#e6e8ec]">{s.name}</div>
                <div className="text-[11px] text-[#5f6878]">
                  {KINDS.find((k) => k.value === s.kind)?.label ?? s.kind} · {s.tiers.length} 层
                </div>
              </button>
              <button
                type="button"
                title="编辑"
                className="hidden text-[11px] text-[#5f6878] hover:text-[#c3c9d4] group-hover:block"
                onClick={() =>
                  setSysDraft({
                    id: s.id,
                    name: s.name,
                    kind: s.kind,
                    description: s.description ?? '',
                  })
                }
              >
                ✎
              </button>
              <button
                type="button"
                title="删除"
                className="hidden text-[11px] text-[#5f6878] hover:text-[#e79aa6] group-hover:block"
                onClick={() => void removeSystem(s)}
              >
                ✕
              </button>
            </div>
          ))}
          {systems.length === 0 ? <EmptyHint>还没有成长体系</EmptyHint> : null}
        </div>
      </div>

      <div className="min-h-0 overflow-auto p-4">
        {sysDraft ? (
          <Card
            title={sysDraft.id ? '编辑体系' : '新增体系'}
            className="mb-4"
            actions={
              <div className="flex items-center gap-2">
                <Button variant="primary" onClick={() => void saveSystem()}>
                  保存
                </Button>
                <Button variant="ghost" onClick={() => setSysDraft(null)}>
                  取消
                </Button>
              </div>
            }
          >
            <div className="grid grid-cols-2 gap-3">
              <Field label="体系名称">
                <Input
                  value={sysDraft.name}
                  placeholder="例如 武道境界"
                  onChange={(e) => setSysDraft({ ...sysDraft, name: e.target.value })}
                />
              </Field>
              <Field label="类型">
                <Select
                  value={sysDraft.kind}
                  onChange={(e) => setSysDraft({ ...sysDraft, kind: e.target.value })}
                >
                  {KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="说明"
                wide
                action={
                  <AiOptimizeButton
                    target={{
                      targetType: 'growth_system',
                      targetId: sysDraft.id ?? null,
                      field: 'description',
                      fieldLabel: '体系说明',
                      currentValue: sysDraft.description,
                      projectId,
                    }}
                    onApply={applySysAi}
                  />
                }
              >
                <Textarea
                  rows={2}
                  value={sysDraft.description}
                  onChange={(e) => setSysDraft({ ...sysDraft, description: e.target.value })}
                />
              </Field>
            </div>
          </Card>
        ) : null}

        {current ? (
          <Card
            title={current.name + ' · 层级'}
            actions={
              <div className="flex items-center gap-2">
                {msg ? <span className="text-[11px] text-[#7fca9b]">{msg}</span> : null}
                <Button
                  onClick={() => setTierDraft({ name: '', description: '', unlockCondition: '' })}
                >
                  ＋ 添加层级
                </Button>
              </div>
            }
          >
            {tierDraft ? (
              <div className="mb-4 rounded-md border border-[#2c323c] bg-[#14161a] p-3">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="层级名称">
                    <Input
                      autoFocus
                      value={tierDraft.name}
                      onChange={(e) => setTierDraft({ ...tierDraft, name: e.target.value })}
                    />
                  </Field>
                  <Field label="突破条件">
                    <Input
                      value={tierDraft.unlockCondition}
                      onChange={(e) => setTierDraft({ ...tierDraft, unlockCondition: e.target.value })}
                    />
                  </Field>
                  <Field
                    label="说明"
                    wide
                    action={
                      <AiOptimizeButton
                        target={{
                          targetType: 'growth_tier',
                          targetId: tierDraft.id ?? null,
                          field: 'description',
                          fieldLabel: '层级说明',
                          currentValue: tierDraft.description,
                          projectId,
                        }}
                        onApply={applyTierAi}
                      />
                    }
                  >
                    <Textarea
                      rows={2}
                      value={tierDraft.description}
                      onChange={(e) => setTierDraft({ ...tierDraft, description: e.target.value })}
                    />
                  </Field>
                </div>
                <div className="mt-3 flex gap-2">
                  <Button variant="primary" onClick={() => void saveTier()}>
                    保存层级
                  </Button>
                  <Button variant="ghost" onClick={() => setTierDraft(null)}>
                    取消
                  </Button>
                </div>
              </div>
            ) : null}

            {current.tiers.length === 0 ? (
              <EmptyHint>还没有层级。点右上角「＋ 添加层级」。</EmptyHint>
            ) : (
              <ol className="flex flex-col gap-2">
                {current.tiers.map((t, i) => (
                  <li
                    key={t.id}
                    className="flex items-start gap-3 rounded-md border border-[#21262f] bg-[#14161a] px-3 py-2"
                  >
                    <span className="mt-0.5 w-6 shrink-0 text-center text-[12px] text-[#5f6878]">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] text-[#e6e8ec]">{t.name}</span>
                        {t.unlockCondition ? (
                          <Badge tone="muted">突破：{t.unlockCondition}</Badge>
                        ) : null}
                      </div>
                      {t.description ? (
                        <p className="mt-1 text-[12px] leading-5 text-[#6d7686]">{t.description}</p>
                      ) : null}
                    </div>
                    <Button variant="ghost" onClick={() => editTier(t)}>
                      编辑
                    </Button>
                    <Button variant="ghost" onClick={() => void removeTier(t)}>
                      删除
                    </Button>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        ) : (
          <EmptyHint>先新建一个成长体系，比如「武道境界」或「异能等级」。</EmptyHint>
        )}
      </div>
      </div>

      {project ? (
        <PipelineNav
          step="growth"
          project={project}
          status={pageGen.status}
          onGenerate={pageGen.run}
          hint="下一步只保存并跳到大纲页；要生成就在那里点「✦ 生成大纲」"
        />
      ) : null}
    </div>
  )
}
