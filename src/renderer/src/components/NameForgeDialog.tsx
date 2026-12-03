// 取名器：批量出名字，候选不落盘，采纳了才写进角色卡或设定。
//
// 为什么单独做一个弹窗，而不是让「角色生成」顺手起名：
// 生成整张角色卡是一次大调用，经常被截断；而「我就要三个反派出场用的名字」是高频小需求，
// 单独取名又快又便宜，还不会顺手改掉已经定好的角色。
import { useCallback, useEffect, useState } from 'react'
import type { AdoptResult, NameCandidate, NameInventory, NameKindDef } from '../../../preload'
import { Badge, Button } from './ui'

export interface NameForgeDialogProps {
  projectId: number
  /** 采纳成功后通知调用方刷新（角色页刷新角色，设定页刷新设定） */
  onAdopted?: (result: AdoptResult, kind: string) => void
  onClose: () => void
}

const KIND_FALLBACK: NameKindDef[] = [
  { key: 'person', label: '人名', store: 'character', hint: '' },
  { key: 'place', label: '地名', store: 'setting', hint: '' },
  { key: 'faction', label: '势力', store: 'setting', hint: '' },
  { key: 'technique', label: '功法', store: 'setting', hint: '' },
  { key: 'treasure', label: '宝物', store: 'setting', hint: '' },
]

