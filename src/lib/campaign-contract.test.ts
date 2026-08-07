import { describe, expect, it } from 'vitest'

import { normalizeAudienceType, validateCampaignTarget } from './campaign-contract'

describe('campaign delivery contract', () => {
  it('keeps newsletter exclusive to email and all exclusive to web push', () => {
    expect(normalizeAudienceType('email', 'all')).toBe('newsletter')
    expect(normalizeAudienceType('web_push', 'newsletter')).toBe('all')
    expect(normalizeAudienceType('email', 'role')).toBe('role')
    expect(normalizeAudienceType('web_push', 'users')).toBe('users')
  })

  it('requires the selected role and between one and 500 users', () => {
    expect(validateCampaignTarget({ channel: 'email', audienceType: 'role', roleId: '', userIds: [] })).toBe('role')
    expect(validateCampaignTarget({ channel: 'web_push', audienceType: 'users', roleId: '', userIds: [] })).toBe('users')
    expect(validateCampaignTarget({ channel: 'web_push', audienceType: 'users', roleId: '', userIds: Array.from({ length: 501 }, (_, index) => String(index)) })).toBe('usersLimit')
    expect(validateCampaignTarget({ channel: 'web_push', audienceType: 'users', roleId: '', userIds: ['user-1'] })).toBeNull()
  })
})
