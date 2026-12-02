import { useCallback, useEffect, useState } from 'react'
import type { DailyPoint, ProjectView, StatsOverview } from '../../../preload'
import { platformName } from '../../../shared/platforms'
import { RULE_BOOK, SIGNING_THRESHOLDS } from '../../../shared/writingRules'
import { Card, EmptyHint } from '../components/ui'

function fmtWan(n: number): string {
  return n >= 10000 ? (n / 10000).toFixed(1) + ' 万' : String(n)
}

export default function StatsPage() {
  const [overview, setOverview] = useState<StatsOverview | null>(null)
  const [series, setSeries] = useState<DailyPoint[]>([])
  const [projects, setProjects] = useState<ProjectView[]>([])

  const load = useCallback(async () => {
    setOverview((await window.xinyue?.statsOverview()) ?? null)
    setSeries((await window.xinyue?.statsDaily(30)) ?? [])
    setProjects((await window.xinyue?.projectsList()) ?? [])
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const max = Math.max(1, ...series.map((p) => p.words))
  const total30 = series.reduce((s, p) => s + p.words, 0)
  const activeDays = series.filter((p) => p.words > 0).length

  return (
    <div className="flex h-full flex-col gap-4 overflow-auto p-6">
      <header className="flex items-center gap-3">
        <h1 className="text-xl font-medium">写作统计</h1>
      </header>

      <div className="grid grid-cols-4 gap-4">
        <Card title="今日字数">
          <div className="text-2xl text-[#e6e8ec]">{fmtWan(overview?.todayWords ?? 0)}</div>
        </Card>
        <Card title="连续写作">
          <div className="text-2xl text-[#e6e8ec]">
            {overview?.streakDays ?? 0}
            <span className="ml-1 text-[13px] text-[#6d7686]">天</span>
          </div>
        </Card>
        <Card title="近 30 天">
          <div className="text-2xl text-[#e6e8ec]">{fmtWan(total30)}</div>
          <div className="mt-1 text-[11px] text-[#5f6878]">有写的天数 {activeDays} 天</div>
        </Card>
        <Card title="累计字数">
          <div className="text-2xl text-[#e6e8ec]">{fmtWan(overview?.totalWords ?? 0)}</div>
          <div className="mt-1 text-[11px] text-[#5f6878]">
            {overview?.projectCount ?? 0} 本 · {overview?.chapterCount ?? 0} 章
          </div>
        </Card>
      </div>

      <Card title="近 30 天每日字数">
        {series.every((p) => p.words === 0) ? (
          <EmptyHint>还没有写作记录。去写一章，这里就会有曲线了。</EmptyHint>
        ) : (
          <div>
            <div className="flex h-40 items-end gap-[3px]">
              {series.map((p) => (
                <div key={p.day} className="group relative flex-1">
                  <div
                    className={
                      'w-full rounded-t transition-colors ' +
                      (p.words > 0 ? 'bg-[#4a5570] group-hover:bg-[#6b7ba8]' : 'bg-[#1d222b]')
                    }
                    style={{ height: Math.max(2, Math.round((p.words / max) * 150)) + 'px' }}
                  />
                  <div className="pointer-events-none absolute -top-8 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded border border-[#2c323c] bg-[#14161a] px-2 py-1 text-[11px] text-[#c3c9d4] group-hover:block">
                    {p.day} · {p.words} 字
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-[11px] text-[#5f6878]">
              <span>{series[0]?.day}</span>
              <span>峰值 {max} 字</span>
              <span>{series[series.length - 1]?.day}</span>
            </div>
          </div>
        )}
      </Card>

      <Card title="平台签约门槛（参考口径，政策随时会变）">
        <div className="overflow-hidden rounded-md border border-[#242933]">
          <table className="w-full text-left text-[12px]">
            <thead className="bg-[#171a20] text-[11px] text-[#6d7686]">
              <tr>
                <th className="px-3 py-2 font-normal">平台</th>
                <th className="px-3 py-2 font-normal">字数门槛</th>
                <th className="px-3 py-2 font-normal">审核周期</th>
                <th className="px-3 py-2 font-normal">备注</th>
                <th className="px-3 py-2 font-normal">你的进度</th>
              </tr>
            </thead>
            <tbody>
              {SIGNING_THRESHOLDS.map((t) => {
                const mine = projects.find((p) => platformName(p.platformCode).includes(t.platform.slice(0, 2)))
                return (
                  <tr key={t.platform} className="border-t border-[#242933]">
                    <td className="px-3 py-2 text-[#e6e8ec]">{t.platform}</td>
                    <td className="px-3 py-2 text-[#c3c9d4]">{t.words}</td>
                    <td className="px-3 py-2 text-[#6d7686]">{t.days}</td>
                    <td className="px-3 py-2 text-[#5f6878]">{t.note}</td>
                    <td className="px-3 py-2 text-[#6d7686]">
                      {mine ? `${fmtWan(mine.stats.words)} 字 · ${mine.stats.chapters} 章` : '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] leading-5 text-[#5f6878]">
          这是 2026 年初的大致口径，不是承诺 —— 投之前以平台后台的招募公告为准。
        </p>
      </Card>

      <Card title="规则速查（写每一章时都在用）">
        <div className="grid grid-cols-2 gap-3">
          {RULE_BOOK.map((b) => (
            <details key={b.title} className="rounded-md border border-[#242933] bg-[#14161a] px-3 py-2">
              <summary className="cursor-pointer text-[12px] text-[#c3c9d4]">
                {b.title}
                <span className="ml-1 text-[11px] text-[#5f6878]">· {b.items.length} 条</span>
              </summary>
              <ul className="mt-2 flex flex-col gap-1">
                {b.items.map((line) => (
                  <li key={line} className="text-[11px] leading-5 text-[#8b93a1]">
                    · {line}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
        <p className="mt-2 text-[11px] leading-5 text-[#5f6878]">
          这些不是摆设：写正文、去 AI 味、修复、复盘时，会按用途把对应那一块注入提示词。
        </p>
      </Card>

      <Card title="各作品">
        {projects.length === 0 ? (
          <EmptyHint>还没有作品</EmptyHint>
        ) : (
          <ul className="flex flex-col gap-2">
            {projects.map((p) => (
              <li
                key={p.id}
                className="flex items-center gap-4 rounded-md border border-[#242933] bg-[#14161a] px-3 py-2 text-[12px]"
              >
                <span className="w-48 truncate text-[#e6e8ec]">{p.title}</span>
                <span className="w-28 truncate text-[#6d7686]">{platformName(p.platformCode)}</span>
                <span className="text-[#6d7686]">{p.stats.chapters} 章</span>
                <span className="text-[#6d7686]">{fmtWan(p.stats.words)}字</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#1d222b]">
                  <div
                    className="h-full rounded-full bg-[#4a5570]"
                    style={{
                      width:
                        Math.min(100, Math.round((p.stats.words / Math.max(1, p.targetWords ?? 1000000)) * 100)) + '%',
                    }}
                  />
                </div>
                <span className="w-24 text-right text-[#5f6878]">
                  {p.targetWords ? Math.round((p.stats.words / p.targetWords) * 100) + '%' : '—'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
