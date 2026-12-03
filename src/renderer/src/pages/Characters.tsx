import { useCallback, useEffect, useState } from 'react'
import type { CharacterInput, CharacterView } from '../../../preload'
import { Badge, Button, Card, EmptyHint, Field, Input, Select, Textarea } from '../components/ui'
import { AiOptimizeButton } from '../components/AiOptimize'
import { useProject } from './ProjectLayout'
import { PipelineNav } from '../components/PipelineNav'
import { usePageGenerate } from '../components/usePageGenerate'
import { NameForgeDialog } from '../components/NameForgeDialog'

const ROLE_TYPES = [
  { value: 'protagonist', label: '主角' },
  { value: 'supporting', label: '配角' },
  { value: 'antagonist', label: '反派' },
  { value: 'extra', label: '龙套' },
  { value: 'custom', label: '自定义' },
]

function roleLabel(type: string): string {
  return ROLE_TYPES.find((r) => r.value === type)?.label ?? type
}

export default function CharactersPage() {
  const { project, reload } = useProject()
  const projectId = project?.id ?? 0

  const [items, setItems] = useState<CharacterView[]>([])
  const [draft, setDraft] = useState<CharacterInput | null>(null)
  const [aliasesText, setAliasesText] = useState('')
  const [filter, setFilter] = useState<string>('all')
  const [msg, setMsg] = useState('')
  const [forgeOpen, setForgeOpen] = useState(false)

  const flash = (t: string): void => {
    setMsg(t)
    window.setTimeout(() => setMsg(''), 1500)
  }

  const load = useCallback(async () => {
    if (!projectId) return
    setItems((await window.xinyue?.charactersList(projectId)) ?? [])
  }, [projectId])

  useEffect(() => {
    void load()
  }, [load])

  const open = (c: CharacterView | null): void => {
    if (!c) {
      setDraft({ projectId, name: '', roleType: 'supporting', importance: 3, locked: false })
      setAliasesText('')
      return
    }
    setDraft({ ...c })
    setAliasesText(c.aliases.join('、'))
  }

  const aliasesOf = (): string[] =>
    aliasesText
      .split(/[、,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)

  const aiTarget = (field: string, label: string, current: string) => ({
    targetType: 'character',
    targetId: draft?.id ?? null,
    field,
    fieldLabel: label,
    currentValue: current,
    projectId,
  })

  const applyAi = async (field: string, value: string): Promise<void> => {
    if (!draft) return
    const before = String((draft as unknown as Record<string, unknown>)[field] ?? '')
    const next = { ...draft, [field]: value } as CharacterInput
    setDraft(next)
    await window.xinyue?.charactersSave({ ...next, aliases: aliasesOf() })
    if (next.id) {
      await window.xinyue?.revisionsRecord({
        projectId,
        targetType: 'character',
        targetId: next.id,
        field,
        before,
        after: value,
        source: 'ai_optimize',
      })
    }
    await load()
    flash('已应用 AI 优化')
  }

  const save = async (): Promise<void> => {
    if (!draft) return
    if (!draft.name.trim()) {
      flash('角色名不能为空')
      return
    }
    await window.xinyue?.charactersSave({
      ...draft,
      aliases: aliasesText
        .split(/[、,，\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    })
    await load()
    await reload()
    setDraft(null)
    flash('角色已保存')
  }

  const remove = async (c: CharacterView): Promise<void> => {
    if (!window.confirm('删除角色「' + c.name + '」？')) return
    await window.xinyue?.charactersDelete(c.id)
    await load()
    await reload()
    if (draft?.id === c.id) setDraft(null)
  }

  const shown = filter === 'all' ? items : items.filter((c) => c.roleType === filter)

  const pageGen = usePageGenerate(
    project?.id ?? 0,
    (rq, pid) => window.xinyue!.charactersGenerate(rq, pid),
    async () => { await reload() },
    '角色'
  )
  return (
    <div className="flex h-full flex-col">
      <div className="grid min-h-0 flex-1 grid-cols-[260px_1fr] gap-0">
      <div className="flex min-h-0 flex-col border-r border-[#242933] bg-[#161920]">
        <div className="flex items-center gap-2 border-b border-[#242933] px-3 py-2.5">
          <Select className="w-24" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">全部</option>
            {ROLE_TYPES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </Select>
          <div className="flex-1" />
          {msg ? <span className="text-[11px] text-[#7fca9b]">{msg}</span> : null}
          <Button variant="ghost" onClick={() => setForgeOpen(true)}>
            ✦ 取名
          </Button>
          <Button variant="ghost" onClick={() => open(null)}>
            ＋
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-2">
          {shown.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => open(c)}
              className={
                'mb-1 flex w-full items-center gap-2 rounded-md border px-2.5 py-2 text-left ' +
                (draft?.id === c.id
                  ? 'border-[#4a5570] bg-[#242a36]'
                  : 'border-[#21262f] bg-[#161920] hover:border-[#2c3849]')
              }
            >
              <span className="truncate text-[13px] text-[#e6e8ec]">{c.name}</span>
              <div className="flex-1" />
              <Badge tone="muted">{roleLabel(c.roleType)}</Badge>
            </button>
          ))}
          {shown.length === 0 ? <EmptyHint>还没有角色</EmptyHint> : null}
        </div>
        <div className="border-t border-[#242933] px-3 py-2 text-[11px] text-[#5f6878]">
          共 {items.length} 个角色
        </div>
      </div>

      <div className="min-h-0 overflow-auto p-4">
        {draft ? (
          <Card
            title={draft.id ? '编辑角色' : '新增角色'}
            actions={
              <div className="flex items-center gap-2">
                <Button variant="primary" onClick={() => void save()}>
                  保存
                </Button>
                <Button variant="ghost" onClick={() => setDraft(null)}>
                  取消
                </Button>
                {draft.id ? (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      const c = items.find((x) => x.id === draft.id)
                      if (c) void remove(c)
                    }}
                  >
                    删除
                  </Button>
                ) : null}
              </div>
            }
          >
            <div className="grid grid-cols-3 gap-3">
              <Field label="姓名">
                <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </Field>
              <Field label="定位">
                <Select
                  value={draft.roleType ?? 'supporting'}
                  onChange={(e) => setDraft({ ...draft, roleType: e.target.value })}
                >
                  {ROLE_TYPES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="自定义定位" hint="填了会覆盖上面的显示">
                <Input
                  value={draft.roleLabel ?? ''}
                  onChange={(e) => setDraft({ ...draft, roleLabel: e.target.value })}
                />
              </Field>
              <Field label="别名 / 称呼" wide>
                <Input value={aliasesText} onChange={(e) => setAliasesText(e.target.value)} />
              </Field>
              <Field label="重要度">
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
              <Field label="性别">
                <Input value={draft.gender ?? ''} onChange={(e) => setDraft({ ...draft, gender: e.target.value })} />
              </Field>
              <Field label="年龄">
                <Input value={draft.age ?? ''} onChange={(e) => setDraft({ ...draft, age: e.target.value })} />
              </Field>
              <Field label="身份 / 职业">
                <Input
                  value={draft.identity ?? ''}
                  onChange={(e) => setDraft({ ...draft, identity: e.target.value })}
                />
              </Field>
              <Field label="状态" hint="存活 / 死亡 / 失踪 / 潜伏…">
                <Input value={draft.status ?? ''} onChange={(e) => setDraft({ ...draft, status: e.target.value })} />
              </Field>
              <Field label="生死" hint="标了「已死亡」，硬规则审计会盯着后面每一章有没有让他出场">
                <Select
                  value={draft.lifeState ?? 'active'}
                  onChange={(e) =>
                    setDraft({ ...draft, lifeState: e.target.value as 'active' | 'dead' | 'absent' })
                  }
                >
                  <option value="active">在场</option>
                  <option value="dead">已死亡</option>
                  <option value="absent">已离场</option>
                </Select>
              </Field>
              <Field
                label="外貌"
                action={
                  <AiOptimizeButton
                    target={aiTarget('appearance', '外貌', draft.appearance ?? '')}
                    onApply={(v) => applyAi('appearance', v)}
                  />
                }
              >
                <Input
                  value={draft.appearance ?? ''}
                  onChange={(e) => setDraft({ ...draft, appearance: e.target.value })}
                />
              </Field>
              <Field
                label="目标 / 动机"
                wide
                action={
                  <AiOptimizeButton
                    target={aiTarget('goal', '目标/动机', draft.goal ?? '')}
                    onApply={(v) => applyAi('goal', v)}
                  />
                }
              >
                <Textarea
                  rows={2}
                  value={draft.goal ?? ''}
                  onChange={(e) => setDraft({ ...draft, goal: e.target.value })}
                />
              </Field>
              <Field
                label="性格"
                wide
                action={
                  <AiOptimizeButton
                    target={aiTarget('personality', '性格', draft.personality ?? '')}
                    onApply={(v) => applyAi('personality', v)}
                  />
                }
              >
                <Textarea
                  rows={3}
                  value={draft.personality ?? ''}
                  onChange={(e) => setDraft({ ...draft, personality: e.target.value })}
                />
              </Field>
              <Field
                label="背景 / 来历"
                wide
                action={
                  <AiOptimizeButton
                    target={aiTarget('background', '背景/来历', draft.background ?? '')}
                    onApply={(v) => applyAi('background', v)}
                  />
                }
              >
                <Textarea
                  rows={3}
                  value={draft.background ?? ''}
                  onChange={(e) => setDraft({ ...draft, background: e.target.value })}
                />
              </Field>
              <Field
                label="能力 / 金手指"
                wide
                action={
                  <AiOptimizeButton
                    target={aiTarget('abilities', '能力/金手指', draft.abilities ?? '')}
                    onApply={(v) => applyAi('abilities', v)}
                  />
                }
              >
                <Textarea
                  rows={3}
                  value={draft.abilities ?? ''}
                  onChange={(e) => setDraft({ ...draft, abilities: e.target.value })}
                />
              </Field>
              <Field
                label="秘密"
                action={
                  <AiOptimizeButton
                    target={aiTarget('secret', '秘密', draft.secret ?? '')}
                    onApply={(v) => applyAi('secret', v)}
                  />
                }
              >
                <Textarea
                  rows={2}
                  value={draft.secret ?? ''}
                  onChange={(e) => setDraft({ ...draft, secret: e.target.value })}
                />
              </Field>
              <Field
                label="人物弧光"
                action={
                  <AiOptimizeButton
                    target={aiTarget('arc', '人物弧光', draft.arc ?? '')}
                    onApply={(v) => applyAi('arc', v)}
                  />
                }
              >
                <Textarea
                  rows={2}
                  value={draft.arc ?? ''}
                  onChange={(e) => setDraft({ ...draft, arc: e.target.value })}
                />
              </Field>
            </div>
          </Card>
        ) : (
          <EmptyHint>从左边选一个角色来编辑，或者点「＋」新增。</EmptyHint>
        )}
      </div>
      </div>

      {forgeOpen ? (
        <NameForgeDialog
          projectId={projectId}
          onAdopted={async (r, kind) => {
            if (r.store === 'character' || kind === 'person') await load()
          }}
          onClose={() => setForgeOpen(false)}
        />
      ) : null}

      {project ? (
        <PipelineNav
          step="characters"
          project={project}
          status={pageGen.status}
          onSave={() => save()}
          onGenerate={pageGen.run}
          hint="下一步只保存并跳到成长体系页；要生成就在那里点「✦ AI 生成成长体系」"
        />
      ) : null}
    </div>
  )
}
