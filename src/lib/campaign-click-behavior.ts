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

export function convertCampaignZhHans(translations: Record<string, CampaignTranslation>, replace = false) {
  const source = translations['zh-Hant']
  if (!source) return translations
  const target = translations['zh-Hans'] ?? { subject: '', body: '' }
  return { ...translations, 'zh-Hans': { ...target, subject: replace || !target.subject.trim() ? tw2s(source.subject) : target.subject, body: replace || !target.body.trim() ? tw2s(source.body) : target.body } }
}

export function fillBlankCampaignZhHans(translations: Record<string, CampaignTranslation>) {
  return convertCampaignZhHans(translations)
}
