import { describe, expect, it } from 'vitest'

import { instantToWallTime, wallTimeToISOString } from './schedule-time'

describe('schedule time conversion', () => {
  it('converts a Taipei wall time to an instant', () => {
    expect(wallTimeToISOString('2026-08-12', '09:30', 'Asia/Taipei')).toBe('2026-08-12T01:30:00.000Z')
  })

  it('renders an instant in the stored timezone', () => {
    expect(instantToWallTime('2026-08-12T01:30:00.000Z', 'Asia/Taipei')).toEqual({ date: '2026-08-12', time: '09:30' })
  })

  it('rejects a nonexistent daylight-saving wall time', () => {
    expect(() => wallTimeToISOString('2026-03-08', '02:30', 'America/New_York')).toThrow()
  })
})
