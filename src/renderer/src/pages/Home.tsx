import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useWizardSeed } from '../stores/wizardSeed'
import type { BookDirection, PlatformView, ProjectView, StatsOverview } from '../../../preload'
import { PROJECT_STATUS, platformName } from '../../../shared/platforms'
import { Badge, Button, Card, EmptyHint, Field, Input, Select, Textarea } from '../components/ui'

function fmtWan(n: number): string {
  return n >= 10000 ? (n / 10000).toFixed(1) + ' 万' : String(n)
}

export default function HomePage() {
  const navigate = useNavigate()
  const setSeed = useWizardSeed((s) => s.setSeed)
  const clearSeed = useWizardSeed((s) => s.clear)
  const [stats, setStats] = useState<StatsOverview | null>(null)
  const [projects, setProjects] = useState<ProjectView[]>([])
  const [platforms, setPlatforms] = useState<PlatformView[]>([])

  const [platformCode, setPlatformCode] = useState('fanqie')
  const [category, setCategory] = useState('男频')
  const [preference, setPreference] = useState('')
  const [count, setCount] = useState(5)
  const [directions, setDirections] = useState<BookDirection[]>([])
  const [busy, setBusy] = useState(false)
  const [streaming, setStreaming] = useState('')
  const [error, setError] = useState('')
  const reqRef = useRef('')

  const load = useCallback(async () => {
    // 各自容错：任何一项失败都不该让整页空着
    try {
      setStats((await window.xinyue?.statsOverview()) ?? null)
    } catch (e) {
      console.error('[home] 统计读取失败', e)
    }
    try {
      setProjects((await window.xinyue?.projectsList()) ?? [])
    } catch (e) {
      console.error('[home] 作品读取失败', e)
    }
    try {
      const ps = (await window.xinyue?.platformsList()) ?? []
      setPlatforms(ps)
      if (ps.length && !ps.some((p) => p.code === platformCode)) {
        setPlatformCode(ps[0].code)
      }
    } catch (e) {
      console.error('[home] 平台库读取失败', e)
    }
  }, [platformCode])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const off = window.xinyue?.onDelta(({ requestId, delta }) => {
      if (requestId !== reqRef.current) return
      setStreaming((prev) => prev + delta)
    })
    return () => off?.()
  }, [])

  const recommend = async (): Promise<void> => {
    const requestId = 'rec-' + Date.now()
    reqRef.current = requestId
    setStreaming('')
    setError('')
    setDirections([])
    setBusy(true)
    try {
      const r = await window.xinyue?.recommendDirections(requestId, platformCode, category, preference, count)
      setDirections(r?.directions ?? [])
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  /** 带上这个方向进开书向导，平台锁死。不再直接建书 —— 书名、简介这些要作者过一遍。 */
  const startFromDirection = (d: BookDirection): void => {
    setSeed({
      fromRecommend: true,
      platformCode,
      category,
      title: '',
      genre: d.genre,
      synopsis: d.hook,
      intro: [d.hook, d.opening, d.reference ? '参考特征：' + d.reference : ''].filter(Boolean).join('\n\n'),
      idea: [d.hook, d.opening].filter(Boolean).join('\n'),
    })
    navigate('/wizard')
  }

  const platform = platforms.find((p) => p.code === platformCode)

  return (
    <div className="flex h-full flex-col gap-4 overflow-auto p-6">
      <header className="flex items-center gap-3">
        <h1 className="text-xl font-medium">欢迎回来</h1>
        <div className="flex-1" />
        <Button variant="primary" onClick={() => { clearSeed(); navigate('/wizard') }}>
          ＋ 开新书
        </Button>
      </header>

      <div className="grid grid-cols-4 gap-4">
        <Card title="今日字数">
          <div className="text-2xl text-[#e6e8ec]">{fmtWan(stats?.todayWords ?? 0)}</div>
        </Card>
        <Card title="连续写作">
          <div className="text-2xl text-[#e6e8ec]">
            {stats?.streakDays ?? 0}
            <span className="ml-1 text-[13px] text-[#6d7686]">天</span>
          </div>
        </Card>
        <Card title="累计字数">
          <div className="text-2xl text-[#e6e8ec]">{fmtWan(stats?.totalWords ?? 0)}</div>
        </Card>
        <Card title="作品 / 章节">
          <div className="text-2xl text-[#e6e8ec]">
            {stats?.projectCount ?? 0}
            <span className="mx-1 text-[13px] text-[#6d7686]">/</span>
            {stats?.chapterCount ?? 0}
          </div>
        </Card>
      </div>

      <Card
        title="推荐开书方向"
        actions={
          <div className="flex items-center gap-2">
            {busy ? (
              <Button variant="ghost" onClick={() => void window.xinyue?.cancelChat(reqRef.current)}>
                停止
              </Button>
            ) : null}
            <Button variant="primary" onClick={() => void recommend()} disabled={busy || !platforms.length}>
              ✦ 生成推荐
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-4 gap-3">
          <Field label="目标平台">
            <Select value={platformCode} onChange={(e) => setPlatformCode(e.target.value)}>
              {platforms.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="读者向">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="男频">男频</option>
              <option value="女频">女频</option>
              <option value="通用">通用</option>
            </Select>
          </Field>
          <Field label="推荐数量">
            <Input
              type="number"
              value={count}
              onChange={(e) => setCount(Math.max(1, Math.min(8, Number(e.target.value) || 3)))}
            />
          </Field>
          <Field label="我的偏好" hint="可留空">
            <Input
              value={preference}
              placeholder="如：想写悬疑，不想写系统流"
              onChange={(e) => setPreference(e.target.value)}
            />
          </Field>
        </div>

        {platform ? (
          <p className="mt-3 text-[11px] leading-5 text-[#5f6878]">
            {platform.name} · {platform.payModel} · 单章 {platform.chapterWordsMin}-{platform.chapterWordsMax} 字 ·{' '}
            {platform.updateRhythm}
          </p>
        ) : null}

        {error ? <p className="mt-2 text-[12px] text-[#e79aa6]">{error}</p> : null}
        {streaming && !directions.length ? (
          <pre className="mt-3 max-h-32 overflow-auto whitespace-pre-wrap rounded-md border border-[#2c323c] bg-[#12141a] p-2 text-[11px] leading-5 text-[#4d5666]">
            {streaming}
          </pre>
        ) : null}

        {directions.length ? (
          <div className="mt-4 grid grid-cols-2 gap-3">
            {directions.map((d, i) => (
              <div key={i} className="rounded-md border border-[#242933] bg-[#14161a] p-3">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] text-[#e6e8ec]">{d.genre}</span>
                  <div className="flex-1" />
                  <Button variant="primary" onClick={() => startFromDirection(d)}>
                    用这个方向开书
                  </Button>
                </div>
                <p className="mt-1.5 text-[12px] leading-6 text-[#c3c9d4]">{d.hook}</p>
                {d.audience ? <p className="mt-1 text-[11px] text-[#6d7686]">目标读者：{d.audience}</p> : null}
                {d.opening ? <p className="mt-1 text-[11px] text-[#6d7686]">开篇：{d.opening}</p> : null}
                {d.fit ? <p className="mt-1 text-[11px] text-[#7fca9b]">适配：{d.fit}</p> : null}
              </div>
            ))}
          </div>
        ) : null}

        {!directions.length && !streaming ? (
          <p className="mt-3 text-[11px] text-[#4d5666]">
            推荐基于内置平台档案（编辑口味、热门题材、字数与更新节奏）生成，不采集任何平台数据。
          </p>
        ) : null}
      </Card>

      <Card title="继续写作">
        {projects.length === 0 ? (
          <EmptyHint>还没有作品。点右上角「＋ 开新书」，或者用上面的推荐方向一键开书。</EmptyHint>
        ) : (
          <ul className="flex flex-col gap-2">
            {projects.slice(0, 8).map((p) => (
              <li
                key={p.id}
                className="flex items-center gap-3 rounded-md border border-[#242933] bg-[#14161a] px-3 py-2"
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => navigate('/p/' + p.id + (p.stats.chapters > 0 ? '/write' : '/brief'))}
                >
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] text-[#e6e8ec]">{p.title}</span>
                    <Badge tone="muted">{PROJECT_STATUS[p.status] ?? p.status}</Badge>
                  </div>
                  <div className="mt-0.5 flex items-center gap-3 text-[11px] text-[#6d7686]">
                    <span>{platformName(p.platformCode)}</span>
                    <span>{p.stats.chapters} 章</span>
                    <span>{fmtWan(p.stats.words)} 字</span>
                  </div>
                </button>
                <Button onClick={() => navigate('/p/' + p.id + '/write')}>
                  {p.stats.chapters > 0 ? '继续写' : '开始写'}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
