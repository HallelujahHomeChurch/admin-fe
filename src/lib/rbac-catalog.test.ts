import { describe, expect, it } from 'vitest'

import { permissionGroup, permissionMessageKey, roleMessageKey } from './rbac-catalog'

describe('RBAC catalog presentation', () => {
  it('maps all canonical roles to stable locale keys', () => {
    expect([
      'admin', 'website_editor', 'website_reader', 'notification_editor',
      'notification_reader', 'iam_editor', 'iam_reader', 'user',
    ].map(roleMessageKey)).toEqual([
      'roleAdmin', 'roleWebsiteEditor', 'roleWebsiteReader', 'roleNotificationEditor',
      'roleNotificationReader', 'roleIamEditor', 'roleIamReader', 'roleUser',
    ])
  })

  it('groups known permissions by product boundary', () => {
    expect(permissionGroup('cms:read')).toBe('website')
    expect(permissionGroup('campaigns:send')).toBe('notifications')
    expect(permissionGroup('users:read')).toBe('iam')
    expect(permissionGroup('assets:write')).toBe('assets')
    expect(permissionGroup('audit:read')).toBe('audit')
    expect(permissionGroup('*')).toBe('system')
    expect(permissionMessageKey('campaigns:send')).toBe('permissionCampaignsSend')
    expect(permissionMessageKey('custom:permission')).toBeUndefined()
  })
})
