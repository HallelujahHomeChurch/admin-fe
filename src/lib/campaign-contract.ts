export type CampaignChannel = 'email' | 'web_push'
export type CampaignAudienceType = 'newsletter' | 'all' | 'role' | 'users'

export type CampaignTarget = {
  channel: CampaignChannel
  audienceType: CampaignAudienceType
  roleId: string
  userIds: string[]
}

export type CampaignTargetError = 'role' | 'users' | 'usersLimit'

export function normalizeAudienceType(channel: CampaignChannel, audienceType: CampaignAudienceType): CampaignAudienceType {
  if (channel === 'email' && audienceType === 'all') return 'newsletter'
  if (channel === 'web_push' && audienceType === 'newsletter') return 'all'
  return audienceType
}

export function validateCampaignTarget(target: CampaignTarget): CampaignTargetError | null {
  if (target.audienceType === 'role' && !target.roleId) return 'role'
  if (target.audienceType === 'users' && target.userIds.length === 0) return 'users'
  if (target.audienceType === 'users' && target.userIds.length > 500) return 'usersLimit'
  return null
}
