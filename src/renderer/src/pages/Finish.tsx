import { useCallback, useEffect, useRef, useState } from 'react'
import type { BookOverview, ExportFormat, ExportResult, ForeshadowLedger, OutlineView, SigningCheck } from '../../../preload'
import { Badge, Button, Card, EmptyHint, Field, Input, Select } from '../components/ui'
import { useProject } from './ProjectLayout'

const FORMATS: { value: ExportFormat; label: string; hint: string }[] = [
  { value: 'txt', label: 'TXT', hint: '纯文本，投稿与粘贴用' },
  { value: 'md', label: 'Markdown', hint: '每章保留结构，便于二次编辑' },
  { value: 'docx', label: 'Word (.docx)', hint: '带标题层级，适合投稿' },
  { value: 'epub', label: 'EPUB', hint: '带目录，适合阅读器' },
]

function fmtWan(n: number): string {
  return n >= 10000 ? (n / 10000).toFixed(1) + ' 万' : String(n)
}

export default function FinishPage() {
  const { project, reload } = useProject()
  const projectId = project?.id ?? 0

  const [overview, setOverview] = useState<BookOverview | null>(null)
  const [ledger, setLedger] = useState<ForeshadowLedger>({ plants: [], payoffs: [], open: [], openCount: 0 })
  const [outline, setOutline] = useState<OutlineView>({ volumes: [], loose: [] })
  const [signing, setSigning] = useState<SigningCheck | null>(null)

  const [format, setFormat] = useState<ExportFormat>('txt')
  const [volumeIds, setVolumeIds] = useState<number[]>([])
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [includePlan, setIncludePlan] = useState(false)
  const [includeReview, setIncludeReview] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [result, setResult] = useState<ExportResult | null>(null)
  const [exportError, setExportError] = useState('')

  const [report, setReport] = useState('')
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState('')
  const reqRef = useRef('')

  const load = useCallback(async () => {
    if (!projectId) return
    setOverview((await window.xinyue?.finishOverview(projectId)) ?? null)
    setLedger((await window.xinyue?.finishLedger(projectId)) ?? { plants: [], payoffs: [], open: [], openCount: 0 })
    setOutline((await window.xinyue?.outlineList(projectId)) ?? { volumes: [], loose: [] })
    setSigning((await window.xinyue?.signingCheck(projectId)) ?? null)
  }, [projectId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const off = window.xinyue?.onDelta(({ requestId, delta }) => {
      if (requestId !== reqRef.current) return
      setReport((prev) => prev + delta)
    })
    return () => off?.()
  }, [])

  const runCheck = async (): Promise<void> => {
    const requestId = 'finish-' + Date.now()
    reqRef.current = requestId
    setReport('')
    setCheckError('')
    setChecking(true)
    try {
      const text = await window.xinyue?.finishCheck(requestId, projectId)
      if (text) setReport(text)
    } catch (e) {
      setCheckError((e as Error).message)
    } finally {
      setChecking(false)
    }
  }

  const doExport = async (): Promise<void> => {
    setExporting(true)
    setExportError('')
    setResult(null)
    try {
      const r = await window.xinyue?.exportRun({
        projectId,
        format,
        volumeIds,
        chapterFrom: from ? Number(from) : null,
        chapterTo: to ? Number(to) : null,
        includePlan,
        includeReview,
      })
      setResult(r ?? null)
    } catch (e) {
      setExportError((e as Error).message)
    } finally {
      setExporting(false)
    }
  }

  const toggleVolume = (id: number): void =>
    setVolumeIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  return (
    <div className="flex h-full flex-col gap-4 overflow-auto p-6">
      <header className="flex items-center gap-3">
        <h1 className="text-xl font-medium">完结</h1>
        {overview ? <Badge tone="muted">已定稿 {overview.finalized}/{overview.chapters} 章</Badge> : null}
      </header>

      <div className="grid grid-cols-6 gap-3">
        {[
          ['卷', overview?.volumes ?? 0],
          ['章', overview?.chapters ?? 0],
          ['字数', fmtWan(overview?.words ?? 0)],
          ['有摘要', overview?.summarized ?? 0],
          ['有章纲', overview?.planCount ?? 0],
          ['已评审', overview?.reviewed ?? 0],
        ].map(([label, value]) => (
          <Card key={String(label)} title={String(label)}>
            <div className="text-xl text-[#e6e8ec]">{value}</div>
          </Card>
        ))}
      </div>

      {signing ? (
        <Card
          title={'签约自检 · ' + signing.platformLabel}
          actions={
            <span className={'text-[12px] ' + (signing.passed === signing.total ? 'text-[#7fcf9a]' : 'text-[#e6b96a]')}>
              {signing.passed} / {signing.total} 项达标
            </span>
          }
        >
          <p className="mb-3 text-[12px] leading-6 text-[#8b93a1]">{signing.verdict}</p>
          <div className="grid grid-cols-2 gap-2">
            {signing.items.map((it) => (
              <div
                key={it.key}
                className={
                  'rounded-md border px-3 py-2 text-[12px] ' +
                  (it.ok
                    ? 'border-[#2f4a3a] bg-[#16211b]'
                    : 'border-[#5a3a2a] bg-[#211a14]')
                }
              >
                <div className="flex items-center gap-2">
                  <span className={it.ok ? 'text-[#7fcf9a]' : 'text-[#e6b96a]'}>{it.ok ? '✓' : '!'}</span>
                  <span className="text-[#dfe4f5]">{it.label}</span>
                  <span className="text-[11px] text-[#6d7686]">{it.detail}</span>
                </div>
                {it.ok ? null : <p className="mt-1 text-[11px] leading-5 text-[#8b93a1]">{it.hint}</p>}
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px] leading-5 text-[#5f6878]">
            口径来自公开资料（2026 年初），各平台政策随时会变，以投稿时官方页面为准。本站不替你投稿，也不保证签约。
          </p>
        </Card>
      ) : null}

      <Card
        title="导出"
        actions={
          <Button variant="primary" onClick={() => void doExport()} disabled={exporting}>
            {exporting ? '导出中…' : '导出'}
          </Button>
        }
      >
        <div className="grid grid-cols-4 gap-3">
          <Field label="格式">
            <Select value={format} onChange={(e) => setFormat(e.target.value as ExportFormat)}>
              {FORMATS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="起止章节" hint="不填表示全部，序号从 1 开始">
            <div className="flex gap-2">
              <Input placeholder="起" value={from} onChange={(e) => setFrom(e.target.value)} />
              <Input placeholder="止" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </Field>
          <Field label="包含章纲">
            <Select value={includePlan ? '1' : '0'} onChange={(e) => setIncludePlan(e.target.value === '1')}>
              <option value="0">不包含</option>
              <option value="1">包含</option>
            </Select>
          </Field>
          <Field label="包含评审记录">
            <Select value={includeReview ? '1' : '0'} onChange={(e) => setIncludeReview(e.target.value === '1')}>
              <option value="0">不包含</option>
              <option value="1">包含</option>
            </Select>
          </Field>
        </div>

        <div className="mt-3">
          <div className="mb-1.5 text-[12px] text-[#8b93a1]">
            选择卷 {volumeIds.length ? '（已选 ' + volumeIds.length + ' 卷）' : '（全部）'}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {outline.volumes.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => toggleVolume(v.id)}
                className={
                  'rounded border px-2 py-1 text-[11px] transition-colors ' +
                  (volumeIds.includes(v.id)
                    ? 'border-[#4a5570] bg-[#2f3750] text-[#dfe4f5]'
                    : 'border-[#2c323c] text-[#6d7686] hover:text-[#c3c9d4]')
                }
              >
                {v.title} · {v.chapters.length} 章
              </button>
            ))}
            {volumeIds.length ? (
              <Button variant="ghost" onClick={() => setVolumeIds([])}>
                清空
              </Button>
            ) : null}
          </div>
        </div>

        <p className="mt-3 text-[11px] leading-5 text-[#5f6878]">
          {FORMATS.find((f) => f.value === format)?.hint}
        </p>
        {exportError ? <p className="mt-2 text-[12px] text-[#e79aa6]">{exportError}</p> : null}
        {result ? (
          <div className="mt-3 rounded-md border border-[#242933] bg-[#14161a] p-3">
            <div className="flex items-center gap-3 text-[12px]">
              <Badge tone="ok">导出成功</Badge>
              <span className="text-[#c3c9d4]">{result.fileName}</span>
              <span className="text-[#6d7686]">
                {result.chapterCount} 章 · {fmtWan(result.wordCount)} 字 · {(result.bytes / 1024).toFixed(0)} KB
              </span>
              <div className="flex-1" />
              <Button variant="ghost" onClick={() => void window.xinyue?.exportReveal(result.path)}>
                打开所在文件夹
              </Button>
            </div>
            <p className="mt-1.5 break-all text-[11px] text-[#5f6878]">{result.path}</p>
          </div>
        ) : null}
      </Card>

      <Card title="伏笔台账">
        {ledger.openCount > 0 ? (
          <div className="mb-3 rounded-md border border-[#6b4a22] bg-[#2a2012] p-3">
            <div className="mb-1.5 flex items-center gap-2">
              <span className="text-[13px] text-[#e6b96a]">账本里仍悬着 · {ledger.openCount} 条</span>
              <Badge tone="muted">写正文时注入的就是这份账本</Badge>
            </div>
            {ledger.open.length === 0 ? (
              <p className="text-[11px] text-[#8b93a1]">账本里没有未回收的伏笔。</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {ledger.open.map((h, i) => (
                  <li key={i} className="flex items-center gap-2 text-[11px]">
                    <span className="text-[#e6b96a]">·</span>
                    <span className="flex-1 text-[#c3c9d4]">{h.text}</span>
                    {h.openedIndex != null ? <span className="text-[#5f6878]">第 {h.openedIndex} 章埋</span> : null}
                    {h.advanceCount > 0 ? <span className="text-[#5f6878]">推进 {h.advanceCount} 次</span> : null}
                    {h.overdue ? <Badge tone="warn">15 章没动</Badge> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <h4 className="mb-2 text-[11px] tracking-[0.2em] text-[#5f6878]">
              埋设 · {ledger.plants.length}
            </h4>
            {ledger.plants.length === 0 ? (
              <EmptyHint>章纲里还没记录过伏笔</EmptyHint>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {ledger.plants.map((p, i) => (
                  <li key={i} className="rounded border border-[#242933] bg-[#14161a] px-2.5 py-1.5 text-[11px]">
                    <span className="text-[#6d7686]">
                      第 {p.chapterIndex} 章 {p.chapterTitle}
                    </span>
                    <p className="mt-0.5 text-[#c3c9d4]">{p.text}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h4 className="mb-2 text-[11px] tracking-[0.2em] text-[#5f6878]">
              回收 · {ledger.payoffs.length}
            </h4>
            {ledger.payoffs.length === 0 ? (
              <EmptyHint>还没记录过伏笔回收</EmptyHint>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {ledger.payoffs.map((p, i) => (
                  <li key={i} className="rounded border border-[#242933] bg-[#14161a] px-2.5 py-1.5 text-[11px]">
                    <span className="text-[#6d7686]">
                      第 {p.chapterIndex} 章 {p.chapterTitle}
                    </span>
                    <p className="mt-0.5 text-[#c3c9d4]">{p.text}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <p className="mt-3 text-[11px] leading-5 text-[#5f6878]">
          台账只把「埋设」和「回收」原样列出来，不做自动配对 —— 前后措辞常常不一致，硬匹配会给出误导结论。
          哪些没回收，交给下面的「全书体检」判断。
        </p>
      </Card>

      <Card
        title="全书体检"
        actions={
          <div className="flex items-center gap-2">
            {checking ? (
              <Button variant="ghost" onClick={() => void window.xinyue?.cancelChat(reqRef.current)}>
                停止
              </Button>
            ) : null}
            <Button variant="primary" onClick={() => void runCheck()} disabled={checking}>
              {report ? '重新体检' : '✦ 开始体检'}
            </Button>
          </div>
        }
      >
        {checkError ? <p className="mb-2 text-[12px] text-[#e79aa6]">{checkError}</p> : null}
        {report ? (
          <div className="whitespace-pre-wrap text-[13px] leading-7 text-[#c3c9d4]">{report}</div>
        ) : (
          <p className="text-[12px] leading-6 text-[#5f6878]">
            体检会把全部章节摘要、主要设定与角色、以及上面的伏笔台账一起交给模型，检查完成度、人设一致性、
            伏笔回收与时间线冲突，并给出完结前该补写的场景。章节很多时这一步会比较慢。
          </p>
        )}
      </Card>
    </div>
  )
}
