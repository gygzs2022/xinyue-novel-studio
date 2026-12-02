import { useEffect, useState } from 'react'
import type { ProjectInput, TitleCandidate } from '../../../preload'
import { PLATFORMS } from '../../../shared/platforms'
import { WORK_TYPES, workTypeDef } from '../../../shared/workTypes'
import { Badge, Button, Card, Field, Input, Select, Textarea } from '../components/ui'
import { AiOptimizeButton } from '../components/AiOptimize'
import { TagField } from '../components/TagField'
import { splitTagsByKind } from '../../../shared/fanqieTags'
import { PipelineNav } from '../components/PipelineNav'
import { GenerateSkeletonButton } from '../components/GenerateSkeleton'
import { useProject } from './ProjectLayout'

export default function BriefPage() {
  const { project, reload } = useProject()
  const [draft, setDraft] = useState<ProjectInput | null>(null)
  const [candidates, setCandidates] = useState<TitleCandidate[]>([])
  const [tagsText, setTagsText] = useState('')
  const [contentText, setContentText] = useState('')
  const [msg, setMsg] = useState('')
  const [genStatus, setGenStatus] = useState('')

  useEffect(() => {
    if (!project) return
    setDraft({
      id: project.id,
      title: project.title,
      platformCode: project.platformCode,
      category: project.category,
      genre: project.genre,
      synopsis: project.synopsis,
      intro: project.intro,
      styleGuide: project.styleGuide,
      targetWords: project.targetWords,
      plannedVolumes: project.plannedVolumes,
      mode: project.mode,
      status: project.status,
    })
    setCandidates(project.titleCandidates)
    setTagsText(project.tags.join('、'))
    setContentText((project.tagsContent ?? []).join('、'))
  }, [project])

  if (!project || !draft) {
    return <div className="p-6 text-sm text-[#8b93a1]">加载中…</div>
  }

  const set = (patch: Partial<ProjectInput>): void => setDraft({ ...draft, ...patch })

  const save = async (): Promise<void> => {
    const tags = tagsText
      .split(/[、,，\s]+/)
      .map((t) => t.trim())
      .filter(Boolean)
    const tagsContent = contentText
      .split(/[、,，\s]+/)
      .map((t) => t.trim())
      .filter(Boolean)
    await window.xinyue?.projectsPatch(project.id, {
      title: draft.title,
      platformCode: draft.platformCode,
      category: draft.category,
      genre: draft.genre,
      synopsis: draft.synopsis,
      intro: draft.intro,
      styleGuide: draft.styleGuide,
      targetWords: draft.targetWords,
      plannedVolumes: draft.plannedVolumes,
      mode: draft.mode,
      tags,
      tagsContent,
      titleCandidates: candidates,
    })
    await reload()
    setMsg('已保存')
    window.setTimeout(() => setMsg(''), 1500)
  }

  const aiTarget = (field: string, label: string, current: string) => ({
    targetType: 'project',
    targetId: project.id,
    field,
    fieldLabel: label,
    currentValue: current,
    projectId: project.id,
    platform: project.platformCode,
  })

  const applyAi = async (field: string, value: string): Promise<void> => {
    const before = String((draft as unknown as Record<string, unknown>)[field] ?? '')
    setDraft((prev) => (prev ? ({ ...prev, [field]: value } as ProjectInput) : prev))
    await window.xinyue?.projectsPatch(project.id, { [field]: value })
    await window.xinyue?.revisionsRecord({
      projectId: project.id,
      targetType: 'project',
      targetId: project.id,
      field,
      before,
      after: value,
      source: 'ai_optimize',
    })
    await reload()
    setMsg('已应用 AI 优化')
    window.setTimeout(() => setMsg(''), 1500)
  }

  /** 整页级生成：按平台口味一次给出书名候选、题材、标签、卖点、简介、封面提示词、文风。 */
  const genBrief = async (): Promise<void> => {
    setGenStatus('正在生成档案建议…')
    try {
      const s = await window.xinyue?.briefSuggest('pb-' + Date.now(), {
        platformCode: project.platformCode ?? '',
        workType: project.workType,
        idea: [draft.synopsis, draft.intro].filter(Boolean).join('\n\n'),
        advice: '',
      })
      if (!s) return
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              genre: s.genre || prev.genre,
              synopsis: s.synopsis || prev.synopsis,
              intro: s.intro || prev.intro,
              styleGuide: s.styleGuide || prev.styleGuide,
            }
          : prev
      )
      { 
        // 模型给的是混在一起的一串标签，按番茄两套词表拆开分别落到两个字段
        const split = splitTagsByKind([...(s.tags ?? []), ...(s.tagsContent ?? [])])
        if (split.read.length) setTagsText(split.read.join('、'))
        if (split.content.length) setContentText(split.content.join('、'))
      }
      if (s.titles.length) setCandidates(s.titles.map((t) => ({ title: t })))
      setGenStatus('已生成，确认或修改后点右上角「保存」')
      window.setTimeout(() => setGenStatus(''), 4000)
    } catch (e) {
      setGenStatus('生成失败：' + (e as Error).message)
      window.setTimeout(() => setGenStatus(''), 9000)
    }
  }

  const useCandidate = (c: TitleCandidate): void => {
    set({ title: c.title })
    void window.xinyue?.projectsPatch(project.id, { title: c.title })
    setMsg('已采用《' + c.title + '》')
    window.setTimeout(() => setMsg(''), 1500)
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <Card
        title="作品档案"
        actions={
          <div className="flex items-center gap-2">
            {msg ? <span className="text-[11px] text-[#7fca9b]">{msg}</span> : null}
            <Button variant="primary" onClick={() => void save()}>
              保存
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="书名"
            action={
              <AiOptimizeButton target={aiTarget('title', '书名', draft.title)} onApply={(v) => applyAi('title', v)} />
            }
          >
            <Input value={draft.title} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="目标平台">
            <Select
              value={draft.platformCode ?? ''}
              onChange={(e) => set({ platformCode: e.target.value })}
            >
              {PLATFORMS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="读者向">
            <Select value={draft.category ?? ''} onChange={(e) => set({ category: e.target.value })}>
              <option value="男频">男频</option>
              <option value="女频">女频</option>
              <option value="通用">通用</option>
            </Select>
          </Field>
          <Field label="题材">
            <Input value={draft.genre ?? ''} onChange={(e) => set({ genre: e.target.value })} />
          </Field>
          <Field
            label="阅读标签"
            wide
            hint={
              draft.platformCode === 'fanqie'
                ? '番茄上架时第一个入口：主题、角色、情节每个维度最多 2 个，签约后改不了'
                : '用、分隔；读者搜索时会用到'
            }
          >
            <TagField
              value={tagsText}
              onChange={setTagsText}
              platformCode={draft.platformCode}
              kind="read"
              projectId={project.id}
            />
          </Field>
          <Field
            label="内容标签"
            wide
            hint={
              draft.platformCode === 'fanqie'
                ? '番茄上架时的第二个入口：情节、人设各最多 4 个，情感 2 个，世界观 1 个'
                : '用、分隔；这条走的是阅读平台的第二个标签入口'
            }
          >
            <TagField
              value={contentText}
              onChange={setContentText}
              platformCode={draft.platformCode}
              kind="content"
              projectId={project.id}
            />
          </Field>
          <Field label="作品形态" hint="决定流程形态与 AI 的写作指引">
            <Select
              value={draft.workType ?? 'long'}
              onChange={(e) => void applyAi('workType', e.target.value)}
            >
              {WORK_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label} —— {t.desc}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="目标字数 / 计划卷数"
            hint={workTypeDef(draft.workType).hasVolumes ? undefined : "该形态不分卷"}
          >
            <div className="flex gap-2">
              <Input
                type="number"
                value={draft.targetWords ?? ''}
                onChange={(e) => set({ targetWords: e.target.value ? Number(e.target.value) : null })}
              />
              <Input
                type="number"
                placeholder="卷数"
                value={draft.plannedVolumes ?? ''}
                onChange={(e) => set({ plannedVolumes: e.target.value ? Number(e.target.value) : null })}
              />
            </div>
          </Field>
          <Field
            label="一句话卖点"
            wide
            action={
              <AiOptimizeButton
                target={aiTarget('synopsis', '一句话卖点', draft.synopsis ?? '')}
                onApply={(v) => applyAi('synopsis', v)}
              />
            }
          >
            <Textarea
              rows={2}
              value={draft.synopsis ?? ''}
              onChange={(e) => set({ synopsis: e.target.value })}
            />
          </Field>
          <Field
            label="故事简介"
            wide
            action={
              <AiOptimizeButton
                target={aiTarget('intro', '故事简介', draft.intro ?? '')}
                onApply={(v) => applyAi('intro', v)}
              />
            }
          >
            <Textarea
              rows={6}
              value={draft.intro ?? ''}
              onChange={(e) => set({ intro: e.target.value })}
            />
          </Field>
          <Field
            label="封面提示词"
            hint="可直接投喂图像模型"
            wide
            action={
              <AiOptimizeButton
                target={aiTarget('coverPrompt', '封面提示词', project.coverPrompt ?? '')}
                onApply={(v) => applyAi('coverPrompt', v)}
              />
            }
          >
            <Textarea
              rows={4}
              value={project.coverPrompt ?? ''}
              onChange={(e) => void window.xinyue?.projectsPatch(project.id, { coverPrompt: e.target.value })}
            />
          </Field>
          <Field
            label="文风要求"
            hint="语感、人称、节奏，后续所有生成都会复用"
            wide
            action={
              <AiOptimizeButton
                target={aiTarget('styleGuide', '文风要求', draft.styleGuide ?? '')}
                onApply={(v) => applyAi('styleGuide', v)}
              />
            }
          >
            <Textarea
              rows={3}
              value={draft.styleGuide ?? ''}
              onChange={(e) => set({ styleGuide: e.target.value })}
            />
          </Field>
        </div>
      </Card>

      <Card
        title="书名候选"
        actions={
          <Button onClick={() => setCandidates([...candidates, { title: '', style: '', reason: '' }])}>
            ＋ 手动添加
          </Button>
        }
      >
        {candidates.length === 0 ? (
          <p className="text-[13px] text-[#5f6878]">
            还没有候选书名。M3.5 的「AI 优化」和后续的设定生成会往这里写候选。
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {candidates.map((c, i) => (
              <li key={i} className="flex items-center gap-2">
                <Input
                  className="w-52"
                  value={c.title}
                  placeholder="书名"
                  onChange={(e) => {
                    const next = [...candidates]
                    next[i] = { ...c, title: e.target.value }
                    setCandidates(next)
                  }}
                />
                <Input
                  className="w-40"
                  value={c.style ?? ''}
                  placeholder="风格标签"
                  onChange={(e) => {
                    const next = [...candidates]
                    next[i] = { ...c, style: e.target.value }
                    setCandidates(next)
                  }}
                />
                <Input
                  value={c.reason ?? ''}
                  placeholder="理由"
                  onChange={(e) => {
                    const next = [...candidates]
                    next[i] = { ...c, reason: e.target.value }
                    setCandidates(next)
                  }}
                />
                <Button variant="primary" onClick={() => void useCandidate(c)} disabled={!c.title.trim()}>
                  采用
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setCandidates(candidates.filter((_, j) => j !== i))}
                >
                  删除
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex items-center gap-2">
          <Button onClick={() => void save()}>保存候选列表</Button>
          <Badge tone="muted">{candidates.length} 个候选</Badge>
        </div>
      </Card>

      <Card title="一键生成整套骨架">
        <p className="mb-3 text-[12px] leading-6 text-[#8b93a1]">
          填完上面的档案，点一次就能按顺序生成
          <span className="text-[#c3c9d4]">世界观设定 → 角色 → 成长体系 → 分卷大纲 → 每卷章节</span>。
          <br />
          比一页一页点省事，而且能看到进度。
        </p>
        {project ? (
          <GenerateSkeletonButton
            projectId={project.id}
            workType={project.workType}
            plannedVolumes={project.plannedVolumes}
            onDone={async () => {
              await reload()
              setMsg('整套骨架已生成 —— 去「设定」「角色」「大纲」看看')
            }}
            onError={(m) => setMsg(m)}
          />
        ) : null}
      </Card>

      <PipelineNav
        step="brief"
        project={project}
        status={genStatus}
        onSave={() => save()}
        onGenerate={genBrief}
        hint="确认好点「下一步」直接进设定；要生成设定就在设定页点「✦ AI 生成设定」"
      />
    </div>
  )
}
