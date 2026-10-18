import { describe, expect, it } from 'vitest'

import { cleanCampaignTranslations, effectiveClickBehavior } from './campaign-click-behavior'

describe('campaign click behavior', () => {
  it('maps legacy web push translations without changing their intent', () => {
    expect(effectiveClickBehavior({ subject: 'A', body: 'B', actionUrl: '/news' })).toBe('url')
    expect(effectiveClickBehavior({ subject: 'A', body: 'B' })).toBe('home')
  })

  it('omits action URLs unless the notification opens a URL', () => {
    expect(cleanCampaignTranslations('web_push', {
      en: { subject: 'Notice', body: 'Body', clickBehavior: 'dismiss', actionUrl: '/unused' },
    })).toEqual({ en: { subject: 'Notice', body: 'Body', clickBehavior: 'dismiss' } })

    expect(cleanCampaignTranslations('web_push', {
      en: { subject: 'Notice', body: 'Body', clickBehavior: 'url', actionUrl: '/news' },
    })).toEqual({ en: { subject: 'Notice', body: 'Body', clickBehavior: 'url', actionUrl: '/news' } })
  })

  it('does not add click behavior to email translations', () => {
    expect(cleanCampaignTranslations('email', {
      en: { subject: 'News', body: 'Body', clickBehavior: 'dismiss', actionUrl: '/unused' },
    })).toEqual({ en: { subject: 'News', body: 'Body' } })
  })
})
