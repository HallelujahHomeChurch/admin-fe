import { describe, expect, it } from 'vitest'

import { campaignPollDelay } from './campaign-polling'

describe('campaignPollDelay', () => {
  it('backs off while a campaign remains active', () => {
    expect(campaignPollDelay(0)).toBe(4_000)
    expect(campaignPollDelay(3)).toBe(8_000)
    expect(campaignPollDelay(6)).toBe(15_000)
  })
})
