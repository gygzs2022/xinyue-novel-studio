// 硬规则审计：纯代码、零 token 的一致性检查。
// 跟「评审团」不同，这里不调模型 —— 死亡角色有没有出场、已经用掉的东西有没有再出现、
// 不该知道的人有没有把话说出来，这三件事是能当场数出来的，不该让模型猜。

export interface HardCharacter {
  name: string
  aliases: string[]
  lifeState: 'active' | 'dead' | 'absent'
}

export interface HardItem {
  id: number
  name: string
  owner: string | null
  state: 'held' | 'consumed' | 'lost' | 'destroyed'
  note: string | null
}

export interface HardBound {
  id: number
  character: string
  fact: string
  state: 'known' | 'unknown'
}

export interface HardAuditContext {
  characters: HardCharacter[]
  items: HardItem[]
  bounds: HardBound[]
}

export interface HardAuditIssue {
  code: 'dead_character' | 'resource_use' | 'knowledge_leak'
  severity: 'high' | 'mid'
  message: string
  excerpt: string
  index: number
}

const LOOK_BACK = 30
const LOOK_AROUND = 26

/// 出现「想起、当年、坟前」这类字样时不报：回忆里的死者是合法的。
const MEMORY_WORDS = ['想起', '回忆起', '记得', '当年', '生前', '梦里', '梦里见', '坟', '灵位', '遗物', '遗书', '曾经', '旧事', '那时候', '若他还在', '若是他']

/// 已经用掉/失去/毁掉的东西，正文里再被「掏出来、服下」就是穿帮。
const USE_VERBS = ['掏出', '取出', '拿出', '摸出', '服下', '吞下', '祭出', '递出', '塞进', '捏着', '握着', '抬起', '扬手', '抛出', '按在', '贴在']

function excerptAt(text: string, index: number): string {
  const from = Math.max(0, index - LOOK_BACK)
  const to = Math.min(text.length, index + LOOK_BACK + 20)
  return (from > 0 ? '…' : '') + text.slice(from, to).replace(/\s+/g, ' ') + (to < text.length ? '…' : '')
}

function near(text: string, index: number, words: string[], span: number): string | null {
  const from = Math.max(0, index - span)
  const to = Math.min(text.length, index + span)
  const win = text.slice(from, to)
  for (const w of words) if (win.includes(w)) return w
  return null
}

/** 角色在正文里出现的位置（名字 + 别名），返回第一个命中点。 */
function findAll(text: string, name: string): number[] {
  const out: number[] = []
  if (!name) return out
  let i = text.indexOf(name)
  while (i >= 0 && out.length < 20) {
    out.push(i)
    i = text.indexOf(name, i + name.length)
  }
  return out
}

export function hardAudit(text: string, ctx: HardAuditContext): HardAuditIssue[] {
  const issues: HardAuditIssue[] = []
  if (!text.trim()) return issues

  // 一、死亡/离场角色出场
  for (const c of ctx.characters) {
    if (c.lifeState === 'active') continue
    const names = [c.name, ...(c.aliases ?? [])].filter(Boolean)
    for (const n of names) {
      for (const idx of findAll(text, n)) {
        const mem = near(text, idx, MEMORY_WORDS, LOOK_BACK)
        if (mem) continue
        issues.push({
          code: 'dead_character',
          severity: 'high',
          message:
            '「' +
            n +
            '」在角色卡里已经标记为' +
            (c.lifeState === 'dead' ? '「已死亡」' : '「已离场」') +
            '，本章却直接出场了。如果是回忆或转述，把正文改成回忆口吻（当年/他生前…）；如果不是，先改角色卡。',
          excerpt: excerptAt(text, idx),
          index: idx,
        })
        break
      }
    }
  }

  // 二、资源连续性：账本上已经用掉的东西又被拿出来用
  const STATE_LABEL: Record<string, string> = { consumed: '已用尽', lost: '已遗失', destroyed: '已损毁', held: '在手' }
  for (const it of ctx.items) {
    if (it.state === 'held' || !it.name) continue
    for (const idx of findAll(text, it.name)) {
      const verb = near(text, idx, USE_VERBS, LOOK_AROUND)
      if (!verb) continue
      issues.push({
        code: 'resource_use',
        severity: 'high',
        message:
          '「' +
          it.name +
          '」在账本里是' +
          (STATE_LABEL[it.state] ?? it.state) +
          (it.owner ? '（' + it.owner + '）' : '') +
          '，本章又出现了「' +
          verb +
          '」这个动作。要么给他补一个重新得到的来路，要么改掉这一句。',
        excerpt: excerptAt(text, idx),
        index: idx,
      })
      break
    }
  }

  // 三、信息边界：这个角色还不该知道的事，被他说出来了
  for (const b of ctx.bounds) {
    if (b.state !== 'unknown' || !b.fact) continue
    const keys = b.fact
      .split(/[\s，。、；：,.;:（）()「」《》]+/)
      .filter((w) => w.length >= 2)
      .slice(0, 4)
    if (!keys.length) continue
    const hit = keys.find((k) => text.includes(k))
    if (!hit) continue
    const at = text.indexOf(hit)
    // 只看同一段：一段里既有这件事、又有这个人，才可能是他说出来的
    const paraStart = text.lastIndexOf('\n', at) + 1
    const endIdx = text.indexOf('\n', at)
    const paraEnd = endIdx < 0 ? text.length : endIdx
    if (!text.slice(paraStart, paraEnd).includes(b.character)) continue
    issues.push({
      code: 'knowledge_leak',
      severity: 'mid',
      message:
        '按「信息边界」，「' +
        b.character +
        '」这一刻还不知道「' +
        b.fact +
        '」，本章这个段落同时出现了他和这件事。如果只是作者的旁白、或者他猜到了一半，可以忽略；如果是他嘴里说出来的，得改。',
      excerpt: excerptAt(text, at),
      index: at,
    })
  }

  return issues.sort((a, b) => a.index - b.index)
}
