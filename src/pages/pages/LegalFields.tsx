import { AlertDialog, Button, Field } from '@hallelujahhomechurch/ui'
import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { PageContent } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'

type LegalContent = Extract<PageContent, { template: 'legal.v1' }>
type IDs = { section: string; paragraphs: string[] }

export function LegalFields({ idPrefix = '', value, onChange, onAddSection, onRemoveSection, onAddParagraph, onRemoveParagraph, showStructureActions = true }: { idPrefix?: string; value: LegalContent; onChange: (value: LegalContent) => void; onAddSection?: () => void; onRemoveSection?: (index: number) => void; onAddParagraph?: (section: number) => void; onRemoveParagraph?: (section: number, paragraph: number) => void; showStructureActions?: boolean }) {
  const { messages } = useLocale()
  const [ids, setIDs] = useState<IDs[]>(() => value.data.sections.map((section) => ({ section: crypto.randomUUID(), paragraphs: section.body.map(() => crypto.randomUUID()) })))
  const [focusTarget, setFocusTarget] = useState<string | null>(null)
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => setIDs((current) => value.data.sections.map((section, index) => current[index] ?? { section: crypto.randomUUID(), paragraphs: section.body.map(() => crypto.randomUUID()) })), [value.data.sections])
  useEffect(() => {
    if (!focusTarget) return
    const timeout = window.setTimeout(() => { container.current?.querySelector<HTMLElement>(`[data-focus-key="${focusTarget}"]`)?.focus(); setFocusTarget(null) })
    return () => window.clearTimeout(timeout)
  }, [focusTarget, ids])
  const updateData = (patch: Partial<LegalContent['data']>) => onChange({ ...value, data: { ...value.data, ...patch } })
  const updateSection = (index: number, section: LegalContent['data']['sections'][number]) => updateData({ sections: value.data.sections.map((current, currentIndex) => currentIndex === index ? section : current) })
  const removeSection = (index: number) => {
    if (onRemoveSection) { onRemoveSection(index); return }
    const remainingIDs = ids.filter((_, currentIndex) => currentIndex !== index)
    setFocusTarget(remainingIDs[index] ? sectionFocus(remainingIDs[index].section) : 'add-section')
    updateData({ sections: value.data.sections.filter((_, currentIndex) => currentIndex !== index) })
    setIDs(remainingIDs)
  }
  const removeButton = (section: LegalContent['data']['sections'][number], index: number) => {
    if (!showStructureActions) return null
    const trigger = <Button aria-label={messages.removeSection} className="mobile-icon-action legal-remove-action" type="button" variant="ghost"><Trash2 size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.remove}</span></Button>
    return section.title.trim() || section.body.some((paragraph) => paragraph.trim())
      ? <AlertDialog trigger={trigger} title={messages.removeNonemptySectionTitle} description={messages.removeNonemptySectionDescription} confirmLabel={messages.remove} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => removeSection(index)} />
      : <Button aria-label={messages.removeSection} className="mobile-icon-action legal-remove-action" type="button" variant="ghost" onPress={() => removeSection(index)}><Trash2 size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.remove}</span></Button>
  }
  const removeParagraph = (sectionIndex: number, paragraphIndex: number) => {
    if (onRemoveParagraph) { onRemoveParagraph(sectionIndex, paragraphIndex); return }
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
    <section className="fixed-editor-card legal-page-card" id={`${idPrefix}legal-page-header`}><header><div><h2>{messages.pageInformation}</h2></div></header>
      <Field label={messages.contentPageTitle} value={value.data.heroTitle} onChange={(heroTitle) => updateData({ heroTitle })} />
      <Field label={messages.heroSubtitle} value={value.data.heroSubtitle ?? ''} onChange={(heroSubtitle) => updateData({ heroSubtitle })} />
      <div className="legal-date-fields"><Field label={messages.updatedDateLabel} value={value.data.updatedAtLabel} onChange={(updatedAtLabel) => updateData({ updatedAtLabel })} /><Field label={messages.updatedDate} value={value.data.updatedAt} onChange={(updatedAt) => updateData({ updatedAt })} /></div>
      <TextArea label={messages.introduction} value={value.data.intro} onChange={(intro) => updateData({ intro })} />
    </section>
    {value.data.sections.map((section, index) => <fieldset aria-label={numbered(messages.legalSection, index)} className="fixed-editor-card legal-section-card" data-focus-key={sectionFocus(ids[index]?.section ?? String(index))} id={`${idPrefix}legal-section-${index}`} key={ids[index]?.section ?? index} tabIndex={-1}>
      <legend className="sr-only">{numbered(messages.legalSection, index)}</legend>
      <header><span aria-hidden="true" className="legal-section-mark">§</span><div><span>{numbered(messages.legalSection, index)}</span><input aria-label={messages.sectionTitle} className="legal-section-title" value={section.title} onChange={(event) => updateSection(index, { ...section, title: event.target.value })} /></div>{removeButton(section, index)}</header>
      {section.body.map((paragraph, paragraphIndex) => <div className="legal-paragraph-card" key={ids[index]?.paragraphs[paragraphIndex] ?? paragraphIndex}>
        <div className="legal-paragraph-header"><strong>{numbered(messages.paragraphNumber, paragraphIndex)}</strong>{showStructureActions ? <Button aria-label={numbered(messages.removeParagraphNumber, paragraphIndex)} className="mobile-icon-action legal-remove-action" type="button" variant="ghost" onPress={() => removeParagraph(index, paragraphIndex)}><Trash2 size={15} aria-hidden="true" /><span className="mobile-action-label">{messages.remove}</span></Button> : null}</div>
        <textarea aria-label={numbered(messages.paragraphNumber, paragraphIndex)} data-focus-key={paragraphFocus(ids[index]?.paragraphs[paragraphIndex] ?? String(paragraphIndex))} value={paragraph} onChange={(event) => updateSection(index, { ...section, body: section.body.map((current, currentIndex) => currentIndex === paragraphIndex ? event.target.value : current) })} />
      </div>)}
      {showStructureActions ? <Button className="legal-add-paragraph" data-focus-key={addParagraphFocus(ids[index]?.section ?? String(index))} type="button" variant="ghost" onPress={() => { if (onAddParagraph) { onAddParagraph(index); return }; const id = crypto.randomUUID(); updateSection(index, { ...section, body: [...section.body, ''] }); setIDs((current) => current.map((row, currentIndex) => currentIndex === index ? { ...row, paragraphs: [...row.paragraphs, id] } : row)); setFocusTarget(paragraphFocus(id)) }}><Plus size={15} aria-hidden="true" />{messages.addParagraph}</Button> : null}
    </fieldset>)}
    {showStructureActions ? <Button className="legal-add-section" data-focus-key="add-section" type="button" variant="secondary" onPress={() => { if (onAddSection) { onAddSection(); return }; const id = crypto.randomUUID(); updateData({ sections: [...value.data.sections, { title: '', body: [''] }] }); setIDs((current) => [...current, { section: id, paragraphs: [crypto.randomUUID()] }]); setFocusTarget(sectionFocus(id)) }}><Plus size={16} aria-hidden="true" />{messages.addSection}</Button> : null}
  </div>
}

function numbered(template: string, index: number) { return template.replace('{number}', String(index + 1)) }
function sectionFocus(id: string) { return `section-${id}` }
function paragraphFocus(id: string) { return `paragraph-${id}` }
function addParagraphFocus(id: string) { return `add-paragraph-${id}` }

function TextArea({ label, value, focusKey, onChange }: { label: string; value: string; focusKey?: string; onChange: (value: string) => void }) {
  return <label className="content-field"><span>{label}</span><textarea aria-label={label} data-focus-key={focusKey} value={value} onChange={(event) => onChange(event.target.value)} /></label>
}
