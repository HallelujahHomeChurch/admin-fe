import type { CampaignChannel } from './campaign-contract'
import type { CampaignClickBehavior, CampaignTranslation } from './cms-api'

export function effectiveClickBehavior(value: CampaignTranslation): CampaignClickBehavior {
  return value.clickBehavior ?? (value.actionUrl?.trim() ? 'url' : 'home')
}

export function cleanCampaignTranslations(
  channel: CampaignChannel,
  translations: Record<string, CampaignTranslation>,
) {
  return Object.fromEntries(
    Object.entries(translations)
      .filter(([, value]) => value.subject.trim() && value.body.trim())
      .map(([locale, value]) => {
        const base = { subject: value.subject.trim(), body: value.body.trim() }
        if (channel !== 'web_push') return [locale, base]

        const clickBehavior = effectiveClickBehavior(value)
        return [locale, {
          ...base,
          clickBehavior,
          ...(clickBehavior === 'url' && value.actionUrl?.trim() ? { actionUrl: value.actionUrl.trim() } : {}),
        }]
      }),
  )
}
