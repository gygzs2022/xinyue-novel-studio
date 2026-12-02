import { useCallback, useEffect, useState } from 'react'
import type {
  AidetectConfig,
  LicenseState,
  GenLogDetail,
  GenLogRow,
  ModelInput,
  ModelView,
  PromptTemplateView,
  ProviderInput,
  ProviderView,
  RoleBindingView,
  TestResult,
} from '../../../preload'
import { PRESET_SCOPE_KEYS, ROLES, ROUTING_PRESETS, type RoleDef } from '../../../shared/roles'
import {
  MODEL_CATALOG,
  PLAN_NOTES,
  ROLE_PROFILES,
  TEMP_POLICY_LABEL,
  bindingAdvice,
  findModelEntry,
  recommendAll,
  roleNeedLabel,
  type ModelEntry,
} from '../../../shared/modelCatalog'
import { Badge, Button, Card, EmptyHint, Field, Input, Select, Textarea } from '../components/ui'

const PRESETS: { label: string; name: string; baseUrl: string; kind: string }[] = [
  { label: 'DeepSeek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', kind: 'openai-compatible' },
  { label: 'Moonshot / Kimi', name: 'Moonshot', baseUrl: 'https://api.moonshot.cn/v1', kind: 'openai-compatible' },
  { label: '通义千问', name: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', kind: 'openai-compatible' },
  { label: '硅基流动', name: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1', kind: 'openai-compatible' },
  { label: '智谱 GLM', name: '智谱 AI', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', kind: 'openai-compatible' },
  { label: 'Ollama 本地', name: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', kind: 'ollama' },
  { label: '自定义', name: '', baseUrl: '', kind: 'openai-compatible' },
]

const TABS = [
  { key: 'providers', label: '模型供应商' },
  { key: 'models', label: '模型' },
  { key: 'bindings', label: '模型分工' },
  { key: 'catalog', label: '模型知识库' },
  { key: 'prompts', label: '提示词模板' },
  { key: 'aidetect', label: 'AI 味检测' },
  { key: 'genlog', label: '生成记录' },
  { key: 'license', label: '授权' },
] as const

type TabKey = (typeof TABS)[number]['key']

const KIND_LABEL: Record<string, string> = {
  chat: '通用对话',
  reasoning: '深度思考',
  coder: '代码专用',
  agent: '智能体',
  local: '本地部署',
}

function adviceClass(level: string): string {
  if (level === 'good') return 'text-[#7fca9b]'
  if (level === 'warn' || level === 'bad') return 'text-[#e6b96a]'
  return 'text-[#5f6878]'
}

function fmtContext(n: number): string {
  if (!n) return '未知'
  if (n >= 1000000) return (n / 1000000).toFixed(0) + 'M'
  return Math.round(n / 1000) + 'K'
}

// ---------------------------------------------------------------- 供应商

function ProvidersPanel() {
  const [items, setItems] = useState<ProviderView[]>([])
  const [draft, setDraft] = useState<ProviderInput>({ name: '', kind: 'openai-compatible', baseUrl: '' })
  const [apiKey, setApiKey] = useState('')
  const [test, setTest] = useState<TestResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    setItems((await window.xinyue?.providersList()) ?? [])
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const edit = (p: ProviderView): void => {
    setDraft({ id: p.id, name: p.name, kind: p.kind, baseUrl: p.baseUrl, enabled: p.enabled })
    setApiKey('')
    setTest(null)
    setError('')
  }

  const reset = (): void => {
    setDraft({ name: '', kind: 'openai-compatible', baseUrl: '' })
    setApiKey('')
    setTest(null)
    setError('')
  }

  const save = async (): Promise<void> => {
    if (!draft.name.trim() || !draft.baseUrl.trim()) {
      setError('名称与接口地址都要填')
      return
    }
    setBusy(true)
    setError('')
    try {
      const saved = await window.xinyue?.providersSave(draft)
      if (saved && apiKey) await window.xinyue?.providersSetKey(saved.id, apiKey)
      await refresh()
      reset()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (p: ProviderView): Promise<void> => {
    if (!window.confirm('删除供应商「' + p.name + '」会同时删除它下面的模型，确定吗？')) return
    await window.xinyue?.providersDelete(p.id)
    await refresh()
  }

  const runTest = async (): Promise<void> => {
    setBusy(true)
    setTest(null)
    setError('')
    try {
      const r = await window.xinyue?.providersTest({
        providerId: draft.id,
        baseUrl: draft.baseUrl,
        apiKey: apiKey || undefined,
      })
      setTest(r ?? null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card title="已配置的供应商">
        {items.length === 0 ? (
          <EmptyHint>还没有供应商。先在下面添加一个，比如 DeepSeek。</EmptyHint>
        ) : (
          <ul className="flex flex-col gap-2">
            {items.map((p) => (
              <li
                key={p.id}
                className="flex items-center gap-3 rounded-md border border-[#242933] bg-[#14161a] px-3 py-2"
              >
                <span className="w-28 shrink-0 truncate text-[13px] text-[#e6e8ec]">{p.name}</span>
                <Badge tone="muted">{p.kind === 'ollama' ? 'Ollama' : 'OpenAI 兼容'}</Badge>
                <span className="min-w-0 flex-1 truncate text-[12px] text-[#6d7686]" title={p.baseUrl}>
                  {p.baseUrl}
                </span>
                <Badge tone={p.hasKey ? 'ok' : 'warn'}>{p.hasKey ? '密钥 ' + p.keyHint : '未设置密钥'}</Badge>
                {p.enabled ? null : <Badge tone="muted">已停用</Badge>}
                <Button variant="ghost" onClick={() => edit(p)}>
                  编辑
                </Button>
                <Button variant="ghost" onClick={() => void remove(p)}>
                  删除
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title={draft.id ? '编辑供应商' : '新增供应商'}
        actions={
          <div className="flex items-center gap-2">
            <Button onClick={() => void runTest()} disabled={busy || !draft.baseUrl.trim()}>
              测试连接
            </Button>
            <Button variant="primary" onClick={() => void save()} disabled={busy}>
              保存
            </Button>
            <Button variant="ghost" onClick={reset}>
              清空
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="预设">
            <Select
              value=""
              onChange={(e) => {
                const p = PRESETS[Number(e.target.value)]
                if (p) setDraft((d) => ({ ...d, name: p.name || d.name, baseUrl: p.baseUrl || d.baseUrl, kind: p.kind }))
              }}
            >
              <option value="">— 选择预设快速填充 —</option>
              {PRESETS.map((p, i) => (
                <option key={p.label} value={i}>
                  {p.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="接口类型">
            <Select
              value={draft.kind}
              onChange={(e) => setDraft((d) => ({ ...d, kind: e.target.value }))}
            >
              <option value="openai-compatible">OpenAI 兼容</option>
              <option value="ollama">Ollama</option>
            </Select>
          </Field>
          <Field label="名称">
            <Input
              value={draft.name}
              placeholder="例如 DeepSeek"
              onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            />
          </Field>
          <Field label="接口地址" hint="要包含版本路径，例如 https://api.deepseek.com/v1">
            <Input
              value={draft.baseUrl}
              placeholder="https://api.deepseek.com/v1"
              onChange={(e) => setDraft((d) => ({ ...d, baseUrl: e.target.value }))}
            />
          </Field>
          <Field
            label="API Key"
            hint={draft.id ? '留空表示不修改已保存的密钥' : '使用 Windows DPAPI 加密后保存，不落明文'}
            wide
          >
            <Input
              type="password"
              value={apiKey}
              placeholder={draft.id ? '••••••••（留空不修改）' : 'sk-...'}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </Field>
        </div>

        {error ? <p className="mt-3 text-[13px] text-[#e79aa6]">{error}</p> : null}
        {test ? (
          <p className={'mt-3 text-[13px] ' + (test.ok ? 'text-[#7fca9b]' : 'text-[#e79aa6]')}>
            {test.ok ? '✓ ' : '✗ '}
            {test.message}（{test.latencyMs} ms
            {test.modelCount ? '，可见 ' + test.modelCount + ' 个模型' : ''}
            {test.sample ? '，返回：' + test.sample : ''}）
          </p>
        ) : null}
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------- 模型

function ModelsPanel() {
  const [providers, setProviders] = useState<ProviderView[]>([])
  const [items, setItems] = useState<ModelView[]>([])
  const [draft, setDraft] = useState<ModelInput>({ providerId: 0, modelId: '', displayName: '' })
  const [error, setError] = useState('')
  const [catalogQuery, setCatalogQuery] = useState('')
  const matched: ModelEntry | null = findModelEntry(draft.modelId)
  const catalogList = MODEL_CATALOG.filter((e) => {
    const q = catalogQuery.trim().toLowerCase()
    if (!q) return true
    return (
      e.vendor.toLowerCase().includes(q) ||
      e.family.toLowerCase().includes(q) ||
      e.key.includes(q) ||
      e.match.some((x) => x.includes(q))
    )
  }).slice(0, 60)

  const refresh = useCallback(async () => {
    const ps = (await window.xinyue?.providersList()) ?? []
    setProviders(ps)
    setItems((await window.xinyue?.modelsList()) ?? [])
    setDraft((d) => ({ ...d, providerId: d.providerId || ps[0]?.id || 0 }))
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const save = async (): Promise<void> => {
    if (!draft.providerId) {
      setError('请先添加供应商')
      return
    }
    if (!draft.modelId.trim()) {
      setError('模型 ID 必填，例如 deepseek-chat')
      return
    }
    setError('')
    await window.xinyue?.modelsSave({
      ...draft,
      displayName: draft.displayName.trim() || draft.modelId.trim(),
    })
    setDraft({ providerId: draft.providerId, modelId: '', displayName: '' })
    await refresh()
  }

  const remove = async (m: ModelView): Promise<void> => {
    await window.xinyue?.modelsDelete(m.id)
    await refresh()
  }

  const pickCatalog = (e: ModelEntry): void => {
    setDraft((d) => ({
      ...d,
      modelId: e.match[0],
      displayName: e.family,
      contextWindow: e.context || null,
    }))
    setCatalogQuery('')
    setError('')
  }

  return (
    <div className="flex flex-col gap-4">
      <Card title="已添加的模型">
        {items.length === 0 ? (
          <EmptyHint>还没有模型。添加一个，比如 deepseek-chat。</EmptyHint>
        ) : (
          <ul className="flex flex-col gap-2">
            {items.map((m) => (
              <li
                key={m.id}
                className="flex items-center gap-3 rounded-md border border-[#242933] bg-[#14161a] px-3 py-2"
              >
                <Badge tone="muted">{m.providerName}</Badge>
                <span className="text-[13px] text-[#e6e8ec]">{m.displayName}</span>
                <span className="font-mono text-[12px] text-[#6d7686]">{m.modelId}</span>
                <div className="flex-1" />
                {m.contextWindow ? <Badge tone="muted">上下文 {m.contextWindow}</Badge> : null}
                {m.supportsStream ? <Badge tone="ok">流式</Badge> : <Badge tone="muted">非流式</Badge>}
                {m.enabled ? null : <Badge tone="muted">已停用</Badge>}
                <Button variant="ghost" onClick={() => void remove(m)}>
                  删除
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

<Card
        title="从内置目录挑模型"
        actions={<span className="text-[11px] text-[#6d7686]">共 {MODEL_CATALOG.length} 条 · 不用联网试探</span>}
      >
        <Input
          value={catalogQuery}
          placeholder="搜模型名，例如 豆包 / qwen / kimi / 混元"
          onChange={(e) => setCatalogQuery(e.target.value)}
        />
        <div className="mt-2 max-h-60 overflow-auto rounded-md border border-[#242933]">
          {catalogList.length === 0 ? (
            <div className="px-3 py-3 text-[12px] text-[#6d7686]">没有匹配的条目，可以直接在上面手填模型 ID。</div>
          ) : null}
          {catalogList.map((e) => (
            <button
              key={e.key}
              type="button"
              onClick={() => pickCatalog(e)}
              className="flex w-full items-center gap-3 border-b border-[#1c2029] px-3 py-2 text-left transition-colors hover:bg-[#1c2029]"
            >
              <span className="w-32 shrink-0 truncate text-[11px] text-[#6d7686]">{e.vendor}</span>
              <span className="truncate text-[12px] text-[#e6e8ec]">{e.family}</span>
              <span className="font-mono text-[11px] text-[#5f6878]">{e.match[0]}</span>
              <div className="flex-1" />
              <Badge tone={e.temp === 'any' ? 'muted' : 'warn'}>{TEMP_POLICY_LABEL[e.temp]}</Badge>
              <span className="w-16 shrink-0 text-right text-[11px] text-[#8b93a1]">{KIND_LABEL[e.kind]}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11px] leading-5 text-[#6d7686]">
          目录是随版本内置的静态知识（厂商、上下文、能不能调温度、文笔与逻辑的强弱、订阅套餐的坑），点一条就填好模型 ID /
          显示名 / 上下文，不发任何请求、不烧算力。
        </p>
      </Card>

      <Card
        title="新增模型"
        actions={
          <Button variant="primary" onClick={() => void save()}>
            添加
          </Button>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="供应商">
            <Select
              value={draft.providerId}
              onChange={(e) => setDraft((d) => ({ ...d, providerId: Number(e.target.value) }))}
            >
              {providers.length === 0 ? <option value={0}>— 请先添加供应商 —</option> : null}
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="模型 ID" hint="服务方文档里给出的名称">
            <Input
              value={draft.modelId}
              placeholder="deepseek-chat"
              onChange={(e) => setDraft((d) => ({ ...d, modelId: e.target.value }))}
            />
          </Field>
          <Field label="显示名">
            <Input
              value={draft.displayName}
              placeholder="留空则用模型 ID"
              onChange={(e) => setDraft((d) => ({ ...d, displayName: e.target.value }))}
            />
          </Field>
          <Field label="上下文长度" hint="可留空">
            <Input
              type="number"
              value={draft.contextWindow ?? ''}
              onChange={(e) =>
                setDraft((d) => ({ ...d, contextWindow: e.target.value ? Number(e.target.value) : null }))
              }
            />
          </Field>
        </div>
        {matched ? (
          <div className="mt-3 rounded-md border border-[#2c3234] bg-[#161a20] px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="ok">已识别</Badge>
              <span className="text-[12px] text-[#e6e8ec]">
                {matched.vendor} · {matched.family}
              </span>
              <Badge tone="muted">上下文 {fmtContext(matched.context)}</Badge>
              <Badge tone={matched.temp === 'any' ? 'muted' : 'warn'}>{TEMP_POLICY_LABEL[matched.temp]}</Badge>
              <Badge tone="muted">{KIND_LABEL[matched.kind]}</Badge>
              {matched.plan ? (
                <Badge tone="warn">{matched.plan === 'coding' ? '编程套餐' : '智能体套餐'}</Badge>
              ) : null}
            </div>
            <p className="mt-1.5 text-[11px] leading-5 text-[#8b93a1]">{matched.note}</p>
            <p className="mt-1 text-[11px] text-[#6d7686]">
              文笔 {matched.prose}/5 · 逻辑 {matched.logic}/5 · 速度 {matched.speed}/5 · 价格 {matched.price}/5
            </p>
          </div>
        ) : draft.modelId.trim() ? (
          <p className="mt-2 text-[12px] text-[#6d7686]">
            知识库里没有这个模型 ID。照样能添加，只是模型分工那里不会给出匹配建议。
          </p>
        ) : null}
        {error ? <p className="mt-3 text-[13px] text-[#e79aa6]">{error}</p> : null}
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------- 模型分工

function BindingsPanel() {
  const [roles, setRoles] = useState<RoleDef[]>([])
  const [models, setModels] = useState<ModelView[]>([])
  const [bindings, setBindings] = useState<RoleBindingView[]>([])
  const [saved, setSaved] = useState('')
  const [smallId, setSmallId] = useState(0)
  const [presetNote, setPresetNote] = useState('')
  const [adviceNote, setAdviceNote] = useState('')

  const refresh = useCallback(async () => {
    setRoles((await window.xinyue?.roles()) ?? [])
    setModels((await window.xinyue?.modelsList()) ?? [])
    setBindings((await window.xinyue?.bindingsList()) ?? [])
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const of = (role: string): RoleBindingView =>
    bindings.find((b) => b.role === role) ?? { role, modelRef: null, temperature: null, maxTokens: null }

  const update = async (next: RoleBindingView): Promise<void> => {
    setBindings((prev) => {
      const rest = prev.filter((b) => b.role !== next.role)
      return [...rest, next]
    })
    await window.xinyue?.bindingsSave(next)
    setSaved(next.role)
    window.setTimeout(() => setSaved(''), 1200)
  }

  const groups = Array.from(new Set(roles.map((r) => r.group)))

  const defaultModel = models[0] ?? null
  const modelIdOf = (role: string): string => {
    const b = of(role)
    if (b.modelRef) return models.find((m) => m.id === b.modelRef)?.modelId ?? ''
    return defaultModel?.modelId ?? ''
  }
  const adviceOf = (role: string): ReturnType<typeof bindingAdvice> => bindingAdvice(role, modelIdOf(role))
  const mismatches = roles
    .map((r) => ({ role: r, advice: adviceOf(r.key), model: modelIdOf(r.key) }))
    .filter((x) => x.model && (x.advice.level === 'warn' || x.advice.level === 'bad'))

  const applyRecommended = async (): Promise<void> => {
    if (models.length === 0) {
      setAdviceNote('先在「模型」页添加至少一个模型。')
      return
    }
    const picks = recommendAll(
      roles.map((r) => r.key),
      models.map((m) => ({ id: m.id, modelId: m.modelId, displayName: m.displayName }))
    )
    if (picks.length === 0) {
      setAdviceNote('当前模型都不在知识库里，给不出推荐 —— 先把模型 ID 填对，或者直接手调。')
      return
    }
    for (const p of picks) {
      await window.xinyue?.bindingsSave({ ...of(p.role), modelRef: p.model.id })
    }
    await refresh()
    setAdviceNote(
      '已按推荐把 ' + picks.length + ' 个环节绑到各自最合适的模型：写章、去 AI 味优先文笔，评审、伏笔优先逻辑，摘要、给方案优先便宜快的。不满意照样可以一个个手调。'
    )
  }

  // 「省钱/平衡」把小模型写进 aux 环节，「最佳」把这些环节清回默认。
  // 只动预设列到的环节，作者手调过的写章、去 AI 味之类一概不碰。
  const applyPreset = async (preset: (typeof ROUTING_PRESETS)[number]): Promise<void> => {
    const target = preset.key === 'best' ? PRESET_SCOPE_KEYS : preset.auxRoles
    if (preset.key !== 'best' && !smallId) {
      setPresetNote('先在左边选一个「小模型」，再点预设。')
      return
    }
    for (const role of target) {
      await window.xinyue?.bindingsSave({ ...of(role), modelRef: preset.key === 'best' ? null : smallId })
    }
    await refresh()
    setPresetNote(
      preset.key === 'best'
        ? `已清掉分流：${target.length} 个环节恢复跟随默认模型。`
        : `已套用「${preset.label}」：${target.length} 个环节绑到选中的小模型。`
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <Card title="一键分流">
        <p className="mb-3 text-[12px] leading-6 text-[#6d7686]">
          三个预设只是帮你填下面那张表，填完照样可以一个个手调。主模型不用选 —— 没绑定的环节本来就跟随第一个可用模型。
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-64">
            <Field label="小模型（省钱/平衡用）">
              <Select value={smallId} onChange={(e) => setSmallId(Number(e.target.value))}>
                <option value={0}>选择一个小模型</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.providerName} · {m.displayName}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="flex flex-wrap gap-2 pb-1">
            {ROUTING_PRESETS.map((p) => (
              <Button
                key={p.key}
                title={p.desc}
                disabled={models.length === 0 || (p.key !== 'best' && !smallId)}
                onClick={() => void applyPreset(p)}
              >
                {p.label}
              </Button>
            ))}
          </div>
        </div>
        <div className="mt-3 flex flex-col gap-1">
          {ROUTING_PRESETS.map((p) => (
            <div key={p.key} className="text-[11px] leading-5 text-[#5f6878]">
              <span className="text-[#8b93a1]">{p.label}</span> · {p.desc}
            </div>
          ))}
        </div>
        {presetNote ? <div className="mt-2 text-[11px] text-[#7fca9b]">{presetNote}</div> : null}
      </Card>

      <Card
        title="按环节推荐"
        actions={
          <Button variant="primary" disabled={models.length === 0} onClick={() => void applyRecommended()}>
            ✦ 按推荐自动分配
          </Button>
        }
      >
        <p className="text-[12px] leading-6 text-[#6d7686]">
          每个环节对模型的要求不一样：写章吃文笔和长文稳定性，评审、伏笔回收吃逻辑，摘要和「给方案」吃便宜快。
          下面按你当前添加的模型给建议，表里每一行也标了。
        </p>
        {adviceNote ? <div className="mt-2 text-[11px] leading-5 text-[#7fca9b]">{adviceNote}</div> : null}
        {mismatches.length > 0 ? (
          <div className="mt-3 rounded-md border border-[#6b4a22] bg-[#2a2012] px-3 py-2">
            <div className="text-[12px] text-[#e6b96a]">⚠ 有 {mismatches.length} 个环节选的模型和用途不太匹配</div>
            <ul className="mt-1 flex flex-col gap-0.5">
              {mismatches.slice(0, 8).map((x) => (
                <li key={x.role.key} className="text-[11px] leading-5 text-[#c3a878]">
                  · {x.role.label} —— {x.advice.short}
                </li>
              ))}
            </ul>
            {mismatches.length > 8 ? (
              <div className="mt-1 text-[11px] text-[#8b7a5c]">还有 {mismatches.length - 8} 个，见下表。</div>
            ) : null}
          </div>
        ) : models.length > 0 ? (
          <div className="mt-3 text-[11px] text-[#7fca9b]">✓ 当前每个环节和它绑的模型都对得上。</div>
        ) : null}
      </Card>

      <Card title="环节与温度">
        <p className="mb-3 text-[12px] leading-6 text-[#6d7686]">
          每个环节可以单独指定模型。温度留空则用默认值 0.8。
        </p>
        <div className="mb-4 rounded-md border border-[#6b4a22] bg-[#2a2012] px-3 py-2 text-[12px] leading-6 text-[#e6b96a]">
          ⚠ <span className="font-medium">「写章」和「去 AI 味润色」必须用最强的模型</span> ——
          这两个环节直接决定正文质量，用快模型省几秒，换来的是整章读不下去。
          <br />
          摘要、读者评审、AI 优化这类辅助环节可以用便宜的。
          <br />
          如果你发现某章写得「狗屁不通」，先去「生成记录」看那次的提示词字数 ——
          超过 12000 字说明设定塞太多了（在规划页的「上下文装配」里少勾几条）。
        </div>
        <div className="flex flex-col gap-5">
          {groups.map((g) => (
            <div key={g}>
              <h4 className="mb-2 text-[11px] tracking-[0.2em] text-[#5f6878]">{g}</h4>
              <div className="grid grid-cols-[180px_1fr_110px_120px] items-center gap-3">
                {roles
                  .filter((r) => r.group === g)
                  .map((r) => {
                    const b = of(r.key)
                    return (
                      <div key={r.key} className="col-span-4 grid grid-cols-[180px_1fr_110px_120px] items-center gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="truncate text-[13px] text-[#c3c9d4]" title={r.desc}>
                              {r.label}
                            </span>
                            {saved === r.key ? <span className="text-[11px] text-[#7fca9b]">已保存</span> : null}
                          </div>
                          <div
                            className={'truncate text-[10px] leading-4 ' + adviceClass(adviceOf(r.key).level)}
                            title={adviceOf(r.key).reason}
                          >
                            {adviceOf(r.key).short}
                          </div>
                        </div>
                        <Select
                          value={b.modelRef ?? 0}
                          onChange={(e) =>
                            void update({ ...b, modelRef: Number(e.target.value) || null })
                          }
                        >
                          <option value={0}>跟随默认（第一个可用模型）</option>
                          {models.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.providerName} · {m.displayName}
                            </option>
                          ))}
                        </Select>
                        <Input
                          type="number"
                          step="0.1"
                          placeholder="温度"
                          value={b.temperature ?? ''}
                          onChange={(e) =>
                            void update({
                              ...b,
                              temperature: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                        />
                        <Input
                          type="number"
                          placeholder="最大输出"
                          value={b.maxTokens ?? ''}
                          onChange={(e) =>
                            void update({
                              ...b,
                              maxTokens: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                        />
                      </div>
                    )
                  })}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------- 提示词

function PromptsPanel() {
  const [roles, setRoles] = useState<RoleDef[]>([])
  const [templates, setTemplates] = useState<PromptTemplateView[]>([])
  const [active, setActive] = useState('setting')
  const [systemPrompt, setSystemPrompt] = useState('')
  const [userTemplate, setUserTemplate] = useState('')
  const [msg, setMsg] = useState('')

  const refresh = useCallback(async () => {
    const rs = (await window.xinyue?.roles()) ?? []
    const ts = (await window.xinyue?.promptsList()) ?? []
    setRoles(rs)
    setTemplates(ts)
    return ts
  }, [])

  useEffect(() => {
    void refresh().then((ts) => {
      const t = ts.find((x) => x.role === 'setting')
      if (t) {
        setSystemPrompt(t.systemPrompt)
        setUserTemplate(t.userTemplate)
      }
    })
  }, [refresh])

  const select = (role: string): void => {
    setActive(role)
    setMsg('')
    const t = templates.find((x) => x.role === role)
    setSystemPrompt(t?.systemPrompt ?? '')
    setUserTemplate(t?.userTemplate ?? '')
  }

  const save = async (): Promise<void> => {
    const label = roles.find((r) => r.key === active)?.label ?? active
    await window.xinyue?.promptsSave({
      role: active,
      name: label,
      systemPrompt,
      userTemplate,
    })
    await refresh()
    setMsg('已保存')
    window.setTimeout(() => setMsg(''), 1500)
  }

  const reset = async (): Promise<void> => {
    if (!window.confirm('把「' + active + '」的提示词恢复成出厂默认？')) return
    const ts = (await window.xinyue?.promptsReset(active)) ?? []
    setTemplates(ts)
    const t = ts.find((x) => x.role === active)
    setSystemPrompt(t?.systemPrompt ?? '')
    setUserTemplate(t?.userTemplate ?? '')
    setMsg('已恢复默认')
    window.setTimeout(() => setMsg(''), 1500)
  }

  const current = templates.find((t) => t.role === active)

  return (
    <div className="grid grid-cols-[200px_1fr] gap-4">
      <Card title="环节" bodyClassName="p-2">
        <ul className="flex flex-col gap-0.5">
          {roles.map((r) => (
            <li key={r.key}>
              <button
                type="button"
                onClick={() => select(r.key)}
                className={
                  'w-full rounded-md px-2.5 py-2 text-left text-[13px] transition-colors ' +
                  (active === r.key
                    ? 'bg-[#242a36] text-[#e6e8ec]'
                    : 'text-[#8b93a1] hover:bg-[#1d222b]')
                }
              >
                {r.label}
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <Card
        title={(roles.find((r) => r.key === active)?.label ?? active) + ' · 提示词'}
        actions={
          <div className="flex items-center gap-2">
            {msg ? <span className="text-[11px] text-[#7fca9b]">{msg}</span> : null}
            {current?.isDefault ? <Badge tone="muted">出厂默认</Badge> : <Badge tone="warn">已自定义</Badge>}
            <Button onClick={() => void reset()}>恢复默认</Button>
            <Button variant="primary" onClick={() => void save()}>
              保存
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="系统提示词">
            <Textarea rows={5} value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} />
          </Field>
          <Field label="用户模板" hint="用 {{变量名}} 占位，由各环节调用时填充">
            <Textarea rows={16} value={userTemplate} onChange={(e) => setUserTemplate(e.target.value)} />
          </Field>
        </div>
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------- AI 味检测

function AidetectPanel() {
  const [cfg, setCfg] = useState<AidetectConfig | null>(null)
  const [endpoint, setEndpoint] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [threshold, setThreshold] = useState('30')
  const [test, setTest] = useState<{ ok: boolean; message: string; raw?: unknown } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [showRaw, setShowRaw] = useState(false)

  const load = useCallback(async () => {
    const c = await window.xinyue?.aidetectConfig()
    if (!c) return
    setCfg(c)
    setEndpoint(c.endpoint)
    setThreshold(String(c.threshold))
    setApiKey('')
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const flash = (t: string): void => {
    setMsg(t)
    window.setTimeout(() => setMsg(''), 2500)
  }

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      const c = await window.xinyue?.aidetectSave({
        endpoint,
        threshold: Number(threshold),
        apiKey: apiKey.trim() ? apiKey.trim() : undefined,
      })
      setCfg(c ?? null)
      setApiKey('')
      flash('已保存')
    } finally {
      setBusy(false)
    }
  }

  const runTest = async (): Promise<void> => {
    setBusy(true)
    setTest(null)
    try {
      setTest((await window.xinyue?.aidetectTest()) ?? null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card
        title="AI 味检测（腾讯云朱雀）"
        actions={
          <div className="flex items-center gap-2">
            {msg ? <span className="text-[11px] text-[#7fca9b]">{msg}</span> : null}
            {cfg ? cfg.hasKey ? <Badge tone="ok">已配置 Key</Badge> : <Badge tone="warn">未配置 Key</Badge> : null}
            <Button variant="primary" onClick={() => void save()} disabled={busy}>
              保存
            </Button>
          </div>
        }
      >
        <p className="mb-3 text-[12px] leading-6 text-[#8b93a1]">
          用来判断正文「有多像 AI 写的」。软件里有「去 AI 味」润色，但一直没法知道它到底有没有效 ——
          接上这个就能给出可比的分数，还能按段落指出哪几段最像 AI，只改那几段。
        </p>
        <p className="mb-3 text-[11px] leading-5 text-[#5f6878]">
          去腾讯云 EdgeOne 控制台 → Makers → Models → API Key 建一个，然后填到下面。
          每月免费额度 50 万 token（一章 3000 字大概消耗 3000 token）。
          <br />
          <span className="text-[#8b93a1]">
            这个 Key 是腾讯云 EdgeOne 的，跟上面写作用的模型 Key 不通用。它失效（返回 HTTP 401）时只会让检测跳过，
            不会拦住定稿、不会拦住任何写作环节 —— 但填对了才看得到 AI 味分数。
          </span>
          <br />
          <span className="text-[#6d7686]">
            说明：朱雀跟番茄/起点编辑用的不是同一个工具，分数降下来只代表「更像人写的」，不代表平台一定判过。
          </span>
        </p>

        <div className="flex flex-col gap-3">
          <Field label="接口地址" hint="默认就是朱雀的检测接口，一般不用改">
            <Input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} />
          </Field>
          <Field
            label="API Key"
            hint={cfg?.hasKey ? '已保存（' + cfg.keyHint + '）。留空表示不改，填了才会覆盖。' : '还没填'}
          >
            <Input
              type="password"
              value={apiKey}
              placeholder={cfg?.hasKey ? '已保存，留空则不修改' : '粘贴你的 MAKERS_MODELS_KEY'}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </Field>
          <Field label="AI 味阈值（%）" hint="超过这个百分比就算 AI 味重，默认 30">
            <Input type="number" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </Field>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <Button onClick={() => void runTest()} disabled={busy || !cfg?.hasKey}>
            {busy ? '测试中…' : '测试连接'}
          </Button>
          {test ? (
            <span className={'text-[12px] ' + (test.ok ? 'text-[#7fca9b]' : 'text-[#e79aa6]')}>{test.message}</span>
          ) : null}
        </div>

        {test?.raw ? (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setShowRaw((v) => !v)}
              className="text-[11px] text-[#6d7686] hover:text-[#c3c9d4]"
            >
              {showRaw ? '收起原始响应' : '查看原始响应'}
            </button>
            {showRaw ? (
              <pre className="mt-1.5 max-h-56 overflow-auto whitespace-pre-wrap rounded-md border border-[#242933] bg-[#12141a] p-2 text-[11px] leading-5 text-[#6d7686]">
                {JSON.stringify(test.raw, null, 2)}
              </pre>
            ) : null}
          </div>
        ) : null}
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------- 生成记录

function GenLogPanel() {
  const [rows, setRows] = useState<GenLogRow[]>([])
  const [roles, setRoles] = useState<string[]>([])
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [detail, setDetail] = useState<GenLogDetail | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    setRows((await window.xinyue?.genlogList({ role: role || null, status: status || null, limit: 150 })) ?? [])
    setRoles((await window.xinyue?.genlogRoles()) ?? [])
  }, [role, status])

  useEffect(() => {
    void load()
  }, [load])

  const open = async (id: number): Promise<void> => {
    setDetail((await window.xinyue?.genlogGet(id)) ?? null)
  }

  const clear = async (): Promise<void> => {
    setBusy(true)
    try {
      const n = await window.xinyue?.genlogClear(7)
      setMsg('已清理 ' + (n ?? 0) + ' 条 7 天前的记录')
      window.setTimeout(() => setMsg(''), 2500)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const roleLabel = (k: string): string => ROLES.find((r) => r.key === k)?.label ?? k

  return (
    <div className="flex flex-col gap-4">
      <Card
        title="生成记录"
        actions={
          <div className="flex items-center gap-2">
            {msg ? <span className="text-[11px] text-[#7fca9b]">{msg}</span> : null}
            <Button variant="ghost" onClick={() => void load()}>
              刷新
            </Button>
            <Button variant="ghost" onClick={() => void clear()} disabled={busy}>
              清理 7 天前
            </Button>
          </div>
        }
      >
        <p className="mb-3 text-[12px] leading-6 text-[#8b93a1]">
          每次 AI 调用都记了完整的系统提示词、用户提示词和模型输出。
          <span className="text-[#c3c9d4]">模型写偏了，先来这里看它到底看到了什么</span> ——
          这是调提示词的唯一依据，不然只能盲调。
        </p>
        <div className="mb-3 flex items-center gap-2">
          <Select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">全部环节</option>
            {roles.map((r) => (
              <option key={r} value={r}>
                {roleLabel(r)}
              </option>
            ))}
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">全部状态</option>
            <option value="ok">成功</option>
            <option value="error">失败</option>
          </Select>
          <span className="text-[11px] text-[#5f6878]">共 {rows.length} 条（最多显示 150）</span>
          <span className="text-[11px] text-[#e79aa6]">提示词超过 12000 字会标红 —— 那是「设定百科淹掉模型」的信号，正文会写成说明书</span>
        </div>

        {rows.length === 0 ? (
          <EmptyHint>还没有生成记录。跑一次任何 AI 功能之后这里就会有。</EmptyHint>
        ) : (
          <div className="max-h-[360px] overflow-auto">
            <table className="w-full text-[11px]">
              <thead className="sticky top-0 bg-[#171a20] text-[#5f6878]">
                <tr>
                  <th className="px-2 py-1.5 text-left font-normal">时间</th>
                  <th className="px-2 py-1.5 text-left font-normal">环节</th>
                  <th className="px-2 py-1.5 text-left font-normal">模型</th>
                  <th className="px-2 py-1.5 text-right font-normal">提示词</th>
                  <th className="px-2 py-1.5 text-right font-normal">输入tok</th>
                  <th className="px-2 py-1.5 text-right font-normal">输出</th>
                  <th className="px-2 py-1.5 text-right font-normal">耗时</th>
                  <th className="px-2 py-1.5 text-left font-normal">状态</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => void open(r.id)}
                    className={'cursor-pointer border-t border-[#1d222b] hover:bg-[#1d222b] ' + (detail?.id === r.id ? 'bg-[#242a36]' : '')}
                  >
                    <td className="px-2 py-1 text-[#6d7686]">{r.createdAt.slice(5, 16).replace('T', ' ')}</td>
                    <td className="px-2 py-1 text-[#c3c9d4]">{roleLabel(r.role)}</td>
                    <td className="px-2 py-1 text-[#6d7686]">{r.modelName ?? '-'}</td>
                    <td className={"px-2 py-1 text-right " + (r.promptChars > 12000 ? "text-[#e79aa6]" : "text-[#5f6878]")}>
                      {r.promptChars}
                    </td>
                    <td className="px-2 py-1 text-right text-[#5f6878]">{r.promptTokens}</td>
                    <td className="px-2 py-1 text-right text-[#5f6878]">{r.completionTokens}</td>
                    <td className="px-2 py-1 text-right text-[#5f6878]">{(r.durationMs / 1000).toFixed(1)}s</td>
                    <td className="px-2 py-1">
                      {r.status === 'ok' ? <span className="text-[#7fca9b]">成功</span> : <span className="text-[#e79aa6]">失败</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {detail ? (
        <Card
          title={'第 ' + detail.id + ' 次 · ' + roleLabel(detail.role)}
          actions={
            <Button variant="ghost" onClick={() => setDetail(null)}>
              关闭
            </Button>
          }
        >
          {detail.error ? (
            <p className="mb-2 rounded-md border border-[#5c2b34] bg-[#2a1418] px-3 py-2 text-[12px] text-[#e79aa6]">{detail.error}</p>
          ) : null}
          <div className="flex flex-col gap-3">
            <Field label={'系统提示词（' + detail.systemPrompt.length + ' 字）'}>
              <Textarea rows={5} readOnly value={detail.systemPrompt} />
            </Field>
            <Field label={'用户提示词（' + detail.userPrompt.length + ' 字）—— 模型实际看到的就是这一段'}>
              <Textarea rows={18} readOnly value={detail.userPrompt} />
            </Field>
            <Field label={'模型输出（' + detail.output.length + ' 字）'}>
              <Textarea rows={10} readOnly value={detail.output} />
            </Field>
          </div>
        </Card>
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------- 授权

function LicensePanel() {
  const [state, setState] = useState<LicenseState | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    setState((await window.xinyue?.licenseState()) ?? null)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const activate = async (): Promise<void> => {
    if (!code.trim()) {
      setErr('把授权码粘贴进来')
      return
    }
    setBusy(true)
    setErr('')
    setMsg('')
    try {
      const s = await window.xinyue?.licenseActivate(code)
      setState(s ?? null)
      setCode('')
      setMsg('激活成功')
      // 通知顶部的授权状态提示立刻刷新，不用等 60 秒轮询
      window.dispatchEvent(new Event('xinyue-license-changed'))
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const deactivate = async (): Promise<void> => {
    if (!window.confirm('取消激活？取消后 AI 功能会立刻锁住，已写的内容不受影响。')) return
    setBusy(true)
    try {
      setState((await window.xinyue?.licenseDeactivate()) ?? null)
      setMsg('已取消激活')
      window.dispatchEvent(new Event('xinyue-license-changed'))
    } finally {
      setBusy(false)
    }
  }

  const tone = !state ? 'muted' : state.status === 'active' ? 'ok' : state.status === 'trial' ? 'muted' : 'warn'
  const label = !state
    ? '读取中…'
    : state.status === 'active'
      ? '已激活'
      : state.status === 'trial'
        ? '试用中'
        : state.status === 'trial_expired'
          ? '试用已结束'
          : state.status === 'expired'
            ? '授权已到期'
            : '未激活'

  return (
    <div className="flex flex-col gap-4">
      <Card
        title="授权状态"
        actions={
          <div className="flex items-center gap-2">
            {msg ? <span className="text-[11px] text-[#7fca9b]">{msg}</span> : null}
            <Badge tone={tone}>{label}</Badge>
          </div>
        }
      >
        {state ? (
          <div className="flex flex-col gap-3">
            <div
              className={
                'rounded-md border px-3 py-2.5 text-[12px] leading-6 ' +
                (state.aiLocked
                  ? 'border-[#6b4a22] bg-[#2a2012] text-[#e6b96a]'
                  : 'border-[#2c4a37] bg-[#14251c] text-[#7fca9b]')
              }
            >
              {state.message}
              {state.aiLocked ? (
                <div className="mt-1 text-[11px] text-[#8b93a1]">
                  已写的内容、导出、手动编辑都不受影响，只是 AI 生成被锁住。
                </div>
              ) : null}
            </div>

            {state.status === 'active' && state.license ? (
              <div className="grid grid-cols-3 gap-3 text-[12px]">
                <div>
                  <div className="text-[11px] text-[#5f6878]">授权序号</div>
                  <div className="mt-0.5 text-[#c3c9d4]">{state.license.id}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5f6878]">签发日期</div>
                  <div className="mt-0.5 text-[#c3c9d4]">{state.license.iat}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5f6878]">到期日期</div>
                  <div className="mt-0.5 text-[#c3c9d4]">{state.license.exp}</div>
                </div>
              </div>
            ) : null}

            {state.status === 'trial' ? (
              <div className="text-[12px] text-[#8b93a1]">
                还剩 <span className="text-[#e6e8ec]">{state.trialDaysLeft}</span> 天试用。
                试用结束后 AI 生成会锁住，激活后继续。
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-[12px] text-[#5f6878]">读取授权状态…</p>
        )}
      </Card>

      <Card title="激活">
        <div className="flex flex-col gap-3">
          <p className="text-[12px] leading-6 text-[#8b93a1]">
            把卖家发给你的授权码<b className="text-[#c3c9d4]">完整</b>粘贴到下面。
            授权码很长（两百多个字符）是正常的，中间的换行和空格会自动忽略。
          </p>
          <Textarea
            rows={4}
            value={code}
            placeholder="XYUE1.……"
            onChange={(e) => setCode(e.target.value)}
            className="font-mono text-[11px]"
          />
          {err ? (
            <div className="rounded-md border border-[#5c2b34] bg-[#2a1418] px-3 py-2 text-[12px] leading-6 text-[#e79aa6]">{err}</div>
          ) : null}
          <div className="flex items-center gap-2">
            <Button variant="primary" onClick={() => void activate()} disabled={busy || !code.trim()}>
              {busy ? '校验中…' : '激活'}
            </Button>
            {state?.status === 'active' ? (
              <Button variant="ghost" onClick={() => void deactivate()} disabled={busy}>
                取消激活
              </Button>
            ) : null}
            <div className="flex-1" />
            <span className="text-[11px] text-[#5f6878]">还没有授权码？</span>
            <a
              href="https://example.com/buy"
              target="_blank"
              rel="noreferrer"
              className="text-[11px] text-[#a99bff] underline hover:text-[#c3c9d4]"
            >
              去购买
            </a>
          </div>
          <p className="text-[11px] leading-5 text-[#4d5666]">
            授权码只存在本机，不上传任何服务器。换电脑时把同一个码贴过去即可。
          </p>
        </div>
      </Card>

      <div className="pt-1 text-[11px] text-[#4d5666]">馨月的小说工坊 · 由 Vfeel studio 出品</div>
    </div>
  )
}

// ---------------------------------------------------------------- 模型知识库

function CatalogPanel() {
  const [q, setQ] = useState('')
  const query = q.trim().toLowerCase()
  const list = MODEL_CATALOG.filter((e) => {
    if (!query) return true
    return (
      e.vendor.toLowerCase().includes(query) ||
      e.family.toLowerCase().includes(query) ||
      e.key.includes(query) ||
      e.note.toLowerCase().includes(query) ||
      e.match.some((x) => x.includes(query))
    )
  })

  return (
    <div className="flex flex-col gap-4">
      <Card
        title="内置模型目录"
        actions={<span className="text-[11px] text-[#6d7686]">共 {MODEL_CATALOG.length} 条 · 离线数据</span>}
      >
        <p className="mb-3 text-[12px] leading-6 text-[#6d7686]">
          这些是内置在软件里的静态知识 —— 厂商、上下文长度、能不能调温度、文笔与逻辑的强弱、价格档位、订阅套餐的坑。
          判断全部在本地做，不调接口、不花算力。模型更新快，这里只覆盖常见的一批；表里没有的模型照样能用，只是不给建议。
        </p>
        <Input value={q} placeholder="搜厂商 / 型号 / 说明，例如 火山 / 豆包 / qwen3 / kimi" onChange={(e) => setQ(e.target.value)} />
        <div className="mt-3 max-h-[520px] overflow-auto rounded-md border border-[#242933]">
          <div className="sticky top-0 z-10 grid grid-cols-[140px_1fr_120px_90px_92px_60px] gap-2 border-b border-[#242933] bg-[#171a20] px-3 py-2 text-[11px] text-[#5f6878]">
            <span>厂商</span>
            <span>型号 / 说明</span>
            <span>上下文</span>
            <span>温度</span>
            <span>文笔 / 逻辑</span>
            <span>类型</span>
          </div>
          {list.length === 0 ? (
            <div className="px-3 py-4 text-[12px] text-[#6d7686]">没有匹配的条目。</div>
          ) : null}
          {list.map((e) => (
            <div
              key={e.key}
              className="grid grid-cols-[140px_1fr_120px_90px_92px_60px] items-start gap-2 border-b border-[#1c2029] px-3 py-2"
            >
              <span className="text-[11px] text-[#8b93a1]">{e.vendor}</span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[12px] text-[#e6e8ec]">{e.family}</span>
                  <span className="font-mono text-[10px] text-[#5f6878]">{e.match.slice(0, 3).join(' / ')}</span>
                  {e.plan ? (
                    <Badge tone="warn">{e.plan === 'coding' ? '编程套餐' : '智能体套餐'}</Badge>
                  ) : null}
                </div>
                <p className="mt-0.5 text-[11px] leading-5 text-[#6d7686]">{e.note}</p>
              </div>
              <span className="text-[11px] text-[#8b93a1]">{fmtContext(e.context)}</span>
              <span className={'text-[11px] ' + (e.temp === 'any' ? 'text-[#6d7686]' : 'text-[#e6b96a]')}>
                {TEMP_POLICY_LABEL[e.temp]}
              </span>
              <span className="text-[11px] text-[#8b93a1]">
                {e.prose}/5 · {e.logic}/5
              </span>
              <span className="text-[11px] text-[#8b93a1]">{KIND_LABEL[e.kind]}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card title="订阅套餐（Coding Plan / Agent Plan）">
        <p className="mb-3 text-[12px] leading-6 text-[#6d7686]">
          券商的「编程套餐」「智能体套餐」看起来便宜，但和写小说这件事并不对口，买之前先看这两段。
        </p>
        <div className="flex flex-col gap-3">
          {PLAN_NOTES.map((p) => (
            <div key={p.key} className="rounded-md border border-[#2c3234] bg-[#161a20] px-3 py-2">
              <div className="flex items-center gap-2">
                <Badge tone="warn">{p.name}</Badge>
                <span className="text-[11px] text-[#6d7686]">{p.vendors}</span>
              </div>
              <p className="mt-1 text-[12px] leading-6 text-[#c3c9d4]">{p.what}</p>
              <p className="mt-1 text-[11px] leading-5 text-[#e6b96a]">{p.warn}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card title="环节画像（谁该用什么模型）">
        <div className="grid grid-cols-2 gap-x-6 gap-y-1">
          {ROLES.map((r) => {
            const prof = ROLE_PROFILES[r.key]
            return (
              <div key={r.key} className="flex items-baseline gap-2 border-b border-[#1c2029] py-1">
                <span className="w-40 shrink-0 truncate text-[12px] text-[#c3c9d4]" title={r.label}>
                  {r.label}
                </span>
                <span className="shrink-0 text-[11px] text-[#8b93a1]">{roleNeedLabel(prof ? prof.need : 'prose')}</span>
                <span className="truncate text-[11px] text-[#5f6878]" title={prof ? prof.hint : ''}>
                  {prof ? prof.hint : ''}
                </span>
              </div>
            )
          })}
        </div>
      </Card>
    </div>
  )
}

export default function SettingsPage() {
  const [tab, setTab] = useState<TabKey>('providers')

  return (
    <div className="flex h-full flex-col gap-4 overflow-auto p-6">
      <header className="flex items-center gap-3">
        <h1 className="text-xl font-medium">后台设置</h1>
        <div className="flex gap-1 rounded-md border border-[#242933] bg-[#171a20] p-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={
                'rounded px-3 py-1 text-[13px] transition-colors ' +
                (tab === t.key ? 'bg-[#242a36] text-[#e6e8ec]' : 'text-[#8b93a1] hover:text-[#c3c9d4]')
              }
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {tab === 'providers' ? <ProvidersPanel /> : null}
      {tab === 'models' ? <ModelsPanel /> : null}
      {tab === 'bindings' ? <BindingsPanel /> : null}
      {tab === 'catalog' ? <CatalogPanel /> : null}
      {tab === 'prompts' ? <PromptsPanel /> : null}
      {tab === 'aidetect' ? <AidetectPanel /> : null}
      {tab === 'genlog' ? <GenLogPanel /> : null}
      {tab === 'license' ? <LicensePanel /> : null}
    </div>
  )
}
