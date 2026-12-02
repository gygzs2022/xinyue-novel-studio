import { useEffect, useMemo, useState } from 'react'
import { auditDraft, auditVerdict, type AuditFinding } from '../../../shared/draftAudit'
import type { PlatformTaste } from '../../../shared/platformTaste'

interface Props {
  open: boolean
  text: string
  taste?: PlatformTaste | null
  title?: string
  onClose: () => void
  onJump: (index: number, length: number) => void
}

const LEVEL_STYLE: Record<string, { dot: string; text: string; badge: string; label: string }> = {
  bad: { dot: 'bg-[#e0655f]', text: 'text-[#e0655f]', badge: 'bg-[#3a2323] text-[#e0655f]', label: '硬伤' },
  warn: { dot: 'bg-[#d6a84a]', text: 'text-[#d6a84a]', badge: 'bg-[#3a3020] text-[#d6a84a]', label: '可改' },
  ok: { dot: 'bg-[#5aa96b]', text: 'text-[#5aa96b]', badge: 'bg-[#22301f] text-[#5aa96b]', label: '正常' },
}

function scoreColor(score: number): string {
  if (score >= 90) return '#5aa96b'
  if (score >= 75) return '#d6a84a'
  return '#e0655f'
}

export function AuditDialog({ open, text, taste, title, onClose, onJump }: Props): React.JSX.Element | null {
  const [showAll, setShowAll] = useState(false)
  const audit = useMemo(() => (open ? auditDraft(text, taste) : null), [open, text, taste])

  useEffect(() => {
    if (!open) setShowAll(false)
  }, [open])

  if (!open || !audit) return null

  const list: AuditFinding[] = showAll ? audit.findings : audit.findings.filter((f) => f.level !== 'ok')
  const bads = audit.findings.filter((f) => f.level === 'bad').length
  const warns = audit.findings.filter((f) => f.level === 'warn').length

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6" onClick={onClose}>
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#2c323c] bg-[#171a20] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[#262c36] px-5 py-3">
          <span className="text-[14px] text-[#e6e8ec]">本地体检</span>
          <span className="rounded bg-[#22301f] px-1.5 py-0.5 text-[10px] text-[#5aa96b]">零 token · 不外发</span>
          {title ? <span className="truncate text-[11px] text-[#5c6472]">{title}</span> : null}
          <button className="ml-auto text-[#6b7383] hover:text-[#e6e8ec]" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>

        <div className="flex items-center gap-5 border-b border-[#262c36] px-5 py-4">
          <div className="text-center">
            <div className="text-[28px] font-semibold leading-none" style={{ color: scoreColor(audit.score) }}>
              {audit.score}
            </div>
            <div className="mt-1 text-[10px] text-[#5c6472]">干净度</div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] text-[#c6ccd6]">{auditVerdict(audit)}</div>
            <div className="mt-1 text-[11px] text-[#7b8494]">
              {audit.chars} 字 · 硬伤 {bads} 处 · 可改 {warns} 处 · 对话 {audit.stats.dialogueRatio}%
            </div>
          </div>
          <button
            className="rounded-md border border-[#2c323c] px-3 py-1.5 text-[11px] text-[#9aa3b2] hover:border-[#3a4250] hover:text-[#e6e8ec]"
            onClick={() => setShowAll((v) => !v)}
          >
            {showAll ? '只看问题' : '看全部检查项'}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3">
          {list.length === 0 ? (
            <div className="py-10 text-center text-[12px] text-[#5aa96b]">没查出问题。可以直接定稿。</div>
          ) : (
            list.map((f) => {
              const st = LEVEL_STYLE[f.level] ?? LEVEL_STYLE.warn
              return (
                <div key={f.key + f.label} className="mb-2.5 rounded-lg border border-[#262c36] bg-[#14171d] px-3.5 py-3">
                  <div className="flex items-start gap-2">
                    <span className={'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ' + st.dot} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[12.5px] text-[#e6e8ec]">{f.label}</span>
                        <span className={'rounded px-1.5 py-0.5 text-[9.5px] ' + st.badge}>{st.label}</span>
                      </div>
                      <div className="mt-1 text-[11.5px] leading-relaxed text-[#8d95a4]">{f.detail}</div>
                      <div className="mt-1 text-[11.5px] leading-relaxed text-[#6f7a8c]">怎么改：{f.advice}</div>
                      {f.samples.length > 0 ? (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {f.samples.map((s, i) => (
                            <button
                              key={f.key + i}
                              onClick={() => onJump(s.index, s.text.length)}
                              className="max-w-[240px] truncate rounded border border-[#2c323c] bg-[#1b1f26] px-2 py-0.5 text-[10.5px] text-[#a9b2c0] hover:border-[#4a5464] hover:text-[#e6e8ec]"
                              title="跳到正文里的这一处"
                            >
                              {s.text}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>

        <div className="border-t border-[#262c36] px-5 py-2.5 text-[10.5px] text-[#5c6472]">
          检查项来自写作规则库：开头禁忌 / AI 腔词句 / 四字格 / 「的」字 / 同主语连句 / 对话占比 / 段落节奏 / 章末钩子 / 标点习惯。全部在本地算，不发一个字给模型。
        </div>
      </div>
    </div>
  )
}