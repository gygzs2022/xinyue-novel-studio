// 标签输入框。原来是一个纯文本框，作者自己编词；现在番茄的书可以打开官方标签库勾选，
// 而且会当场告诉作者：哪几个词不在番茄库里（上架时选不到）、哪一组超了上限。
import { useState } from 'react'
import { Button } from './ui'
import { TagPicker } from './TagPicker'
import { TAG_DROP, TAG_KEEP, TagMigrateDialog } from './TagMigrateDialog'
import {
  fanqieOverflowFor,
  fanqieTagWhere,
  fanqieUnknownTagsFor,
  isFanqieTag,
  joinTagText,
  splitTagText,
  type FanqieTagKind,
} from '../../../shared/fanqieTags'

export interface TagFieldProps {
  value: string
  onChange: (next: string) => void
  platformCode?: string | null
  /** 这个字段装的是哪一类标签。番茄的两个入口规则不同，上限必须分开算 */
  kind?: FanqieTagKind
  /** 有作品时「换成平台词」能用 AI 配；开书向导里还没建书，只能手挑 */
  projectId?: number
}

export function TagField({ value, onChange, platformCode, kind = 'read', projectId }: TagFieldProps) {
  const [open, setOpen] = useState(false)
  const [migrate, setMigrate] = useState(false)
  const [draft, setDraft] = useState('')
  const tags = splitTagText(value)
  const isFanqie = platformCode === 'fanqie'
  const unknown = isFanqie ? fanqieUnknownTagsFor(tags, kind) : []
  const overflow = isFanqie ? fanqieOverflowFor(tags, kind) : []
  const kindLabel = kind === 'read' ? '阅读标签' : '内容标签'

  const emit = (next: string[]): void => onChange(joinTagText(next))

  const addDraft = (): void => {
    const incoming = splitTagText(draft)
    if (!incoming.length) return
    const next = [...tags]
    for (const t of incoming) if (!next.includes(t)) next.push(t)
    emit(next)
    setDraft('')
  }

  const remove = (tag: string): void => emit(tags.filter((t) => t !== tag))

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        {tags.map((t) => {
          const off = isFanqie && !isFanqieTag(t)
          return (
            <span
              key={t}
              title={isFanqie ? fanqieTagWhere(t) : t}
              className={
                'inline-flex items-center gap-1 rounded px-2 py-0.5 text-[12px] ' +
                (off ? 'bg-[#33291f] text-[#d7a06a]' : 'bg-[#232936] text-[#c3c9d4]')
              }
            >
              {off ? '⚠ ' : ''}
              {t}
              <button
                type="button"
                onClick={() => remove(t)}
                className="text-[#6d7686] hover:text-[#e79aa6]"
              >
                ×
              </button>
            </span>
          )
        })}
        {tags.length === 0 ? <span className="text-[12px] text-[#6d7686]">还没加标签</span> : null}
      </div>

      <div className="mt-2 flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addDraft()
            }
          }}
          placeholder={
            isFanqie
              ? '自己加的' + kindLabel + '写这里，回车加入（⚠ 表示不在番茄库里）'
              : '用、分隔，回车加入'
          }
          className="w-full rounded-md border border-[#2c323c] bg-[#12141a] px-2.5 py-1.5 text-[13px] text-[#e6e8ec] placeholder:text-[#4d5666] outline-none focus:border-[#4a5570]"
        />
        <Button onClick={addDraft} disabled={!draft.trim()}>
          加入
        </Button>
        {isFanqie ? (
          <Button
            variant="primary"
            onClick={() => setOpen(true)}
            title={'从番茄官方' + kindLabel + '库里勾选'}
          >
            {kind === 'read' ? '番茄阅读标签' : '番茄内容标签'}
          </Button>
        ) : null}
      </div>

      {overflow.length ? (
        <p className="mt-1.5 text-[12px] text-[#e79aa6]">
          超出平台上限：
          {overflow.map((o) => '「' + o.label + '」' + o.picked.length + '/' + o.limit).join('、')}
          —— 番茄后台提交时会卡住，建议先减掉几个。
        </p>
      ) : null}
      {unknown.length ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <p className="text-[12px] text-[#d7a06a]">
            {unknown.length} 个{kindLabel}不在番茄官方库里（{unknown.join('、')}）：上架时后台选不到。
          </p>
          <Button variant="ghost" onClick={() => setMigrate(true)} title="逐个换成平台词，换之前给你看过">
            一键换成平台词
          </Button>
        </div>
      ) : null}
      {isFanqie && !overflow.length && !unknown.length && tags.length > 0 ? (
        <p className="mt-1.5 text-[12px] text-[#5f6878]">{kindLabel}全部来自番茄官方库。</p>
      ) : null}

      <TagMigrateDialog
        open={migrate}
        projectId={projectId}
        tags={unknown}
        kind={kind}
        onClose={() => setMigrate(false)}
        onApply={(picked) => {
          const next: string[] = []
          for (const t of tags) {
            const v = picked[t] ?? TAG_KEEP
            if (v === TAG_DROP) continue
            const word = v === TAG_KEEP ? t : v
            if (!next.includes(word)) next.push(word)
          }
          emit(next)
          setMigrate(false)
        }}
      />

      <TagPicker
        open={open}
        value={tags}
        onlyKind={isFanqie ? kind : undefined}
        onClose={() => setOpen(false)}
        onApply={(next) => {
          emit(next)
          setOpen(false)
        }}
      />
    </div>
  )
}
