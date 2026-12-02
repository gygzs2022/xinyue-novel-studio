// 风格体检面板。
//
// 这个面板全部在本地算，不调任何模型 —— 所以无论点多少次都不花钱、不用等。
// 它和「AI 味检测」（腾讯朱雀）互补：
//   朱雀问的是「像不像 AI 写的」（要联网、要额度）；
//   这里问的是「节奏对不对」（本地、即时、可量化）。
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { StyleTarget, VoiceCard } from '../../../preload'
import { analyzeStyle, compareToTarget, STYLE_DIMENSIONS } from '../../../shared/styleMetrics'
import { Badge, Button } from './ui'

export interface StylePanelProps {
  projectId: number
  content: string
  onFlash?: (msg: string) => void
}

export function StylePanel({ projectId, content, onFlash }: StylePanelProps) {
  const [target, setTarget] = useState<StyleTarget | null>(null)
  const [voice, setVoice] = useState<VoiceCard | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setTarget((await window.xinyue?.styleGet(projectId)) ?? null)
    setVoice((await window.xinyue?.voiceGet(projectId)) ?? null)
  }, [projectId])

  useEffect(() => {
    void load()
  }, [load])

  const metrics = useMemo(() => analyzeStyle(content), [content])
  const issues = useMemo(() => compareToTarget(metrics, target), [metrics, target])
  const issueMap = useMemo(() => {
    const m: Record<string, { direction: string; advice: string }> = {}
    for (const it of issues) m[it.key] = { direction: it.direction, advice: it.advice }
    return m
  }, [issues])

  const enough = metrics.chars >= 200

  const distill = async (onlyFinal: boolean): Promise<void> => {
    setBusy('正在蒸馏…')
    setError('')
    try {
      const t = await window.xinyue?.styleDistillChapters(projectId, onlyFinal)
      setTarget(t ?? null)
      onFlash?.('风格目标已更新：' + (t?.source ?? ''))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const distillFromThis = async (): Promise<void> => {
    if (!enough) {
      setError('本章还不到 200 字，指标不可靠')
      return
    }
    setBusy('正在蒸馏…')
    setError('')
    try {
      const t = await window.xinyue?.styleDistillSample(projectId, content)
      setTarget(t ?? null)
      onFlash?.('已用本章定调')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const distillFromPaste = async (): Promise<void> => {
    const text = window.prompt('粘贴一段你想要的文风样文（至少 300 字）：')
    if (!text) return
    setBusy('正在蒸馏…')
    setError('')
    try {
      const t = await window.xinyue?.styleDistillSample(projectId, text)
      setTarget(t ?? null)
      onFlash?.('已按样文定调')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }


  const voiceDistill = async (onlyFinal: boolean): Promise<void> => {
    setBusy('正在蒸馏口吻…')
    setError('')
    try {
      const v = await window.xinyue?.voiceDistillChapters(projectId, onlyFinal)
      setVoice(v ?? null)
      onFlash?.('口吻卡已更新：' + (v?.source ?? ''))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const voiceFromThis = async (): Promise<void> => {
    if (!enough) {
      setError('本章还不到 200 字，算不出可靠口吻')
      return
    }
    setBusy('正在蒸馏口吻…')
    setError('')
    try {
      const v = await window.xinyue?.voiceDistillSample(projectId, content, '本章')
      setVoice(v ?? null)
      onFlash?.('已用本章定口吻')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const voiceFromPaste = async (): Promise<void> => {
    const text = window.prompt('粘贴一段你自己写过的文字（至少 300 字，越多越准）：')
    if (!text) return
    setBusy('正在蒸馏口吻…')
    setError('')
    try {
      const v = await window.xinyue?.voiceDistillSample(projectId, text, '粘贴样文')
      setVoice(v ?? null)
      onFlash?.('口吻卡已按样文设好')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const voiceClear = async (): Promise<void> => {
    await window.xinyue?.voiceClear(projectId)
    setVoice(null)
    onFlash?.('已清除口吻卡')
  }

  const clear = async (): Promise<void> => {
    await window.xinyue?.styleClear(projectId)
    setTarget(null)
    onFlash?.('已清除风格目标')
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[11px] leading-5 text-[#5f6878]">
        本地实时计算，<span className="text-[#7fca9b]">不花 token、不用等</span>。
        和「AI 味检测」互补：那个判断像不像 AI 写的，这里判断节奏对不对。
      </p>

      {!enough ? (
        <p className="text-[12px] text-[#6d7686]">本章正文还不到 200 字，先把这一章写起来再看指标。</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="muted">{metrics.chars} 字</Badge>
            <Badge tone="muted">{metrics.sentences} 句</Badge>
            <Badge tone="muted">{metrics.paragraphs} 段</Badge>
            {issues.length ? <Badge tone="warn">{issues.length} 项偏离目标</Badge> : <Badge tone="ok">全部在目标区间内</Badge>}
          </div>

          <div className="flex flex-col gap-1">
            {STYLE_DIMENSIONS.map((dim) => {
              const value = Number(metrics[dim.key])
              const range = target?.ranges?.[dim.key] ?? dim.fallback
              const bad = issueMap[dim.key]
              const valueColor = bad ? 'text-[#e6b96a]' : 'text-[#c3c9d4]'
              const adviceColor = bad ? 'text-[#e6b96a]' : 'text-[#4d5666]'
              return (
                <div key={dim.key} className="flex items-start gap-2 rounded border border-[#21262f] bg-[#14161a] px-2 py-1.5">
                  <span className="w-16 shrink-0 text-[11px] text-[#6d7686]">{dim.label}</span>
                  <span className={"w-20 shrink-0 text-[12px] " + valueColor}>
                    {value}{dim.unit}
                  </span>
                  <span className="w-24 shrink-0 text-[10px] text-[#4d5666]">
                    目标 {range[0]}–{range[1]}
                  </span>
                  <span className={"min-w-0 flex-1 text-[10px] leading-5 " + adviceColor}>
                    {bad ? (bad.direction === 'high' ? '偏高，需要压' : '偏低，需要补') : ''}
                  </span>
                </div>
              )
            })}
          </div>

          {issues.length ? (
            <div className="rounded-md border border-[#6b4a22] bg-[#2a2012] px-3 py-2">
              <div className="mb-1 text-[11px] text-[#e6b96a]">按优先级改这几处</div>
              <ul className="flex flex-col gap-1">
                {issues.map((it) => (
                  <li key={it.key} className="text-[11px] leading-5 text-[#c3c9d4]">
                    <span className="text-[#e6b96a]">· {it.label}</span> {it.advice}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {metrics.cliches.length ? (
            <div className="rounded-md border border-[#242933] bg-[#14161a] px-3 py-2">
              <div className="mb-1 text-[11px] text-[#6d7686]">AI 腔词句命中（按次数）</div>
              <div className="flex flex-wrap gap-1.5">
                {metrics.cliches.map((c) => (
                  <span key={c.phrase} className="rounded border border-[#2c323c] px-1.5 py-0.5 text-[10px] text-[#8b93a1]">
                    {c.phrase} ×{c.count}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-[#7fca9b]">没有命中任何 AI 腔词句</p>
          )}
        </>
      )}

      <div className="rounded-md border border-[#242933] bg-[#14161a] px-3 py-2">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-[11px] text-[#6d7686]">风格目标卡</span>
          {target ? <Badge tone="ok">{target.source}</Badge> : <Badge tone="muted">未设置</Badge>}
        </div>
        {target ? (
          <p className="mb-2 text-[10px] leading-4 text-[#4d5666]">
            {target.sampleCount} 章 / {target.sampleChars} 字 · 生成正文时会把这组指标注入提示词
          </p>
        ) : (
          <p className="mb-2 text-[10px] leading-4 text-[#4d5666]">
            还没有设定。建议定稿 3 章以上再蒸馏 —— 让 AI 照着你自己写出来的节奏写。
          </p>
        )}
        <div className="flex flex-wrap gap-1.5">
          <Button variant="ghost" onClick={() => void distill(true)} disabled={!!busy}>
            从已定稿章节蒸馏
          </Button>
          <Button variant="ghost" onClick={() => void distill(false)} disabled={!!busy}>
            用全部已写章节
          </Button>
          <Button variant="ghost" onClick={() => void distillFromThis()} disabled={!!busy || !enough}>
            用本章定调
          </Button>
          <Button variant="ghost" onClick={() => void distillFromPaste()} disabled={!!busy}>
            粘贴样文
          </Button>
          {target ? (
            <Button variant="ghost" onClick={() => void clear()} disabled={!!busy}>
              清除
            </Button>
          ) : null}
        </div>
        {busy ? <p className="mt-1.5 text-[11px] text-[#8b93a1]">{busy}</p> : null}
        {error ? <p className="mt-1.5 text-[11px] text-[#e79aa6]">{error}</p> : null}
      </div>
      <div className="rounded-md border border-[#242933] bg-[#14161a] px-3 py-2">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-[11px] text-[#6d7686]">口吻卡</span>
          {voice ? <Badge tone="ok">{voice.source}</Badge> : <Badge tone="muted">未设置</Badge>}
        </div>
        {voice ? (
          <>
            <p className="mb-2 text-[10px] leading-4 text-[#4d5666]">
              {voice.sampleChars} 字样文 · 写正文时把这段和下面的习惯一起注入提示词
            </p>
            <p className="mb-2 rounded border border-[#242933] bg-[#0f1115] px-2 py-1.5 text-[10px] leading-5 text-[#8b93a1]">
              {voice.sample.slice(0, 120)}
              {voice.sample.length > 120 ? '…' : ''}
            </p>
            <div className="mb-2 flex flex-wrap gap-1">
              {voice.traits.map((t) => (
                <span key={t} className="rounded border border-[#2c323c] px-1.5 py-0.5 text-[10px] text-[#8b93a1]">
                  {t}
                </span>
              ))}
            </div>
          </>
        ) : (
          <p className="mb-2 text-[10px] leading-4 text-[#4d5666]">
            还没有。导入一段你自己写过的文字（300 字以上），之后每次写正文都照着它写 —— 学的是你怎么说话，不是抄内容。
          </p>
        )}
        <p className="mb-1 text-[10px] text-[#4d5666]">用哪段文字算口吻：</p>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="ghost" onClick={() => void voiceDistill(true)} disabled={!!busy}>
            定稿章节
          </Button>
          <Button variant="ghost" onClick={() => void voiceDistill(false)} disabled={!!busy}>
            全部章节
          </Button>
          <Button variant="ghost" onClick={() => void voiceFromThis()} disabled={!!busy || !enough}>
            本章
          </Button>
          <Button variant="ghost" onClick={() => void voiceFromPaste()} disabled={!!busy}>
            粘贴样文
          </Button>
          {voice ? (
            <Button variant="ghost" onClick={() => void voiceClear()} disabled={!!busy}>
              清除
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}