export function NameForgeDialog({ projectId, onAdopted, onClose }: NameForgeDialogProps) {
  const [kinds, setKinds] = useState<NameKindDef[]>(KIND_FALLBACK)
  const [kind, setKind] = useState('person')
  const [count, setCount] = useState(8)
  const [extra, setExtra] = useState('')
  const [inv, setInv] = useState<NameInventory | null>(null)
  const [candidates, setCandidates] = useState<NameCandidate[]>([])
  const [picked, setPicked] = useState<string[]>([])
  const [adopted, setAdopted] = useState<string[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadInv = useCallback(async () => {
    setInv((await window.xinyue?.namesInventory(projectId)) ?? null)
  }, [projectId])

  useEffect(() => {
    void (async () => {
      const list = (await window.xinyue?.namesKinds()) ?? []
      if (list.length) setKinds(list)
      await loadInv()
    })()
  }, [loadInv])

  const current = kinds.find((k) => k.key === kind) ?? kinds[0]

  const generate = async (): Promise<void> => {
    setBusy('正在取名…')
    setError('')
    setNotice('')
    setAdopted([])
    setPicked([])
    try {
      const r = await window.xinyue?.namesGenerate(projectId, kind, count, extra)
      if (!r) return
      setCandidates(r.candidates)
      setPicked(r.candidates.map((c) => c.name))
      if (!r.candidates.length) setError('模型这次没给出能用的名字（可能都跟书里已有名字太像了），再点一次试试。')
      else if (r.dropped > 0) setNotice('模型给了 ' + (r.candidates.length + r.dropped) + ' 个，其中 ' + r.dropped + ' 个跟书里已有的名字撞了，已经剔掉。')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const adopt = async (): Promise<void> => {
    if (!picked.length) return
    setBusy('正在写入…')
    setError('')
    try {
      const done: string[] = []
      let last: AdoptResult | null = null
      for (const name of picked) {
        const note = candidates.find((c) => c.name === name)?.note ?? ''
        const r = await window.xinyue?.namesAdopt(projectId, kind, name, note)
        if (r) {
          done.push(name)
          last = r
        }
      }
      setAdopted(done)
      setCandidates((prev) => prev.filter((c) => !done.includes(c.name)))
      setPicked([])
      if (last) onAdopted?.(last, kind)
      setNotice('已写入 ' + done.length + ' 个：' + done.join('、'))
      await loadInv()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const used = inv?.counts[kind] ?? 0
  const cap = kind === 'person' ? (inv?.personMax ?? 60) : (inv?.totalMax ?? 200)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6" onClick={onClose}>
      <div
        className="flex max-h-[86vh] w-full max-w-[820px] flex-col overflow-hidden rounded-lg border border-[#2c323c] bg-[#15181d]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#242933] px-4 py-3">
          <div>
            <div className="text-[13px] text-[#d7dce5]">取名器</div>
            <div className="mt-0.5 text-[10px] text-[#5f6878]">
              按这本书的题材与世界观起名，会先跟书里已有的名字比一遍。候选不落盘，勾了「采纳」才写进去。
            </div>
          </div>
          <button className="text-[17px] leading-none text-[#6d7686] hover:text-[#c3c9d4]" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#242933] px-4 py-2.5">
          {kinds.map((k) => (
            <button
              key={k.key}
              className={
                'rounded border px-2.5 py-1 text-[11px] ' +
                (kind === k.key
                  ? 'border-[#4a5568] bg-[#242a34] text-[#d7dce5]'
                  : 'border-[#2c323c] text-[#8b93a1] hover:text-[#c3c9d4]')
              }
              onClick={() => {
                setKind(k.key)
                setCandidates([])
                setPicked([])
                setNotice('')
                setError('')
              }}
            >
              {k.label}
            </button>
          ))}
          <span className="ml-auto text-[10px] text-[#5f6878]">
            这个分类已有 {used} 条
            {kind === 'person' ? "（人名上限 " + (inv?.personMax ?? 60) + '）' : "（全书名字合计上限 " + (inv?.totalMax ?? 200) + '）'}
          </span>
        </div>

        <div className="flex flex-col gap-2 border-b border-[#242933] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#8b93a1]">要几个</span>
            <select
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="rounded border border-[#2c323c] bg-[#0f1114] px-2 py-1 text-[11px] text-[#d7dce5]"
            >
              {[5, 8, 10, 12].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <span className="text-[10px] text-[#5f6878]">{current?.hint ?? ''}</span>
          </div>
          <input
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            placeholder="额外要求（可空）：比如「都要两个字」「反派姓要生一点」「不要用龙/凤」"
            className="w-full rounded border border-[#2c323c] bg-[#0f1114] px-2.5 py-1.5 text-[12px] text-[#d7dce5] outline-none focus:border-[#4a5568]"
          />
        </div>

        <div className="flex-1 overflow-auto px-4 py-3">
          {!candidates.length ? (
            <div className="py-10 text-center text-[11px] text-[#5f6878]">
              点下面的「✦ 取一批」开始。一次 5-12 个，撞名的会被自动剔掉。
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {candidates.map((c) => {
                const on = picked.includes(c.name)
                return (
                  <button
                    key={c.name}
                    className={
                      'flex items-start gap-2 rounded border px-2.5 py-1.5 text-left ' +
                      (on ? 'border-[#4a5568] bg-[#1d232c]' : 'border-[#242933] hover:border-[#3a4250]')
                    }
                    onClick={() =>
                      setPicked((prev) => (on ? prev.filter((x) => x !== c.name) : [...prev, c.name]))
                    }
                  >
                    <span className={'mt-0.5 text-[11px] ' + (on ? 'text-[#7aa2f7]' : 'text-[#3f4756]')}>
                      {on ? '☑' : '☐'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="text-[13px] text-[#dbe1ea]">{c.name}</span>
                      <span className="ml-2 text-[10px] text-[#7f8896]">{c.note}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
          {notice && <div className="mt-2 text-[10px] text-[#7fb37f]">{notice}</div>}
          {adopted.length > 0 && (
            <div className="mt-1 text-[10px] text-[#5f6878]">
              已写入 {current?.store === 'character' ? '角色卡（配角）' : '设定'}：{adopted.join('、')}
            </div>
          )}
          {error && <div className="mt-2 text-[10px] text-[#e07b7b]">{error}</div>}
        </div>

        <div className="flex items-center gap-2 border-t border-[#242933] px-4 py-2.5">
          <Badge tone="muted">候选不落盘</Badge>
          <span className="text-[10px] text-[#5f6878]">
            全书名字合计 {inv?.total ?? 0} / {inv?.totalMax ?? 200}
            {kind === 'person' ? '（人名 ' + (inv?.counts?.person ?? 0) + ' / ' + cap + '）' : ''}
          </span>
          <div className="ml-auto flex gap-2">
            <Button onClick={onClose}>关闭</Button>
            <Button onClick={() => void generate()} disabled={!!busy}>
              {busy === '正在取名…' ? busy : '✦ 取一批'}
            </Button>
            <Button onClick={() => void adopt()} disabled={!!busy || !picked.length}>
              {busy === '正在写入…' ? busy : '采纳选中（' + picked.length + '）'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
