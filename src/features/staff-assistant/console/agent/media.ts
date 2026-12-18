import { hasPermission } from '../../../../lib/access-control'
import { cleanCampaignTranslations, fillBlankCampaignZhHans } from '../../../../lib/campaign-click-behavior'
import type { AdminRecording, CampaignInput } from '../../../../lib/cms-api'
import { wallTimeToISOString, wallInput } from '../../../../lib/schedule-time'
import { readAnalyticsQuery } from '../../../../pages/recordings/recording-analytics-query'
import type { Context, FieldSpec, Tool } from './types'

const read = 'cms:recordings:read'
const write = 'cms:recordings:write'
const publish = 'cms:recordings:publish'
const requires =
  (...permissions: string[]) =>
  ({ profile }: Context) =>
    permissions.every((permission) => hasPermission(profile, permission))
const titleField: FieldSpec = { key: 'title', label: '標題', max: 180 }
const named = ({ name, id }: { name: string; id: string }) => ({ value: id, label: name + ' · ' + id })
const validVersion = (n: number) => Number.isSafeInteger(n) && n > 0
const validTitle = (title: string) => !!title.trim() && [...title.trim()].length <= 180

type Change = 'update' | 'publish' | 'withdraw'
const changes = {
  update: ['修改錄影標題', '已發布的錄影改名後，會員會看到新標題。'],
  publish: ['發布錄影', '有觀看權限的會員將可觀看這部錄影。'],
  withdraw: ['取消發布錄影', '錄影將改回草稿，會員無法繼續觀看，檔案會保留。'],
}

// Media readiness and expiration can change independently of the metadata version.
function eligible(item: AdminRecording, action: Change, ctx: Context) {
  if (
    item.capture?.autoPublish === 'pending' ||
    !item.id ||
    !validVersion(item.version) ||
    !item.packageId ||
    !item.uploadedAt ||
    !item.readyAt ||
    !validTitle(item.title) ||
    [...(item.description ?? '')].length > 5000 ||
    !(item.expiresAt ? Date.parse(item.expiresAt) > Date.now() : item.permanentRetention)
  )
    return false
  if (action === 'publish') return item.status === 'draft'
  if (action === 'withdraw') return item.status === 'published'
  return item.status === 'draft' || (item.status === 'published' && hasPermission(ctx.profile, publish))
}

function recording(action: Change): Tool {
  const [label, impact] = changes[action]
  const allowed = requires(read, action === 'update' ? write : publish)
  return {
    id: 'recordings.' + action,
    topic: 'recordings',
    verb: action,
    label,
    impact,
    allowed,
    async fields(ctx, signal) {
      const items = await ctx.cmsApi.listRecordings(signal)
      const options = items
        .filter((item) => eligible(item, action, ctx))
        .map((item) => named({ id: item.id, name: item.title }))
      return [
        { key: 'id', label: '已備妥的錄影', kind: 'select', options },
        ...(action === 'update' ? [{ ...titleField, label: '新標題' }] : []),
      ]
    },
    async prepare(ctx, values, signal) {
      if (!allowed(ctx)) throw new Error('無操作權限')
      const { cmsApi } = ctx
      const item: AdminRecording = await cmsApi.getRecording(values.id, signal)
      if (item.id !== values.id || !eligible(item, action, ctx)) throw new Error('請重新選擇錄影')
      const { id, version, title, status, packageId, readyAt, uploadedAt, expiresAt, selectedCoverId } = item
      const next = action === 'update' ? values.title.trim() : title
      if (action === 'update' && (!validTitle(next) || next === title)) throw new Error('請填寫不同的新標題')
      const summary = [
        title + ' · ' + id,
        (status === 'published' ? '已發布' : '草稿') + ' · 版本 ' + version,
        expiresAt ? '到期時間（台北） ' + wallInput(expiresAt).replace('T', ' ') : '永久保留',
      ]
      if (action === 'update') summary.push('新標題「' + next + '」')
      if (item.hidden) summary.push(action === 'update' ? '維持隱藏設定。' : '這項操作會清除原有的隱藏設定。')
      if (item.featured && action === 'publish') summary.push('錄影已設定為精選。')
      if (action === 'publish' && item.description) summary.push('說明「' + item.description + '」')
      summary.push(action === 'update' && status === 'draft' ? '只修改草稿，不會發布。' : impact)
      return {
        summary,
        fingerprint: JSON.stringify([
          action,
          id,
          version,
          status,
          title,
          next,
          packageId,
          readyAt,
          uploadedAt,
          expiresAt,
          item.permanentRetention,
          selectedCoverId,
          item.featured,
          item.hidden,
          item.capture,
        ]),
        async execute() {
          const result =
            action === 'update'
              ? await cmsApi.updateRecordingTitle(id, version, next)
              : action === 'publish'
                ? await cmsApi.publishRecording(id, version)
                : await cmsApi.unpublishRecording(id, version)
          const expected = action === 'update' ? status : action === 'publish' ? 'published' : 'draft'
          if (result.id !== id || result.status !== expected || result.title !== next)
            throw new Error('請核對錄影狀態')
          return action === 'update'
            ? '已更新錄影標題。'
            : action === 'publish'
              ? '錄影已發布。'
              : '已取消發布，錄影已改回草稿。'
        },
      }
    },
  }
}

