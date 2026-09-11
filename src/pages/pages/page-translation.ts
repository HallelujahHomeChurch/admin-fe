import type { PageContent } from '../../lib/cms-api'

type LegalContent = Extract<PageContent, { template: 'legal.v1' }>

export function legalTranslationFields(baseline: LegalContent, current: LegalContent) {
  const fields: Record<string, string> = {}
  for (const key of ['heroTitle', 'heroSubtitle', 'updatedAtLabel', 'updatedAt', 'intro'] as const) {
    const value = current.data[key]
    if (baseline.data[key] !== value && value?.trim()) fields[key] = value
  }
  current.data.sections.forEach((section, sectionIndex) => {
    const previous = baseline.data.sections[sectionIndex]
    if (previous?.title !== section.title && section.title.trim()) fields[`sections.${sectionIndex}.title`] = section.title
    section.body.forEach((paragraph, paragraphIndex) => {
      const previousParagraph = previous?.body[paragraphIndex]
      if (previousParagraph !== paragraph && paragraph.trim()) fields[`sections.${sectionIndex}.body.${paragraphIndex}`] = paragraph
    })
  })
  return fields
}

export function applyLegalTranslation(value: LegalContent, fields: Record<string, string>) {
  const data = structuredClone(value.data)
  for (const [path, translation] of Object.entries(fields)) {
    if (path in data && path !== 'sections') { (data as Record<string, unknown>)[path] = translation; continue }
    const [, section, kind, paragraph] = path.split('.')
    const current = data.sections[Number(section)]
    if (!current) continue
    if (kind === 'title') current.title = translation
    else if (kind === 'body' && current.body[Number(paragraph)] !== undefined) current.body[Number(paragraph)] = translation
  }
  return { ...value, data }
}
