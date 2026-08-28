import { AlertDialog, Button, Field } from '@hallelujahhomechurch/ui'
import { useState } from 'react'
import type { PageContent } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'

type LegalContent = Extract<PageContent, { template: 'legal.v1' }>
type IDs = { section: string; paragraphs: string[] }

export function LegalFields({ value, onChange }: { value: LegalContent; onChange: (value: LegalContent) => void }) {
  const { messages } = useLocale()
  const [ids, setIDs] = useState<IDs[]>(() => value.data.sections.map((section) => ({ section: crypto.randomUUID(), paragraphs: section.body.map(() => crypto.randomUUID()) })))
  const updateData = (patch: Partial<LegalContent['data']>) => onChange({ ...value, data: { ...value.data, ...patch } })
  const updateSection = (index: number, section: LegalContent['data']['sections'][number]) => updateData({ sections: value.data.sections.map((current, currentIndex) => currentIndex === index ? section : current) })
  const removeSection = (index: number) => {
    updateData({ sections: value.data.sections.filter((_, currentIndex) => currentIndex !== index) })
    setIDs((current) => current.filter((_, currentIndex) => currentIndex !== index))
  }
  const removeButton = (section: LegalContent['data']['sections'][number], index: number) => {
    return section.title.trim() || section.body.some((paragraph) => paragraph.trim())
      ? <AlertDialog trigger={<Button type="button" variant="danger">{messages.removeSection}</Button>} title={messages.removeNonemptySectionTitle} description={messages.removeNonemptySectionDescription} confirmLabel={messages.remove} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => removeSection(index)} />
      : <Button type="button" variant="danger" onPress={() => removeSection(index)}>{messages.removeSection}</Button>
  }
  return <div className="translation-fields">
    <Field label={messages.heroTitle} value={value.data.heroTitle} onChange={(heroTitle) => updateData({ heroTitle })} />
    <Field label={messages.heroSubtitle} value={value.data.heroSubtitle ?? ''} onChange={(heroSubtitle) => updateData({ heroSubtitle })} />
    <Field label={messages.updatedDateLabel} value={value.data.updatedAtLabel} onChange={(updatedAtLabel) => updateData({ updatedAtLabel })} />
    <Field label={messages.updatedDate} value={value.data.updatedAt} onChange={(updatedAt) => updateData({ updatedAt })} />
    <TextArea label={messages.introduction} value={value.data.intro} onChange={(intro) => updateData({ intro })} />
    {value.data.sections.map((section, index) => <fieldset aria-label={numbered(messages.legalSection, index)} className="content-editor-section" key={ids[index]?.section ?? index}>
      <legend>{numbered(messages.legalSection, index)}</legend>
      <Field label={messages.sectionTitle} value={section.title} onChange={(title) => updateSection(index, { ...section, title })} />
      {section.body.map((paragraph, paragraphIndex) => <div className="content-fields" key={ids[index]?.paragraphs[paragraphIndex] ?? paragraphIndex}>
        <TextArea label={messages.paragraph} value={paragraph} onChange={(body) => updateSection(index, { ...section, body: section.body.map((current, currentIndex) => currentIndex === paragraphIndex ? body : current) })} />
        <Button type="button" variant="danger" onPress={() => { updateSection(index, { ...section, body: section.body.filter((_, currentIndex) => currentIndex !== paragraphIndex) }); setIDs((current) => current.map((row, currentIndex) => currentIndex === index ? { ...row, paragraphs: row.paragraphs.filter((_, idIndex) => idIndex !== paragraphIndex) } : row)) }}>{messages.removeParagraph}</Button>
      </div>)}
      <div className="page-actions"><Button type="button" variant="secondary" onPress={() => { updateSection(index, { ...section, body: [...section.body, ''] }); setIDs((current) => current.map((row, currentIndex) => currentIndex === index ? { ...row, paragraphs: [...row.paragraphs, crypto.randomUUID()] } : row)) }}>{messages.addParagraph}</Button>{removeButton(section, index)}</div>
    </fieldset>)}
    <Button type="button" variant="secondary" onPress={() => { updateData({ sections: [...value.data.sections, { title: '', body: [''] }] }); setIDs((current) => [...current, { section: crypto.randomUUID(), paragraphs: [crypto.randomUUID()] }]) }}>{messages.addSection}</Button>
  </div>
}

function numbered(template: string, index: number) { return template.replace('{number}', String(index + 1)) }

function TextArea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="content-field"><span>{label}</span><textarea aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} /></label>
}
