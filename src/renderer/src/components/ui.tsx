import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'

const INPUT_BOX =
  'rounded-md border border-[#2c323c] bg-[#12141a] px-2.5 py-1.5 text-[13px] text-[#e6e8ec] ' +
  'placeholder:text-[#4d5666] outline-none focus:border-[#4a5570] disabled:opacity-50'

const INPUT_BASE = 'w-full ' + INPUT_BOX

/**
 * Tailwind 里 w-full 和 w-16 谁生效由生成顺序决定，不由 class 书写顺序决定，
 * 所以调用方自带宽度类时必须把基础的 w-full 去掉，否则宽度永远被压成 100%。
 */
function withWidth(extra?: string): string {
  return (extra && /(^|\s)w-/.test(extra) ? INPUT_BOX : INPUT_BASE) + ' ' + (extra ?? '')
}

export function Button(props: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  variant?: 'default' | 'primary' | 'ghost' | 'danger'
  type?: 'button' | 'submit'
  title?: string
  className?: string
}) {
  const variant = props.variant ?? 'default'
  const cls =
    variant === 'primary'
      ? 'border-[#4a5570] bg-[#2f3750] text-[#dfe4f5] hover:bg-[#37405c]'
      : variant === 'ghost'
        ? 'border-transparent text-[#8b93a1] hover:bg-[#1d222b] hover:text-[#c3c9d4]'
        : variant === 'danger'
          ? 'border-[#5a3138] bg-[#2a1a1e] text-[#e79aa6] hover:bg-[#361f24]'
          : 'border-[#3a424f] bg-[#242a36] text-[#e6e8ec] hover:bg-[#2c323c]'
  return (
    <button
      type={props.type ?? 'button'}
      onClick={props.onClick}
      disabled={props.disabled}
      title={props.title}
      className={
        'rounded-md border px-3 py-1.5 text-[13px] transition-colors disabled:opacity-40 ' +
        cls +
        ' ' +
        (props.className ?? '')
      }
    >
      {props.children}
    </button>
  )
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={withWidth(props.className)} />
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={withWidth(props.className)} />
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea {...props} className={withWidth(props.className) + ' resize-y font-mono leading-6'} />
  )
}

export function Field(props: {
  label: string
  hint?: string
  children: ReactNode
  wide?: boolean
  /** 标签行右侧的附加操作，例如「AI 优化」按钮 */
  action?: ReactNode
}) {
  return (
    <label className={'flex flex-col gap-1.5 ' + (props.wide ? 'col-span-2' : '')}>
      <span className="flex items-center gap-2">
        <span className="text-[12px] text-[#8b93a1]">{props.label}</span>
        <span className="flex-1" />
        {props.action}
      </span>
      {props.children}
      {props.hint ? <span className="text-[11px] text-[#5f6878]">{props.hint}</span> : null}
    </label>
  )
}

export function Card(props: {
  title?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <section className={'rounded-lg border border-[#242933] bg-[#171a20] ' + (props.className ?? '')}>
      {props.title || props.actions ? (
        <header className="flex items-center gap-3 border-b border-[#242933] px-4 py-2.5">
          <h3 className="text-[12px] tracking-[0.2em] text-[#6d7686]">{props.title}</h3>
          <div className="flex-1" />
          {props.actions}
        </header>
      ) : null}
      <div className={'p-4 ' + (props.bodyClassName ?? '')}>{props.children}</div>
    </section>
  )
}

export function Badge(props: { children: ReactNode; tone?: 'default' | 'ok' | 'warn' | 'muted' }) {
  const tone = props.tone ?? 'default'
  const cls =
    tone === 'ok'
      ? 'border-[#31533f] bg-[#16241c] text-[#7fca9b]'
      : tone === 'warn'
        ? 'border-[#5a4a2a] bg-[#2a2316] text-[#e0b96a]'
        : tone === 'muted'
          ? 'border-[#2c323c] text-[#6d7686]'
          : 'border-[#3a424f] text-[#c3c9d4]'
  return (
    <span className={'rounded border px-1.5 py-0.5 text-[11px] ' + cls}>{props.children}</span>
  )
}

export function EmptyHint(props: { children: ReactNode }) {
  return <p className="py-6 text-center text-[13px] text-[#5f6878]">{props.children}</p>
}
