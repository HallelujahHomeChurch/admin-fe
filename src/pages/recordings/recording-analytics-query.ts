import {fromDate, parseDate, toCalendarDate} from '@internationalized/date'
import type {RecordingAnalyticsQuery, RecordingAnalyticsReport} from '@hallelujahhomechurch/hhc-web-client'

export const recordingAnalyticsPath = '/content/recordings/analytics'
export const recordingAnalyticsTimezone = 'Asia/Taipei'

const queryKeys = ['origin', 'from', 'to', 'date', 'limit', 'cursor']

export function defaultAnalyticsDates(now = new Date()) {
  const today = toCalendarDate(fromDate(now, recordingAnalyticsTimezone))
  return {from: today.subtract({days: 29}).toString(), to: today.toString()}
}

export function readAnalyticsQuery(search: string | URLSearchParams): RecordingAnalyticsQuery | null {
  const params = new URLSearchParams(search)
  if ([...params.keys()].some(key => !queryKeys.includes(key) || params.getAll(key).length !== 1)) return null

  const origin = params.get('origin') ?? 'all'
  if (origin !== 'all' && origin !== 'live' && origin !== 'upload') return null
  const cursor = params.get('cursor')
  if (cursor !== null && !/^[A-Za-z0-9_-]{1,256}$/.test(cursor)) return null
  const limit = params.get('limit')
  if (limit !== null && (!/^[1-9]\d{0,2}$/.test(limit) || Number(limit) > 100)) return null
  const options: Pick<RecordingAnalyticsQuery, 'origin' | 'limit' | 'cursor'> = {
    origin, ...(limit === null ? {} : {limit: Number(limit)}), ...(cursor === null ? {} : {cursor}),
  }

  const date = params.get('date')
  const from = params.get('from')
  const to = params.get('to')
  if (date === 'unknown' && from === null && to === null) return {...options, date}
  if (date !== null) return null
  if (from === null && to === null && cursor === null) return {...options, ...defaultAnalyticsDates()}
  if (!from || !to || !validRange(from, to)) return null
  return {...options, from, to}
}

function validRange(from: string, to: string) {
  if (![from, to].every(value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000-'))) return false
  try {
    const start = parseDate(from)
    const end = parseDate(to)
    return start.toString() === from && end.toString() === to &&
      end.compare(start) >= 0 && end.compare(start.add({days: 365})) <= 0
  } catch {
    return false
  }
}

export function analyticsSearch(query: RecordingAnalyticsQuery) {
  const params = new URLSearchParams({origin: query.origin ?? 'all'})
  if (query.date === 'unknown') params.set('date', query.date)
  else {
    params.set('from', query.from)
    params.set('to', query.to)
  }
  if (query.limit !== undefined) params.set('limit', String(query.limit))
  if (query.cursor) params.set('cursor', query.cursor)
  return params
}

export function analyticsHref(query: RecordingAnalyticsQuery) {
  return `${recordingAnalyticsPath}?${analyticsSearch(query)}`
}

export function analyticsDetailHref(item: Pick<RecordingAnalyticsReport['items'][number], 'recordingId' | 'origin'>, query: RecordingAnalyticsQuery) {
  const workspace = item.origin === 'live' ? '/content/broadcasts' : '/content/recordings'
  const params = new URLSearchParams({analytics: analyticsSearch(query).toString()})
  return `${workspace}/${encodeURIComponent(item.recordingId)}?${params}`
}

export function analyticsReturnHref(search: string | URLSearchParams) {
  const params = new URLSearchParams(search)
  const value = params.get('analytics')
  if (!value || params.getAll('analytics').length !== 1) return null
  const query = readAnalyticsQuery(value)
  return query ? analyticsHref(query) : null
}
