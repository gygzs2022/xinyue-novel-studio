import { useEffect, useMemo, useState } from 'react'
import type { ProjectRefView, RefExcerptView, RefView } from '../../../preload'
import { Badge, Button, EmptyHint } from './ui'

/**
 * 写法对照台。
 *
 * 为什么需要它：作者改稿时最常问的一句话是「这里该怎么写」—— 心里其实有参照
 * （某本参考书里的一个段子、自己摘过的三条干货），只是那个参照不在眼前。
 * 把「我的正文段落」和「文献里的参考段落」并排放，看完顺手写一句批注，
 * 批注就带着原句进了重修环节。它不写稿，只把「看」这一步变得有据可依。
 */
export default function CompareDialog({
  open,
  projectId,
  text,
  onClose,
  onCreateNote,
}: {
  open: boolean
  projectId: number
  text: string
  onClose: () => void
  onCreateNote: (quote: string, note: string) => Promise<void>
}) {
  const [paras, setParas] = useState<string[]>([])
  const [quote, setQuote] = useState('')
  const [note, setNote] = useState('')
  const [links, setLinks] = useState<ProjectRefView[]>([])
  const [refs, setRefs] = useState<RefView[]>([])
  const [activeRef, setActiveRef] = useState<number | null>(null)
  const [excerpts, setExcerpts] = useState<RefExcerptView[]>([])
  const [fallback, setFallback] = useState('')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    if (!open) return
    const list = (text ?? '')
      .split(/\n+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0)
    setParas(list)
    setQuote('')
    setNote('')
    setMsg('')
    void (async () => {
      try {
        const ls = (await window.xinyue?.refLinks(projectId)) ?? []
        setLinks(ls.filter((l) => l.enabled))
        if (ls.length) setActiveRef(ls[0].referenceId)
        setRefs((await window.xinyue?.refsList()) ?? [])
      } catch (e) {
        setMsg((e as Error).message)
      }
    })()
  }, [open, projectId, text])

  const topics = useMemo(() => {
    const q = search.trim()
    const source = links.length ? links.map((l) => ({ id: l.referenceId, title: l.refTitle })) : refs.map((r) => ({ id: r.id, title: r.title }))
    return q ? source.filter((s) => s.title.includes(q)) : source
  }, [links, refs, search])

  useEffect(() => {
    if (activeRef == null) {
      setExcerpts([])
      setFallback('')
      return
    }
    void (async () => {
      try {
        const ex = (await window.xinyue?.refExcerpts(activeRef)) ?? []
        setExcerpts(ex)
        if (!ex.length) {
          const r = await window.xinyue?.refGet(activeRef)
          setFallback((r?.summary ?? '') + '\n\n' + (r?.contentMd ?? ''))
        } else {
          setFallback('')
        }
      } catch (e) {
        setMsg((e as Error).message)
      }
    })()
  }, [activeRef])

  if (!open) return null

  const save = async (): Promise<void> => {
    const t = note.trim()
    if (!t) {
      setMsg('先在下面写一句：这段哪里好、你想学它什么')
      return
    }
    setBusy(true)
    setMsg('')
    try {
      await onCreateNote(quote, t)
      setNote('')
      setMsg('已记入批注 —— 去右栏「批注」里能看到，重修时会带上它')
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6">
      <div className="flex h-full max-h-[86vh] w-full max-w-6xl flex-col rounded-lg border border-[#2c323c] bg-[#171a20] shadow-2xl">
        <div className="flex shrink-0 items-center gap-3 border-b border-[#242933] px-4 py-2.5">
          <span className="text-[13px] text-[#e6e8ec]">写法对照台</span>
          <span className="text-[11px] text-[#5f6878]">左边你的正文，右边文献里的参考段落 —— 看着写一条批注，重修时会逐条落实</span>
          <div className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            关闭
          </Button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-2 gap-0">
          {/* 左：我的正文 */}
          <div className="flex min-h-0 flex-col border-r border-[#242933]">
            <div className="shrink-0 border-b border-[#242933] px-3 py-1.5 text-[11px] text-[#6d7686]">
              我的正文 · 点一段作为批注原句
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-3">
              {paras.length === 0 ? (
                <EmptyHint>这一章还没有正文。</EmptyHint>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {paras.map((p, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => setQuote(p.slice(0, 300))}
                        className={
                          'w-full rounded px-2 py-1.5 text-left text-[12px] leading-6 ' +
                          (quote && p.startsWith(quote.slice(0, 40))
                            ? 'bg-[#2a3140] text-[#e6e8ec]'
                            : 'text-[#a8b0bd] hover:bg-[#1d222b]')
                        }
                      >
                        <span className="mr-1.5 text-[10px] text-[#3f4756]">{i + 1}</span>
                        {p.length > 220 ? p.slice(0, 220) + '…' : p}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* 右：文献参考 */}
          <div className="flex min-h-0 flex-col">
            <div className="shrink-0 border-b border-[#242933] px-3 py-1.5">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-[#6d7686]">
                  {links.length ? '本书关联的文献' : '文献库（这本书还没关联文献）'}
                </span>
                <div className="flex-1" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜标题"
                  className="w-32 rounded border border-[#2c323c] bg-[#14161a] px-2 py-0.5 text-[11px] text-[#c3c9d4] outline-none"
                />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {topics.map((tp) => (
                  <button
                    key={tp.id}
                    type="button"
                    onClick={() => setActiveRef(tp.id)}
                    className={
                      'rounded px-2 py-0.5 text-[11px] ' +
                      (activeRef === tp.id ? 'bg-[#2a3140] text-[#e6e8ec]' : 'text-[#8b93a1] hover:text-[#c3c9d4]')
                    }
                  >
                    {tp.title}
                  </button>
                ))}
                {topics.length === 0 ? <span className="text-[11px] text-[#4d5666]">没有匹配的文献</span> : null}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-3">
              {excerpts.length ? (
                <ul className="flex flex-col gap-2">
                  {excerpts.map((ex) => (
                    <li key={ex.id} className="rounded border border-[#242933] bg-[#14161a] px-2.5 py-2">
                      {ex.label ? <Badge tone="muted">{ex.label}</Badge> : null}
                      <p className="mt-1 whitespace-pre-wrap text-[12px] leading-6 text-[#a8b0bd]">{ex.content}</p>
                      {ex.note ? <p className="mt-1 text-[11px] text-[#6d7686]">备注：{ex.note}</p> : null}
                    </li>
                  ))}
                </ul>
              ) : fallback.trim() ? (
                <p className="whitespace-pre-wrap text-[12px] leading-6 text-[#8b93a1]">{fallback.slice(0, 4000)}</p>
              ) : (
                <EmptyHint>这篇文献还没有摘录。去文献库给它存两条摘录，对照台里就能逐条看。</EmptyHint>
              )}
            </div>
          </div>
        </div>

        <div className="shrink-0 border-t border-[#242933] p-3">
          {quote ? (
            <p className="mb-1.5 line-clamp-2 border-l-2 border-[#4c5a78] pl-2 text-[11px] leading-5 text-[#6d7686]">「{quote}」</p>
          ) : (
            <p className="mb-1.5 text-[11px] text-[#4d5666]">没选原句也行 —— 那就是针对整章的意见</p>
          )}
          <div className="flex items-start gap-2">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="比如：这一段的「进门前先看门后」值得学 —— 我的第一章也是推门，但没有这个动作"
              className="min-h-[52px] flex-1 resize-none rounded border border-[#2c323c] bg-[#14161a] px-2.5 py-1.5 text-[12px] leading-6 text-[#e6e8ec] outline-none"
            />
            <Button variant="primary" onClick={() => void save()} disabled={busy}>
              {busy ? '记录中…' : '记入批注'}
            </Button>
          </div>
          {msg ? <p className="mt-1.5 text-[11px] text-[#a99bff]">{msg}</p> : null}
        </div>
      </div>
    </div>
  )
}
