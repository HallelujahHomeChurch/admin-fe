import { describe, expect, it } from 'vitest'
import { remainingRetention } from './media-retention'

describe('remainingRetention', () => {
  const now = Date.parse('2026-09-06T12:00:00Z')
  it.each([
    ['2026-09-03T12:00:00Z', false, 11],
    ['2026-08-23T13:00:00Z', false, 'lessThanDay'],
    ['2026-08-23T12:00:00Z', false, 'expired'],
    ['2026-08-22T12:00:00Z', true, 'permanent'],
    ['bad', false, 'unknown'],
  ] as const)('uses item creation and exemption: %s', (createdAt, retentionExempt, expected) => {
    expect(remainingRetention({ createdAt, retentionExempt }, 14, now)).toBe(expected)
  })
})
