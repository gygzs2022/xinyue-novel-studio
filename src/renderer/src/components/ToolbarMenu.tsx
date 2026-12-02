// 工具栏里的下拉菜单。
//
// 用途：把同一类的低频动作收进一个下拉，避免工具栏堆成一片按钮。
// 不是把功能藏起来 —— 菜单项都带一句说明，告诉作者它到底做什么。
import { useEffect, useRef, useState } from 'react'

export interface ToolbarMenuItem {
  label: string
  onClick: () => void
  disabled?: boolean
  /** 推荐项，用高亮标出来 */
  primary?: boolean
  /** 一句话说明，显示在菜单项下面 */
  hint?: string
}

export interface ToolbarMenuProps {
  label: string
  items: ToolbarMenuItem[]
  disabled?: boolean
  /** 菜单位置：默认向下展开 */
  align?: 'left' | 'right'
}

export function ToolbarMenu({ label, items, disabled, align = 'left' }: ToolbarMenuProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={
          'flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[12px] transition-colors disabled:opacity-40 ' +
          (open
            ? 'border-[#4a5570] bg-[#242a36] text-[#e6e8ec]'
            : 'border-[#2c323c] bg-[#171a20] text-[#c3c9d4] hover:border-[#3a424f]')
        }
      >
        {label}
        <span className="text-[9px] text-[#6d7686]">▾</span>
      </button>

      {open ? (
        <div
          className={
            'absolute z-30 mt-1 w-72 overflow-hidden rounded-md border border-[#2c323c] bg-[#171a20] shadow-xl ' +
            (align === 'right' ? 'right-0' : 'left-0')
          }
        >
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              disabled={it.disabled}
              onClick={() => {
                setOpen(false)
                it.onClick()
              }}
              className={
                'block w-full px-3 py-2 text-left transition-colors hover:bg-[#21262f] disabled:opacity-40 ' +
                (it.primary ? 'bg-[#1d2331]' : '')
              }
            >
              <div className={'text-[12px] ' + (it.primary ? 'text-[#a99bff]' : 'text-[#c3c9d4]')}>{it.label}</div>
              {it.hint ? <div className="mt-0.5 text-[10px] leading-4 text-[#5f6878]">{it.hint}</div> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
