import { beforeEach, describe, expect, it } from 'vitest'

import type { ContentWriteInput, PageWriteInput } from './cms-api'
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

  it('keeps published group children pending until Page publication and lets PUT cancel removal', async () => {
    const api = new MockCmsApi()
    const page = await api.getContent('pages', 'page-about')
    const history = await api.getContent('history', 'history-1')

    await api.deleteContent('history', history.id, history.version)
    const pending = await api.getContent('history', history.id)
    expect(pending.status).toBe('pending_removal')
    expect((await api.getContent('pages', page.id)).version).toBe(page.version + 1)

    const draft = await api.updateContent('history', pending.id, pending.version, contentInput(pending))
    expect(draft.status).toBe('draft')
    await api.deleteContent('history', draft.id, draft.version)

    const currentPage = await api.getContent('pages', page.id)
    await api.publishContent('pages', currentPage.id, currentPage.version)
    expect(await api.getContent('history', history.id)).toMatchObject({ status: 'unpublished', isPublished: false })
  })
})

function contentInput(item: Awaited<ReturnType<MockCmsApi['getContent']>>): ContentWriteInput {
  return {
    eventDate: item.eventDate,
    detailLayout: item.detailLayout,
    translations: item.translations.map(({ locale, title, summary, body, dateLabel, imageAlt }) => ({ locale, title, summary, body, dateLabel, imageAlt })),
  }
}

function homeBody(bodyJson: Awaited<ReturnType<MockCmsApi['getContent']>>['translations'][number]['bodyJson'], heroTitle: string) {
  if (bodyJson?.template !== 'home.v2') throw new Error('Expected Home content')
  return { ...bodyJson, data: { ...bodyJson.data, heroTitle } }
}
