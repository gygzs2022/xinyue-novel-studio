// 本章指定手法：从写法素材库里勾几招，只对当前这一章生效。
//
// 为什么不给模型一整篇写作指南：那会把正文的注意力吃掉。
// 一章挑一到三条，只说清「这一章该怎么写」，模型才写得动。
import { useEffect, useMemo, useState } from 'react'
import {
  MATERIAL_CATEGORIES,
  MATERIALS,
  searchMaterials,
  type MaterialCategory,
} from '../../../shared/materialLibrary'
import { Badge, Button } from './ui'

export interface MaterialDialogProps {
  open: boolean
  chapterId: number | null
  onClose: () => void
  onSaved?: (codes: string[]) => void
}

export function MaterialDialog({ open, chapterId, onClose, onSaved }: MaterialDialogProps) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<MaterialCategory | ''>('')
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open || chapterId == null) return
    setError('')
    setQuery('')
    void (async () => {
      try {
        const codes = (await window.xinyue?.chapterMaterialsGet(chapterId)) ?? []
        setPicked(codes)
      } catch (e) {
        setError((e as Error).message)
      }
    })()
  }, [open, chapterId])

  const list = useMemo(
    () => searchMaterials(query, category === '' ? undefined : category),
    [query, category]
  )

  if (!open) return null

  const toggle = (code: string): void => {
    setPicked((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]))
  }

  const save = async (): Promise<void> => {
    if (chapterId == null) return
    setBusy(true)
    setError('')
    try {
      const codes = (await window.xinyue?.chapterMaterialsSet(chapterId, picked)) ?? picked
      onSaved?.(codes)
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6" onClick={onClose}>
      <div
        className="flex max-h-[86vh] w-full max-w-[860px] flex-col overflow-hidden rounded-lg border border-[#2c323c] bg-[#15181d]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#242933] px-4 py-3">
          <div>
            <div className="text-[13px] text-[#d7dce5]">本章指定手法</div>
            <div className="mt-0.5 text-[10px] text-[#5f6878]">
              勾中的招会写进这一章的正文提示词，只对这一章生效。不勾就按常规写。
            </div>
          </div>
          <button className="text-[17px] leading-none text-[#6d7686] hover:text-[#c3c9d4]" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="flex flex-col gap-2 border-b border-[#242933] px-4 py-2.5">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜手法：钩子、潜台词、注水、扩写、两难…"
            className="w-full rounded border border-[#2c323c] bg-[#0f1114] px-2.5 py-1.5 text-[12px] text-[#d7dce5] outline-none focus:border-[#4a5568]"
          />
          <div className="flex flex-wrap gap-1.5">
            <button
              className={
                'rounded border px-2 py-0.5 text-[10px] ' +
                (category === '' ? 'border-[#4a5568] bg-[#242a34] text-[#d7dce5]' : 'border-[#2c323c] text-[#8b93a1]')
              }
              onClick={() => setCategory('')}
            >
              全部 {MATERIALS.length}
            </button>
            {MATERIAL_CATEGORIES.map((c) => (
              <button
                key={c.key}
                title={c.hint}
                className={
                  'rounded border px-2 py-0.5 text-[10px] ' +
                  (category === c.key ? 'border-[#4a5568] bg-[#242a34] text-[#d7dce5]' : 'border-[#2c323c] text-[#8b93a1]')
                }
                onClick={() => setCategory(c.key)}
              >
                {c.label} {MATERIALS.filter((m) => m.category === c.key).length}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
          {list.length === 0 ? (
            <p className="py-6 text-center text-[11px] text-[#5f6878]">没搜到。换个说法，比如「钩子」「对话」「扩写」。</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {list.map((m) => {
                const on = picked.includes(m.code)
                return (
                  <button
                    key={m.code}
                    onClick={() => toggle(m.code)}
                    className={
                      'rounded border px-2.5 py-2 text-left transition-colors ' +
                      (on ? 'border-[#4a5568] bg-[#1d2229]' : 'border-[#242933] bg-[#14161a] hover:border-[#3a4250]')
                    }
                  >
                    <div className="flex items-center gap-2">
                      <span className={'text-[12px] ' + (on ? 'text-[#d7dce5]' : 'text-[#a8b0bd]')}>
                        {on ? '✓ ' : ''}
                        {m.title}
                      </span>
                      <span className="text-[9px] text-[#4d5666]">{m.code}</span>
                    </div>
                    <div className="mt-0.5 text-[10px] leading-4 text-[#6d7686]">{m.use}</div>
                    {on ? (
                      <div className="mt-1 flex flex-col gap-0.5 border-t border-[#242933] pt-1">
                        {m.how.map((h) => (
                          <span key={h} className="text-[10px] leading-4 text-[#8b93a1]">
                            · {h}
                          </span>
                        ))}
                        {m.example ? (
                          <span className="mt-0.5 text-[10px] italic leading-4 text-[#4d5666]">例：{m.example}</span>
                        ) : null}
                      </div>
                    ) : null}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[#242933] px-4 py-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <Badge tone={picked.length ? 'ok' : 'muted'}>已选 {picked.length} 条</Badge>
            {picked.length > 5 ? (
              <span className="text-[10px] text-[#e6b96a]">超过 5 条只会用前 5 条，招多反而糊</span>
            ) : null}
            {picked.length ? (
              <button className="text-[10px] text-[#6d7686] underline" onClick={() => setPicked([])}>
                清空
              </button>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {error ? <span className="text-[10px] text-[#e79aa6]">{error}</span> : null}
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              取消
            </Button>
            <Button variant="primary" onClick={() => void save()} disabled={busy || chapterId == null}>
              {busy ? '保存中…' : '带进这一章'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
