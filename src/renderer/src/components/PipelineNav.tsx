// 作品流水线：作品档案 → 设定 → 角色 → 成长体系 → 大纲。
//
// 每一步提供三个动作：保存本页 / AI 生成这一页 / 下一步。
//
// 「下一步」**只保存并跳转，不做任何生成** —— 这条是作者定的：
// AI 生成有时候很慢，把它挂在「下一步」上会让人卡在跳转上白等。
// 想生成就在具体那一页点它自己的生成按钮，不想生成就直接往下走。
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { ProjectView } from '../../../preload'
import { Button } from './ui'

export type PipelineStep = 'brief' | 'setting' | 'characters' | 'growth' | 'outline'

const ORDER: PipelineStep[] = ['brief', 'setting', 'characters', 'growth', 'outline']

const LABEL: Record<PipelineStep, string> = {
  brief: '作品档案',
  setting: '设定',
  characters: '角色',
  growth: '成长体系',
  outline: '大纲',
}

/** 本页自己的整页 AI 生成。null 表示这一页用页面内的按钮生成（大纲页就是如此）。 */
const SELF_GEN: Record<PipelineStep, string | null> = {
  brief: '✦ AI 生成档案建议',
  setting: '✦ AI 生成设定',
  characters: '✦ AI 生成角色',
  growth: '✦ AI 生成成长体系',
  outline: null,
}

export interface PipelineNavProps {
  step: PipelineStep
  project: ProjectView
  /** 保存本页；返回 false 表示校验没过，不要往下走 */
  onSave?: () => Promise<boolean | void> | boolean | void
  /** 本页的整页 AI 生成 */
  onGenerate?: () => Promise<void>
  /** 生成过程中的状态文字 */
  status?: string
  hint?: string
}

export function PipelineNav({ step, project, onSave, onGenerate, status, hint }: PipelineNavProps) {
  const navigate = useNavigate()
  const { id } = useParams()
  const projectId = Number(id) || project.id
  const [busy, setBusy] = useState('')
  const [flash, setFlash] = useState('')
  const index = ORDER.indexOf(step)
  const next = ORDER[index + 1] ?? null

  const save = async (): Promise<boolean> => {
    if (!onSave) return true
    const ok = await onSave()
    return ok !== false
  }

  const saveHere = async (): Promise<void> => {
    setBusy('正在保存…')
    try {
      const ok = await save()
      if (ok) {
        setFlash('已保存')
        window.setTimeout(() => setFlash(''), 2000)
      }
    } finally {
      setBusy('')
    }
  }

  const runGenerate = async (): Promise<void> => {
    if (!onGenerate) return
    setBusy('正在生成…')
    try {
      await onGenerate()
    } finally {
      setBusy('')
    }
  }

  /** 只保存 + 跳转，不碰任何 AI。 */
  const goNext = async (): Promise<void> => {
    if (!next) return
    if (onSave) {
      setBusy('正在保存…')
      const ok = await save()
      setBusy('')
      if (!ok) return
    }
    navigate('/p/' + projectId + '/' + next)
  }

  const working = Boolean(busy)

  return (
    <div className="sticky bottom-0 z-10 border-t border-[#242933] bg-[#12141a]/95 backdrop-blur">
      <div className="flex items-center gap-1.5 px-6 py-2">
        {ORDER.map((s, i) => (
          <div key={s} className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => navigate('/p/' + projectId + '/' + s)}
              className={
                'rounded px-2 py-0.5 text-[11px] transition-colors ' +
                (i === index
                  ? 'bg-[#2f3750] text-[#dfe4f5]'
                  : i < index
                    ? 'text-[#7fca9b] hover:text-[#a8e0bb]'
                    : 'text-[#4d5666] hover:text-[#8b93a1]')
              }
            >
              {i < index ? '✓ ' : ''}
              {LABEL[s]}
            </button>
            {i < ORDER.length - 1 ? <span className="text-[10px] text-[#333a46]">→</span> : null}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3 border-t border-[#1b1f27] px-6 py-3">
        {hint ? <span className="text-[11px] text-[#5f6878]">{hint}</span> : null}
        <div className="flex-1" />
        {busy || status || flash ? (
          <span className={'text-[12px] ' + (flash && !busy ? 'text-[#7fca9b]' : 'text-[#8b93a1]')}>
            {busy || status || flash}
          </span>
        ) : null}
        {onSave ? (
          <Button variant="ghost" onClick={() => void saveHere()} disabled={working}>
            保存本页
          </Button>
        ) : null}
        {SELF_GEN[step] && onGenerate ? (
          <Button onClick={() => void runGenerate()} disabled={working}>
            {SELF_GEN[step]}
          </Button>
        ) : null}
        {next ? (
          <Button variant="primary" onClick={() => void goNext()} disabled={working}>
            下一步：{LABEL[next]} →
          </Button>
        ) : (
          <Button variant="primary" onClick={() => navigate('/p/' + projectId + '/plan')}>
            去规划页分季、写章纲 →
          </Button>
        )}
      </div>
    </div>
  )
}
