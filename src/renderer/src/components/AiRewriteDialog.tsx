// 指令式 AI 优化：作者用一句话说清「哪里不对、想怎么改」，AI 按指令改写，作者确认后才写入。
// 与逐字段的「AI 优化」的区别：这里是**带明确指令**的重写，而且必须先看结果再决定要不要写入。
import { useEffect, useRef, useState } from 'react'
import { Button, Textarea } from './ui'

export interface AiRewriteDialogProps {
  open: boolean
  title: string
  /** 顶部说明，告诉作者这次会改什么、不会动什么 */
  description: string
  /** 当前内容（只读展示） */
  current: string
  projectId: number
  /** 两段式去 AI 味需要章节 id（用来记生成日志） */
  chapterId?: number
  /**
   * targeted=按指令改写（默认）；humanize=两段式去 AI 味（先脱壳成剧情骨架，再按骨架重写）。
   * 两段式不需要作者写指令，所以 humanize 模式下输入框会隐藏。
   */
  kind?: 'targeted' | 'humanize'
  placeholder?: string
  /** 输入框上方的提示行 */
  hint?: string
  onClose: () => void
  /** 确认写入 */
  onApply: (next: string) => Promise<void> | void
}

export function AiRewriteDialog({
  open,
  title,
  description,
  current,
  projectId,
  chapterId,
  kind = 'targeted',
  placeholder,
  hint,
  onClose,
  onApply,
}: AiRewriteDialogProps) {
  const isHumanize = kind === 'humanize'
  const [instruction, setInstruction] = useState('')
  const [deepThink, setDeepThink] = useState(true)
  const [result, setResult] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [applying, setApplying] = useState(false)
  const reqRef = useRef('')

  useEffect(() => {
    if (!open) return
    setInstruction('')
    setResult('')
    setNote('')
    setError('')
    setBusy(false)
  }, [open])

  useEffect(() => {
    const off = window.xinyue?.onDelta(({ requestId, delta }) => {
      if (requestId !== reqRef.current) return
      setResult((prev) => prev + delta)
    })
    return () => off?.()
  }, [])

  if (!open) return null

  const beforeChars = current.replace(/\s/g, '').length
  const afterChars = result.replace(/\s/g, '').length
  /** 改写结果比原文短掉一半以上时提醒：多半是漏段，不是精简 */
  const shrunk = result.trim().length > 0 && beforeChars >= 500 && afterChars < beforeChars * 0.6

  const analyze = async (): Promise<void> => {
    if (!isHumanize && !instruction.trim()) {
      setError('先写下你想改什么，比如「主题更拧」「主线加压」「这段太啰嗦」')
      return
    }
    const requestId = (isHumanize ? 'hum-' : 'opt-') + Date.now()
    reqRef.current = requestId
    setResult('')
    setNote('')
    setError('')
    setBusy(true)
    try {
      if (isHumanize) {
        setNote('第一步：脱壳（只留事件与事实）…')
        const res = await window.xinyue?.chapterHumanize(requestId, {
          projectId,
          chapterId: chapterId ?? 0,
          text: current,
        })
        if (res) {
          setResult(res.text)
          setNote(
            res.fellBack
              ? '脱壳失败，已退回单段重写 —— 只去了一层 AI 腔，效果比完整两段式弱'
              : '已脱壳 ' + res.sceneCount + ' 个场景，按骨架重写（事件一条不丢，句子一句不复用）'
          )
        }
      } else {
        const text = await window.xinyue?.optimizeTargeted(requestId, {
          projectId,
          targetLabel: title,
          current,
          instruction,
          deepThink,
        })
        if (text) setResult(text)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const apply = async (): Promise<void> => {
    if (!result.trim()) return
    setApplying(true)
    try {
      await onApply(result)
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setApplying(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6">
      <div className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#2c323c] bg-[#161920] shadow-2xl">
        <header className="flex shrink-0 items-center gap-3 border-b border-[#242933] px-5 py-3">
          <h3 className="text-[15px] text-[#e6e8ec]">{title}</h3>
          <div className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-0.5 text-[18px] leading-none text-[#6d7686] hover:text-[#c3c9d4]"
          >
            ×
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
          <p className="mb-3 text-[12px] leading-6 text-[#8b93a1]">{description}</p>

          <div className="rounded-md border border-[#242933] bg-[#12141a] p-3">
            <div className="mb-1.5 text-[11px] tracking-[0.2em] text-[#5f6878]">当前内容</div>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap text-[12px] leading-6 text-[#8b93a1]">{current}</pre>
          </div>

          {hint ? <div className="mt-4 mb-1.5 text-[12px] text-[#8b93a1]">{hint}</div> : null}
          {isHumanize ? null : (
            <Textarea
              rows={4}
              value={instruction}
              placeholder={placeholder ?? '补充想改的点，例如：主题更拧、主线加压、章数调整……（可不填，直接点分析优化）'}
              onChange={(e) => setInstruction(e.target.value)}
            />
          )}

          {error ? <p className="mt-2 text-[12px] text-[#e79aa6]">{error}</p> : null}
          {note ? <p className="mt-2 text-[12px] text-[#a99bff]">{note}</p> : null}

          {result ? (
            <div className="mt-4">
              <div className="mb-1.5 flex items-center gap-2">
                <span className="text-[11px] tracking-[0.2em] text-[#5f6878]">优化结果</span>
                {busy ? <span className="text-[11px] text-[#8b93a1]">生成中…</span> : null}
              </div>
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md border border-[#3a4a63] bg-[#1b2230] p-3 text-[13px] leading-7 text-[#dfe4f5]">
                {result}
              </pre>
              <p className={'mt-1.5 text-[11px] ' + (shrunk ? 'text-[#e6b96a]' : 'text-[#5f6878]')}>
                原文 {beforeChars} 字 → 结果 {afterChars} 字
                {shrunk ? '（比原文短了一半以上，可能漏段或被截断，确认写入前请先核对）' : ''}
              </p>
            </div>
          ) : null}
        </div>

        <footer className="flex shrink-0 items-center gap-3 border-t border-[#242933] px-5 py-3">
          {isHumanize ? (
            <span className="text-[12px] text-[#8b93a1]">两次调用：先脱壳，再按骨架重写；结果不会自动写入</span>
          ) : (
            <button
              type="button"
              onClick={() => setDeepThink((v) => !v)}
              className="flex items-center gap-2 text-[12px] text-[#8b93a1]"
            >
              <span
                className={
                  'relative inline-block h-4 w-8 rounded-full transition-colors ' + (deepThink ? 'bg-[#4a5570]' : 'bg-[#2c323c]')
                }
              >
                <span
                  className={
                    'absolute top-0.5 h-3 w-3 rounded-full bg-[#dfe4f5] transition-all ' + (deepThink ? 'left-4' : 'left-0.5')
                  }
                />
              </span>
              深度思考（更准、更慢）
            </button>
          )}
          <div className="flex-1" />
          {busy ? (
            <Button variant="ghost" onClick={() => void window.xinyue?.cancelChat(reqRef.current)}>
              停止
            </Button>
          ) : null}
          <Button variant="primary" onClick={() => void apply()} disabled={!result.trim() || applying || busy}>
            确认写入
          </Button>
          <Button onClick={() => void analyze()} disabled={busy || applying}>
            {result ? '重新分析' : isHumanize ? '脱壳重写' : '分析优化'}
          </Button>
        </footer>
      </div>
    </div>
  )
}
