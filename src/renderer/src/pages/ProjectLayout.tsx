import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { NavLink, Outlet, useParams } from 'react-router-dom'
import type { ProjectView } from '../../../preload'
import { PROJECT_STATUS, WRITING_MODES, platformName } from '../../../shared/platforms'
import { Badge } from '../components/ui'

interface ProjectCtx {
  project: ProjectView | null
  loading: boolean
  reload: () => Promise<void>
}

const Ctx = createContext<ProjectCtx>({ project: null, loading: true, reload: async () => {} })

export function useProject(): ProjectCtx {
  return useContext(Ctx)
}

const TABS = [
  { to: 'brief', label: '作品档案', ready: true },
  { to: 'setting', label: '设定', ready: true },
  { to: 'characters', label: '角色', ready: true },
  { to: 'growth', label: '成长体系', ready: true },
  { to: 'outline', label: '大纲', ready: true },
  { to: 'plan', label: '规划', ready: true },
  { to: 'write', label: '写章', ready: true },
  { to: 'finish', label: '完结', ready: true },
]

export default function ProjectLayout() {
  const { id } = useParams()
  const projectId = Number(id)
  const [project, setProject] = useState<ProjectView | null>(null)
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    if (!Number.isFinite(projectId)) return
    setProject((await window.xinyue?.projectsGet(projectId)) ?? null)
    setLoading(false)
  }, [projectId])

  useEffect(() => {
    void reload()
  }, [reload])

  if (!Number.isFinite(projectId)) {
    return <div className="p-6 text-sm text-[#8b93a1]">作品 ID 无效</div>
  }

  return (
    <Ctx.Provider value={{ project, loading, reload }}>
      <div className="flex h-full flex-col">
        <header className="shrink-0 border-b border-[#242933] px-6 pt-4">
          <div className="flex items-center gap-3">
            <h1 className="truncate text-lg font-medium">{project?.title ?? (loading ? '加载中…' : '作品不存在')}</h1>
            {project ? <Badge tone="muted">{PROJECT_STATUS[project.status] ?? project.status}</Badge> : null}
            {project ? <Badge tone="muted">{platformName(project.platformCode)}</Badge> : null}
            {project?.category ? <Badge tone="muted">{project.category}</Badge> : null}
            {project?.genre ? <Badge tone="muted">{project.genre}</Badge> : null}
            <div className="flex-1" />
            {project ? (
              <span className="text-[12px] text-[#5f6878]">
                {WRITING_MODES.find((m) => m.value === project.mode)?.label ?? project.mode}
                {' · '}
                {(project.stats.words / 10000).toFixed(1)} 万字
              </span>
            ) : null}
          </div>

          <nav className="mt-3 flex gap-1">
            {TABS.map((t) =>
              t.ready ? (
                <NavLink
                  key={t.to}
                  to={'/p/' + projectId + '/' + t.to}
                  className={({ isActive }) =>
                    'rounded-t-md border-b-2 px-3 py-2 text-[13px] transition-colors ' +
                    (isActive
                      ? 'border-[#a99bff] text-[#e6e8ec]'
                      : 'border-transparent text-[#8b93a1] hover:text-[#c3c9d4]')
                  }
                >
                  {t.label}
                </NavLink>
              ) : (
                <span
                  key={t.to}
                  title="该里程碑尚未开发"
                  className="cursor-not-allowed rounded-t-md border-b-2 border-transparent px-3 py-2 text-[13px] text-[#3f4756]"
                >
                  {t.label}
                </span>
              )
            )}
          </nav>
        </header>

        <div className="min-h-0 flex-1 overflow-auto">
          <Outlet />
        </div>
      </div>
    </Ctx.Provider>
  )
}
