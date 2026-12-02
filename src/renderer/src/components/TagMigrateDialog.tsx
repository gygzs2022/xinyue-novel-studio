// 「一键换成平台词」对话框。
//
// 为什么不是点一下就全换掉：换词会抹平作者原本的意图（「断剑金手指」换成「剑修」，
// 读者看到的信息不一样了），所以模型只出方案，这里逐条摆给作者看，确认了才写回。
// AI 不可用时也能用 —— 每行默认已经按字面挑了最近的平台词，作者自己改也行。
import { useEffect, useState } from 'react'
import { Button } from './ui'
import {
  FANQIE_CONTENT_GROUPS,
  FANQIE_READ_GROUPS,
  nearbyPlatformTags,
  type FanqieTagKind,
} from '../../../shared/fanqieTags'

/** 保留原词，不换 */
export const TAG_KEEP = '__keep'
/** 删掉这个标签 */
export const TAG_DROP = '__drop'

export interface TagMigrateDialogProps {
  open: boolean
  /** 没有作品时（开书向导还没建书）AI 不可用，只能手挑 */
  projectId?: number
  tags: string[]
  kind: FanqieTagKind
  onClose: () => void
  /** key = 原词，value = 平台词 / TAG_KEEP / TAG_DROP */
  onApply: (picked: Record<string, string>) => void
}

