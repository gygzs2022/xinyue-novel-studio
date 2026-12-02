// 开书档案建议：把一句话想法变成一整套可以开工的作品档案字段。
import { getDb, nowIso, type Row } from '../db'
import { applyTemplate, chatStream, type ChatMessage } from './client'
import { promptFor } from './optimize'
import { extractJson } from './actions'
import { workTypeDef } from '../../shared/workTypes'
import { fanqieTagPoolText } from '../../shared/fanqieTags'

export interface BriefSuggestion {
  titles: string[]
  genre: string
  tags: string[]
  tagsContent: string[]
  synopsis: string
  intro: string
  coverPrompt: string
  styleGuide: string
}

function platformInfo(code: string): string {
  const r = getDb().prepare('SELECT * FROM platform_profiles WHERE code = ?').get(code) as Row | undefined
  if (!r) return '（没有这个平台的档案）'
  return [
    '付费模式：' + String(r.pay_model ?? ''),
    '单章字数：' + String(r.chapter_words_min ?? '') + '-' + String(r.chapter_words_max ?? ''),
    '更新节奏：' + String(r.update_rhythm ?? ''),
    '热门题材：' + String(r.hot_genres ?? ''),
    '审核红线：' + String(r.red_lines ?? ''),
    '编辑口味：' + String(r.editor_taste ?? ''),
  ].join(String.fromCharCode(10))
}

export async function suggestBrief(
  input: { platformCode: string; workType: string; idea: string; advice: string },
  onDelta: (d: string) => void
): Promise<BriefSuggestion> {
  const tpl = promptFor('brief_suggest')
  const messages: ChatMessage[] = [
    { role: 'system', content: tpl.system },
    {
      role: 'user',
      content: applyTemplate(tpl.user, {
        platform: input.platformCode,
        platformInfo: platformInfo(input.platformCode),
        workType: workTypeDef(input.workType).label,
        idea: input.idea || '（作者没有写想法，请你根据平台特点自己定一个方向）',
        advice: input.advice || '（无）',
        // 番茄有官方标签库：让 AI 直接从平台词表里挑，作者上架时照着勾就行，
        // 不会出现「AI 起了一堆后台选不到的词」这种情况
        tagPool: input.platformCode === 'fanqie' ? fanqieTagPoolText() : '（这个平台没有内置标签词表，标签可以自己起）',
      }),
    },
  ]
  const started = Date.now()
  let text = ''
  try {
    const r = await chatStream(messages, { role: 'brief_suggest' }, onDelta)
    text = r.text
    const parsed = extractJson(r.text) as Partial<BriefSuggestion> | null
    if (!parsed || typeof parsed.synopsis !== 'string') throw new Error('模型返回的不是预期的档案 JSON')
    getDb()
      .prepare(
        'INSERT INTO generation_logs (project_id, chapter_id, role, model_ref, system_prompt, user_prompt, context_snapshot, output, prompt_tokens, completion_tokens, duration_ms, status, error, created_at) ' +
          'VALUES (NULL, NULL, ?, ?, ?, ?, NULL, ?, ?, ?, ?, \'ok\', NULL, ?)'
      )
      .run('brief_suggest', r.model.modelRef, messages[0].content, messages[1].content, r.text, r.promptTokens, r.completionTokens, Date.now() - started, nowIso())
    return {
      titles: Array.isArray(parsed.titles) ? parsed.titles.filter((t: string) => typeof t === 'string' && t.trim()) : [],
      genre: String(parsed.genre ?? ''),
      tags: Array.isArray(parsed.tags) ? parsed.tags.filter((t: string) => typeof t === 'string' && t.trim()) : [],
      tagsContent: Array.isArray(parsed.tagsContent)
        ? parsed.tagsContent.filter((t: string) => typeof t === 'string' && t.trim())
        : [],
      synopsis: String(parsed.synopsis ?? ''),
      intro: String(parsed.intro ?? ''),
      coverPrompt: String(parsed.coverPrompt ?? ''),
      styleGuide: String(parsed.styleGuide ?? ''),
    }
  } catch (error) {
    getDb()
      .prepare(
        'INSERT INTO generation_logs (project_id, chapter_id, role, model_ref, system_prompt, user_prompt, context_snapshot, output, prompt_tokens, completion_tokens, duration_ms, status, error, created_at) ' +
          'VALUES (NULL, NULL, ?, NULL, ?, ?, NULL, ?, 0, 0, ?, \'error\', ?, ?)'
      )
      .run('brief_suggest', messages[0].content, messages[1].content, text, Date.now() - started, (error as Error).message, nowIso())
    throw error
  }
}
