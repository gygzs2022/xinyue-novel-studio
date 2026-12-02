import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReviewIssueView, ReviewResultView, ReviewSessionView } from '../../../preload'
import { REVIEW_ROLE_KEYS, ROLES, STANDARD_REVIEW_ROLE_KEYS } from '../../../shared/roles'
import { Badge, Button, EmptyHint } from './ui'

/** 列表里永远展示四个角色，但默认只跑其中两个 */
const ALL_REVIEW_ROLES = REVIEW_ROLE_KEYS

const SEVERITY_STYLE: Record<string, string> = {
  blocker: 'border-[#7a2f3b] bg-[#2a1418] text-[#f0a0ad]',
  major: 'border-[#6b4a22] bg-[#2a2012] text-[#e6b96a]',
  minor: 'border-[#3a424f] bg-[#1b1f27] text-[#a8b0bd]',
  info: 'border-[#242933] bg-[#171a20] text-[#6d7686]',
}

const SEVERITY_LABEL: Record<string, string> = {
  blocker: '致命',
  major: '重要',
  minor: '次要',
  info: '提示',
}

function roleLabelOf(key: string): string {
  return ROLES.find((r) => r.key === key)?.label ?? key
}

function scoreTone(score: number | null): 'ok' | 'warn' | 'default' {
  if (score == null) return 'default'
  if (score >= 80) return 'ok'
  if (score >= 65) return 'warn'
  return 'default'
}

