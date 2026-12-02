// 本章约束清单。
//
// 流程是「AI 先生成 → 作者确认才生效」：清单没确认之前，「生成章纲」是禁用的。
// 这不是为了卡人，而是因为 AI 写偏最常见的原因就是动笔前没说清「必须发生什么、绝对不能发生什么」。
import { useCallback, useEffect, useState } from 'react'
import type { ChapterConstraint, ConstraintView } from '../../../preload'
import { Badge, Button, Card, EmptyHint, Field, Input, Textarea } from './ui'

/** 数组字段在界面上按「一行一条」编辑，比动态增删输入框好用。 */
function linesToArray(text: string): string[] {
  return text
    .split(String.fromCharCode(10))
    .map((s) => s.replace(/^[-·•]s*/, '').trim())
    .filter(Boolean)
}
function arrayToLines(arr?: string[]): string {
  return (arr ?? []).join(String.fromCharCode(10))
}

export interface ConstraintPanelProps {
  projectId: number
  chapterId: number
  /** 清单变化后通知外面刷新门控 */
  onChanged: () => void
}

export function ConstraintPanel({ projectId, chapterId, onChanged }: ConstraintPanelProps) {
  const [view, setView] = useState<ConstraintView | null>(null)
  const [draft, setDraft] = useState<ChapterConstraint>({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)

  const load = useCallback(async () => {
    const v = await window.xinyue?.constraintGet(chapterId)
    setView(v ?? null)
    setDraft(v?.payload ?? {})
    setEditing(false)
  }, [chapterId])

  useEffect(() => {
    void load()
  }, [load])

  const generate = async (): Promise<void> => {
    const requestId = 'ct-' + Date.now()
    setBusy('正在生成约束清单…')
    setError('')
    try {
      await window.xinyue?.constraintGenerate(requestId, projectId, chapterId)
      await load()
      onChanged()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const saveAndConfirm = async (confirm: boolean): Promise<void> => {
    setBusy(confirm ? '正在确认…' : '正在保存…')
    setError('')
    try {
      await window.xinyue?.constraintSave(projectId, chapterId, draft, confirm)
      await load()
      onChanged()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const confirmed = view?.confirmed === true

  return (
    <Card
      className="mb-4"
      title="本章约束清单"
      actions={
        <div className="flex items-center gap-2">
          {view ? (
            confirmed ? (
              <Badge tone="ok">已确认</Badge>
            ) : (
              <Badge tone="warn">待确认</Badge>
            )
          ) : null}
          {busy ? <span className="text-[11px] text-[#8b93a1]">{busy}</span> : null}
          {view ? (
            <Button variant="ghost" onClick={() => void generate()} disabled={!!busy}>
              重新生成
            </Button>
          ) : (
            <Button onClick={() => void generate()} disabled={!!busy}>
              ✦ 生成约束清单
            </Button>
          )}
          {view && !confirmed ? (
            <Button variant="primary" onClick={() => void saveAndConfirm(true)} disabled={!!busy}>
              确认这份清单
            </Button>
          ) : null}
          {confirmed ? (
            <Button variant="ghost" onClick={() => setEditing((v) => !v)}>
              {editing ? '收起修改' : '修改'}
            </Button>
          ) : null}
        </div>
      }
    >
      {error ? <p className="mb-2 text-[12px] text-[#e79aa6]">{error}</p> : null}

      {!view ? (
        <EmptyHint>
          动笔前先把这一章「必须发生 / 绝对不能发生 / 停在哪」定下来。
          AI 先生成一版，你确认之后才能生成章纲 ——{' '}
          <span className="text-[#8b93a1]">没确认的清单不会生效</span>。
        </EmptyHint>
      ) : editing || !confirmed ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="字数范围">
            <Input value={draft.wordRange ?? ''} onChange={(e) => setDraft({ ...draft, wordRange: e.target.value })} />
          </Field>
          <Field label="时间锚点" hint="故事内时间，以及与上一章隔了多久">
            <Input value={draft.timeAnchor ?? ''} onChange={(e) => setDraft({ ...draft, timeAnchor: e.target.value })} />
          </Field>
          <Field label="必须发生" hint="一行一条">
            <Textarea
              rows={4}
              value={arrayToLines(draft.mustHappen)}
              onChange={(e) => setDraft({ ...draft, mustHappen: linesToArray(e.target.value) })}
            />
          </Field>
          <Field label="绝对不能发生" hint="一行一条。抢后面的情节、角色提前知道、伏笔一次性揭开都写这里">
            <Textarea
              rows={4}
              value={arrayToLines(draft.mustNotHappen)}
              onChange={(e) => setDraft({ ...draft, mustNotHappen: linesToArray(e.target.value) })}
            />
          </Field>
          <Field label="出场角色" hint="一行一个，或在同一行用、分隔">
            <Textarea
              rows={2}
              value={arrayToLines(draft.cast)}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  cast: e.target.value
                    .split(/[、,，\n]/)
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
            />
          </Field>
          <Field label="章末钩子类型">
            <Input value={draft.hookType ?? ''} onChange={(e) => setDraft({ ...draft, hookType: e.target.value })} />
          </Field>
          <Field label="停笔点" wide hint="这一章写到哪儿为止">
            <Textarea rows={2} value={draft.stopPoint ?? ''} onChange={(e) => setDraft({ ...draft, stopPoint: e.target.value })} />
          </Field>
          <Field label="章尾要留下的新债" wide>
            <Textarea rows={2} value={draft.newDebt ?? ''} onChange={(e) => setDraft({ ...draft, newDebt: e.target.value })} />
          </Field>
          {confirmed ? (
            <div className="col-span-2 flex gap-2">
              <Button variant="primary" onClick={() => void saveAndConfirm(true)} disabled={!!busy}>
                保存修改
              </Button>
              <Button variant="ghost" onClick={() => setEditing(false)}>
                取消
              </Button>
            </div>
          ) : (
            <div className="col-span-2 flex gap-2">
              <Button onClick={() => void saveAndConfirm(false)} disabled={!!busy}>
                保存草稿
              </Button>
              <Button variant="primary" onClick={() => void saveAndConfirm(true)} disabled={!!busy}>
                确认这份清单
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2 text-[12px] leading-6">
          <div>
            <span className="text-[#5f6878]">字数范围：</span>
            <span className="text-[#c3c9d4]">{view.payload.wordRange || '（未填）'}</span>
          </div>
          <div>
            <span className="text-[#5f6878]">时间锚点：</span>
            <span className="text-[#c3c9d4]">{view.payload.timeAnchor || '（未填）'}</span>
          </div>
          <div>
            <span className="text-[#5f6878]">必须发生：</span>
            <ul className="mt-1 list-disc pl-5 text-[#c3c9d4]">
              {(view.payload.mustHappen ?? []).map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </div>
          <div>
            <span className="text-[#e0b98a]">绝对不能发生：</span>
            <ul className="mt-1 list-disc pl-5 text-[#c3c9d4]">
              {(view.payload.mustNotHappen ?? []).map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </div>
          <div>
            <span className="text-[#5f6878]">出场角色：</span>
            <span className="text-[#c3c9d4]">{(view.payload.cast ?? []).join('、') || '（未填）'}</span>
          </div>
          <div>
            <span className="text-[#5f6878]">停笔点：</span>
            <span className="text-[#c3c9d4]">{view.payload.stopPoint || '（未填）'}</span>
          </div>
          <div>
            <span className="text-[#5f6878]">章末钩子：</span>
            <span className="text-[#c3c9d4]">{view.payload.hookType || '（未填）'}</span>
            {view.payload.newDebt ? <span className="text-[#6d7686]"> · 新债：{view.payload.newDebt}</span> : null}
          </div>
        </div>
      )}
    </Card>
  )
}
