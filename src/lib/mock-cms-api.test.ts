import { beforeEach, describe, expect, it } from 'vitest'

import type { PageWriteInput } from './cms-api'
import { MockCmsApi, resetMockCmsApi } from './mock-cms-api'

describe('MockCmsApi fixed pages', () => {
  beforeEach(resetMockCmsApi)

  it('returns backend-shaped translation titles after updating a page', async () => {
    const api = new MockCmsApi()
    const item = await api.getContent('pages', 'page-home')
    const translations = item.translations.map(({ locale, bodyJson }) => ({
      locale, bodyJson: homeBody(bodyJson, `Changed ${locale}`),
    })) satisfies Extract<PageWriteInput, { pageTemplate: 'home.v2' }>['translations']

    const updated = await api.updatePage(item.id, item.version, {
      pageKey: 'home', pageTemplate: 'home.v2', routePath: '/', indexable: true, bannerAssetId: item.bannerAssetId,
      links: item.links!, locations: item.locations!, translations,
    })

    expect(updated.translations).toHaveLength(5)
    for (const translation of updated.translations) {
      expect(translation.title).toBe(translation.bodyJson?.data.heroTitle)
    }
  })

  it('returns the published Home Banner projection used by the editor preview', async () => {
    const page = await new MockCmsApi().getPublicPage('home', 'zh-Hant')

    expect(page.content).toMatchObject({
      template: 'home.v2',
      data: { bannerImageUrl: 'https://www.alive.org.tw/assets/e8d2f76b736f6bdb742871beb538cbe0', locations: [{ key: 'taipei', name: '台北哈利路亞家教會', address: '台北市' }] },
    })
  })
})

function homeBody(bodyJson: Awaited<ReturnType<MockCmsApi['getContent']>>['translations'][number]['bodyJson'], heroTitle: string) {
  if (bodyJson?.template !== 'home.v2') throw new Error('Expected Home content')
  return { ...bodyJson, data: { ...bodyJson.data, heroTitle } }
}
