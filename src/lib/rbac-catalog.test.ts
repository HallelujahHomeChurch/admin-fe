import { describe, expect, it } from 'vitest'

import { canonicalRoleCodes, permissionGroup, permissionMessageKey, roleMessageKey } from './rbac-catalog'

describe('RBAC catalog presentation', () => {
  it('maps all canonical roles to stable locale keys', () => {
    expect([
      'admin', 'website_editor', 'website_reader', 'notification_editor',
      'notification_reader', 'iam_editor', 'iam_reader', 'user', 'media_sync_manager',
    ].map(roleMessageKey)).toEqual([
      'roleAdmin', 'roleWebsiteEditor', 'roleWebsiteReader', 'roleNotificationEditor',
      'roleNotificationReader', 'roleIamEditor', 'roleIamReader', 'roleUser',
      'roleMediaSyncManager',
    ])
    expect(canonicalRoleCodes).toContain('media_sync_manager')
    expect(canonicalRoleCodes).not.toContain('media_sync_user')
    expect(roleMessageKey('media_sync_user')).toBeUndefined()
  })

  it('groups known permissions by product boundary', () => {
    expect(permissionGroup('cms:read')).toBe('website')
    expect(permissionGroup('campaigns:send')).toBe('notifications')
    expect(permissionGroup('users:read')).toBe('iam')
    expect(permissionGroup('assets:write')).toBe('assets')
    expect(permissionGroup('audit:read')).toBe('audit')
    expect(permissionGroup('presenter:cloud:manage')).toBe('presenter')
    expect(permissionGroup('presenter:line:manage')).toBe('presenter')
    expect(permissionGroup('media-sync:manage')).toBe('presenter')
    expect(permissionGroup('*')).toBe('system')
    expect(permissionMessageKey('campaigns:send')).toBe('permissionCampaignsSend')
    expect(permissionMessageKey('media-sync:read')).toBeUndefined()
    expect(permissionMessageKey('presenter:cloud:manage')).toBe('permissionPresenterCloudManage')
    expect(permissionMessageKey('presenter:line:manage')).toBe('permissionPresenterLineManage')
    expect(permissionMessageKey('custom:permission')).toBeUndefined()
  })
})