const live: Tool = {
  id: 'live.create',
  topic: 'live',
  verb: 'create',
  label: '建立預定直播',
  impact: '建立私人草稿，請到控制室公告並手動開播。',
  allowed: requires(read, write, publish),
  async fields({ cmsApi }, signal) {
    const sources = await cmsApi.listStudioSources(signal)
    return [
      {
        key: 'source',
        label: '直播來源',
        kind: 'select',
        options: sources.filter((s) => s.configured).map(named),
      },
      titleField,
      { key: 'description', label: '說明', kind: 'textarea', optional: true, max: 5000 },
      { key: 'time', label: '預定時間（台北）', hint: 'YYYY-MM-DD HH:mm，以 24 小時制輸入', max: 16 },
    ]
  },
  async prepare({ cmsApi }, { source, title, description = '', time }, signal) {
    if (!validTitle(title) || description.length > 5000 || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(time)) {
      throw new Error('請確認直播標題、說明與時間格式')
    }
    const [date, clock] = time.split(' ')
    const scheduledAt = wallTimeToISOString(date, clock, 'Asia/Taipei')
    if (Date.parse(scheduledAt) <= Date.now() || wallInput(scheduledAt) !== date + 'T' + clock)
      throw new Error('請填寫未來的時間')
    const matches = (await cmsApi.listStudioSources(signal)).filter((s) => s.id === source && s.configured)
    if (matches.length !== 1 || !validVersion(matches[0].revision)) throw new Error('直播來源已變動')
    const { id, name, revision } = matches[0]
    const input = { sourceId: id, expectedSourceRevision: revision, title: title.trim(), description, scheduledAt, cover: { mode: 'auto' as const } }
    return {
      summary: [
        input.title,
        ...(description ? [description] : []),
        '直播來源「' + name + '」 · ' + id,
        '預定時間（台北） ' + time,
        '建立私人草稿，自動擷取縮圖。請到控制室公告並手動開播。',
        '正常停止串流後會自動結束直播，回放處理完成後會自動發布。',
      ],
      fingerprint: JSON.stringify([input, name, revision]),
      async execute() {
        const result = await cmsApi.createStudioSchedule({ ...input, operationKey: crypto.randomUUID() })
        if (
          result.sourceId !== id ||
          result.mode !== 'scheduled' ||
          !result.broadcast.recordingId ||
          result.broadcast.phase !== 'draft' ||
          result.broadcast.announced !== false
        )
          throw new Error('請核對控制室狀態')
        return '已建立預定直播草稿，請到控制室確認來源與公告。'
      },
    }
  },
}

const channels = [
  { value: 'email', label: '電子郵件 · 電子報訂閱者' },
  { value: 'web_push', label: '網站推播 · 所有推播訂閱者，點擊開啟首頁' },
]
const notification: Tool = {
  id: 'notifications.create',
  topic: 'notifications',
  verb: 'create',
  label: '建立通知草稿',
  impact: '僅儲存草稿。請到通知中心核對收件範圍並寄送。',
  allowed: requires('campaigns:read', 'campaigns:write'),
  fields: async () => [
    { key: 'name', label: '內部名稱', max: 120, hint: '最多 120 位元組，約 40 個中文字' },
    { key: 'channel', label: '管道與訂閱對象', kind: 'select', options: channels },
    { key: 'subject', label: '主旨或推播標題', max: 200 },
    {
      key: 'body',
      label: '繁體中文內文',
      kind: 'textarea',
      max: 20000,
      hint: '最多 20,000 位元組，請勿填入收件名單。',
    },
  ],
  async prepare({ cmsApi }, { name, channel, subject, body }) {
    const bytes = new TextEncoder()
    if (
      (channel !== 'email' && channel !== 'web_push') ||
      !name.trim() ||
      !subject.trim() ||
      !body.trim() ||
      bytes.encode(name).length > 120 ||
      [...subject].length > 200 ||
      bytes.encode(body).length > 20000
    ) {
      throw new Error('請確認通知欄位與長度')
    }
    const translations = cleanCampaignTranslations(
      channel,
      fillBlankCampaignZhHans({ 'zh-Hant': { subject, body } }),
    )
    const input: CampaignInput = {
      name: name.trim(),
      channel,
      audienceType: channel === 'email' ? 'newsletter' : 'all',
      roleId: '',
      userIds: [],
      translations,
    }
    return {
      summary: [
        input.name,
        channels.find((c) => c.value === channel)!.label,
        subject,
        body,
        '同步產生簡體草稿，請到通知中心核對內容與對象。這一步不會寄送。',
      ],
      fingerprint: JSON.stringify(input),
      async execute() {
        const result = await cmsApi.createCampaign(input)
        if (!result.id || result.status !== 'draft') throw new Error('請核對草稿狀態')
        return '已建立通知草稿，尚未寄送。'
      },
    }
  },
}

