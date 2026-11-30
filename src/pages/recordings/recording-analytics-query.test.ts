import {describe, expect, it} from 'vitest'
import {
  analyticsDetailHref,
  analyticsHref,
  analyticsReturnHref,
  defaultAnalyticsDates,
  readAnalyticsQuery,
} from './recording-analytics-query'

describe('recording analytics links', () => {
  it('starts a new Taipei calendar day at 16:00 UTC', () => {
    expect(defaultAnalyticsDates(new Date('2026-11-30T15:59:59Z'))).toEqual({from: '2026-11-01', to: '2026-11-30'})
    expect(defaultAnalyticsDates(new Date('2026-11-30T16:00:00Z'))).toEqual({from: '2026-11-02', to: '2026-12-01'})
  })

  it('accepts 366 inclusive days and rejects malformed or conflicting days', () => {
    expect(readAnalyticsQuery('origin=live&from=2024-01-01&to=2024-12-31')).toEqual({
      origin: 'live', from: '2024-01-01', to: '2024-12-31',
    })
    for (const search of [
      'from=2024-01-01&to=2025-01-01',
      'from=2026-02-29&to=2026-03-01',
      'from=0000-01-01&to=0000-01-02',
      'from=2026-11-30&to=2026-11-01',
      'from=2026-11-30',
      'date=unknown&from=2026-11-01',
      'origin=live&origin=upload&date=unknown',
    ]) expect(readAnalyticsQuery(search)).toBeNull()
  })

  it('restores the same report and cursor from either detail type', () => {
    const query = {origin: 'live', date: 'unknown', cursor: 'frozen-cursor'} as const
    for (const origin of ['live', 'upload'] as const) {
      const href = analyticsDetailHref({recordingId: 'recording-1', origin}, query)
      expect(href).toMatch(origin === 'live' ? /^\/content\/broadcasts\// : /^\/content\/recordings\//)
      expect(analyticsReturnHref(new URL(href, 'https://admin.example').search)).toBe(analyticsHref(query))
    }
    const unsafe = new URLSearchParams({analytics: '//example.com/other'})
    expect(analyticsReturnHref(unsafe)).toBeNull()
  })
})
