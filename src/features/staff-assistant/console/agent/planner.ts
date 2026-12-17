import { areas, topics, type Topic } from '../catalog'
import { contextTools } from './contexts'
import { accountTools } from './account'
import { contentTools } from './content'
import { mediaTools } from './media'
import { operationsTools } from './operations'
import { lineTools } from './line'
import type { Tool, Verb } from './types'

export const registry: Tool[] = [
  ...contextTools,
  ...contentTools,
  ...mediaTools,
  ...operationsTools,
  ...accountTools,
  ...lineTools,
]

const verbs: Record<Verb, RegExp> = {
  create: /新增|建立|新建|起草|建一|寫一|開一|安排/,
  update: /更改|改名|修改|更名|更新|重新命名|改成|改為/,
  publish: /發[布佈]|上架|刊登|上線/,
  withdraw: /撤下|取消發[布佈]|下架|撤回/,
  translate: /翻譯|轉成|翻成|簡中|簡體|英文|日文|韓文/,
  inspect: /查詢|查看|檢查|檢視|核對|分析|進度/,
  send: /寄送|發送|送出/,
  approve: /核准|批准|同意|通過/,
  reject: /駁回|拒絕|退回/,
  cancel: /取消/,
  disable: /停用|暫停|停權/,
  enable: /啟用|恢復|復用/,
  retry: /重試|重跑|再試|重新掃描|重新處理/,
  remove: /移除|刪除/,
}
const aliases = topics
  .flatMap((topic) => areas[topic].aliases.map((name) => [topic, name.toLowerCase()] as const))
  .sort((a, b) => b[1].length - a[1].length)
type Plan = { topic: Topic; tools: Tool[]; codes: string[]; initial: string }

// Keep quoted material (even when it contains a verb) out of intent matching.
// No user text, draft values, roles, or business identifiers go to inference.
export function plan(raw: string, tools: Tool[], current?: Topic): Plan | undefined {
  const quoted = raw.match(/「([^「」]+)」|“([^“”]+)”|"([^"]+)"/u)
  const initial = quoted?.slice(1).find(Boolean) ?? ''
  const q = raw
    .replace(quoted?.[0] ?? '', '')
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .toLowerCase()
    .replace(/取消發[布佈]/g, '下架')
  if (/@|https?:|名單|密碼|金鑰|憑證/.test(raw.normalize('NFKC'))) return
  if (
    !q ||
    raw.length > 100 ||
    /未|不|無|為什麼|為何|別|不准|禁止|不想|沒有|如何|怎麼|教我|哪裡|多少|幾筆|幾則|年會|報名|密碼|憑證|金鑰|付款|捐款|護照|名單|匯出|@|https?:/.test(
      q,
    )
  )
    return
  const requested = (Object.keys(verbs) as Verb[]).filter((v) => verbs[v].test(q))

  if (requested.length > 1) return
  let rest = q
  const matches = new Set<Topic>()
  for (const [topic, name] of aliases) {
    if (rest.includes(name)) {
      matches.add(topic)
      rest = rest.replaceAll(name, ' ')
    }
  }
  if (matches.has('bookings')) matches.delete('resources')
  if (matches.has('groups')) matches.delete('files')
  if (matches.has('schedules')) matches.delete('notifications')
  if (matches.has('analytics')) matches.delete('recordings')
  if (matches.has('news') && /聚會.*消息/.test(q)) matches.delete('meetings')
  if (matches.size > 1) return
  // Context can disambiguate a lookup, never an unrecognized mutation target.
  const topic = matches.values().next().value ?? (requested[0] === 'inspect' ? current : undefined)
  if (!topic) return
  if (topic === 'news' && /聲明|摘要|封面|附件|重要性|分類/.test(q)) return
  if (topic === 'pages' && /沿革|條目|輪播|橫幅/.test(q)) return
  if (requested[0] === 'update') {
    if (
      ['recordings', 'bulletins'].includes(topic) &&
      (!/標題|更名|改名/.test(q) || /內文|說明|封面|校對|期限/.test(q))
    )
      return
    if (
      ['units', 'resources', 'rosters'].includes(topic) &&
      (!/名稱|更名|改名|命名/.test(q) || /費用|時段|成員|名額/.test(q))
    )
      return
  }
  if (!requested.length) {
    if (topic !== 'news' || !/草稿|草案/.test(q) || !/整理|處理|準備|協助|幫/.test(q)) return
    const drafts = tools.filter((t) => t.id === 'news.create' || t.id === 'news.update')
    if (!drafts.length) return
    return {
      topic,
      tools: drafts,
      codes: ['agent', 'news', 'draft', /現有|已有|舊|整理/.test(q) ? 'edit' : 'setup'],
      initial: '',
    }
  }
  let candidates = tools.filter((t) => t.topic === topic && t.verb === requested[0])
  if (/簡中|簡體/.test(q)) candidates = candidates.filter((t) => t.id === 'news.translate')
  if (/英文|日文|韓文/.test(q)) candidates = candidates.filter((t) => t.id === 'news.foreign')
  if (!candidates.length) return
  const codes = ['agent', topic, 'op_' + requested[0]]
  if (['create', 'update', 'translate'].includes(requested[0]) && /草稿|草案/.test(q)) codes.push('draft')
  if (['members', 'bookings'].includes(topic) && /審核|申請/.test(q)) codes.push('review')
  if (topic === 'bookings' && /場地|教室/.test(q)) codes.push('venue')
  if (topic === 'bookings' && /車輛|借車/.test(q)) codes.push('vehicle')
  if (codes.includes('vehicle') && codes.includes('venue')) return
  return { topic, codes, tools: candidates, initial: requested[0] === 'create' ? initial : '' }
}

export function selectSuggestion(p: Plan, result: unknown) {
  if (
    !result ||
    typeof result !== 'object' ||
    Object.keys(result).length !== 2 ||
    !Object.hasOwn(result, 'version') ||
    !Object.hasOwn(result, 'task')
  )
    return
  const { version, task } = result as Record<string, unknown>
  if (version !== 1) return
  const tools = p.tools.filter((t) => task === t.topic + '.op_' + t.verb)
  return tools.length ? tools : undefined
}
