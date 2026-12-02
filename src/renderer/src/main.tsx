import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import './assets/main.css'

// 未捕获的 Promise 异常：至少让人看到，而不是静默失败。
// 之前后台任务失败时什么都不弹，用户只看到「没反应」，很容易当成崩溃。
window.addEventListener('unhandledrejection', (e) => {
  const reason = e.reason as { message?: string } | undefined
  const msg = String(reason?.message ?? reason ?? '')
  console.error('[unhandled-rejection]', e.reason)
  if (msg && !/abort/i.test(msg)) {
    window.alert('有一个后台任务出错了：' + msg.slice(0, 300))
  }
})

window.addEventListener('error', (e) => {
  console.error('[window-error]', e.error ?? e.message)
})

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <HashRouter>
        <App />
      </HashRouter>
    </ErrorBoundary>
  </React.StrictMode>
)
