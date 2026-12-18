import type { AdminMessages } from '../preferences/locale-context'

export const canonicalRoleCodes = [
  'admin',
  'recording_investigator',
  'page_settings_viewer', 'page_settings_editor', 'page_settings_publisher',
  'news_viewer', 'news_editor', 'news_publisher',
  'bulletin_viewer', 'bulletin_editor', 'bulletin_publisher', 'bulletin_investigator',
  'meeting_viewer', 'meeting_editor', 'resource_viewer', 'resource_editor',
  'reservation_viewer', 'reservation_approver', 'operations_manager',
  'membership_viewer', 'membership_manager', 'audit_reader',
  'notification_editor', 'notification_reader', 'iam_editor', 'iam_reader',
  'media_sync_manager', 'user',
] as const

const roleMessageKeys = {
  admin: 'roleAdmin',
  recording_investigator: 'roleRecordingInvestigator',
  page_settings_viewer: 'rolePageSettingsViewer', page_settings_editor: 'rolePageSettingsEditor', page_settings_publisher: 'rolePageSettingsPublisher',
  news_viewer: 'roleNewsViewer', news_editor: 'roleNewsEditor', news_publisher: 'roleNewsPublisher',
  bulletin_viewer: 'roleBulletinViewer', bulletin_editor: 'roleBulletinEditor', bulletin_publisher: 'roleBulletinPublisher', bulletin_investigator: 'roleBulletinInvestigator',
  meeting_viewer: 'roleMeetingViewer', meeting_editor: 'roleMeetingEditor',
  resource_viewer: 'roleResourceViewer', resource_editor: 'roleResourceEditor',
  reservation_viewer: 'roleReservationViewer', reservation_approver: 'roleReservationApprover', operations_manager: 'roleOperationsManager',
  membership_viewer: 'roleMembershipViewer', membership_manager: 'roleMembershipManager', audit_reader: 'roleAuditReader',
  notification_editor: 'roleNotificationEditor',
  notification_reader: 'roleNotificationReader',
  iam_editor: 'roleIamEditor',
  iam_reader: 'roleIamReader',
  user: 'roleUser',
  media_sync_manager: 'roleMediaSyncManager',
} as const

const roleDescriptionMessageKeys = {
  admin: 'roleAdminDescription',
  recording_investigator: 'permissionRecordingsInvestigate',
  page_settings_viewer: 'permissionPageSettingsRead', page_settings_editor: 'permissionPageSettingsWrite', page_settings_publisher: 'permissionPageSettingsPublish',
  news_viewer: 'permissionNewsRead', news_editor: 'permissionNewsWrite', news_publisher: 'permissionNewsPublish',
  bulletin_viewer: 'permissionBulletinsRead', bulletin_editor: 'permissionBulletinsWrite', bulletin_publisher: 'permissionBulletinsPublish', bulletin_investigator: 'permissionBulletinsInvestigate',
  meeting_viewer: 'permissionMeetingsRead', meeting_editor: 'permissionMeetingsWrite',
  resource_viewer: 'permissionResourcesRead', resource_editor: 'permissionResourcesWrite',
  reservation_viewer: 'permissionReservationsRead', reservation_approver: 'permissionReservationsApprove', operations_manager: 'roleOperationsManagerDescription',
  membership_viewer: 'permissionMembershipsRead', membership_manager: 'permissionMembershipsManage', audit_reader: 'permissionAuditRead',
  notification_editor: 'roleNotificationEditorDescription', notification_reader: 'roleNotificationReaderDescription',
  iam_editor: 'roleIamEditorDescription', iam_reader: 'roleIamReaderDescription', user: 'roleUserDescription',
  media_sync_manager: 'roleMediaSyncManagerDescription',
} as const

const permissionMessageKeys = {
  'ai:webui:use': 'permissionPrivateChat',
  'ai:webui:admin': 'permissionPrivateChatAdmin',
  'cms:staff-assistant:use': 'permissionStaffAssistant',
  'cms:recordings:investigate': 'permissionRecordingsInvestigate',
  'cms:recordings:read': 'permissionRecordingsRead', 'cms:recordings:write': 'permissionRecordingsWrite', 'cms:recordings:publish': 'permissionRecordingsPublish',
  'iam:service-principals:read': 'permissionServicePrincipalsRead', 'iam:service-principals:write': 'permissionServicePrincipalsWrite', 'iam:service-principals:credentials': 'permissionServiceCredentials',
  '*': 'permissionWildcard',
  'cms:pages:read': 'permissionPageSettingsRead', 'cms:pages:write': 'permissionPageSettingsWrite', 'cms:pages:publish': 'permissionPageSettingsPublish',
  'cms:news:read': 'permissionNewsRead', 'cms:news:write': 'permissionNewsWrite', 'cms:news:publish': 'permissionNewsPublish',
  'cms:bulletins:read': 'permissionBulletinsRead', 'cms:bulletins:write': 'permissionBulletinsWrite', 'cms:bulletins:publish': 'permissionBulletinsPublish', 'cms:bulletins:investigate': 'permissionBulletinsInvestigate',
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
  'presenter:line:manage': 'permissionPresenterLineManage',
  'operations:meetings:read': 'permissionMeetingsRead', 'operations:meetings:write': 'permissionMeetingsWrite',
  'operations:resources:read': 'permissionResourcesRead', 'operations:resources:write': 'permissionResourcesWrite',
  'operations:reservations:read': 'permissionReservationsRead', 'operations:reservations:approve': 'permissionReservationsApprove',
  'memberships:read': 'permissionMembershipsRead', 'memberships:manage': 'permissionMembershipsManage',
  'audit:read': 'permissionAuditRead',
} as const

