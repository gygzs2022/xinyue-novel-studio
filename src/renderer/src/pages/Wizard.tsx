import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { PlatformView, ProjectInput } from '../../../preload'
import { Badge, Button, Card, Field, Input, Select, Textarea } from '../components/ui'
import { TagField } from '../components/TagField'
import { splitTagsByKind } from '../../../shared/fanqieTags'
import { WORK_TYPES, workTypeDef, type WorkType } from '../../../shared/workTypes'
import { useWizardSeed } from '../stores/wizardSeed'

const STEPS = ['选形态', '选平台', '看建议', '定方向', '开写']

/**
 * 从初步想法里认出书名。
 * 作者常常在想法里已经写好了书名（《长夜将明》…），这时不该再让他重填一遍，
 * 也不该让 AI 用候选把它盖掉 —— 作者自己起的名字优先级最高。
 */
function extractTitle(idea: string): string {
  const text = idea.trim()
  if (!text) return ''
  // 书名号 / 引号里的内容最可信
  const quoted = text.match(/《([^》]{1,24})》/)?.[1] ?? text.match(/[「『“"]([^」』”"]{1,24})[」』”"]/)?.[1]
  if (quoted && quoted.trim()) return quoted.trim()
  // 否则看第一行：短、没有句读，就当成书名
  const first = (text.split(/\n/)[0] ?? '').trim()
  if (first && first.length <= 14 && !/[。，,.!！？?；;：:]/.test(first)) return first
  return ''
}
export default function WizardPage() {
  const navigate = useNavigate()
  const [step, setStep] = useState(0)

  const [workType, setWorkType] = useState<WorkType>('long')
  const [platforms, setPlatforms] = useState<PlatformView[]>([])
  const [platformCode, setPlatformCode] = useState('')

  const [idea, setIdea] = useState('')
  const [advice, setAdvice] = useState('')
  const [adviceBusy, setAdviceBusy] = useState(false)
  const [adviceError, setAdviceError] = useState('')

  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('男频')
  const [genre, setGenre] = useState('')
  const [synopsis, setSynopsis] = useState('')
  const [targetWords, setTargetWords] = useState(WORK_TYPES[0].defaultTargetWords)
  const [mode, setMode] = useState('assist')
  const [createError, setCreateError] = useState('')
  const [creating, setCreating] = useState(false)

  // 来自首页推荐的方向
  const seed = useWizardSeed((s) => s.seed)
  const clearSeed = useWizardSeed((s) => s.clear)
  const [locked, setLocked] = useState(false)
  const [unlocked, setUnlocked] = useState(false)
  const [tags, setTags] = useState('')
  const [contentTags, setContentTags] = useState('')
  const [intro, setIntro] = useState('')
  const [coverPrompt, setCoverPrompt] = useState('')
  const [styleGuide, setStyleGuide] = useState('')
  const [titleCandidates, setTitleCandidates] = useState<string[]>([])
  const [suggestBusy, setSuggestBusy] = useState(false)
  const [suggestError, setSuggestError] = useState('')
  const [titleFromIdea, setTitleFromIdea] = useState('')

  const reqRef = useRef('')

  useEffect(() => {
    void window.xinyue?.platformsList().then((ps) => {
      setPlatforms(ps ?? [])
      if (!ps?.length) return
      if (seed?.platformCode && ps.some((p) => p.code === seed.platformCode)) {
        // 从首页推荐进来的：用推荐的那个平台，锁死，并把方向内容填进去
        setPlatformCode(seed.platformCode)
        setLocked(true)
        setCategory(seed.category || '男频')
        if (seed.genre) setGenre(seed.genre)
        if (seed.synopsis) setSynopsis(seed.synopsis)
        if (seed.intro) setIntro(seed.intro)
        if (seed.idea) setIdea(seed.idea)
        setStep(1)
      } else {
        setPlatformCode(ps[0].code)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const off = window.xinyue?.onDelta(({ requestId, delta }) => {
      if (requestId !== reqRef.current) return
      setAdvice((prev) => prev + delta)
    })
    return () => off?.()
  }, [])

  const platform = platforms.find((p) => p.code === platformCode) ?? null

  const genAdvice = async (): Promise<void> => {
    const requestId = 'adv-' + Date.now()
    reqRef.current = requestId
    setAdvice('')
    setAdviceError('')
    setAdviceBusy(true)
    try {
      const text = await window.xinyue?.platformAdvice(requestId, platformCode, idea)
      if (text) setAdvice(text)
    } catch (e) {
      setAdviceError((e as Error).message)
    } finally {
      setAdviceBusy(false)
    }
  }

  const genSuggest = async (): Promise<void> => {
    const requestId = 'brief-' + Date.now()
    reqRef.current = requestId
    setSuggestError('')
    setSuggestBusy(true)
    try {
      const s = await window.xinyue?.briefSuggest(requestId, {
        platformCode,
        workType,
        idea,
        advice,
      })
      if (!s) return
      setTitleCandidates(s.titles)
      if (!title.trim() && s.titles.length) setTitle(s.titles[0])
      if (s.genre) setGenre(s.genre)
      {
        // 模型给的是混在一起的一串标签，按番茄两套词表拆开分别落到两个字段
        const split = splitTagsByKind([...(s.tags ?? []), ...(s.tagsContent ?? [])])
        setTags(split.read.join('、'))
        setContentTags(split.content.join('、'))
      }
      if (s.synopsis) setSynopsis(s.synopsis)
      if (s.intro) setIntro(s.intro)
      if (s.coverPrompt) setCoverPrompt(s.coverPrompt)
      if (s.styleGuide) setStyleGuide(s.styleGuide)
    } catch (e) {
      setSuggestError((e as Error).message)
    } finally {
      setSuggestBusy(false)
    }
  }

  const useCandidate = (t: string): void => {
    setTitle(t)
  }

  const create = async (): Promise<void> => {
    if (!title.trim()) {
      setCreateError('先给这本书起个书名（可以之后再改）')
      return
    }
    setCreating(true)
    setCreateError('')
    try {
      const created = await window.xinyue?.projectsCreate({
        title,
        workType,
        platformCode,
        category,
        genre,
        tags: tags
          .split(/[、,，\s]+/)
          .map((t) => t.trim())
          .filter(Boolean),
        tagsContent: contentTags
          .split(/[、,，\s]+/)
          .map((t) => t.trim())
          .filter(Boolean),
        synopsis,
        intro: intro || synopsis,
        coverPrompt,
        titleCandidates: titleCandidates.map((name) => ({ title: name })),
        styleGuide,
        targetWords,
        mode,
        status: 'setting',
      } as ProjectInput)
      if (created) {
        clearSeed()
        navigate('/p/' + created.id + '/brief')
      }
    } catch (e) {
      setCreateError((e as Error).message)
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="flex h-full flex-col gap-4 overflow-auto p-6">
      <header className="flex items-center gap-4">
        <h1 className="text-xl font-medium">开书向导</h1>
        <div className="flex items-center gap-1">
          {STEPS.map((s, i) => (
            <span key={s} className="flex items-center gap-1">
              <span
                className={
                  'rounded px-2 py-1 text-[12px] ' +
                  (i === step
                    ? 'bg-[#2f3750] text-[#dfe4f5]'
                    : i < step
                      ? 'text-[#7fca9b]'
                      : 'text-[#5f6878]')
                }
              >
                {i + 1}. {s}
              </span>
              {i < STEPS.length - 1 ? <span className="text-[#3f4756]">›</span> : null}
            </span>
          ))}
        </div>
      </header>

      {step === 0 ? (
        <Card
          title="第一步 · 你要写的是哪种形态"
          actions={
            <Button variant="primary" onClick={() => setStep(1)}>
              下一步
            </Button>
          }
        >
          <p className="mb-3 text-[12px] leading-6 text-[#6d7686]">
            形态决定整套流程：长篇要分卷、要管伏笔；短篇讲完一个完整故事；微头条一次一发，靠开头抓人。
            后面所有 AI 生成都会按这个形态来写。
          </p>
          <div className="grid grid-cols-3 gap-3">
            {WORK_TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => {
                  setWorkType(t.value)
                  setTargetWords(t.defaultTargetWords)
                }}
                className={
                  'rounded-md border px-3 py-4 text-left transition-colors ' +
                  (workType === t.value
                    ? 'border-[#4a5570] bg-[#242a36]'
                    : 'border-[#21262f] bg-[#14161a] hover:border-[#2c3849]')
                }
              >
                <div className="text-[14px] text-[#e6e8ec]">{t.label}</div>
                <p className="mt-1.5 text-[11px] leading-5 text-[#6d7686]">{t.desc}</p>
                <p className="mt-2 text-[11px] text-[#5f6878]">
                  目标约 {(t.defaultTargetWords / 10000).toFixed(t.defaultTargetWords < 10000 ? 2 : 0)} 万字 ·
                  单{t.unitLabel} {t.unitWordsMin}-{t.unitWordsMax} 字
                </p>
              </button>
            ))}
          </div>
        </Card>
      ) : null}
      {step === 1 ? (
        <Card
          title="第二步 · 这本小说准备发在哪个平台"
          actions={
            <Button variant="primary" onClick={() => setStep(2)} disabled={!platformCode}>
              下一步
            </Button>
          }
        >
          {locked && !unlocked ? (
            <div className="mb-3 flex items-center gap-3 rounded-md border border-[#3a4a63] bg-[#1b2230] px-3 py-2.5">
              <span className="text-[12px] text-[#a8b6d4]">
                这个方向是从首页推荐带过来的，平台已经定好并锁定 —— 推荐就是按这个平台的口味算出来的。
              </span>
              <div className="flex-1" />
              <Button variant="ghost" onClick={() => setUnlocked(true)}>
                我要自己换平台
              </Button>
            </div>
          ) : null}
          <p className="mb-3 text-[12px] leading-6 text-[#6d7686]">
            平台决定了编辑口味、审核红线、章节字数与更新节奏。选好之后，后面的写作建议和编辑评审都会按这个平台的标准来。
          </p>
          <div className="grid grid-cols-2 gap-3">
            {platforms.map((p) => {
              const isLocked = locked && !unlocked && p.code !== platformCode
              return (
              <button
                key={p.code}
                type="button"
                disabled={isLocked}
                onClick={() => setPlatformCode(p.code)}
                className={
                  'rounded-md border px-3 py-3 text-left transition-colors ' +
                  (isLocked
                    ? 'cursor-not-allowed border-[#1c2129] bg-[#12141a] opacity-35'
                    : platformCode === p.code
                      ? 'border-[#4a5570] bg-[#242a36]'
                      : 'border-[#21262f] bg-[#14161a] hover:border-[#2c3849]')
                }
              >
                <div className="flex items-center gap-2">
                  <span className="text-[14px] text-[#e6e8ec]">{p.name}</span>
                  {locked && !unlocked && p.code === platformCode ? <Badge tone="ok">推荐锁定</Badge> : null}
                  {p.audience ? <Badge tone="muted">{p.audience}</Badge> : null}
                  {p.isBuiltin ? null : <Badge tone="warn">自定义</Badge>}
                </div>
                <p className="mt-1 text-[11px] text-[#6d7686]">{p.payModel}</p>
                <p className="mt-1 text-[11px] text-[#5f6878]">
                  单章 {p.chapterWordsMin}-{p.chapterWordsMax} 字 · {p.updateRhythm}
                </p>
              </button>
              )
            })}
          </div>
          <div className="mt-4">
            <Button variant="ghost" onClick={() => navigate('/platforms')}>
              去平台库编辑这些档案 →
            </Button>
          </div>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card
          title={'第三步 · ' + (platform?.name ?? '') + ' 的写作建议'}
          actions={
            <div className="flex items-center gap-2">
              {adviceBusy ? (
                <Button variant="ghost" onClick={() => void window.xinyue?.cancelChat(reqRef.current)}>
                  停止
                </Button>
              ) : null}
              <Button onClick={() => void genAdvice()} disabled={adviceBusy}>
                {advice ? '重新生成' : '✦ 生成建议'}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  // 作者在想法里写过的书名优先保留；AI 的候选只作备选，不覆盖
                  if (!title.trim()) {
                    const guess = extractTitle(idea)
                    if (guess) {
                      setTitle(guess)
                      setTitleFromIdea(guess)
                    }
                  }
                  setStep(3)
                }}
                disabled={!advice}
              >
                下一步
              </Button>
            </div>
          }
        >
          <div className="grid grid-cols-[1fr_320px] gap-4">
            <div>
              <Field label="你目前的初步想法" hint="可以只写一句话，也可以留空">
                <Textarea
                  rows={3}
                  value={idea}
                  placeholder="例如：想写一个能读取物品记忆的刑警，代价是忘记自己的过去"
                  onChange={(e) => setIdea(e.target.value)}
                />
              </Field>
              {adviceError ? <p className="mt-2 text-[12px] text-[#e79aa6]">{adviceError}</p> : null}
              {advice ? (
                <div className="mt-3 whitespace-pre-wrap rounded-md border border-[#242933] bg-[#14161a] p-3 text-[13px] leading-7 text-[#c3c9d4]">
                  {advice}
                </div>
              ) : (
                <p className="mt-3 text-[12px] text-[#5f6878]">
                  点「✦ 生成建议」，会结合上面这份平台档案，给出题材方向、开篇节奏、红线与更新策略。
                </p>
              )}
            </div>

            <div className="rounded-md border border-[#242933] bg-[#14161a] p-3 text-[11px] leading-6 text-[#8b93a1]">
              <div className="mb-2 text-[11px] tracking-[0.2em] text-[#5f6878]">平台档案</div>
              {platform ? (
                <div className="flex flex-col gap-2">
                  <div>
                    <span className="text-[#5f6878]">热门题材：</span>
                    {platform.hotGenres}
                  </div>
                  <div>
                    <span className="text-[#5f6878]">编辑口味：</span>
                    {platform.editorTaste}
                  </div>
                  <div>
                    <span className="text-[#5f6878]">爽点：</span>
                    {platform.hooks}
                  </div>
                  <div>
                    <span className="text-[#5f6878]">雷点：</span>
                    {platform.pitfalls}
                  </div>
                  <div>
                    <span className="text-[#5f6878]">签约门槛：</span>
                    {platform.signingThreshold}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </Card>
      ) : null}

      {step === 3 ? (
        <Card
          title="第四步 · 定下这本书的方向"
          actions={
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={() => setStep(2)}>
                上一步
              </Button>
              <Button onClick={() => void genSuggest()} disabled={suggestBusy}>
                {suggestBusy ? '生成中…' : '✦ 生成档案建议'}
              </Button>
              <Button variant="primary" onClick={() => setStep(4)} disabled={!title.trim()}>
                下一步
              </Button>
            </div>
          }
        >
          <div className="grid grid-cols-2 gap-3">
            <Field
              label="书名"
              hint={
                titleFromIdea
                  ? "已从你的初步想法里认出来 —— 作者自己起的名字优先，AI 的候选只在下面备选"
                  : "先用一个占位名也行，之后可以在作品档案里让 AI 生成候选"
              }
            >
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如 长夜将明" />
            </Field>
            <Field label="作品形态">
              <Input value={workTypeDef(workType).label} readOnly />
            </Field>
            <Field label="发布平台">
              <Input value={platform?.name ?? ''} readOnly />
            </Field>
            <Field label="读者向">
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="男频">男频</option>
                <option value="女频">女频</option>
                <option value="通用">通用</option>
              </Select>
            </Field>
            <Field label="题材">
              <Input value={genre} onChange={(e) => setGenre(e.target.value)} placeholder="例如 都市异能" />
            </Field>
            <Field label="目标字数">
              <Input
                type="number"
                value={targetWords}
                onChange={(e) => setTargetWords(Number(e.target.value) || 0)}
              />
            </Field>
            <Field label="写作模式">
              <Select value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="manual">纯手写</option>
                <option value="assist">AI 辅助</option>
                <option value="auto">纯 AI</option>
              </Select>
            </Field>
            <Field label="一句话卖点" wide>
              <Textarea
                rows={2}
                value={synopsis}
                onChange={(e) => setSynopsis(e.target.value)}
                placeholder="用一句话说清这本书讲什么、凭什么好看"
              />
            </Field>
            <Field
              label="阅读标签"
              wide
              hint={
                platformCode === 'fanqie'
                  ? '番茄上架的第一个入口：主题、角色、情节每个维度最多 2 个，签约后改不了'
                  : '用、分隔，读者搜索时用的词'
              }
            >
              <TagField value={tags} onChange={setTags} platformCode={platformCode} kind="read" />
            </Field>
            <Field
              label="内容标签"
              wide
              hint={
                platformCode === 'fanqie'
                  ? '番茄上架的第二个入口：情节、人设各最多 4 个，情感 2 个，世界观 1 个'
                  : '用、分隔，阅读平台的第二个标签入口'
              }
            >
              <TagField
                value={contentTags}
                onChange={setContentTags}
                platformCode={platformCode}
                kind="content"
              />
            </Field>
            <Field label="故事介绍" wide hint="正式的作品简介，200-400 字">
              <Textarea rows={5} value={intro} onChange={(e) => setIntro(e.target.value)} />
            </Field>
            <Field label="封面提示词" wide hint="给绘图模型用；之后可以在作品档案里再让 AI 优化">
              <Textarea rows={3} value={coverPrompt} onChange={(e) => setCoverPrompt(e.target.value)} />
            </Field>
            <Field label="文风要求" wide hint="人称、语感、节奏、对话与描写的比例">
              <Textarea rows={3} value={styleGuide} onChange={(e) => setStyleGuide(e.target.value)} />
            </Field>
          </div>

          {suggestError ? <p className="mt-3 text-[12px] text-[#e79aa6]">{suggestError}</p> : null}

          {titleCandidates.length ? (
            <div className="mt-4">
              <div className="mb-1.5 text-[12px] text-[#8b93a1]">书名候选 —— 点一个直接用，也可以只当灵感</div>
              <div className="flex flex-wrap gap-1.5">
                {titleCandidates.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => useCandidate(t)}
                    className={
                      'rounded border px-2.5 py-1 text-[12px] transition-colors ' +
                      (title === t
                        ? 'border-[#4a5570] bg-[#2f3750] text-[#dfe4f5]'
                        : 'border-[#2c323c] text-[#8b93a1] hover:text-[#c3c9d4]')
                    }
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="mt-4 text-[11px] leading-5 text-[#5f6878]">
              点右上角「✦ 生成档案建议」，会按平台口味一次给出书名候选、题材、标签、卖点、简介、封面提示词和文风要求。
              生成后都可以改，确认好了再往下走。
            </p>
          )}
        </Card>
      ) : null}

      {step === 4 ? (
        <Card
          title="第五步 · 开始"
          actions={
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={() => setStep(3)}>
                上一步
              </Button>
              <Button variant="primary" onClick={() => void create()} disabled={creating}>
                创建作品并开始设定
              </Button>
            </div>
          }
        >
          <div className="flex flex-col gap-2 text-[13px] leading-7 text-[#c3c9d4]">
            <div>
              <span className="text-[#5f6878]">书名：</span>
              {title || '（未填）'}
            </div>
            <div>
              <span className="text-[#5f6878]">平台：</span>
              {platform?.name} · {category} · {genre || '题材待定'}
            </div>
            <div>
              <span className="text-[#5f6878]">卖点：</span>
              {synopsis || '（未填）'}
            </div>
            {tags || contentTags ? (
              <div>
                <span className="text-[#5f6878]">标签：</span>
                {[tags, contentTags].filter(Boolean).join(' · ')}
              </div>
            ) : null}
            {intro ? (
              <div>
                <span className="text-[#5f6878]">简介：</span>
                {intro.slice(0, 80)}
                {intro.length > 80 ? '…' : ''}
              </div>
            ) : null}
            {styleGuide ? (
              <div>
                <span className="text-[#5f6878]">文风：</span>
                {styleGuide.slice(0, 60)}
                {styleGuide.length > 60 ? '…' : ''}
              </div>
            ) : null}
          </div>
          <p className="mt-4 text-[12px] leading-6 text-[#6d7686]">
            创建后会带上这页的档案，自动生成 10 个默认世界观分类，然后进入作品档案页。下一步就能用 AI 一键生成整套设定。
          </p>
          {createError ? <p className="mt-2 text-[12px] text-[#e79aa6]">{createError}</p> : null}
        </Card>
      ) : null}
    </div>
  )
}