// New schedules are immediately active. The update endpoint has no version precondition.
// Keep both the audience and any changes in the native schedule editor.
const schedule: Tool = {
  id: 'schedules.inspect',
  topic: 'schedules',
  verb: 'inspect',
  label: '核對通知排程',
  impact: '查看啟用狀態與下次執行時間。',
  allowed: requires('campaigns:read'),
  async fields({ cmsApi }) {
    return [
      { key: 'id', label: '通知排程', kind: 'select', options: (await cmsApi.listCampaignSchedules()).map(named) },
    ]
  },
  async prepare({ cmsApi }, { id }) {
    const matches = (await cmsApi.listCampaignSchedules()).filter((item) => item.id === id)
    if (matches.length !== 1) throw new Error('請重新選擇通知排程')
    const item = matches[0]
    const channel = item.channel === 'email' ? '電子郵件' : item.channel === 'web_push' ? '網站推播' : ''
    const audience =
      item.audienceType === 'newsletter' && item.channel === 'email'
        ? '電子報訂閱者'
        : item.audienceType === 'all' && item.channel === 'web_push'
          ? '所有推播訂閱者'
          : item.audienceType === 'users'
            ? '指定使用者'
            : item.audienceType === 'role'
              ? '指定角色'
              : ''
    const summary = [
      named(item).label,
      item.enabled ? '已啟用' : '已停用',
      channel && audience ? channel + ' · ' + audience : '請到排程頁核對收件範圍',
      item.enabled && item.nextRunAt
        ? '下次執行（台北） ' + wallInput(item.nextRunAt).replace('T', ' ')
        : '無下次執行時間',
      '實際收件對象依執行時的資格決定，請到通知排程頁修改。',
    ]
    return { summary, fingerprint: JSON.stringify([id, item.version, summary]) }
  },
}

const origins = [
  { value: 'all', label: '全部' },
  { value: 'live', label: '直播與回放' },
  { value: 'upload', label: '上傳錄影' },
]
const analytics: Tool = {
  id: 'analytics.inspect',
  topic: 'analytics',
  verb: 'inspect',
  label: '查詢影音觀看統計',
  impact: '依實際開播或首次發布日期篩選場次，最多 366 天。',
  allowed: requires(read),
  fields: async () => [
    { key: 'origin', label: '來源', kind: 'select', options: origins },
    { key: 'from', label: '開始日期（YYYY-MM-DD）', max: 10 },
    { key: 'to', label: '結束日期（YYYY-MM-DD）', max: 10 },
  ],
  async prepare({ cmsApi }, { origin, from, to }, signal) {
    const query = readAnalyticsQuery(new URLSearchParams({ origin, from, to, limit: '1' }))
    if (!query) throw new Error('日期或來源無效')
    const { filter, summary: totals } = await cmsApi.listAdminRecordingAnalytics(query, signal)
    if (
      filter.origin !== origin ||
      filter.dateMode !== 'range' ||
      filter.timezone !== 'Asia/Taipei' ||
      filter.from !== from ||
      filter.to !== to
    )
      throw new Error('統計範圍不符')
    const { recordingCount, measuredRecordingCount, totalViews, watchSeconds } = totals
    const summary = [
      origins.find((o) => o.value === origin)!.label + ' · ' + from + ' 至 ' + to + '（台北）',
      '共 ' + recordingCount + ' 場，已量測 ' + measuredRecordingCount + ' 場',
      '累計觀看次數 ' + (totalViews ?? '尚無量測資料'),
      '累計觀看時數 ' +
        (watchSeconds == null
          ? '尚無量測資料'
          : (watchSeconds / 3600).toLocaleString('zh-TW', { maximumFractionDigits: 2 })),
      '按場次累計，包含結束日期之後的回放。',
    ]
    return { summary, fingerprint: JSON.stringify([query, totals]) }
  },
}

export const mediaTools: Tool[] = [
  recording('update'),
  recording('publish'),
  recording('withdraw'),
  live,
  notification,
  schedule,
  analytics,
]
