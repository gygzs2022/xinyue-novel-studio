// 渲染错误的兜底。
//
// 之前一旦某个组件抛错，整页会变成白屏 —— 用户看到的就是「软件崩了」。
// 有了这个边界，至少能看到「出错了 + 具体信息 + 一键重载」，而不是一脸空白。
import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
  info: string
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, info: '' }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    this.setState({ info: String(info.componentStack ?? '').slice(0, 1200) })
    console.error('[render-error]', error, info)
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children
    const detail = String(this.state.error?.message ?? this.state.error) + (this.state.info ? String.fromCharCode(10) + String.fromCharCode(10) + this.state.info : '')
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#14161a] p-8 text-[#e6e8ec]">
        <div className="w-full max-w-2xl rounded-lg border border-[#5c2b34] bg-[#171a20] p-6">
          <h1 className="text-[16px] text-[#e79aa6]">界面出错了，但你的稿子没有丢</h1>
          <p className="mt-2 text-[12px] leading-6 text-[#8b93a1]">
            数据都存在本地数据库里，这个错误只是当前页面渲染失败。
            <br />
            点下面的按钮重新载入界面即可；如果反复出现，把下面这段信息发给我。
          </p>
          <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap rounded border border-[#2c323c] bg-[#12141a] p-3 text-[11px] leading-5 text-[#6d7686]">
            {detail}
          </pre>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-md border border-[#4a5570] bg-[#2f3750] px-4 py-1.5 text-[13px] text-[#dfe4f5] hover:bg-[#3a4260]"
            >
              重新载入界面
            </button>
            <button
              type="button"
              onClick={() => this.setState({ error: null, info: '' })}
              className="rounded-md border border-[#2c323c] px-4 py-1.5 text-[13px] text-[#8b93a1] hover:text-[#c3c9d4]"
            >
              返回上一页试试
            </button>
          </div>
        </div>
      </div>
    )
  }
}

