// 全站通用的「AI 优化」：按钮 + 弹窗。
// 所有可编辑字段都复用它，不每个模块写一套。
import { useEffect, useRef, useState } from 'react'
import type { ModelView, RevisionView } from '../../../preload'
import { Button, Select, Textarea } from './ui'

const QUICK_TAGS = ['更精炼', '更充实', '更爽', '更文艺', '更贴合平台']

export interface OptimizeTarget {
  targetType: string
  targetId?: number | null
  field: string
  /** 给模型看的字段说明，例如「性格」 */
  fieldLabel: string
  currentValue: string
  projectId?: number | null
  platform?: string | null
}

export function AiOptimizeButton(props: {
  target: OptimizeTarget
  onApply: (value: string) => void | Promise<void>
  disabled?: boolean
  title?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        title={props.title ?? '让 AI 按你的意见优化这一段'}
        disabled={props.disabled ?? false}
        onClick={() => setOpen(true)}
        className="rounded border border-[#3a424f] px-1.5 py-0.5 text-[11px] text-[#8b93a1] transition-colors hover:border-[#4a5570] hover:text-[#c3c9d4] disabled:opacity-40"
      >
        ✦ AI 优化
      </button>
      {open ? (
        <AiOptimizeDialog
          target={props.target}
          onApply={props.onApply}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  )
}

function AiOptimizeDialog(props: {
  target: OptimizeTarget
  onApply: (value: string) => void | Promise<void>
  onClose: () => void
}) {
  const [models, setModels] = useState<ModelView[]>([])
  const [modelRef, setModelRef] = useState('')
  const [instruction, setInstruction] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [result, setResult] = useState('')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [meta, setMeta] = useState('')
  const [history, setHistory] = useState<RevisionView[]>([])
  const [showHistory, setShowHistory] = useState(false)
  const requestIdRef = useRef('')
  const resultRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    void window.xinyue?.modelsList().then((m) => setModels(m ?? []))
  }, [])

  // 这个字段之前被 AI 改过几次 —— 让作者能查「原来是什么、它改了什么」
  const loadHistory = useEffect(() => {
    void (async () => {
      const pid = props.target.projectId
      if (pid == null) return
      const all = (await window.xinyue?.revisionsList(pid, props.target.targetType, props.target.targetId ?? undefined)) ?? []
      setHistory(all.filter((r) => r.field === props.target.field))
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.target.projectId, props.target.targetType, props.target.targetId, props.target.field])

  useEffect(() => {
    const off = window.xinyue?.onDelta(({ requestId, delta }) => {
      if (requestId !== requestIdRef.current) return
      setResult((prev) => prev + delta)
    })
    return () => off?.()
  }, [])

  useEffect(() => {
    const el = resultRef.current
    if (el && running) el.scrollTop = el.scrollHeight
  }, [result, running])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') props.onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [props])

  const run = async (): Promise<void> => {
    const requestId = 'opt-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7)
    requestIdRef.current = requestId
    setResult('')
    setMeta('')
    setError('')
    setRunning(true)
    try {
      const r = await window.xinyue?.optimize({
        requestId,
        targetType: props.target.targetType,
        targetId: props.target.targetId ?? null,
        field: props.target.field,
        fieldLabel: props.target.fieldLabel,
        currentValue: props.target.currentValue,
        userInstruction: instruction,
        quickTags: tags,
        projectId: props.target.projectId ?? null,
        platform: props.target.platform ?? null,
        modelRef: modelRef ? Number(modelRef) : null,
      })
      if (r) {
        setMeta(r.model + ' · ' + (r.promptTokens + r.completionTokens) + ' tokens')
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setRunning(false)
    }
  }

  const apply = async (): Promise<void> => {
    if (!result.trim()) return
    await props.onApply(result)
    props.onClose()
  }

  const toggleTag = (t: string): void =>
    setTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]))

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-8"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) props.onClose()
      }}
    >
      <div className="flex h-[640px] w-[1080px] max-w-full flex-col overflow-hidden rounded-lg border border-[#2c323c] bg-[#14161a] shadow-2xl">
        <header className="flex shrink-0 items-center gap-3 border-b border-[#242933] px-4 py-2.5">
          <span className="text-[#a99bff]">✦</span>
          <span className="text-[13px] text-[#e6e8ec]">AI 优化</span>
          <span className="text-[12px] text-[#6d7686]">
            {props.target.targetType} · {props.target.fieldLabel}
          </span>
          <div className="flex-1" />
          <span className="text-[11px] text-[#5f6878]">{meta}</span>
          {history.length ? (
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="rounded border border-[#2c323c] px-2 py-0.5 text-[11px] text-[#8b93a1] hover:border-[#4a5570] hover:text-[#c3c9d4]"
            >
              {showHistory ? '收起修订历史' : '修订历史 · ' + history.length}
            </button>
          ) : null}
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-2 gap-px bg-[#242933]">
          <div className="flex min-h-0 flex-col bg-[#14161a]">
            <div className="border-b border-[#242933] px-3 py-2 text-[11px] tracking-[0.2em] text-[#6d7686]">
              当前内容
            </div>
            <div className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap px-3 py-3 text-[13px] leading-7 text-[#8b93a1]">
              {props.target.currentValue || '（空）'}
            </div>
          </div>

          <div className="flex min-h-0 flex-col bg-[#14161a]">
            <div className="flex items-center gap-2 border-b border-[#242933] px-3 py-2">
              <span className="text-[11px] tracking-[0.2em] text-[#6d7686]">优化结果</span>
              <div className="flex-1" />
              {running ? <span className="text-[11px] text-[#a99bff]">生成中…</span> : null}
            </div>
            <textarea
              ref={resultRef}
              value={result}
              onChange={(e) => setResult(e.target.value)}
              placeholder="点右下角「开始优化」"
              className="min-h-0 flex-1 resize-none bg-transparent px-3 py-3 text-[13px] leading-7 text-[#e6e8ec] outline-none placeholder:text-[#4d5666]"
            />
          </div>
        </div>

        {showHistory ? (
          <div className="max-h-40 shrink-0 overflow-auto border-t border-[#242933] bg-[#12141a] px-3 py-2">
            <div className="mb-1 text-[11px] tracking-[0.2em] text-[#5f6878]">这个字段被改过 {history.length} 次（新的在前）</div>
            <ul className="flex flex-col gap-1">
              {history.map((h) => (
                <li key={h.id} className="rounded border border-[#242933] bg-[#14161a] px-2 py-1.5">
                  <div className="flex items-center gap-2 text-[10px] text-[#5f6878]">
                    <span>{h.createdAt.slice(5, 16).replace('T', ' ')}</span>
                    <span className="text-[#8b93a1]">{h.source}</span>
                    {h.userInstruction ? <span className="truncate text-[#6d7686]">意见：{h.userInstruction}</span> : null}
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-2 text-[11px] leading-5">
                    <div>
                      <span className="text-[#e79aa6]">改前 </span>
                      <span className="text-[#8b93a1]">{(h.before ?? '（空）').slice(0, 160)}</span>
                    </div>
                    <div>
                      <span className="text-[#7fca9b]">改后 </span>
                      <span className="text-[#8b93a1]">{(h.after ?? '（空）').slice(0, 160)}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="shrink-0 border-t border-[#242933] px-4 py-3">
          <div className="flex items-start gap-3">
            <div className="flex-1">
              <div className="mb-1.5 text-[12px] text-[#8b93a1]">我的意见</div>
              <Textarea
                rows={2}
                value={instruction}
                placeholder="例如：把这段性格写得更有层次，突出他表面冷静下的失控倾向"
                onChange={(e) => setInstruction(e.target.value)}
              />
            </div>
            <div className="w-56">
              <div className="mb-1.5 text-[12px] text-[#8b93a1]">模型</div>
              <Select value={modelRef} onChange={(e) => setModelRef(e.target.value)}>
                <option value="">跟随默认</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.providerName} · {m.displayName}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="mt-2.5 flex items-center gap-2">
            <span className="text-[12px] text-[#6d7686]">快捷方向</span>
            {QUICK_TAGS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => toggleTag(t)}
                className={
                  'rounded border px-2 py-0.5 text-[11px] transition-colors ' +
                  (tags.includes(t)
                    ? 'border-[#4a5570] bg-[#2f3750] text-[#dfe4f5]'
                    : 'border-[#2c323c] text-[#6d7686] hover:text-[#c3c9d4]')
                }
              >
                {t}
              </button>
            ))}
            <div className="flex-1" />
            {error ? <span className="text-[12px] text-[#e79aa6]">{error}</span> : null}
            {running ? (
              <Button variant="ghost" onClick={() => void window.xinyue?.cancelChat(requestIdRef.current)}>
                停止
              </Button>
            ) : null}
            <Button onClick={() => void run()} disabled={running || !props.target.currentValue.trim()}>
              {result ? '重新生成' : '开始优化'}
            </Button>
            <Button variant="ghost" onClick={props.onClose}>
              放弃
            </Button>
            <Button variant="primary" onClick={() => void apply()} disabled={running || !result.trim()}>
              采纳
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
