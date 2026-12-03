import { useCallback, useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import type { LicenseState,  AppInfo, BackupRecord, DbStats } from '../../preload'
import SettingsPage from './pages/Settings'
import ProjectsPage from './pages/Projects'
import ProjectLayout from './pages/ProjectLayout'
import BriefPage from './pages/Brief'
import WorldSettingPage from './pages/Setting'
import CharactersPage from './pages/Characters'
import GrowthPage from './pages/Growth'
import OutlinePage from './pages/Outline'
import PlanPage from './pages/Plan'
import WritePage from './pages/Write'
import HomePage from './pages/Home'
import WizardPage from './pages/Wizard'
import PlatformsPage from './pages/Platforms'
import RefsPage from './pages/Refs'
import StatsPage from './pages/Stats'
import FinishPage from './pages/Finish'

const NAV = [
  { to: '/', label: '首页', icon: '◐', end: true },
  { to: '/projects', label: '作品', icon: '❐', end: false },
  { to: '/wizard', label: '开书向导', icon: '✦', end: false },
  { to: '/platforms', label: '平台库', icon: '❖', end: false },
  { to: '/refs', label: '文献库', icon: '❏', end: false },
  { to: '/stats', label: '写作统计', icon: '◔', end: false },
  { to: '/settings', label: '后台设置', icon: '⚙', end: false },
  { to: '/backups', label: '备份', icon: '⟲', end: false },
]

function fmtBytes(n: number): string {
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  return (n / 1024 / 1024).toFixed(1) + ' MB'
}

function Card(props: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-[#242933] bg-[#171a20] p-4">
      <h3 className="mb-3 text-[12px] tracking-[0.2em] text-[#6d7686]">{props.title}</h3>
      {props.children}
    </section>
  )
}

function Row(props: { label: string; value: React.ReactNode; title?: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-[#6d7686]">{props.label}</dt>
      <dd className="truncate text-right text-[#c3c9d4]" title={props.title}>
        {props.value}
      </dd>
    </div>
  )
}

function Placeholder(props: { title: string; stage: string; desc: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-10 text-center">
      <div className="text-[11px] tracking-[0.35em] text-[#5f6878]">{props.stage}</div>
      <h1 className="text-2xl font-medium text-[#e6e8ec]">{props.title}</h1>
      <p className="max-w-md text-sm leading-7 text-[#8b93a1]">{props.desc}</p>
    </div>
  )
}

function BackupsPage() {
  const [items, setItems] = useState<BackupRecord[]>([])
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(() => {
    window.xinyue?.backupList().then(setItems).catch(() => setItems([]))
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const make = async (): Promise<void> => {
    setBusy(true)
    try {
      await window.xinyue?.backupCreate('手动备份')
      refresh()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full flex-col gap-4 overflow-auto p-6">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-medium">备份管理</h1>
        <button
          type="button"
          onClick={make}
          disabled={busy}
          className="rounded-md border border-[#3a424f] bg-[#242a36] px-3 py-1.5 text-[13px] hover:bg-[#2c323c] disabled:opacity-50"
        >
          {busy ? '备份中…' : '立即备份'}
        </button>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-[#6d7686]">暂无备份。</p>
      ) : (
        <ul className="space-y-2">
          {items.map((b) => (
            <li
              key={b.id}
              className="rounded-md border border-[#242933] bg-[#171a20] px-3 py-2 text-[13px]"
            >
              <div className="flex items-center gap-3">
                <span
                  className={
                    'rounded px-1.5 py-0.5 text-[11px] ' +
                    (b.kind === 'auto'
                      ? 'bg-[#1d222b] text-[#6d7686]'
                      : 'bg-[#2c323c] text-[#c3c9d4]')
                  }
                >
                  {b.kind === 'auto' ? '自动' : '手动'}
                </span>
                <span className="text-[#c3c9d4]">{b.created_at.replace('T', ' ').slice(0, 19)}</span>
                <span className="text-[#6d7686]">{fmtBytes(b.size_bytes)}</span>
                <div className="flex-1" />
                <span className="truncate text-[11px] text-[#5f6878]" title={b.file_path}>
                  {b.file_path.split('\\').pop()}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function App() {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [db, setDb] = useState<DbStats | null>(null)
  const [lic, setLic] = useState<LicenseState | null>(null)

  useEffect(() => {
    window.xinyue?.appInfo().then(setInfo).catch(() => setInfo(null))
    window.xinyue?.dbStats().then(setDb).catch(() => setDb(null))
    void window.xinyue?.licenseState().then(setLic).catch(() => setLic(null))
    const timer = window.setInterval(() => {
      void window.xinyue?.licenseState().then(setLic).catch(() => undefined)
    }, 60000)
    const onChanged = (): void => {
      void window.xinyue?.licenseState().then(setLic).catch(() => undefined)
    }
    window.addEventListener('xinyue-license-changed', onChanged)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('xinyue-license-changed', onChanged)
    }
  }, [])

  return (
    <div className="flex h-screen w-screen flex-col bg-[#14161a] text-[#e6e8ec]">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-[#242933] px-4">
        <span className="text-[15px] text-[#a99bff]">◑</span>
        <span className="text-sm font-medium tracking-wide">馨月的小说工坊</span>
        <span className="rounded border border-[#2c323c] px-1.5 py-0.5 text-[10px] text-[#6d7686]">
          v3.12 · 取名器与硬规则
        </span>
        <div className="flex-1" />
        {lic ? (
          lic.aiLocked ? (
            <span className="rounded border border-[#6b4a22] bg-[#2a2012] px-2 py-0.5 text-[10px] text-[#e6b96a]">
              AI 已锁定 · 去「后台设置 → 授权」激活
            </span>
          ) : lic.status === 'trial' ? (
            <span className="rounded border border-[#2c323c] px-2 py-0.5 text-[10px] text-[#8b93a1]">
              试用剩 {lic.trialDaysLeft} 天
            </span>
          ) : lic.status === 'active' ? (
            <span className="rounded border border-[#2c4a37] bg-[#14251c] px-2 py-0.5 text-[10px] text-[#7fca9b]">
              已授权 · 至 {lic.expiresAt}
            </span>
          ) : null
        ) : null}
        <span className="text-[11px] text-[#5f6878]">v{info ? info.version : '0.1.0'}</span>
      </header>

      <div className="flex min-h-0 flex-1">
        <nav className="flex w-44 shrink-0 flex-col gap-0.5 border-r border-[#242933] bg-[#171a20] p-2">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                'flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px] transition-colors ' +
                (isActive
                  ? 'bg-[#242a36] text-[#e6e8ec]'
                  : 'text-[#8b93a1] hover:bg-[#1d222b] hover:text-[#c3c9d4]')
              }
            >
              <span className="w-4 text-center text-[13px] text-[#6d7686]">{item.icon}</span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <main className="min-w-0 flex-1 overflow-hidden bg-[#14161a]">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/backups" element={<BackupsPage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/p/:id" element={<ProjectLayout />}>
              <Route index element={<Navigate to="brief" replace />} />
              <Route path="brief" element={<BriefPage />} />
              <Route path="setting" element={<WorldSettingPage />} />
              <Route path="characters" element={<CharactersPage />} />
              <Route path="growth" element={<GrowthPage />} />
              <Route path="outline" element={<OutlinePage />} />
              <Route path="plan" element={<PlanPage />} />
              <Route path="write" element={<WritePage />} />
              <Route path="finish" element={<FinishPage />} />
            </Route>
            <Route path="/wizard" element={<WizardPage />} />
            <Route path="/platforms" element={<PlatformsPage />} />
            <Route path="/refs" element={<RefsPage />} />
            <Route path="/stats" element={<StatsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

      </div>

      <footer className="flex h-7 shrink-0 items-center gap-4 border-t border-[#242933] px-4 text-[11px] text-[#5f6878]">
        <span>{db ? db.tables.length + ' 张表' : '就绪'}</span>
        <span className="truncate" title={info?.dbPath}>
          {info?.dbPath ?? ''}
        </span>
        <div className="flex-1" />
        {info && (
          <span>
            SQLite {info.sqlite} · Electron {info.electron} · Node {info.node}
          </span>
        )}
      </footer>
    </div>
  )
}
