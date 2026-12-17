import { areas, topics, type Topic } from './catalog'
import type { Task } from './tools'

const vocabulary = {
  how: /如何|怎麼|教我|流程|步驟|怎樣|方法/,
  find: /哪裡|在哪|找|入口|去哪/,
  count: /幾|多少|統計|數量|總數|總共|幫我算/,
  draft: /草稿|草案/,
  delivery: /投遞|收到|送達|失敗|寄出|開信/,
  today: /今天|今日/,
  attention: /待辦|待處理|待審|異常|要處理/,
  problem: /卡住|不能|無法|失敗|為什麼|錯誤/,
  publish: /發布|發佈|上架|上線/,
  translate: /翻譯|日文|英文|簡體/,
  upload: /上傳|匯入/,
  setup: /設定|建立|新增/,
  review: /審核|審查/,
  send: /寄送|發送|傳送/,
  archive: /封存/,
  edit: /編輯|修改|更新/,
  vehicle: /車輛|借車|還車|交車/,
  venue: /場地|教室/,
}
export type Proposal = { title: string; choices: Task[]; codes?: string[]; topic?: Topic; exact?: Task }
const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s?。!，,、]/gu, '')
const dictionary = topics
  .flatMap((topic) => areas[topic].aliases.map((word) => ({ word: normalize(word), topic })))
  .sort((a, b) => b.word.length - a.word.length)
const cues = (s: string) =>
  Object.entries(vocabulary)
    .filter(([, pattern]) => pattern.test(s))
    .map(([code]) => code)
const stop = (title: string): Proposal => ({ title, choices: [] })

export function resolve(raw: string, tasks: Task[], current?: Topic): Proposal {
  const q = normalize(raw)
  if (!q || raw.length > 100) return stop('請簡短描述要做的工作')
  if (/年會|報名|接駁|護照|繳費/.test(q)) return stop('活動報名尚未接入，請依原有流程辦理')
  if (/[0-9@:/]|名單|姓名|電話|證件|地址|個資|密碼|金鑰|匯出|列出.*人|是誰/.test(q))
    return stop('助理不查個人資料或識別碼，請回原頁依權限核對')
  const exact = tasks.find((t) => normalize(t.label) === q)
  if (exact) return { title: exact.label, choices: [exact], exact, topic: exact.topic }
  // A question can contain private text. Only fixed dictionary keys leave this function.
  let remaining = q
  const hits = new Set<Topic>()
  for (const { word, topic } of dictionary)
    if (remaining.includes(word)) {
      hits.add(topic)
      remaining = remaining.replaceAll(word, ' ')
    }
  const prefer = (specific: Topic, general: Topic) => {
    if (hits.has(specific)) hits.delete(general)
  }
  prefer('bookings', 'resources')
  prefer('rosters', 'bookings')
  prefer('schedules', 'notifications')
  prefer('groups', 'files')
  prefer('analytics', 'recordings')
  prefer('video_trace', 'recordings')
  prefer('paper_trace', 'bulletins')
  prefer('units', 'members')
  if (hits.size === 0 && current && cues(q).length) hits.add(current)
  const relevant = tasks.filter((t) => hits.has(t.topic))
  if (!relevant.length) return stop('找不到可用的工作，請從下方選擇')
  if (hits.size > 1) return { title: '想先處理哪一項？', choices: relevant.filter((t) => !t.read) }
  const topic = relevant[0].topic
  const tags = cues(q)
  const guide = relevant.find((t) => !t.read)!
  const localOnly =
    /刪除|直接|核准|撤銷|送出|取消|退款|付款|下載|明天|下週|上週|昨天|上次|本月|空檔|空教室|可借/.test(q)
  const options = localOnly ? [guide] : relevant
  if (localOnly || !tags.length || options.length === 1)
    return { title: '操作說明', topic, choices: [guide], exact: guide }
  const max = 12
  return {
    title: '請選擇要確認的工作',
    topic,
    choices: options,
    codes: tags.length < max ? [topic, ...tags] : undefined,
  }
}

export function confirmedOption(result: unknown, proposal: Proposal) {
  if (
    !result ||
    typeof result !== 'object' ||
    Object.keys(result).length !== 2 ||
    !Object.hasOwn(result, 'version') ||
    !Object.hasOwn(result, 'task')
  )
    return
  const fields = result as Record<string, unknown>
  if (fields.version !== 1) return
  const task = proposal.choices.find((choice) => choice.id === fields.task)
  if (!task?.read) return task
  // Never substitute a different count for an explicit scope.
  const cues = new Set(proposal.codes?.slice(1))
  const op = task.id.split('.')[1]
  if (cues.has('draft') !== (op === 'drafts')) return
  if (cues.has('delivery') !== (op === 'delivery')) return
  if (cues.has('today') !== (op === 'today')) return
  if (task.topic === 'bookings') {
    if (cues.has('vehicle') !== (op === 'vehicle') || cues.has('venue') !== (op === 'venue')) return
    if (cues.has('attention') && op === 'today') return
  }
  return task
}
