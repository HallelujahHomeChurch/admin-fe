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
    })) satisfies Extract<PageWriteInput, { pageTemplate: 'home.v1' }>['translations']

    const updated = await api.updatePage(item.id, item.version, {
      pageKey: 'home', pageTemplate: 'home.v1', routePath: '/', indexable: true, translations,
    })

    expect(updated.translations).toHaveLength(5)
    for (const translation of updated.translations) {
      expect(translation.title).toBe(translation.bodyJson?.data.heroTitle)
    }
  })
})

function homeBody(bodyJson: Awaited<ReturnType<MockCmsApi['getContent']>>['translations'][number]['bodyJson'], heroTitle: string) {
  if (bodyJson?.template !== 'home.v1') throw new Error('Expected Home content')
  return { ...bodyJson, data: { ...bodyJson.data, heroTitle } }
}
