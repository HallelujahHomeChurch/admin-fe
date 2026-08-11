import type { CampaignChannel } from './campaign-contract'
import type { CampaignClickBehavior, CampaignTranslation } from './cms-api'
import { tw2s } from './zh-hans'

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

export function fillBlankCampaignZhHans(translations: Record<string, CampaignTranslation>) {
  const source = translations['zh-Hant']
  if (!source) return translations
  const target = translations['zh-Hans'] ?? { subject: '', body: '' }
  return { ...translations, 'zh-Hans': { ...target, subject: target.subject.trim() ? target.subject : tw2s(source.subject), body: target.body.trim() ? target.body : tw2s(source.body) } }
}
