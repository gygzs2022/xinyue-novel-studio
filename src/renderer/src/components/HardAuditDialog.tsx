// 硬规则审计：三件事全部在本地用字符串比对完成，不发一个字给模型，所以不花 token。
//
// 为什么必须做成代码而不是提示词：模型没有账本。你问它「这个角色是不是已经死了」，
// 它只能凭上下文猜；而死亡、用掉、知道这三件事恰恰是可以精确记录的。
// 这里查的只有三类硬伤，文笔与节奏交给「本地体检」和「评审团」。
import { useCallback, useEffect, useState } from 'react'
import type { AuditReport, BoundView, ItemView } from '../../../preload'
import { Badge, Button } from './ui'

export interface HardAuditDialogProps {
  chapterId: number
  projectId: number
  onClose: () => void
}

const ITEM_STATES: { key: ItemView['state']; label: string }[] = [
  { key: 'held', label: '在手' },
  { key: 'consumed', label: '已用尽' },
  { key: 'lost', label: '已遗失' },
  { key: 'destroyed', label: '已损毁' },
]

const CODE_LABEL: Record<string, string> = {
  dead_character: '死亡角色出场',
  resource_use: '资源连续性',
  knowledge_leak: '信息边界',
}

export function HardAuditDialog({ chapterId, projectId, onClose }: HardAuditDialogProps) {
  const [report, setReport] = useState<AuditReport | null>(null)
  const [items, setItems] = useState<ItemView[]>([])
  const [bounds, setBounds] = useState<BoundView[]>([])
  const [tab, setTab] = useState<'issues' | 'items' | 'bounds'>('issues')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const [itemName, setItemName] = useState('')
  const [itemOwner, setItemOwner] = useState('')
  const [itemState, setItemState] = useState<ItemView['state']>('held')
  const [boundWho, setBoundWho] = useState('')
  const [boundFact, setBoundFact] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const [rep, its, bnds] = await Promise.all([
        window.xinyue!.hardAudit(chapterId),
        window.xinyue!.hardItems(projectId),
        window.xinyue!.hardBounds(projectId),
      ])
      setReport(rep)
      setItems(its)
      setBounds(bnds)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [chapterId, projectId])

  useEffect(() => {
    void load()
  }, [load])

  const addItem = async (): Promise<void> => {
    if (!itemName.trim()) return
    setBusy('正在记…')
    try {
      await window.xinyue!.hardItemSave({
        projectId,
        name: itemName.trim(),
        owner: itemOwner.trim() || null,
        state: itemState,
      })
      setItemName('')
      setItemOwner('')
      setItemState('held')
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const addBound = async (): Promise<void> => {
    if (!boundWho.trim() || !boundFact.trim()) return
    setBusy('正在记…')
    try {
      await window.xinyue!.hardBoundSave({
        projectId,
        character: boundWho.trim(),
        fact: boundFact.trim(),
        state: 'unknown',
      })
      setBoundWho('')
      setBoundFact('')
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const stats = report?.stats
  const issues = report?.issues ?? []
  const high = issues.filter((i) => i.severity === 'high').length

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6" onClick={onClose}>
      <div
        className="flex max-h-[88vh] w-full max-w-[900px] flex-col overflow-hidden rounded-lg border border-[#2c323c] bg-[#15181d]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#242933] px-4 py-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-[#d7dce5]">硬规则审计</span>
              <Badge tone="ok">0 token · 不发请求</Badge>
              {report && <span className="text-[10px] text-[#5f6878]">{report.chapterTitle}</span>}
            </div>
            <div className="mt-0.5 text-[10px] text-[#5f6878]">
              只查三件能数清楚的事：死了的人有没有出场、用掉的东西有没有再用、不该知道的事有没有说出口。文笔和节奏不在这里管。
            </div>
          </div>
          <button className="text-[17px] leading-none text-[#6d7686] hover:text-[#c3c9d4]" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-[#242933] px-4 py-2.5">
          <span className={'text-[15px] ' + (high ? 'text-[#e0a36a]' : 'text-[#7fb37f]')}>
            {issues.length}
          </span>
          <span className="text-[10px] text-[#8b93a1]">
            {issues.length ? '处需要看一眼（硬伤 ' + high + ' 处）' : '这一章没查出穿帮'}
          </span>
          <span className="ml-3 text-[10px] text-[#5f6878]">
            角色 {stats?.characters ?? 0}（生死已标 {stats?.deadOrAbsent ?? 0}）· 账本 {stats?.items ?? 0}（已离手 {stats?.offBook ?? 0}）· 边界 {stats?.bounds ?? 0}（未知 {stats?.unknown ?? 0}）· 正文 {stats?.words ?? 0} 字
          </span>
          <Button className="ml-auto" onClick={() => void load()} disabled={!!busy}>
            重跑一遍
          </Button>
        </div>

        <div className="flex gap-1.5 border-b border-[#242933] px-4 py-2">
          {([
            ['issues', '审计结果（' + issues.length + '）'],
            ['items', '资源账本（' + items.length + '）'],
            ['bounds', '信息边界（' + bounds.length + '）'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              className={
                'rounded border px-2.5 py-1 text-[11px] ' +
                (tab === key
                  ? 'border-[#4a5568] bg-[#242a34] text-[#d7dce5]'
                  : 'border-[#2c323c] text-[#8b93a1] hover:text-[#c3c9d4]')
              }
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-auto px-4 py-3">
          {tab === 'issues' && (
            <div className="flex flex-col gap-2">
              {!issues.length && (
                <div className="py-9 text-center text-[11px] text-[#5f6878]">
                  没查出穿帮。注意：只有角色卡标了生死、账本记了东西、边界写了「谁还不知道什么」，这个体检才有用 —— 三样都是空的就等于没查。
                </div>
              )}
              {issues.map((it, i) => (
                <div key={i} className="rounded border border-[#2c323c] bg-[#0f1114] px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className={'rounded px-1.5 py-0.5 text-[10px] ' + (it.severity === 'high' ? 'bg-[#3a2a20] text-[#e0a36a]' : 'bg-[#242a34] text-[#8b93a1]')}>
                      {CODE_LABEL[it.code] ?? it.code}
                    </span>
                    <span className="text-[10px] text-[#5f6878]">第 {it.index} 字</span>
                  </div>
                  <div className="mt-1 text-[12px] leading-relaxed text-[#c3c9d4]">{it.message}</div>
                  <div className="mt-1 rounded bg-[#15181d] px-2 py-1 text-[10px] leading-relaxed text-[#7f8896]">
                    {it.excerpt}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'items' && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="东西的名字，如：九转还魂丹"
                  className="w-[240px] rounded border border-[#2c323c] bg-[#0f1114] px-2 py-1 text-[11px] text-[#d7dce5] outline-none focus:border-[#4a5568]"
                />
                <input
                  value={itemOwner}
                  onChange={(e) => setItemOwner(e.target.value)}
                  placeholder="在谁手里（可空）"
                  className="w-[140px] rounded border border-[#2c323c] bg-[#0f1114] px-2 py-1 text-[11px] text-[#d7dce5] outline-none focus:border-[#4a5568]"
                />
                <select
                  value={itemState}
                  onChange={(e) => setItemState(e.target.value as ItemView['state'])}
                  className="rounded border border-[#2c323c] bg-[#0f1114] px-2 py-1 text-[11px] text-[#d7dce5]"
                >
                  {ITEM_STATES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <Button onClick={() => void addItem()} disabled={!!busy || !itemName.trim()}>
                  记一笔
                </Button>
              </div>
              <div className="text-[10px] text-[#5f6878]">
                记的是「什么时候得到、什么时候用掉」。只记会反复出现的关键东西，不要给每块灵石都记账。
              </div>
              {!items.length && <div className="py-6 text-center text-[11px] text-[#5f6878]">账本还是空的。</div>}
              {items.map((it) => (
                <div key={it.id} className="flex items-center gap-2 rounded border border-[#242933] px-2.5 py-1.5">
                  <span className="text-[12px] text-[#dbe1ea]">{it.name}</span>
                  {it.owner && <span className="text-[10px] text-[#5f6878]">· {it.owner}</span>}
                  <select
                    value={it.state}
                    onChange={(e) =>
                      void window.xinyue!.hardItemSave({ id: it.id, projectId, name: it.name, owner: it.owner, state: e.target.value }).then(load)
                    }
                    className="ml-auto rounded border border-[#2c323c] bg-[#0f1114] px-1.5 py-0.5 text-[10px] text-[#c3c9d4]"
                  >
                    {ITEM_STATES.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  <button
                    className="text-[10px] text-[#6d7686] hover:text-[#e07b7b]"
                    onClick={() => void window.xinyue!.hardItemDelete(it.id).then(load)}
                  >
                    删
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'bounds' && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  value={boundWho}
                  onChange={(e) => setBoundWho(e.target.value)}
                  placeholder="角色名"
                  className="w-[140px] rounded border border-[#2c323c] bg-[#0f1114] px-2 py-1 text-[11px] text-[#d7dce5] outline-none focus:border-[#4a5568]"
                />
                <input
                  value={boundFact}
                  onChange={(e) => setBoundFact(e.target.value)}
                  placeholder="他还不知道的那件事，如：师父是自己杀的"
                  className="w-[320px] rounded border border-[#2c323c] bg-[#0f1114] px-2 py-1 text-[11px] text-[#d7dce5] outline-none focus:border-[#4a5568]"
                />
                <Button onClick={() => void addBound()} disabled={!!busy || !boundWho.trim() || !boundFact.trim()}>
                  记一笔
                </Button>
              </div>
              <div className="text-[10px] text-[#5f6878]">
                写「此刻还不知道」的事。等他在正文里知道了，把状态改成「已知道」，否则每次都会误报。
              </div>
              {!bounds.length && <div className="py-6 text-center text-[11px] text-[#5f6878]">还没有记任何信息边界。</div>}
              {bounds.map((b) => (
                <div key={b.id} className="flex items-center gap-2 rounded border border-[#242933] px-2.5 py-1.5">
                  <span className="text-[12px] text-[#dbe1ea]">{b.character}</span>
                  <span className="text-[10px] text-[#5f6878]">还不知道</span>
                  <span className="min-w-0 flex-1 truncate text-[11px] text-[#c3c9d4]">{b.fact}</span>
                  <select
                    value={b.state}
                    onChange={(e) =>
                      void window.xinyue!
                        .hardBoundSave({ id: b.id, projectId, character: b.character, fact: b.fact, state: e.target.value })
                        .then(load)
                    }
                    className="rounded border border-[#2c323c] bg-[#0f1114] px-1.5 py-0.5 text-[10px] text-[#c3c9d4]"
                  >
                    <option value="unknown">还不知道</option>
                    <option value="known">已知道</option>
                  </select>
                  <button
                    className="text-[10px] text-[#6d7686] hover:text-[#e07b7b]"
                    onClick={() => void window.xinyue!.hardBoundDelete(b.id).then(load)}
                  >
                    删
                  </button>
                </div>
              ))}
            </div>
          )}

          {error && <div className="mt-2 text-[10px] text-[#e07b7b]">{error}</div>}
        </div>
      </div>
    </div>
  )
}
