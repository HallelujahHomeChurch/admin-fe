import { describe, expect, it } from 'vitest'

import { applyLegalTranslation, legalTranslationFields } from './page-translation'

const legal = (sections: Array<{ title: string; body: string[] }>) => ({
  schemaVersion: 1 as const,
  template: 'legal.v1' as const,
  data: { heroTitle: 'Privacy', heroSubtitle: '', updatedAtLabel: 'Updated', updatedAt: '2026-10-31', intro: 'Introduction', sections },
})

const translated = {
  heroTitle: '隱私權', updatedAtLabel: '更新日期', updatedAt: '2026年10月31日', intro: '說明',
  'sections.0.title': '保存', 'sections.0.body.0': '保存30日。',
}

describe('legal translation', () => {
  it('includes the entire saved source and excludes empty optional fields', () => {
    expect(legalTranslationFields(legal([{ title: 'Retention', body: ['Retain for 30 days.'] }]))).toEqual({
      heroTitle: 'Privacy', updatedAtLabel: 'Updated', updatedAt: '2026-10-31', intro: 'Introduction',
      'sections.0.title': 'Retention', 'sections.0.body.0': 'Retain for 30 days.',
    })
  })

  it('builds a complete result from the source structure without mutating it', () => {
    const source = legal([{ title: 'Retention', body: ['Retain for 30 days.'] }])
    expect(applyLegalTranslation(source, translated).data).toEqual({
      heroTitle: '隱私權', heroSubtitle: '', updatedAtLabel: '更新日期', updatedAt: '2026年10月31日', intro: '說明',
      sections: [{ title: '保存', body: ['保存30日。'] }],
    })
    expect(source.data.sections[0].body).toEqual(['Retain for 30 days.'])
  })

  it('rejects partial, empty and unexpected fields instead of mixing languages', () => {
    const source = legal([{ title: 'Retention', body: ['Retain for 30 days.'] }])
    expect(() => applyLegalTranslation(source, { ...translated, intro: '' })).toThrow()
    expect(() => applyLegalTranslation(source, { 'sections.0.body.0': '保存30日。' })).toThrow()
    expect(() => applyLegalTranslation(source, { ...translated, 'sections.1.title': 'Old section' })).toThrow()
  })
})
