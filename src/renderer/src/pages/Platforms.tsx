import { useCallback, useEffect, useState, type JSX } from 'react'
import type { PlatformInput, PlatformView } from '../../../preload'
import type { PlatformTaste } from '../../../shared/platformTaste'
import { Badge, Button, Card, EmptyHint, Field, Input, Textarea } from '../components/ui'

function emptyDraft(): PlatformInput {
  return {
    code: '',
    name: '',
    audience: '',
    payModel: '',
    chapterWordsMin: 2000,
    chapterWordsMax: 3000,
    updateRhythm: '',
    redLines: '',
    editorTaste: '',
    hotGenres: '',
    signingThreshold: '',
    hooks: '',
    pitfalls: '',
  }
}


const HOOK_OPTIONS: { value: PlatformTaste['hook']; label: string; hint: string }[] = [
  { value: 'strong', label: '硬钩', hint: '章末必须有事发生，读者非翻下一章不可' },
  { value: 'medium', label: '软钩', hint: '情绪或疑问悬着，不强求反转' },
  { value: 'soft', label: '轻钩', hint: '点到为止，适合散文感更强的写法' },
]

/** 口味包：把平台要求落成能当场量的数字，写正文时进提示词，写完后进体检。 */
function TasteCard({ code }: { code: string }): JSX.Element {
  const [taste, setTaste] = useState<PlatformTaste | null>(null)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    let alive = true
    void (async () => {
      const t = await window.xinyue?.tasteGet(code)
      if (alive) setTaste(t ?? null)
    })()
    return () => {
      alive = false
    }
  }, [code])

  const flash = (t: string): void => {
    setMsg(t)
    window.setTimeout(() => setMsg(''), 2000)
  }

  const save = async (): Promise<void> => {
    if (!taste) return
    const saved = await window.xinyue?.tasteSave(code, taste)
    if (saved) setTaste(saved)
    flash('已保存，写正文时会用这套标准')
  }

  const reset = async (): Promise<void> => {
    if (!window.confirm('把这个平台的口味包恢复成出厂值？')) return
    const t = await window.xinyue?.tasteReset(code)
    if (t) setTaste(t)
    flash('已恢复默认')
  }

  if (!taste) return <></>
  const set = (patch: Partial<PlatformTaste>): void => setTaste({ ...taste, ...patch })

  return (
    <Card
      title="口味包（可判定的数字）"
      actions={
        <div className="flex items-center gap-2">
          {msg ? <span className="text-[11px] text-[#7fca9b]">{msg}</span> : null}
          <Button onClick={() => void reset()}>恢复默认</Button>
          <Button variant="primary" onClick={() => void save()}>
            保存口味包
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-3 gap-3">
        <Field label="转折间隔（字）" hint="每多少字要有一个转折或小冲突，0 = 不要求">
          <Input
            type="number"
            value={taste.beatEvery}
            onChange={(e) => set({ beatEvery: Number(e.target.value) || 0 })}
          />
        </Field>
        <Field label="单章爆点数" hint="本章至少几个让人「哦」一下的点">
          <div className="flex items-center gap-2">
            <Input
              type="number"
              value={taste.beatsPerChapter[0]}
              onChange={(e) => set({ beatsPerChapter: [Number(e.target.value) || 0, taste.beatsPerChapter[1]] })}
            />
            <span className="text-[11px] text-[#5f6878]">到</span>
            <Input
              type="number"
              value={taste.beatsPerChapter[1]}
              onChange={(e) => set({ beatsPerChapter: [taste.beatsPerChapter[0], Number(e.target.value) || 0] })}
            />
          </div>
        </Field>
        <Field label="单段最多几行" hint="一行按 20 字算，超了就是大段描写">
          <Input
            type="number"
            value={taste.maxParagraphLines}
            onChange={(e) => set({ maxParagraphLines: Number(e.target.value) || 1 })}
          />
        </Field>
        <Field label="对话占比 %" hint="写完后体检拿这个数比对">
          <div className="flex items-center gap-2">
            <Input
              type="number"
              value={taste.dialogueRatio[0]}
              onChange={(e) => set({ dialogueRatio: [Number(e.target.value) || 0, taste.dialogueRatio[1]] })}
            />
            <span className="text-[11px] text-[#5f6878]">到</span>
            <Input
              type="number"
              value={taste.dialogueRatio[1]}
              onChange={(e) => set({ dialogueRatio: [taste.dialogueRatio[0], Number(e.target.value) || 0] })}
            />
          </div>
        </Field>
        <Field label="章末钩子强度" wide>
          <div className="flex flex-wrap gap-1">
            {HOOK_OPTIONS.map((h) => (
              <button
                key={h.value}
                type="button"
                title={h.hint}
                onClick={() => set({ hook: h.value })}
                className={
                  'rounded border px-2 py-1 text-[12px] ' +
                  (taste.hook === h.value
                    ? 'border-[#4a5570] bg-[#2b3547] text-[#e6e8ec]'
                    : 'border-[#21262f] bg-[#161920] text-[#8b93a3] hover:border-[#2c3849]')
                }
              >
                {h.label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="口味一句话" hint="进提示词的那句总结">
          <Input value={taste.tasteLine} onChange={(e) => set({ tasteLine: e.target.value })} />
        </Field>
        <Field label="开篇额外要求" hint="一行一条，只在黄金三章用得上" wide>
          <Textarea
            rows={4}
            value={taste.openingBeats.join('\n')}
            onChange={(e) =>
              set({ openingBeats: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) })
            }
          />
        </Field>
      </div>
      <p className="mt-3 text-[11px] leading-5 text-[#5f6878]">
        这套数字会同时进两个地方：写正文的提示词（「每 500 字一个转折、对话 25-40%」），和写完之后的本土体检。
        改了这里，模型和体检单看到的就是同一个标准。
      </p>
    </Card>
  )
}

export default function PlatformsPage() {
  const [items, setItems] = useState<PlatformView[]>([])
  const [draft, setDraft] = useState<PlatformInput | null>(null)
  const [activeCode, setActiveCode] = useState<string>('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const flash = (t: string): void => {
    setMsg(t)
    window.setTimeout(() => setMsg(''), 2000)
  }

  const load = useCallback(async () => {
    const list = (await window.xinyue?.platformsList()) ?? []
    setItems(list)
    return list
  }, [])

  useEffect(() => {
    void load().then((list) => {
      if (list.length && !draft) setActiveCode(list[0].code)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load])

  const active = items.find((p) => p.code === activeCode) ?? null

  useEffect(() => {
    if (active) {
      setDraft({
        id: active.id,
        code: active.code,
        name: active.name,
        audience: active.audience,
        payModel: active.payModel,
        chapterWordsMin: active.chapterWordsMin,
        chapterWordsMax: active.chapterWordsMax,
        updateRhythm: active.updateRhythm,
        redLines: active.redLines,
        editorTaste: active.editorTaste,
        hotGenres: active.hotGenres,
        signingThreshold: active.signingThreshold,
        hooks: active.hooks,
        pitfalls: active.pitfalls,
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCode, items.length])

  const save = async (): Promise<void> => {
    if (!draft) return
    if (!draft.name.trim()) {
      setError('平台名称不能为空')
      return
    }
    setError('')
    const saved = await window.xinyue?.platformSave(draft)
    await load()
    if (saved) setActiveCode(saved.code)
    flash('已保存')
  }

  const reset = async (): Promise<void> => {
    if (!active) return
    if (!active.isBuiltin) {
      setError('这个平台不是内置档案，没有默认值可恢复')
      return
    }
    if (!window.confirm('把「' + active.name + '」恢复成出厂档案？你的修改会丢失。')) return
    await window.xinyue?.platformReset(active.code)
    await load()
    flash('已恢复默认')
  }

  const remove = async (): Promise<void> => {
    if (!active) return
    if (!window.confirm('删除平台「' + active.name + '」？')) return
    await window.xinyue?.platformDelete(active.id)
    const list = await load()
    setActiveCode(list[0]?.code ?? '')
  }

  const resetAll = async (): Promise<void> => {
    if (!window.confirm('把所有平台恢复成出厂档案？所有自定义修改会丢失。')) return
    await window.xinyue?.platformResetAll()
    await load()
    flash('已全部恢复默认')
  }

  const exportJson = async (): Promise<void> => {
    const json = await window.xinyue?.platformExport()
    if (!json) return
    try {
      await navigator.clipboard.writeText(json)
      flash('平台档案 JSON 已复制到剪贴板')
    } catch {
      setError('复制失败，请手动从控制台获取')
      console.log(json)
    }
  }

  const importJson = async (): Promise<void> => {
    const text = window.prompt('粘贴平台档案 JSON：')
    if (!text) return
    try {
      const n = await window.xinyue?.platformImport(text)
      await load()
      flash('已导入或更新 ' + (n ?? 0) + ' 个平台')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const set = (patch: Partial<PlatformInput>): void => setDraft((d) => (d ? { ...d, ...patch } : d))

  return (
    <div className="grid h-full grid-cols-[240px_1fr]">
      <div className="flex min-h-0 flex-col border-r border-[#242933] bg-[#161920]">
        <div className="flex items-center gap-2 border-b border-[#242933] px-3 py-2.5">
          <span className="text-[12px] tracking-[0.2em] text-[#6d7686]">平台库</span>
          <div className="flex-1" />
          <Button variant="ghost" onClick={() => { setDraft(emptyDraft()); setActiveCode('') }}>
            ＋
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-2">
          {items.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActiveCode(p.code)}
              className={
                'mb-1 block w-full rounded-md border px-2.5 py-2 text-left ' +
                (activeCode === p.code
                  ? 'border-[#4a5570] bg-[#242a36]'
                  : 'border-[#21262f] bg-[#161920] hover:border-[#2c3849]')
              }
            >
              <div className="flex items-center gap-2">
                <span className="truncate text-[13px] text-[#e6e8ec]">{p.name}</span>
                {p.isBuiltin ? null : <Badge tone="warn">自定义</Badge>}
              </div>
              <div className="mt-0.5 text-[11px] text-[#5f6878]">{p.audience}</div>
            </button>
          ))}
          {items.length === 0 ? <EmptyHint>平台库是空的</EmptyHint> : null}
        </div>
        <div className="flex flex-col gap-1 border-t border-[#242933] p-2">
          <Button onClick={() => void exportJson()}>导出 JSON</Button>
          <Button onClick={() => void importJson()}>导入 JSON</Button>
          <Button onClick={() => void resetAll()}>全部恢复默认</Button>
        </div>
      </div>

      <div className="min-h-0 overflow-auto p-4">
        {draft ? (
          <>
          <Card
            title={draft.id ? '编辑平台档案' : '新增平台'}
            actions={
              <div className="flex items-center gap-2">
                {msg ? <span className="text-[11px] text-[#7fca9b]">{msg}</span> : null}
                {draft.id ? (
                  <Button variant="ghost" onClick={() => void remove()}>
                    删除
                  </Button>
                ) : null}
                {draft.id ? (
                  <Button onClick={() => void reset()}>恢复默认</Button>
                ) : null}
                <Button variant="primary" onClick={() => void save()}>
                  保存
                </Button>
              </div>
            }
          >
            <div className="grid grid-cols-3 gap-3">
              <Field label="平台标识" hint="英文短名，作品用它关联平台">
                <Input value={draft.code} onChange={(e) => set({ code: e.target.value })} disabled={!!draft.id} />
              </Field>
              <Field label="平台名称">
                <Input value={draft.name} onChange={(e) => set({ name: e.target.value })} />
              </Field>
              <Field label="受众">
                <Input value={draft.audience ?? ''} onChange={(e) => set({ audience: e.target.value })} />
              </Field>
              <Field label="付费模式">
                <Input value={draft.payModel ?? ''} onChange={(e) => set({ payModel: e.target.value })} />
              </Field>
              <Field label="单章字数下限">
                <Input
                  type="number"
                  value={draft.chapterWordsMin ?? ''}
                  onChange={(e) => set({ chapterWordsMin: e.target.value ? Number(e.target.value) : null })}
                />
              </Field>
              <Field label="单章字数上限">
                <Input
                  type="number"
                  value={draft.chapterWordsMax ?? ''}
                  onChange={(e) => set({ chapterWordsMax: e.target.value ? Number(e.target.value) : null })}
                />
              </Field>
              <Field label="更新节奏" wide>
                <Input value={draft.updateRhythm ?? ''} onChange={(e) => set({ updateRhythm: e.target.value })} />
              </Field>
              <Field label="热门题材">
                <Input value={draft.hotGenres ?? ''} onChange={(e) => set({ hotGenres: e.target.value })} />
              </Field>
              <Field label="签约门槛" wide>
                <Input
                  value={draft.signingThreshold ?? ''}
                  onChange={(e) => set({ signingThreshold: e.target.value })}
                />
              </Field>
              <Field label="审核红线" hint="编辑评审会拿这一段当红线标准" wide>
                <Textarea rows={3} value={draft.redLines ?? ''} onChange={(e) => set({ redLines: e.target.value })} />
              </Field>
              <Field label="编辑口味" hint="编辑评审会拿这一段当审稿标准" wide>
                <Textarea
                  rows={3}
                  value={draft.editorTaste ?? ''}
                  onChange={(e) => set({ editorTaste: e.target.value })}
                />
              </Field>
              <Field label="爽点" wide>
                <Textarea rows={2} value={draft.hooks ?? ''} onChange={(e) => set({ hooks: e.target.value })} />
              </Field>
              <Field label="雷点" wide>
                <Textarea rows={2} value={draft.pitfalls ?? ''} onChange={(e) => set({ pitfalls: e.target.value })} />
              </Field>
            </div>
            {error ? <p className="mt-3 text-[12px] text-[#e79aa6]">{error}</p> : null}
            <p className="mt-3 text-[11px] leading-5 text-[#5f6878]">
              平台规则会变，这份档案随时可以改。改完之后，开书向导的建议和编辑评审的判标准都会跟着变。
            </p>
          </Card>
          {draft.code ? <TasteCard code={draft.code} /> : null}
          </>
        ) : (
          <EmptyHint>从左边选一个平台来编辑，或者点「＋」新建一个。</EmptyHint>
        )}
      </div>
    </div>
  )
}
