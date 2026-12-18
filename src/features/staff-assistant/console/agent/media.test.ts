import { expect, it, vi } from 'vitest'
import { mediaTools } from './media'
import type { Context } from './types'

const signal = new AbortController().signal
const read = 'cms:recordings:read'
const write = 'cms:recordings:write'
const publish = 'cms:recordings:publish'
const tool = (id: string) => mediaTools.find((item) => item.id === id)!
function context(cmsApi: object, ...permissions: string[]) {
  return { profile: { id: 'actor', permissions }, cmsApi } as unknown as Context
}
const draft = {
  id: 'r1',
  status: 'draft',
  version: 3,
  title: '合成聚會',
  packageId: 'p',
  readyAt: '2026-01-01T00:00:00Z',
  uploadedAt: '2026-01-01T00:00:00Z',
  expiresAt: '2099-01-01T00:00:00Z',
}

it('requires native read, write and publication rights independently', () => {
  expect(tool('recordings.update').allowed(context({}, read, write))).toBe(true)
  expect(tool('recordings.publish').allowed(context({}, read, write))).toBe(false)
  expect(tool('recordings.withdraw').allowed(context({}, read, publish))).toBe(true)
  expect(tool('live.create').allowed(context({}, read, publish))).toBe(false)
  expect(tool('live.create').allowed(context({}, read, write))).toBe(false)
  expect(tool('notifications.create').allowed(context({}, 'campaigns:send', 'campaigns:write'))).toBe(false)
  expect(mediaTools.some((t) => t.allowed(context({})))).toBe(false)
})

it('pins published title edits to a single reviewed version and requires publish permission', async () => {
  const record = { ...draft, status: 'published' }
  const cms = {
    listRecordings: async () => [record, { ...record, id: 'r2' }],
    getRecording: async () => record,
    updateRecordingTitle: vi.fn(async () => ({ ...record, title: '新標題', version: 4 })),
  }
  const action = tool('recordings.update')
  const values = { id: 'r1', title: '新標題' }
  await expect(action.prepare(context(cms, read, write), values, signal)).rejects.toThrow()
  const ctx = context(cms, read, write, publish)
  const [{ options }] = await action.fields(ctx, signal)
  expect(new Set(options?.map((o) => o.label)).size).toBe(2)
  const review = await action.prepare(ctx, values, signal)
  expect(review.summary.join('')).toContain('會員')
  expect(cms.updateRecordingTitle).not.toHaveBeenCalled()
  await review.execute!()
  expect(cms.updateRecordingTitle).toHaveBeenCalledWith('r1', 3, '新標題')
})

it.each([
  { packageId: undefined },
  { expiresAt: '2020-01-01' },
  { id: 'r2' },
  { status: 'published' },
  { version: 0 },
])('refuses invalid recording publication %o', async (change) => {
  const ctx = context({ getRecording: async () => ({ ...draft, ...change }) }, read, publish)
  await expect(tool('recordings.publish').prepare(ctx, { id: 'r1' }, signal)).rejects.toThrow()
})

it('binds publication to media projection as well as version and checks the returned status', async () => {
  const record = { ...draft }
  const publishRecording = vi.fn(async () => draft)
  const ctx = context({ getRecording: async () => record, publishRecording }, read, publish)
  const prepare = () => tool('recordings.publish').prepare(ctx, { id: 'r1' }, signal)
  const first = await prepare()
  record.packageId = 'changed'
  expect((await prepare()).fingerprint).not.toBe(first.fingerprint)
  record.version++
  expect((await prepare()).fingerprint).not.toBe(first.fingerprint)
  expect(publishRecording).not.toHaveBeenCalled()
  await expect((await prepare()).execute!()).rejects.toThrow()
  expect(publishRecording).toHaveBeenCalledWith('r1', 4)
})

it('withdraws only a published recording without deleting it', async () => {
  const unpublishRecording = vi.fn(async () => draft)
  const ctx = context(
    { getRecording: async () => ({ ...draft, status: 'published' }), unpublishRecording },
    read,
    publish,
  )
  await (
    await tool('recordings.withdraw').prepare(ctx, { id: 'r1' }, signal)
  ).execute!()
  expect(unpublishRecording).toHaveBeenCalledWith('r1', 3)
})

it('creates only a scheduled draft with a configured source and explicitly reviews replay policy', async () => {
  const source = { id: 's', name: '測試來源', revision: 1, configured: true, suffix: 'omit-suffix' }
  const createStudioSchedule = vi.fn(async () => ({
    mode: 'scheduled',
    sourceId: 's',
    broadcast: { recordingId: 'b', phase: 'draft', announced: false },
  }))
  const ctx = context({ listStudioSources: async () => [source], createStudioSchedule }, read, write, publish)
  const action = tool('live.create')
  const values = { source: 's', title: '合成直播', time: '2098-12-01 09:00' }
  const preview = await action.prepare(ctx, values, signal)
  expect(preview.summary.join('')).toContain('自動發布')
  expect(JSON.stringify([await action.fields(ctx, signal), preview])).not.toContain(source.suffix)
  expect(createStudioSchedule).not.toHaveBeenCalled()
  source.revision++
  const refreshed = await action.prepare(ctx, values, signal)
  expect(refreshed.fingerprint).not.toBe(preview.fingerprint)
  await refreshed.execute!()
  expect(createStudioSchedule).toHaveBeenCalledWith({
    sourceId: 's',
    expectedSourceRevision: 2,
    operationKey: expect.any(String),
    title: '合成直播',
    description: '',
    scheduledAt: '2098-12-01T01:00:00.000Z',
    cover: { mode: 'auto' },
  })
  await expect(action.prepare(ctx, { ...values, time: '2098-02-31 09:00' }, signal)).rejects.toThrow()
  source.configured = false
  await expect(action.prepare(ctx, values, signal)).rejects.toThrow()
})