export const capabilityLevels = {
  webui: { none: [], use: ['ai:webui:use'], manage: ['ai:webui:admin'] },
  staffAssistant: { none: [], use: ['cms:staff-assistant:use'] },
  recordings: { none: [], view: ['cms:recordings:read'], edit: ['cms:recordings:read', 'cms:recordings:write'], publish: ['cms:recordings:read', 'cms:recordings:write', 'cms:recordings:publish'] },
  servicePrincipals: { none: [], view: ['iam:service-principals:read'], edit: ['iam:service-principals:read', 'iam:service-principals:write'], credentials: ['iam:service-principals:read', 'iam:service-principals:credentials'], manage: ['iam:service-principals:read', 'iam:service-principals:write', 'iam:service-principals:credentials'] },
  pageSettings: { none: [], view: ['cms:pages:read'], edit: ['cms:pages:read', 'cms:pages:write'], publish: ['cms:pages:read', 'cms:pages:write', 'cms:pages:publish'] },
  news: { none: [], view: ['cms:news:read'], edit: ['cms:news:read', 'cms:news:write'], publish: ['cms:news:read', 'cms:news:write', 'cms:news:publish'] },
  bulletins: { none: [], view: ['cms:bulletins:read'], edit: ['cms:bulletins:read', 'cms:bulletins:write'], publish: ['cms:bulletins:read', 'cms:bulletins:write', 'cms:bulletins:publish'] },
  meetings: { none: [], view: ['operations:meetings:read'], edit: ['operations:meetings:read', 'operations:meetings:write'] },
  resources: { none: [], view: ['operations:resources:read'], edit: ['operations:resources:read', 'operations:resources:write'] },
  reservations: { none: [], view: ['operations:reservations:read'], approve: ['operations:reservations:read', 'operations:reservations:approve'] },
  memberships: { none: [], view: ['memberships:read'], manage: ['memberships:read', 'memberships:manage'] },
  campaigns: { none: [], view: ['campaigns:read'], edit: ['campaigns:read', 'campaigns:write'], send: ['campaigns:read', 'campaigns:write', 'campaigns:send'] },
  users: { none: [], view: ['users:read'], manage: ['users:read', 'users:manage'] },
  rbac: { none: [], view: ['rbac:read'], manage: ['rbac:read', 'rbac:manage'] },
  oauth: { none: [], view: ['oauth:read'], manage: ['oauth:read', 'oauth:manage'] },
  assets: { none: [], view: ['assets:read'], manage: ['assets:read', 'assets:write'] },
  presenterCloud: { none: [], manage: ['presenter:cloud:manage'] },
  presenterLine: { none: [], manage: ['presenter:line:manage'] },
  auditLog: { none: [], view: ['audit:read'] },
} as const

export type CapabilityKey = keyof typeof capabilityLevels
export type CapabilityLevel = keyof (typeof capabilityLevels)[CapabilityKey]

export function selectedCapabilityLevel(capability: CapabilityKey, selected: ReadonlySet<string>) {
  const levels = Object.entries(capabilityLevels[capability]) as Array<[string, readonly string[]]>
  if (selected.has('*') && capability !== 'webui' && capability !== 'staffAssistant') return levels.at(-1)![0]
  return [...levels].reverse().find(([, codes]) => codes.every((code) => selected.has(code)))?.[0] ?? 'none'
}

export function capabilityCodes(capability: CapabilityKey, level: string): readonly string[] {
  const levels = capabilityLevels[capability] as Record<string, readonly string[]>
  return levels[level] ?? []
}

export function allCapabilityCodes(capability: CapabilityKey) {
  return new Set(Object.values(capabilityLevels[capability]).flat())
}

export function isCapabilitySelectionValid(capability: CapabilityKey, selected: ReadonlySet<string>) {
  if (selected.has('*') || capability === 'webui') return true
  const group = allCapabilityCodes(capability)
  const actual = [...selected].filter((code) => group.has(code))
  const levels = Object.values(capabilityLevels[capability]) as readonly (readonly string[])[]
  return levels.some((codes) => codes.length === actual.length && codes.every((code) => selected.has(code)))
}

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
  if (code.startsWith('users:') || code.startsWith('rbac:') || code.startsWith('oauth:') || code.startsWith('iam:service-principals:')) return 'iam'
  if (code.startsWith('assets:')) return 'assets'
  if (code.startsWith('presenter:')) return 'presenter'
  if (code.startsWith('audit:')) return 'audit'
  return 'system'
}

export function roleLabel(messages: AdminMessages, code: string) {
  const key = roleMessageKey(code)
  return key ? messages[key] : code.split('_').map((part) => part[0]?.toUpperCase() + part.slice(1)).join(' ')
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
