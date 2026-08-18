import type { AdminMessages } from '../preferences/locale-context'

export const canonicalRoleCodes = [
  'admin', 'website_editor', 'website_reader', 'notification_editor',
  'notification_reader', 'iam_editor', 'iam_reader', 'user', 'media_sync_manager', 'media_sync_user',
] as const

const roleMessageKeys = {
  admin: 'roleAdmin',
  website_editor: 'roleWebsiteEditor',
  website_reader: 'roleWebsiteReader',
  notification_editor: 'roleNotificationEditor',
  notification_reader: 'roleNotificationReader',
  iam_editor: 'roleIamEditor',
  iam_reader: 'roleIamReader',
  user: 'roleUser',
  media_sync_manager: 'roleMediaSyncManager',
  media_sync_user: 'roleMediaSyncViewer',
} as const

const roleDescriptionMessageKeys = {
  admin: 'roleAdminDescription', website_editor: 'roleWebsiteEditorDescription', website_reader: 'roleWebsiteReaderDescription',
  notification_editor: 'roleNotificationEditorDescription', notification_reader: 'roleNotificationReaderDescription',
  iam_editor: 'roleIamEditorDescription', iam_reader: 'roleIamReaderDescription', user: 'roleUserDescription',
  media_sync_manager: 'roleMediaSyncManagerDescription',
  media_sync_user: 'roleMediaSyncViewerDescription',
} as const

const permissionMessageKeys = {
  '*': 'permissionWildcard',
  'cms:read': 'permissionCmsRead',
  'cms:write': 'permissionCmsWrite',
  'cms:publish': 'permissionCmsPublish',
  'campaigns:read': 'permissionCampaignsRead',
  'campaigns:write': 'permissionCampaignsWrite',
  'campaigns:send': 'permissionCampaignsSend',
  'users:read': 'permissionUsersRead',
  'users:manage': 'permissionUsersManage',
  'rbac:read': 'permissionRbacRead',
  'rbac:manage': 'permissionRbacManage',
  'oauth:read': 'permissionOauthRead',
  'oauth:manage': 'permissionOauthManage',
  'assets:read': 'permissionAssetsRead',
  'assets:write': 'permissionAssetsWrite',
  'media-sync:read': 'permissionMediaSyncRead',
  'media-sync:manage': 'permissionMediaSyncManage',
} as const

export type PermissionGroup = 'website' | 'notifications' | 'iam' | 'assets' | 'mediaSync' | 'audit' | 'system'

export function roleMessageKey(code: string) {
  return roleMessageKeys[code as keyof typeof roleMessageKeys]
}

export function permissionMessageKey(code: string) {
  return permissionMessageKeys[code as keyof typeof permissionMessageKeys]
}

export function permissionGroup(code: string): PermissionGroup {
  if (code.startsWith('cms:')) return 'website'
  if (code.startsWith('campaigns:')) return 'notifications'
  if (code.startsWith('users:') || code.startsWith('rbac:') || code.startsWith('oauth:')) return 'iam'
  if (code.startsWith('assets:')) return 'assets'
  if (code.startsWith('media-sync:')) return 'mediaSync'
  if (code.startsWith('audit:')) return 'audit'
  return 'system'
}

export function roleLabel(messages: AdminMessages, code: string) {
  const key = roleMessageKey(code)
  return key ? messages[key] : code
}

export function roleDescription(messages: AdminMessages, code: string, fallback = '') {
  const key = roleDescriptionMessageKeys[code as keyof typeof roleDescriptionMessageKeys]
  return key ? messages[key] : fallback
}

export function permissionLabel(messages: AdminMessages, code: string) {
  const key = permissionMessageKey(code)
  return key ? messages[key] : code
}

export function permissionGroupLabel(messages: AdminMessages, group: PermissionGroup) {
  return messages[{
    website: 'permissionGroupWebsite',
    notifications: 'permissionGroupNotifications',
    iam: 'permissionGroupIam',
    assets: 'permissionGroupAssets',
    mediaSync: 'permissionGroupMediaSync',
    audit: 'permissionGroupAudit',
    system: 'permissionGroupSystem',
  }[group] as keyof AdminMessages]
}
