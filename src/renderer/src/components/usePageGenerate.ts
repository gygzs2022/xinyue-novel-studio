// 页面级「一键生成」的共用逻辑：跑一次流式生成 → 刷新 → 把结果告诉作者。
import { useState } from 'react'

export interface GenerateOutcome {
  created: number
  skipped: number
}

type GenFn = (requestId: string, projectId: number) => Promise<GenerateOutcome | undefined>

export function usePageGenerate(
  projectId: number,
  gen: GenFn,
  onDone: () => Promise<void>,
  label: string
): { status: string; run: () => Promise<void> } {
  const [status, setStatus] = useState('')

  const flash = (text: string, ms: number): void => {
    setStatus(text)
    window.setTimeout(() => setStatus(''), ms)
  }

  const run = async (): Promise<void> => {
    setStatus('正在生成' + label + '…这一步可能比较慢')
    try {
      const r = await gen('pg-' + Date.now(), projectId)
      await onDone()
      const created = r?.created ?? 0
      const skipped = r?.skipped ?? 0
      flash(
        created
          ? '已生成 ' + created + ' 条' + label + (skipped ? '，跳过 ' + skipped + ' 条重名' : '')
          : '没有新增' + label + (skipped ? '（' + skipped + ' 条重名已跳过）' : '') + '，可以让 AI 再生成一次，或手动添加',
        4000
      )
    } catch (e) {
      flash('生成失败：' + (e as Error).message, 9000)
    }
  }

  return { status, run }
}
