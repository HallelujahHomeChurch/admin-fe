import { describe, expect, it } from 'vitest'

import { normalizeAudienceType, notificationCommands, validateCampaignTarget } from './campaign-contract'

describe('campaign delivery contract', () => {
  it('keeps newsletter exclusive to email and all exclusive to web push', () => {
    expect(normalizeAudienceType('email', 'all')).toBe('newsletter')
    expect(normalizeAudienceType('web_push', 'newsletter')).toBe('all')
    expect(normalizeAudienceType('email', 'role')).toBe('role')
    expect(normalizeAudienceType('web_push', 'users')).toBe('users')
  })

  it('maps one or both selected channels to their native subscriber audiences', () => {
    const translations = {'zh-Hant': {subject: '主旨', body: '內容'}}
    expect(notificationCommands({channel: 'email', audienceType: 'newsletter', roleId: '', userIds: []}, translations)).toEqual([
      {channel: 'email', audienceType: 'newsletter', translations},
    ])
    expect(notificationCommands({channel: 'web_push', audienceType: 'newsletter', roleId: '', userIds: []}, translations)).toEqual([
      {channel: 'web_push', audienceType: 'all', translations},
    ])
    expect(notificationCommands({channel: 'both', audienceType: 'role', roleId: 'role-1', userIds: []}, translations)).toEqual([
      {channel: 'email', audienceType: 'role', roleId: 'role-1', translations},
      {channel: 'web_push', audienceType: 'role', roleId: 'role-1', translations},
    ])
    expect(notificationCommands({channel: 'both', audienceType: 'users', roleId: '', userIds: ['user-1']}, translations)).toEqual([
      {channel: 'email', audienceType: 'users', userIds: ['user-1'], translations},
      {channel: 'web_push', audienceType: 'users', userIds: ['user-1'], translations},
    ])
  })

  it('requires the selected role and between one and 500 users', () => {
    expect(validateCampaignTarget({ audienceType: 'role', roleId: '', userIds: [] })).toBe('role')
    expect(validateCampaignTarget({ audienceType: 'users', roleId: '', userIds: [] })).toBe('users')
    expect(validateCampaignTarget({ audienceType: 'users', roleId: '', userIds: Array.from({ length: 501 }, (_, index) => String(index)) })).toBe('usersLimit')
    expect(validateCampaignTarget({ audienceType: 'users', roleId: '', userIds: ['user-1'] })).toBeNull()
  })
})