it.each([
  ['email', 'newsletter'],
  ['web_push', 'all'],
])('only creates a %s draft for explicit subscribers', async (channel, audienceType) => {
  const createCampaign = vi.fn(async () => ({ id: 'c', status: 'draft' }))
  const ctx = context({ createCampaign }, 'campaigns:read', 'campaigns:write')
  const action = tool('notifications.create')
  const values = { name: '測試', channel, subject: '練習', body: '歡迎' }
  await expect(action.prepare(ctx, { ...values, channel: 'users' }, signal)).rejects.toThrow()
  await expect(action.prepare(ctx, { ...values, body: '  ' }, signal)).rejects.toThrow()
  const preview = await action.prepare(ctx, values, signal)
  expect(preview.summary.join('')).toContain('訂閱')
  expect(createCampaign).not.toHaveBeenCalled()
  await preview.execute!()
  expect(createCampaign).toHaveBeenCalledWith(
    expect.objectContaining({
      channel,
      audienceType,
      roleId: '',
      userIds: [],
      translations: {
        'zh-Hant': expect.objectContaining({ body: '歡迎' }),
        'zh-Hans': expect.objectContaining({ body: '欢迎' }),
      },
    }),
  )
})

it('keeps schedule review read-only and omits recipient IDs and message content', async () => {
  const schedule = {
    id: 's',
    name: '提醒',
    enabled: true,
    channel: 'email',
    audienceType: 'users',
    userIds: ['private-user'],
    translations: { 'zh-Hant': { body: 'private-message' } },
    scheduleType: 'once',
    nextRunAt: '2099-01-01T00:00:00Z',
  }
  const ctx = context({ listCampaignSchedules: async () => [schedule] }, 'campaigns:read')
  const action = tool('schedules.inspect')
  const review = await action.prepare(ctx, { id: 's' }, signal)
  expect(review.execute).toBeUndefined()
  expect(review.summary.join('')).toContain('指定')
  expect(JSON.stringify([await action.fields(ctx, signal), review])).not.toContain('private')
})

it('reads aggregate analytics for valid dates without counting unmeasured views as zero', async () => {
  const listAdminRecordingAnalytics = vi.fn(async () => ({
    filter: { origin: 'live', from: '2026-01-01', to: '2026-01-02', timezone: 'Asia/Taipei', dateMode: 'range' },
    summary: { recordingCount: 1, measuredRecordingCount: 0, totalViews: null, watchSeconds: null },
  }))
  const ctx = context({ listAdminRecordingAnalytics }, read)
  const action = tool('analytics.inspect')
  const query = { from: '2026-01-01', to: '2026-01-02', origin: 'live' }
  await expect(action.prepare(ctx, { ...query, to: '2025-01-01' }, signal)).rejects.toThrow()
  expect(listAdminRecordingAnalytics).not.toHaveBeenCalled()
  const review = await action.prepare(ctx, query, signal)
  expect(review.execute).toBeUndefined()
  expect(review.summary.join('')).toContain('尚無量測')
  expect(listAdminRecordingAnalytics).toHaveBeenCalledWith(expect.objectContaining(query), signal)
})

it('rejects analytics outside the requested scope', async () => {
  const query = { from: '2026-01-01', to: '2026-01-02', origin: 'live' }
  const ctx = context(
    {
      listAdminRecordingAnalytics: async () => ({
        filter: { ...query, origin: 'all', timezone: 'Asia/Taipei', dateMode: 'range' },
        summary: { recordingCount: 2, measuredRecordingCount: 2, totalViews: 5, watchSeconds: 800 },
      }),
    },
    read,
  )
  await expect(tool('analytics.inspect').prepare(ctx, query, signal)).rejects.toThrow()
})

it('does not guess the audience when schedule channel and selector conflict', async () => {
  const ctx = context(
    {
      listCampaignSchedules: async () => [
        { id: 's', name: '提醒', enabled: true, channel: 'email', audienceType: 'all' },
      ],
    },
    'campaigns:read',
  )
  const preview = await tool('schedules.inspect').prepare(ctx, { id: 's' }, signal)
  expect(preview.summary.join('')).toContain('核對收件範圍')
  expect(preview.summary.join('')).not.toContain('推播訂閱者')
})

it('warns that withdrawal clears the hidden flag', async () => {
  const ctx = context(
    { getRecording: async () => ({ ...draft, status: 'published', hidden: true }) },
    read,
    publish,
  )
  const review = await tool('recordings.withdraw').prepare(ctx, { id: 'r1' }, signal)
  expect(review.summary.join('')).toContain('隱藏')
})
it('leaves an automatic live replay in its native editor', async () => {
  const item = { ...draft, capture: { autoPublish: 'pending' } }
  await expect(
    tool('recordings.update').prepare(
      context({ getRecording: async () => item }, read, write),
      { id: item.id, title: '新標題' },
      signal,
    ),
  ).rejects.toThrow()
})
