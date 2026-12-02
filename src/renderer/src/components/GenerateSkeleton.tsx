// 一键生成整套骨架。
//
// 为什么要有这个：原来建档要点 5 次「AI 生成」，每次都要赌它多久能出、
// 出了不满意又要重来。这里点一次，后台按顺序跑完 5 步，界面上看得到进度。
//
// 注意：**没有合并成一次 AI 调用**。实测一本几百章的书，整套骨架的输出是 6 万多 token，
// 一次调用必然被输出上限截断。所以还是分开跑，只是把「点 5 次」变成「点 1 次」。
import { useState } from 'react'
import type { GeneratedOutline, OutlineView, VolumeView } from '../../../preload'
import { workTypeDef } from '../../../shared/workTypes'
import { Button } from './ui'

type StepKey = 'setting' | 'characters' | 'growth' | 'volumes' | 'chapters'
type StepState = 'idle' | 'running' | 'done' | 'skipped' | 'error'

interface StepDef {
  key: StepKey
  label: string
  hint: string
  optional?: boolean
}

const STEPS: StepDef[] = [
  { key: 'setting', label: '世界观设定', hint: '6-10 条核心设定' },
  { key: 'characters', label: '角色', hint: '5-8 个主要角色' },
  { key: 'growth', label: '成长体系', hint: '1 个体系，4-6 个阶位' },
  { key: 'volumes', label: '分卷大纲', hint: '只出卷，不出具体章节' },
  { key: 'chapters', label: '每卷章节', hint: '按卷展开章纲', optional: true },
]

const IDLE: Record<StepKey, StepState> = { setting: 'idle', characters: 'idle', growth: 'idle', volumes: 'idle', chapters: 'idle' }

export interface GenerateSkeletonProps {
  projectId: number
  workType: string
  plannedVolumes: number | null
  onDone: () => Promise<void> | void
  onError?: (msg: string) => void
}

