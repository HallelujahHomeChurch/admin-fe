import type { AdminMessages } from '../preferences/locale-context'

export const canonicalRoleCodes = [
  'admin', 'website_editor', 'website_reader', 'notification_editor',
  'notification_reader', 'iam_editor', 'iam_reader', 'user', 'media_sync_manager',
  'verified_member',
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
  verified_member: 'roleVerifiedMember',
} as const

const roleDescriptionMessageKeys = {
  admin: 'roleAdminDescription', website_editor: 'roleWebsiteEditorDescription', website_reader: 'roleWebsiteReaderDescription',
  notification_editor: 'roleNotificationEditorDescription', notification_reader: 'roleNotificationReaderDescription',
  iam_editor: 'roleIamEditorDescription', iam_reader: 'roleIamReaderDescription', user: 'roleUserDescription',
  media_sync_manager: 'roleMediaSyncManagerDescription',
  verified_member: 'roleVerifiedMemberDescription',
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
  'presenter:cloud:manage': 'permissionPresenterCloudManage',
  'presenter:cloud:use': 'permissionPresenterCloudManage',
  'presenter:line:manage': 'permissionPresenterLineManage',
  'media-sync:manage': 'permissionPresenterLineManage',
  'bulletin:read': 'permissionBulletinRead',
} as const

export type PermissionGroup = 'website' | 'notifications' | 'iam' | 'assets' | 'presenter' | 'audit' | 'system'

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
  if (code.startsWith('presenter:') || code.startsWith('media-sync:')) return 'presenter'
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
    presenter: 'permissionGroupPresenter',
    audit: 'permissionGroupAudit',
    system: 'permissionGroupSystem',
  }[group] as keyof AdminMessages]
}
