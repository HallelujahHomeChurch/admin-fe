import { AlertDialog, Button, Field } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import type { PageContent } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'

type LegalContent = Extract<PageContent, { template: 'legal.v1' }>
type IDs = { section: string; paragraphs: string[] }

export function LegalFields({ value, onChange }: { value: LegalContent; onChange: (value: LegalContent) => void }) {
  const { messages } = useLocale()
  const [ids, setIDs] = useState<IDs[]>(() => value.data.sections.map((section) => ({ section: crypto.randomUUID(), paragraphs: section.body.map(() => crypto.randomUUID()) })))
  const [focusTarget, setFocusTarget] = useState<string | null>(null)
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!focusTarget) return
    const timeout = window.setTimeout(() => { container.current?.querySelector<HTMLElement>(`[data-focus-key="${focusTarget}"]`)?.focus(); setFocusTarget(null) })
    return () => window.clearTimeout(timeout)
  }, [focusTarget, ids])
  const updateData = (patch: Partial<LegalContent['data']>) => onChange({ ...value, data: { ...value.data, ...patch } })
  const updateSection = (index: number, section: LegalContent['data']['sections'][number]) => updateData({ sections: value.data.sections.map((current, currentIndex) => currentIndex === index ? section : current) })
  const removeSection = (index: number) => {
    const remainingIDs = ids.filter((_, currentIndex) => currentIndex !== index)
    setFocusTarget(remainingIDs[index] ? sectionFocus(remainingIDs[index].section) : 'add-section')
    updateData({ sections: value.data.sections.filter((_, currentIndex) => currentIndex !== index) })
    setIDs(remainingIDs)
  }
  const removeButton = (section: LegalContent['data']['sections'][number], index: number) => {
    return section.title.trim() || section.body.some((paragraph) => paragraph.trim())
      ? <AlertDialog trigger={<Button className="compact-danger" type="button" variant="danger">{messages.removeSection}</Button>} title={messages.removeNonemptySectionTitle} description={messages.removeNonemptySectionDescription} confirmLabel={messages.remove} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => removeSection(index)} />
      : <Button className="compact-danger" type="button" variant="danger" onPress={() => removeSection(index)}>{messages.removeSection}</Button>
  }
  const removeParagraph = (sectionIndex: number, paragraphIndex: number) => {
    const row = ids[sectionIndex]
    if (!row) return
    const remainingIDs = row.paragraphs.filter((_, currentIndex) => currentIndex !== paragraphIndex)
    const focusID = remainingIDs[paragraphIndex] ?? remainingIDs[paragraphIndex - 1]
    setFocusTarget(focusID ? paragraphFocus(focusID) : addParagraphFocus(row.section))
    const section = value.data.sections[sectionIndex]
    updateSection(sectionIndex, { ...section, body: section.body.filter((_, currentIndex) => currentIndex !== paragraphIndex) })
    setIDs((current) => current.map((currentRow, currentIndex) => currentIndex === sectionIndex ? { ...currentRow, paragraphs: remainingIDs } : currentRow))
  }
  return <div className="translation-fields" ref={container}>
    <section className="fixed-editor-card legal-page-card" id="legal-page-header"><header><Field label={messages.contentPageTitle} value={value.data.heroTitle} onChange={(heroTitle) => updateData({ heroTitle })} /></header>
    <Field label={messages.heroSubtitle} value={value.data.heroSubtitle ?? ''} onChange={(heroSubtitle) => updateData({ heroSubtitle })} />
    <Field label={messages.updatedDateLabel} value={value.data.updatedAtLabel} onChange={(updatedAtLabel) => updateData({ updatedAtLabel })} />
    <Field label={messages.updatedDate} value={value.data.updatedAt} onChange={(updatedAt) => updateData({ updatedAt })} />
    <TextArea label={messages.introduction} value={value.data.intro} onChange={(intro) => updateData({ intro })} /></section>
    {value.data.sections.map((section, index) => <fieldset aria-label={numbered(messages.legalSection, index)} className="fixed-editor-card content-editor-section" data-focus-key={sectionFocus(ids[index]?.section ?? String(index))} id={`legal-section-${index}`} key={ids[index]?.section ?? index} tabIndex={-1}>
      <legend>{numbered(messages.legalSection, index)}</legend>
      <Field label={messages.sectionTitle} value={section.title} onChange={(title) => updateSection(index, { ...section, title })} />
      {section.body.map((paragraph, paragraphIndex) => <div className="content-fields" key={ids[index]?.paragraphs[paragraphIndex] ?? paragraphIndex}>
        <TextArea focusKey={paragraphFocus(ids[index]?.paragraphs[paragraphIndex] ?? String(paragraphIndex))} label={numbered(messages.paragraphNumber, paragraphIndex)} value={paragraph} onChange={(body) => updateSection(index, { ...section, body: section.body.map((current, currentIndex) => currentIndex === paragraphIndex ? body : current) })} />
        <Button aria-label={numbered(messages.removeParagraphNumber, paragraphIndex)} className="compact-danger" type="button" variant="danger" onPress={() => removeParagraph(index, paragraphIndex)}>{messages.removeParagraph}</Button>
      </div>)}
      <div className="page-actions"><Button data-focus-key={addParagraphFocus(ids[index]?.section ?? String(index))} type="button" variant="secondary" onPress={() => { const id = crypto.randomUUID(); updateSection(index, { ...section, body: [...section.body, ''] }); setIDs((current) => current.map((row, currentIndex) => currentIndex === index ? { ...row, paragraphs: [...row.paragraphs, id] } : row)); setFocusTarget(paragraphFocus(id)) }}>{messages.addParagraph}</Button>{removeButton(section, index)}</div>
    </fieldset>)}
    <Button data-focus-key="add-section" type="button" variant="secondary" onPress={() => { const id = crypto.randomUUID(); updateData({ sections: [...value.data.sections, { title: '', body: [''] }] }); setIDs((current) => [...current, { section: id, paragraphs: [crypto.randomUUID()] }]); setFocusTarget(sectionFocus(id)) }}>{messages.addSection}</Button>
  </div>
}

function numbered(template: string, index: number) { return template.replace('{number}', String(index + 1)) }
function sectionFocus(id: string) { return `section-${id}` }
function paragraphFocus(id: string) { return `paragraph-${id}` }
function addParagraphFocus(id: string) { return `add-paragraph-${id}` }

function TextArea({ label, value, focusKey, onChange }: { label: string; value: string; focusKey?: string; onChange: (value: string) => void }) {
  return <label className="content-field"><span>{label}</span><textarea aria-label={label} data-focus-key={focusKey} value={value} onChange={(event) => onChange(event.target.value)} /></label>
}