export default function ReviewPanel(props: {
  projectId: number
  chapterId: number
  platformCode: string | null
  onApplyReplace: (quote: string, replacement: string) => Promise<void>
  onClose: () => void
}) {
  const [session, setSession] = useState<ReviewSessionView | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [streams, setStreams] = useState<Record<string, string>>({})
  const [activeRole, setActiveRole] = useState<string>('review_reader')
  const [adoptQuote, setAdoptQuote] = useState<string | null>(null)
  const [adoptText, setAdoptText] = useState('')
  const [adoptBusy, setAdoptBusy] = useState(false)
  /** 常规评审只跑读者+编辑；关键章再切全量四角色 */
  const [fullMode, setFullMode] = useState(false)
  const reqIdsRef = useRef<Record<string, string>>({})

  const load = useCallback(async () => {
    const s = await window.xinyue?.reviewLatest(props.chapterId)
    setSession(s ?? null)
    if (s?.results.length) setActiveRole(s.results[0].role)
  }, [props.chapterId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const off = window.xinyue?.onDelta(({ requestId, delta }) => {
      const role = Object.keys(reqIdsRef.current).find((r) => reqIdsRef.current[r] === requestId)
      if (!role) return
      setStreams((prev) => ({ ...prev, [role]: (prev[role] ?? '') + delta }))
    })
    return () => off?.()
  }, [])

  const runPanel = async (): Promise<void> => {
    setError('')
    setStreams({})
    const roles = fullMode ? ALL_REVIEW_ROLES : STANDARD_REVIEW_ROLE_KEYS
    const started = await window.xinyue?.reviewStart(props.chapterId, props.platformCode)
    if (!started) return
    setSession(started)
    setRunning(true)
    const stamp = Date.now()
    const settled = await Promise.allSettled(
      roles.map((role, i) => {
        const requestId = 'rv-' + stamp + '-' + i
        reqIdsRef.current[role] = requestId
        return window.xinyue?.reviewRunRole(requestId, {
          projectId: props.projectId,
          chapterId: props.chapterId,
          sessionId: started.id,
          role,
        })
      })
    )
    const failures = settled
      .map((r, i) => (r.status === 'rejected' ? roles[i] + '：' + String((r as PromiseRejectedResult).reason?.message ?? r) : ''))
      .filter(Boolean)
    const finished = await window.xinyue?.reviewFinish(
      started.id,
      failures.length === roles.length ? 'error' : 'done'
    )
    setSession(finished ?? started)
    setRunning(false)
    if (failures.length) setError(failures.join('　'))
    const first = (finished ?? started).results[0]
    if (first) setActiveRole(first.role)
  }

  const beginAdopt = async (issue: ReviewIssueView): Promise<void> => {
    if (!issue.quote) {
      setError('这条意见没有可直接定位的原文片段，请手动修改')
      return
    }
    setError('')
    setAdoptQuote(issue.quote)
    setAdoptText('')
    setAdoptBusy(true)
    const requestId = 'adopt-' + Date.now()
    reqIdsRef.current['__adopt__'] = requestId
    try {
      await window.xinyue?.draftRewrite(
        requestId,
        props.projectId,
        props.chapterId,
        issue.quote,
        [issue.problem, issue.suggestion ? '建议：' + issue.suggestion : ''].filter(Boolean).join('；')
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setAdoptBusy(false)
    }
  }

  const applyAdopt = async (): Promise<void> => {
    if (!adoptQuote || !adoptText.trim()) return
    await window.xinyue?.reviewAdopt(0, true)
    await props.onApplyReplace(adoptQuote, adoptText)
    setAdoptQuote(null)
    setAdoptText('')
    await load()
  }

  const current: ReviewResultView | undefined = session?.results.find((r) => r.role === activeRole)

  return (
    <div className="flex h-[360px] shrink-0 flex-col border-t border-[#242933] bg-[#171a20]">
      <div className="flex shrink-0 items-center gap-2 border-b border-[#242933] px-4 py-2">
        <span className="text-[12px] tracking-[0.2em] text-[#6d7686]">评审团</span>
        <button
          type="button"
          onClick={() => setFullMode((v) => !v)}
          className={
            'rounded border px-2 py-0.5 text-[11px] transition-colors ' +
            (fullMode
              ? 'border-[#4a5570] bg-[#2f3750] text-[#dfe4f5]'
              : 'border-[#2c323c] text-[#6d7686] hover:text-[#c3c9d4]')
          }
          title="常规只跑读者+编辑（最常用的两个视角）；关键章可以切全量四角色，多花两次调用做一致性审查"
        >
          {fullMode ? '全量 4 角色' : '常规 2 角色'}
        </button>
        {session?.overallScore != null ? (
          <Badge tone={scoreTone(session.overallScore)}>综合 {Math.round(session.overallScore)}</Badge>
        ) : null}
        {running ? <span className="text-[11px] text-[#a99bff]">评审中…</span> : null}
        <div className="flex-1" />
        {error ? <span className="text-[11px] text-[#e79aa6]">{error}</span> : null}
        {running ? (
          <Button
            variant="ghost"
            onClick={() => Object.values(reqIdsRef.current).forEach((id) => void window.xinyue?.cancelChat(id))}
          >
            停止
          </Button>
        ) : null}
        <Button variant="primary" onClick={() => void runPanel()} disabled={running}>
          {running ? '评审中…' : fullMode ? '跑全量评审' : '跑常规评审'}
        </Button>
        <Button variant="ghost" onClick={props.onClose}>
          收起
        </Button>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="flex w-44 shrink-0 flex-col gap-1 border-r border-[#242933] p-2">
          {ALL_REVIEW_ROLES.map((role) => {
            const r = session?.results.find((x) => x.role === role)
            return (
              <button
                key={role}
                type="button"
                onClick={() => setActiveRole(role)}
                className={
                  'rounded-md border px-2.5 py-2 text-left transition-colors ' +
                  (activeRole === role
                    ? 'border-[#4a5570] bg-[#242a36]'
                    : 'border-[#21262f] hover:border-[#2c3849]')
                }
              >
                <div className="flex items-center gap-2">
                  <span className="truncate text-[12px] text-[#e6e8ec]">{roleLabelOf(role)}</span>
                  <div className="flex-1" />
                  {r?.score != null ? (
                    <span className={'text-[12px] ' + (r.score >= 80 ? 'text-[#7fca9b]' : r.score >= 65 ? 'text-[#e0b96a]' : 'text-[#e79aa6]')}>
                      {Math.round(r.score)}
                    </span>
                  ) : running && reqIdsRef.current[role] ? (
                    <span className="text-[11px] text-[#5f6878]">…</span>
                  ) : null}
                </div>
                {r ? (
                  <div className="mt-0.5 text-[10px] text-[#5f6878]">
                    {r.issues.length ? r.issues.length + ' 条意见' : '无意见'}
                  </div>
                ) : !running ? (
                  <div className="mt-0.5 text-[10px] text-[#4d5666]">未跑</div>
                ) : null}
              </button>
            )
          })}
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-3">
          {adoptQuote ? (
            <div className="mb-3 rounded-md border border-[#4a5570] bg-[#14161a] p-3">
              <div className="mb-2 flex items-center gap-2">
                <Badge tone="warn">采纳预览</Badge>
                <span className="text-[11px] text-[#5f6878]">用改写结果替换这条意见定位到的原文</span>
                <div className="flex-1" />
                <Button variant="primary" onClick={() => void applyAdopt()} disabled={adoptBusy || !adoptText.trim()}>
                  替换
                </Button>
                <Button variant="ghost" onClick={() => setAdoptQuote(null)}>
                  放弃
                </Button>
              </div>
              <p className="mb-2 text-[11px] text-[#5f6878]">原文：{adoptQuote.slice(0, 120)}</p>
              <pre className="max-h-28 overflow-auto whitespace-pre-wrap text-[12px] leading-6 text-[#c3c9d4]">
                {adoptText || (adoptBusy ? '生成中…' : '')}
              </pre>
            </div>
          ) : null}

          {running && streams[activeRole] && !current ? (
            <pre className="whitespace-pre-wrap text-[11px] leading-5 text-[#4d5666]">{streams[activeRole]}</pre>
          ) : null}

          {current ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {current.payload.verdict ? (
                  <span className="text-[13px] text-[#c3c9d4]">{current.payload.verdict}</span>
                ) : null}
              </div>

              {current.payload.dimensions?.length ? (
                <div className="flex flex-wrap gap-2">
                  {current.payload.dimensions.map((d, i) => (
                    <div key={i} className="rounded border border-[#242933] bg-[#14161a] px-2 py-1">
                      <span className="text-[11px] text-[#6d7686]">{d.name}</span>
                      {d.score != null ? (
                        <span className="ml-1.5 text-[12px] text-[#c3c9d4]">{Math.round(d.score)}</span>
                      ) : null}
                      {d.comment ? (
                        <span className="ml-2 text-[11px] text-[#5f6878]">{d.comment}</span>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}

              {current.payload.highlights?.length ? (
                <ul className="text-[11px] leading-6 text-[#7fca9b]">
                  {current.payload.highlights.map((h, i) => (
                    <li key={i}>✓ {h}</li>
                  ))}
                </ul>
              ) : null}

              {current.issues.length ? (
                <ul className="flex flex-col gap-2">
                  {current.issues.map((issue) => (
                    <li
                      key={issue.id}
                      className={'rounded-md border px-3 py-2 ' + (SEVERITY_STYLE[issue.severity] ?? SEVERITY_STYLE.info)}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-[11px]">{SEVERITY_LABEL[issue.severity] ?? issue.severity}</span>
                        {issue.category ? <span className="text-[11px] opacity-80">· {issue.category}</span> : null}
                        <div className="flex-1" />
                        {issue.charOffset != null ? (
                          <span className="text-[10px] opacity-60">可定位</span>
                        ) : null}
                        <Button variant="ghost" onClick={() => void beginAdopt(issue)} disabled={adoptBusy}>
                          采纳
                        </Button>
                      </div>
                      {issue.quote ? (
                        <p className="mt-1 border-l-2 border-current/30 pl-2 text-[11px] italic opacity-70">
                          {issue.quote.slice(0, 100)}
                        </p>
                      ) : null}
                      <p className="mt-1.5 text-[12px] leading-6">{issue.problem}</p>
                      {issue.suggestion ? (
                        <p className="mt-1 text-[11px] leading-6 opacity-80">建议：{issue.suggestion}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyHint>这个角色没有提出意见。</EmptyHint>
              )}
            </div>
          ) : running ? (
            <EmptyHint>正在评审…</EmptyHint>
          ) : (
            <EmptyHint>
              还没有评审记录。点右上角「跑常规评审」，默认只跑读者和编辑两个角色：
              读者看追读意愿、编辑看签约与过审。关键章（签约章、卷末、大高潮）再切「全量 4 角色」，
              加上写作助手（技法）和一致性审查（对照设定与前文）。
            </EmptyHint>
          )}
        </div>
      </div>
    </div>
  )
}
