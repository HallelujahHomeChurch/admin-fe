import { describe, expect, it } from 'vitest'

import { legalTranslationFields } from './page-translation'

const legal = (sections: Array<{ title: string; body: string[] }>) => ({
  schemaVersion: 1 as const,
  template: 'legal.v1' as const,
  data: { heroTitle: 'Privacy', heroSubtitle: 'How we protect you', updatedAtLabel: 'Updated', updatedAt: '2026-09-12', intro: 'Introduction', sections },
})

describe('legalTranslationFields', () => {
  it('returns only changed fields and paragraphs', () => {
    const baseline = legal([{ title: 'Collection', body: ['First', 'Second'] }])
    const current = legal([{ title: 'Collection', body: ['Changed first', 'Second'] }])
    current.data.heroTitle = 'Privacy policy'

    expect(legalTranslationFields(baseline, current)).toEqual({
      heroTitle: 'Privacy policy',
      'sections.0.body.0': 'Changed first',
    })
  })

  it('includes the changed fields of a new section without touching existing sections', () => {
    const baseline = legal([{ title: 'Collection', body: ['First'] }])
    const current = legal([{ title: 'Collection', body: ['First'] }, { title: 'Retention', body: ['We retain data.'] }])

    expect(legalTranslationFields(baseline, current)).toEqual({
      'sections.1.title': 'Retention',
      'sections.1.body.0': 'We retain data.',
    })
  })
})
