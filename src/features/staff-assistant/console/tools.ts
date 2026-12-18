import type { useAuth } from '../../../auth/auth-context'
import { areas, type Topic } from './catalog'

type Clients = Pick<ReturnType<typeof useAuth>, 'cmsApi' | 'api' | 'operationsApi'>
type Reading = { title: string; detail: string; stamp?: string }
type Reader = (clients: Clients, signal: AbortSignal) => Promise<Reading>
export interface Task {
  id: string
  topic: Topic
  label: string
  path: string
  read?: Reader
}

function number(n: number) {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('invalid_count')
  return n.toLocaleString('zh-TW')
}
function count(label: string, n: number, unit = '筆', detail = '依目前可見範圍統計，不套用原頁篩選。'): Reading {
  return { title: label + ' ' + number(n) + ' ' + unit, detail }
}
function tool(topic: Topic, op: string, label: string, read: Reader, query = ''): Task {
  return { id: topic + '.' + op, topic, label, path: areas[topic].path + query, read }
}
function queue(op: 'vehicle' | 'venue' | 'attention' | 'today', label: string) {
  const kind = op === 'vehicle' || op === 'venue' ? op : undefined
  return tool(
    'bookings',
    op,
    label,
    async ({ operationsApi }, signal) => {
      const { counts, asOf } = await operationsApi.getBookingQueue({
        view: op === 'today' ? 'all' : 'attention',
        kind,
        limit: 1,
        signal,
      })
      const result =
        op === 'today'
          ? count('今天使用', counts.today, '件', '依預約系統的今日使用統計，包含場地與車輛。')
          : count(
              (kind === 'vehicle' ? '車輛' : kind === 'venue' ? '場地' : '預約') + '待辦',
              counts.attention,
              '件',
              '待辦包括待審、改期與需核對的異常，不等於可借數。',
            )
      return { ...result, stamp: asOf }
    },
    kind ? '?kind=' + kind : op === 'today' ? '?view=all' : '',
  )
}

// No model-controlled arguments. Use each owner's list metadata or a complete,
// unpaged collection. Only formatted aggregates enter the conversation.
export const reads: Task[] = [
  tool('news', 'total', '有幾則最新消息？', async ({ cmsApi }, signal) =>
    count('最新消息', (await cmsApi.listContent('news', { pageSize: 1, signal })).meta.total, '則'),
  ),
  tool(
    'news',
    'drafts',
    '還有幾則消息草稿？',
    async ({ cmsApi }, signal) =>
      count(
        '消息草稿',
        (await cmsApi.listContent('news', { pageSize: 1, status: 'draft', signal })).meta.total,
        '則',
      ),
    '?status=draft',
  ),
  tool('bulletins', 'total', '目前有幾期週報？', async ({ cmsApi }, signal) =>
    count('週報', (await cmsApi.listBulletins({ pageSize: 1, signal })).meta.total, '期'),
  ),
  tool(
    'bulletins',
    'drafts',
    '幾期週報還是草稿？',
    async ({ cmsApi }, signal) =>
      count('週報草稿', (await cmsApi.listBulletins({ pageSize: 1, status: 'draft', signal })).meta.total, '期'),
    '?status=draft',
  ),
  tool('recordings', 'total', '影音清單有幾筆？', async ({ cmsApi }, signal) =>
    count('影音清單', (await cmsApi.listRecordings(signal)).length),
  ),
  tool('notifications', 'total', '通知中心有幾則通知？', async ({ cmsApi }, signal) =>
    count('通知', (await cmsApi.listNotificationSummaries(1, 1, '', signal)).total, '則'),
  ),
  tool(
    'notifications',
    'delivery',
    '最近更新的通知投遞情形如何？',
    async ({ cmsApi }, signal) => {
      const page = await cmsApi.listNotificationSummaries(1, 1, '', signal, 'updatedAt', 'desc')
      if (page.total === 0) return count('通知', 0, '則')
      const latest = page.items[0]
      const { total, sent, failed } = latest.deliverySummary
      if (sent + failed > total) throw new Error('invalid_count')
      return {
        title: '最近更新的通知 · 共 ' + number(total) + ' 筆投遞',
        detail:
          '已發送 ' +
          number(sent) +
          ' 筆，失敗 ' +
          number(failed) +
          ' 筆。這是各管道的投遞紀錄，不代表送達、開信或不重複人數。',
      }
    },
    '?sort=updatedAt&direction=desc',
  ),
  tool('users', 'total', '有多少使用者帳號？', async ({ api }, signal) =>
    count(
      '使用者帳號',
      (await api.listUsers({ perPage: 1, signal })).total,
      '個',
      '包含清單內所有帳號，與會籍人數不同。',
    ),
  ),
  tool('roles', 'total', '有哪些角色？先看總數', async ({ api }, signal) =>
    count('角色', (await api.listRoles(signal)).length, '個'),
  ),
  tool('meetings', 'total', '未封存的聚會有幾個？', async ({ operationsApi }, signal) =>
    count(
      '未封存聚會',
      (await operationsApi.listMeetings({ includeArchived: false, signal })).length,
      '個',
      '只計可見的聚會設定，不展開每次場次。',
    ),
  ),
  tool('resources', 'total', '場地與車輛共有幾項？', async ({ operationsApi }, signal) =>
    count(
      '未封存場地與車輛',
      (await operationsApi.listOperationsResources({ includeArchived: false, signal })).length,
      '項',
      '包含目前可見的資源，請另查實際可借時段。',
    ),
  ),
  queue('attention', '有幾件預約待辦？'),
  queue('today', '今天使用的預約有幾件？'),
  queue('vehicle', '車輛有幾件待辦？'),
  queue('venue', '場地有幾件待辦？'),
]
export function tasksFor(visible: Topic[]): Task[] {
  const guides = visible.map((topic) => ({
    id: topic + '.guide',
    topic,
    label: areas[topic].label + '怎麼操作？',
    path: areas[topic].path,
  }))
  return [...guides, ...reads.filter((task) => visible.includes(task.topic))]
}

export function source(task: Task, stamp?: string) {
  const date = stamp === undefined ? new Date() : new Date(stamp)
  if (!Number.isFinite(date.getTime())) throw new Error('invalid_time')
  return (
    areas[task.topic].label +
    ' · 台灣時間 ' +
    date.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'short' })
  )
}