export function TagMigrateDialog({ open, projectId, tags, kind, onClose, onApply }: TagMigrateDialogProps) {
  const groups = kind === 'read' ? FANQIE_READ_GROUPS : FANQIE_CONTENT_GROUPS
  const kindLabel = kind === 'read' ? '阅读标签' : '内容标签'
  const [choice, setChoice] = useState<Record<string, string>>({})
  const [reason, setReason] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [aiNote, setAiNote] = useState('')

  useEffect(() => {
    if (!open) return
    const next: Record<string, string> = {}
    // 默认一律「保留原词」—— 字面猜出来的词经常是错的（断剑金手指 → 断层），
    // 默认选中它等于让作者点一下「应用」就被改掉。候选放在下拉的第一组里，作者想要自己挑。
    for (const t of tags) next[t] = TAG_KEEP
    setChoice(next)
    setReason({})
    setError('')
    setAiNote('')
  }, [open, kind, tags.join('|')])

  if (!open) return null

  const aiMap = async (): Promise<void> => {
    if (!projectId) return
    setBusy(true)
    setError('')
    setAiNote('')
    try {
      const r = await window.xinyue?.tagsMapRun(projectId, tags, kind)
      if (!r) {
        setError('AI 接口不可用，先手动挑')
        return
      }
      const nextChoice: Record<string, string> = { ...choice }
      const nextReason: Record<string, string> = {}
      for (const item of r.items) {
        nextChoice[item.from] = item.to || TAG_KEEP
        nextReason[item.from] = item.reason
      }
      setChoice(nextChoice)
      setReason(nextReason)
      const missing = tags.filter((t) => !r.items.some((i) => i.from === t))
      const notes: string[] = []
      if (r.items.length) notes.push('AI 配了 ' + r.items.length + ' 个')
      if (missing.length) notes.push('没配到的 ' + missing.length + ' 个保持原样')
      if (r.rejected.length) notes.push('模型编的词已丢弃（' + r.rejected.join('、') + '）')
      setAiNote(notes.join('；'))
    } catch (e) {
      setError((e as Error).message || 'AI 配词失败，可以先手动挑')
    } finally {
      setBusy(false)
    }
  }

  const chosen = tags.filter((t) => (choice[t] ?? TAG_KEEP) !== TAG_KEEP)
  const dropped = tags.filter((t) => choice[t] === TAG_DROP)
  // 两个词换成同一个平台词时，应用后只会剩一个 —— 提前说清，别让作者以为丢了
  const targetCount = new Map<string, number>()
  for (const t of tags) {
    const v = choice[t] ?? TAG_KEEP
    if (v === TAG_KEEP || v === TAG_DROP) continue
    targetCount.set(v, (targetCount.get(v) ?? 0) + 1)
  }
  const dupWords = Array.from(targetCount.entries()).filter(([, n]) => n > 1).map(([w]) => w)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6">
      <div className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#2c323c] bg-[#161920] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#252b36] px-4 py-3">
          <div>
            <h3 className="text-[14px] font-medium text-[#e6e8ec]">换成番茄平台词 · {kindLabel}</h3>
            <p className="mt-0.5 text-[12px] text-[#6d7686]">
              下面 {tags.length} 个词在后台选不到。点「让 AI 配一遍」让它按作品档案配，或者每行自己挑。改完点「应用」才写回。
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-[#6d7686] hover:text-[#c3c9d4]">
            ×
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
          {tags.map((t) => {
            const value = choice[t] ?? TAG_KEEP
            const nearby = nearbyPlatformTags(t, kind, 5)
            const isKeep = value === TAG_KEEP
            const isDrop = value === TAG_DROP
            return (
              <div key={t} className="mb-2 rounded-md border border-[#252b36] bg-[#12141a] px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded bg-[#33291f] px-2 py-0.5 text-[12px] text-[#d7a06a]">
                    ⚠ {t}
                  </span>
                  <span className="text-[12px] text-[#6d7686]">→</span>
                  <select
                    value={value}
                    onChange={(e) => setChoice({ ...choice, [t]: e.target.value })}
                    className={
                      'rounded-md border px-2 py-1 text-[13px] outline-none ' +
                      (isKeep
                        ? 'border-[#3a424f] bg-[#1b1f27] text-[#8b93a1]'
                        : isDrop
                          ? 'border-[#5a3138] bg-[#2a1a1e] text-[#e79aa6]'
                          : 'border-[#4a5570] bg-[#2f3750] text-[#dfe4f5]')
                    }
                  >
                    <option value={TAG_KEEP}>保留原词（上架前自己再改）</option>
                    <option value={TAG_DROP}>删掉这个标签</option>
                    {nearby.length ? (
                      <optgroup label="猜你想换">
                        {nearby.map((n) => (
                          <option key={'n-' + n} value={n}>
                            {n}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                    {groups.map((g) => (
                      <optgroup key={g.key} label={g.label}>
                        {g.tags.map((n) => (
                          <option key={g.key + '-' + n} value={n}>
                            {n}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  {reason[t] ? <span className="text-[12px] text-[#6d7686]">{reason[t]}</span> : null}
                </div>
              </div>
            )
          })}

          {error ? <p className="mt-2 text-[12px] text-[#e79aa6]">{error}</p> : null}
          {aiNote ? <p className="mt-2 text-[12px] text-[#7fb28a]">{aiNote}</p> : null}
          {dupWords.length ? (
            <p className="mt-2 text-[12px] text-[#d7a06a]">
              有 {dupWords.length} 个平台词被两个原词同时选中（{dupWords.join('、')}），应用后只保留一个，另一个原词会消失。
            </p>
          ) : null}
          {!projectId ? (
            <p className="mt-2 text-[12px] text-[#6d7686]">作品还没建好，AI 配词暂时用不了 —— 先手动挑，建好后再来。</p>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-[#252b36] px-4 py-3">
          <span className="text-[12px] text-[#6d7686]">
            会换 {chosen.length - dropped.length} 个、删 {dropped.length} 个、留 {tags.length - chosen.length} 个
          </span>
          <div className="flex gap-2">
            <Button onClick={onClose}>取消</Button>
            <Button onClick={() => void aiMap()} disabled={busy || !projectId} title={projectId ? '让模型看着作品档案配一遍' : '还没有作品'}>
              {busy ? 'AI 配词中…' : '✦ 让 AI 配一遍'}
            </Button>
            <Button variant="primary" onClick={() => onApply(choice)}>
              应用替换
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