export function GenerateSkeletonButton({ projectId, workType, plannedVolumes, onDone, onError }: GenerateSkeletonProps) {
  const [open, setOpen] = useState(false)
  const [running, setRunning] = useState(false)
  const [stopFlag, setStopFlag] = useState(false)
  const [states, setStates] = useState<Record<StepKey, StepState>>(IDLE)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [withChapters, setWithChapters] = useState(true)
  const [error, setError] = useState('')
  const [current, setCurrent] = useState('')

  const mark = (k: StepKey, v: StepState): void => setStates((prev) => ({ ...prev, [k]: v }))
  const note = (k: string, v: string): void => setNotes((prev) => ({ ...prev, [k]: v }))

  const reset = (): void => {
    setStates(IDLE)
    setNotes({})
    setError('')
    setCurrent('')
    setStopFlag(false)
  }

  const run = async (): Promise<void> => {
    reset()
    setRunning(true)
    const req = (p: string): string => p + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)
    try {
      setCurrent('setting')
      mark('setting', 'running')
      const s = await window.xinyue?.settingGenerate(req('sk-s'), projectId)
      mark('setting', 'done')
      note('setting', '新增 ' + (s?.created ?? 0) + ' 条' + (s?.skipped ? '，跳过重复 ' + s.skipped + ' 条' : ''))

      setCurrent('characters')
      mark('characters', 'running')
      const c = await window.xinyue?.charactersGenerate(req('sk-c'), projectId)
      mark('characters', 'done')
      note('characters', '新增 ' + (c?.created ?? 0) + ' 个')

      setCurrent('growth')
      mark('growth', 'running')
      const gr = await window.xinyue?.growthGenerate(req('sk-g'), projectId)
      mark('growth', 'done')
      note('growth', '新增 ' + (gr?.created ?? 0) + ' 个体系')

      setCurrent('volumes')
      mark('volumes', 'running')
      const wt = workTypeDef(workType)
      const count = wt.hasVolumes ? plannedVolumes || 3 : 1
      const outline = (await window.xinyue?.outlineGenerate(req('sk-o'), projectId, count, [])) as GeneratedOutline | undefined
      if (!outline?.volumes?.length) throw new Error('卷纲生成失败：模型没有返回分卷')
      await window.xinyue?.outlineApply(projectId, outline)
      mark('volumes', 'done')
      note('volumes', '生成 ' + outline.volumes.length + ' 卷')

      if (!withChapters) {
        mark('chapters', 'skipped')
        note('chapters', '未勾选')
      } else {
        setCurrent('chapters')
        mark('chapters', 'running')
        const fresh: OutlineView | undefined = await window.xinyue?.outlineList(projectId)
        const volumes: VolumeView[] = fresh?.volumes ?? []
        let total = 0
        let failed = 0
        for (let i = 0; i < volumes.length; i += 1) {
          if (stopFlag) break
          const v = volumes[i]
          note('chapters', '正在展开 ' + (i + 1) + '/' + volumes.length + ' 卷：' + v.title)
          try {
            const r = await window.xinyue?.outlineGenerateChapters(req('sk-ch'), { projectId, volumeId: v.id })
            if (r?.chapters?.length) {
              await window.xinyue?.outlineAppendChapters(projectId, v.id, r.chapters, false)
              total += r.chapters.length
            }
          } catch {
            failed += 1
          }
        }
        mark('chapters', stopFlag ? 'skipped' : 'done')
        note('chapters', '共 ' + total + ' 章' + (failed ? '，' + failed + ' 卷失败可单独重试' : '') + (stopFlag ? '（已停止）' : ''))
      }

      setCurrent('')
      await onDone()
    } catch (e) {
      const msg = (e as Error).message
      setError(msg)
      setStates((prev) => {
        const next = { ...prev }
        for (const s of STEPS) if (next[s.key] === 'running') next[s.key] = 'error'
        return next
      })
      onError?.(msg)
    } finally {
      setRunning(false)
      setCurrent('')
    }
  }

  if (!open) {
    // 后台还在跑的时候，按钮上要能看到进度，不然用户以为没动静
    if (running) {
      const doneCount = Object.values(states).filter((x) => x === 'done').length
      return (
        <Button onClick={() => setOpen(true)}>
          后台生成中 {doneCount}/{STEPS.length} —— 点开看进度
        </Button>
      )
    }
    return (
      <Button
        onClick={() => {
          reset()
          setOpen(true)
        }}
        title="按顺序生成：设定 → 角色 → 成长体系 → 分卷大纲 → 每卷章节"
      >
        ✦ 一键生成整套骨架
      </Button>
    )
  }

  const anyStarted = Object.values(states).some((x) => x !== 'idle')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6">
      <div className="flex w-full max-w-lg flex-col overflow-hidden rounded-lg border border-[#2c323c] bg-[#161920] shadow-2xl">
        <header className="flex items-center gap-3 border-b border-[#242933] px-5 py-3">
          <h3 className="text-[15px] text-[#e6e8ec]">一键生成整套骨架</h3>
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => setOpen(false)}
            title={running ? "收到后台继续跑，生成完会自己结束" : "关闭"}
            className="rounded px-2 py-0.5 text-[18px] leading-none text-[#6d7686] hover:text-[#c3c9d4]"
          >
            ×
          </button>
        </header>

        <div className="flex flex-col gap-3 p-5">
          <p className="text-[12px] leading-6 text-[#8b93a1]">
            按顺序跑完下面几步。
            <span className="text-[#c3c9d4]">每一步都是独立的 AI 调用</span>，
            所以某一步不满意，之后可以单独重生成，不用整条链重跑。
          </p>

          <ul className="flex flex-col gap-1.5">
            {STEPS.map((s) => {
              const st = states[s.key]
              const optionalOff = s.key === 'chapters' && !withChapters
              return (
                <li
                  key={s.key}
                  className={
                    'flex items-center gap-2.5 rounded-md border px-3 py-2 ' +
                    (st === 'running'
                      ? 'border-[#4a5570] bg-[#1d2331]'
                      : st === 'error'
                        ? 'border-[#5c2b34] bg-[#2a1418]'
                        : 'border-[#242933] bg-[#14161a]')
                  }
                >
                  <span className="w-4 shrink-0 text-center text-[12px]">
                    {st === 'done' ? <span className="text-[#7fca9b]">✓</span> : null}
                    {st === 'running' ? <span className="text-[#a99bff]">▶</span> : null}
                    {st === 'error' ? <span className="text-[#e79aa6]">✗</span> : null}
                    {st === 'skipped' || optionalOff ? <span className="text-[#4d5666]">–</span> : null}
                    {st === 'idle' && !optionalOff ? <span className="text-[#3f4756]">○</span> : null}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className={"text-[12px] " + (st === 'idle' ? "text-[#6d7686]" : "text-[#c3c9d4]")}>
                        {s.label}
                      </span>
                      {s.optional ? (
                        <label className="flex cursor-pointer items-center gap-1 text-[10px] text-[#5f6878]">
                          <input
                            type="checkbox"
                            checked={withChapters}
                            disabled={running}
                            onChange={(e) => setWithChapters(e.target.checked)}
                          />
                          包含
                        </label>
                      ) : null}
                    </div>
                    <div className="text-[10px] leading-4 text-[#5f6878]">{notes[s.key] || s.hint}</div>
                  </div>
                </li>
              )
            })}
          </ul>

          {error ? (
            <div className="rounded-md border border-[#5c2b34] bg-[#2a1418] px-3 py-2 text-[12px] leading-6 text-[#e79aa6]">{error}</div>
          ) : null}
          {running ? (
            <div className="text-[11px] text-[#8b93a1]">
              {current ? '正在生成：' + (STEPS.find((s) => s.key === current)?.label ?? '') + '…' : '收尾中…'}
              <span className="ml-2 text-[#5f6878]">按错了可以随时停，已生成的内容会保留</span>
            </div>
          ) : null}
        </div>

        <footer className="flex items-center gap-2 border-t border-[#242933] px-5 py-3">
          <span className="text-[11px] text-[#5f6878]">生成完不满意，可以单独重生成任意一块</span>
          <div className="flex-1" />
          {running ? (
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                收到后台
              </Button>
              <Button variant="ghost" onClick={() => setStopFlag(true)}>
                跑完这一步就停
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                关闭
              </Button>
              <Button variant="primary" onClick={() => void run()}>
                {anyStarted ? '重新生成' : '开始生成'}
              </Button>
            </>
          )}
        </footer>
      </div>
    </div>
  )
}

