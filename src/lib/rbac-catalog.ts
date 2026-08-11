import type { AdminMessages } from '../preferences/locale-context'

export const canonicalRoleCodes = [
  'admin', 'website_editor', 'website_reader', 'notification_editor',
  'notification_reader', 'iam_editor', 'iam_reader', 'user',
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
} as const

const permissionMessageKeys = {
  '*': 'permissionWildcard',
  'cms:read': 'permissionCmsRead',
  'cms:write': 'permissionCmsWrite',
  'cms:publish': 'permissionCmsPublish',
  'cms:admin': 'permissionCmsAdmin',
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
  'assets:grant': 'permissionAssetsGrant',
  'audit:read': 'permissionAuditRead',
} as const

export type PermissionGroup = 'website' | 'notifications' | 'iam' | 'assets' | 'audit' | 'system'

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
  if (code.startsWith('audit:')) return 'audit'
  return 'system'
}

export function isDeprecatedRole(code: string) {
  return code.startsWith('cms.') || code.startsWith('asset.')
}

export function roleLabel(messages: AdminMessages, code: string) {
  const key = roleMessageKey(code)
  return key ? messages[key] : code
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
    audit: 'permissionGroupAudit',
    system: 'permissionGroupSystem',
  }[group] as keyof AdminMessages]
}
