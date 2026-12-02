// 番茄小说标签选择器：照作者后台的两个弹窗做（阅读标签 / 内容标签），
// 连规则一起搬过来 —— 每组的上限直接在界面上卡住，不用作者自己数。
import { useEffect, useMemo, useState } from 'react'
import { Button } from './ui'
import {
  FANQIE_CONTENT_GROUPS,
  FANQIE_CONTENT_NOTE,
  FANQIE_READ_GROUPS,
  FANQIE_READ_NOTE,
  fanqieOverflowFor,
  fanqieTagWhere,
  type FanqieTagKind,
} from '../../../shared/fanqieTags'

export interface TagPickerProps {
  open: boolean
  /** 当前已选的标签 */
  value: string[]
  /** 打开时默认停在哪个页签（档案页的「阅读标签」「内容标签」两个字段各开各的） */
  initialKind?: FanqieTagKind
  /** 只允许选这一类，页签锁死 —— 两个字段分开存，阅读字段里不该出现内容标签 */
  onlyKind?: FanqieTagKind
  onClose: () => void
  onApply: (tags: string[]) => void
}

export function TagPicker({ open, value, initialKind, onlyKind, onClose, onApply }: TagPickerProps) {
  const [kind, setKind] = useState<FanqieTagKind>(onlyKind ?? 'read')
  const [active, setActive] = useState('theme')
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!open) return
    setPicked(value)
    setQ('')
    setNote('')
    const start = onlyKind ?? initialKind ?? 'read'
    setKind(start)
    setActive(start === 'read' ? 'theme' : 'cplot')
  }, [open, onlyKind, initialKind])

  const groups = kind === 'read' ? FANQIE_READ_GROUPS : FANQIE_CONTENT_GROUPS
  const group = groups.find((g) => g.key === active) ?? groups[0]
  const keyword = q.trim()
  const shown = useMemo(() => {
    if (!keyword) return group.tags
    return group.tags.filter((t) => t.includes(keyword))
  }, [group, keyword])

  const inGroup = group.tags.filter((t) => picked.includes(t))
  const checkKind: FanqieTagKind = onlyKind ?? kind
  const overflow = fanqieOverflowFor(picked, checkKind)

  const toggle = (tag: string): void => {
    if (picked.includes(tag)) {
      setPicked(picked.filter((t) => t !== tag))
      setNote('')
      return
    }
    if (inGroup.length >= group.limit) {
      setNote('「' + group.label + '」最多选 ' + group.limit + ' 个，先取消一个再加')
      return
    }
    setPicked([...picked, tag])
    setNote('')
  }

  const clearGroup = (): void => {
    setPicked(picked.filter((t) => !group.tags.includes(t)))
    setNote('')
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6">
      <div className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#2c323c] bg-[#161920] shadow-2xl">
        <header className="flex shrink-0 items-center gap-3 border-b border-[#242933] px-5 py-3">
          <h3 className="text-[15px] text-[#e6e8ec]">
            {onlyKind ? (onlyKind === 'read' ? '番茄小说 · 阅读标签' : '番茄小说 · 内容标签') : '番茄小说标签库'}
          </h3>
          <div className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-0.5 text-[18px] leading-none text-[#6d7686] hover:text-[#c3c9d4]"
          >
            ×
          </button>
        </header>

        <div className="shrink-0 border-b border-[#242933] px-5 pt-3">
          <div className={onlyKind ? 'hidden' : 'flex gap-1'}>
            {(['read', 'content'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k)
                  setActive(k === 'read' ? 'theme' : 'cplot')
                }}
                className={
                  'rounded-t border-b-2 px-3 py-1.5 text-[13px] transition-colors ' +
                  (kind === k
                    ? 'border-[#c9743f] text-[#e6e8ec]'
                    : 'border-transparent text-[#8b93a1] hover:text-[#c3c9d4]')
                }
              >
                {k === 'read' ? '阅读标签' : '内容标签'}
              </button>
            ))}
          </div>
          <p className="mb-2 pt-2 text-[12px] text-[#8b93a1]">
            {kind === 'read' ? FANQIE_READ_NOTE : FANQIE_CONTENT_NOTE}
          </p>
        </div>

        <div className="flex min-h-0 flex-1">
          <div className="w-24 shrink-0 border-r border-[#242933] py-3">
            {groups.map((g) => (
              <button
                key={g.key}
                type="button"
                onClick={() => {
                  setActive(g.key)
                  setQ('')
                }}
                className={
                  'block w-full px-4 py-1.5 text-left text-[13px] transition-colors ' +
                  (g.key === group.key ? 'text-[#c9743f]' : 'text-[#8b93a1] hover:text-[#c3c9d4]')
                }
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="flex min-h-0 flex-1 flex-col">
            <div className="shrink-0 px-4 pt-3">
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="搜索标签名称或关键词"
                className="w-full rounded-md border border-[#2c323c] bg-[#12141a] px-2.5 py-1.5 text-[13px] text-[#e6e8ec] placeholder:text-[#4d5666] outline-none focus:border-[#4a5570]"
              />
            </div>

            <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
              {shown.length === 0 ? (
                <p className="text-[12px] text-[#6d7686]">这一组里没有匹配「{keyword}」的标签</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {shown.map((t) => {
                    const on = picked.includes(t)
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => toggle(t)}
                        title={fanqieTagWhere(t)}
                        className={
                          'rounded px-2.5 py-1 text-[12px] transition-colors ' +
                          (on
                            ? 'bg-[#3a3227] text-[#e8d3b8]'
                            : 'bg-[#1d222b] text-[#c3c9d4] hover:bg-[#252b36]')
                        }
                      >
                        {on ? '✓ ' : ''}
                        {t}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="shrink-0 border-t border-[#242933] px-4 py-2 text-[12px] text-[#8b93a1]">
              「{group.label}」已选 {inGroup.length}/{group.limit}
              {inGroup.length ? (
                <button
                  type="button"
                  onClick={clearGroup}
                  className="ml-2 text-[#6d7686] underline-offset-2 hover:text-[#c3c9d4] hover:underline"
                >
                  清空这一组
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <footer className="shrink-0 border-t border-[#242933] px-5 py-3">
          {note ? <p className="mb-2 text-[12px] text-[#d7a06a]">{note}</p> : null}
          {overflow.length ? (
            <p className="mb-2 text-[12px] text-[#e79aa6]">
              超出平台上限：
              {overflow.map((o) => '「' + o.label + '」选了 ' + o.picked.length + ' 个（最多 ' + o.limit + ' 个）').join('；')}
            </p>
          ) : null}
          <div className="mb-2 flex flex-wrap gap-1.5">
            {picked.length === 0 ? (
              <span className="text-[12px] text-[#6d7686]">还没选标签</span>
            ) : (
              picked.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setPicked(picked.filter((x) => x !== t))}
                  title={fanqieTagWhere(t)}
                  className="rounded bg-[#2a2f3a] px-2 py-0.5 text-[12px] text-[#c3c9d4] hover:bg-[#333947]"
                >
                  {t} ×
                </button>
              ))
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-[#6d7686]">已选 {picked.length} 个</span>
            <div className="flex-1" />
            <Button variant="ghost" onClick={onClose}>
              取消
            </Button>
            <Button variant="primary" onClick={() => onApply(picked)}>
              确认
            </Button>
          </div>
        </footer>
      </div>
    </div>
  )
}
