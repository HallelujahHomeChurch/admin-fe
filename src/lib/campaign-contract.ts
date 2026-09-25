export type CampaignChannel = 'email' | 'web_push'
export type NotificationChannelSelection = CampaignChannel | 'both'
export type NotificationTemplate = 'custom' | 'weekly_bulletin_general' | 'weekly_bulletin_children'
export type CampaignAudienceType = 'newsletter' | 'all' | 'role' | 'users'

export type CampaignTarget = {
  channel: CampaignChannel
  audienceType: CampaignAudienceType
  roleId: string
  userIds: string[]
}

export type NotificationTarget = Omit<CampaignTarget, 'channel'> & {channel: NotificationChannelSelection}

export type CampaignTargetError = 'role' | 'users' | 'usersLimit'

export function normalizeAudienceType(channel: NotificationChannelSelection, audienceType: CampaignAudienceType): CampaignAudienceType {
  if (channel === 'email' && audienceType === 'all') return 'newsletter'
  if (channel === 'web_push' && audienceType === 'newsletter') return 'all'
  if (channel === 'both' && audienceType === 'all') return 'newsletter'
  return audienceType
}

export function validateCampaignTarget(target: Pick<CampaignTarget, 'audienceType' | 'roleId' | 'userIds'>): CampaignTargetError | null {
  if (target.audienceType === 'role' && !target.roleId) return 'role'
  if (target.audienceType === 'users' && target.userIds.length === 0) return 'users'
  if (target.audienceType === 'users' && target.userIds.length > 500) return 'usersLimit'
  return null
}

export function notificationCommands(target: NotificationTarget, translations: Record<string, {subject: string; body: string; clickBehavior?: 'home' | 'url' | 'dismiss'; actionUrl?: string}>) {
  const channels: CampaignChannel[] = target.channel === 'both' ? ['email', 'web_push'] : [target.channel]
  return channels.map((channel) => ({
    channel,
    audienceType: target.audienceType === 'newsletter' ? (channel === 'email' ? 'newsletter' as const : 'all' as const) : target.audienceType,
    ...(target.audienceType === 'role' ? {roleId: target.roleId} : {}),
    ...(target.audienceType === 'users' ? {userIds: target.userIds} : {}),
    translations,
  }))
}
