import {fromDate, toCalendarDate} from '@internationalized/date'
import type {BroadcastView, RecordingAnalyticsQuery, RecordingAnalyticsReport} from '@hallelujahhomechurch/hhc-web-client'
import type {AdminRecording} from './cms-api'

type Item = RecordingAnalyticsReport['items'][number]
const timezone = 'Asia/Taipei'
const checkedAt = Date.now()
const dayAgo = (days: number) => new Date(checkedAt - days * 86_400_000).toISOString()

const replay: Item = {
  recordingId: '018f0000-0000-7000-8000-000000000101',
  title: '主日直播回放 · Sunday replay',
  origin: 'live', reportAt: dayAgo(2), dateBasis: 'broadcast_start', trackingSince: dayAgo(2), metricStatus: 'available',
  liveViews: 1, replayViews: 1, totalViews: 1, watchSeconds: 3570, peakConcurrent: 5,
}
const uploaded: Item = {
  recordingId: '018f0000-0000-7000-8000-000000000102',
  title: '上傳錄影 · Uploaded recording',
  origin: 'upload', reportAt: dayAgo(1), dateBasis: 'first_publication', trackingSince: dayAgo(1), metricStatus: 'available',
  liveViews: null, replayViews: 0, totalViews: 0, watchSeconds: 0, peakConcurrent: 0,
}
const expired: Item = {
  ...replay, recordingId: '018f0000-0000-7000-8000-000000000103', title: '到期場次 · Expired replay', reportAt: dayAgo(14),
  trackingSince: dayAgo(14), liveViews: 0, replayViews: 0, totalViews: 1, watchSeconds: 10, peakConcurrent: 0,
}
const unmeasured: Item = {
  ...uploaded, recordingId: '018f0000-0000-7000-8000-000000000104', title: '尚未量測的錄影 · Unmeasured recording',
  reportAt: dayAgo(4), trackingSince: null, metricStatus: 'not_started',
  liveViews: null, replayViews: null, totalViews: null, watchSeconds: null, peakConcurrent: null,
}
const unknownDay: Item = {
  ...replay, recordingId: '018f0000-0000-7000-8000-000000000105', title: '直播歷史場次 · Historical broadcast',
  reportAt: null, dateBasis: 'unknown', trackingSince: dayAgo(42),
}
const fixtures = [uploaded, replay, unmeasured, expired, unknownDay]

export async function listMockRecordingAnalytics(query: RecordingAnalyticsQuery, signal?: AbortSignal): Promise<RecordingAnalyticsReport> {
  signal?.throwIfAborted()
  const origin = query.origin ?? 'all'
  const items = fixtures.filter(item => {
    if (origin !== 'all' && item.origin !== origin) return false
    if (query.date === 'unknown') return item.reportAt === null
    if (item.reportAt === null) return false
    const day = toCalendarDate(fromDate(new Date(item.reportAt), timezone)).toString()
    return day >= query.from && day <= query.to
  })
  const measured = items.filter(item => item.metricStatus === 'available')
  const offset = query.cursor ? items.findIndex(item => item.recordingId === query.cursor) + 1 : 0
  const end = offset + (query.limit ?? 25)
  return {
    metricVersion: 'hhc-video-1',
    measuredAt: new Date().toISOString(),
    filter: query.date === 'unknown' ? {timezone, origin, dateMode: 'unknown'} :
      {timezone, origin, dateMode: 'range', from: query.from, to: query.to},
    summary: {
      recordingCount: items.length,
      measuredRecordingCount: measured.length,
      totalViews: measured.length ? measured.reduce((total, item) => total + (item.totalViews ?? 0), 0) : null,
      watchSeconds: measured.length ? measured.reduce((total, item) => total + (item.watchSeconds ?? 0), 0) : null,
    },
    items: items.slice(offset, end),
    nextCursor: items.length > end ? items[end - 1].recordingId : null,
  }
}

export function mockAnalyticsRecording(id: string): AdminRecording | undefined {
  const item = fixtures.find(value => value.recordingId === id)
  if (!item) return undefined
  return {
    id, title: item.title, status: 'published', isBroadcast: item.origin === 'live', featured: false, hidden: false,
    version: 1, uploadedAt: item.reportAt, readyAt: item.reportAt ?? undefined,
    expiresAt: id === expired.recordingId ? dayAgo(1) : null,
  }
}

export function mockAnalyticsBroadcast(id: string): BroadcastView | undefined {
  const item = fixtures.find(value => value.recordingId === id && value.origin === 'live')
  if (!item) return undefined
  return {
    recordingId: id, revision: 1, title: item.title, description: '', scheduledAt: null,
    announced: true, phase: 'archived', policy: {autoStart: false, autoEnd: true, autoPublish: true},
    cover: {revision: 1, selection: {mode: 'auto'}, coverState: 'waiting'}, binding: null,
    boundaries: {startSequence: 1, endSequenceExclusive: 10, revision: 1},
    health: {state: 'waiting', lastConfirmedAt: null, lastPublishedAt: null, verifiedEndSeconds: null, queuedObjects: 0, reason: null},
    pendingCommand: null, archive: {state: 'published', reason: null},
  }
}
