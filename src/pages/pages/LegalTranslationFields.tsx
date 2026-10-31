import { AlertDialog, Button, Field } from '@hallelujahhomechurch/ui'
import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PageContent } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'
import { TranslationPair } from './TranslationPair'

type LegalContent = Extract<PageContent, { template: 'legal.v1' }>
type LegalSection = LegalContent['data']['sections'][number]
type Update = (content: LegalContent) => void
type IDs = { section: string; paragraphs: string[] }

// Sections and paragraphs are shared by every locale, so each source/target field renders as one row and the two
// columns stay aligned no matter how many structure controls or how much text either side has. Rows cover the union
// of both structures: a stale translation keeps its extra content visible, and typing into a slot one side lacks
// creates it there instead of being dropped.
export function LegalTranslationFields({ sourceValue, value, sourceLabel, targetLabel, onSourceChange, onChange, onAddSection, onRemoveSection, onAddParagraph, onRemoveParagraph }: {
  sourceValue: LegalContent
  value: LegalContent
  sourceLabel: string
  targetLabel: string
  onSourceChange: Update
  onChange: Update
  onAddSection: () => void
  onRemoveSection: (index: number) => void
  onAddParagraph: (section: number) => void
  onRemoveParagraph: (section: number, paragraph: number) => void
}) {
  const { messages } = useLocale()
  const shape = rowShape(sourceValue, value)
  const shapeKey = shape.join(',')
  const [ids, setIDs] = useState<IDs[]>(() => shape.map(newRow))
  const [focusTarget, setFocusTarget] = useState<string | null>(null)
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => setIDs((current) => shapeKey.split(',').filter(Boolean).map(Number).map((paragraphs, index) => {
    const row = current[index]
    if (!row) return newRow(paragraphs)
    if (row.paragraphs.length === paragraphs) return row
    return { ...row, paragraphs: Array.from({ length: paragraphs }, (_, paragraph) => row.paragraphs[paragraph] ?? crypto.randomUUID()) }
  })), [shapeKey])
  useEffect(() => {
    if (!focusTarget) return
    const timeout = window.setTimeout(() => { container.current?.querySelector<HTMLElement>(`[data-focus-key="${focusTarget}"]`)?.focus(); setFocusTarget(null) })
    return () => window.clearTimeout(timeout)
  }, [focusTarget, ids])

  const pair = (render: (content: LegalContent, update: Update, isSource: boolean) => ReactNode) => <TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={render(sourceValue, onSourceChange, true)} target={render(value, onChange, false)} />
  const updateData = (content: LegalContent, update: Update, patch: Partial<LegalContent['data']>) => update({ ...content, data: { ...content.data, ...patch } })

  const addSection = () => {
    const row = newRow(1)
    onAddSection()
    setIDs((current) => [...current, row])
    setFocusTarget(sectionFocus(row.section))
  }
  const removeSection = (index: number) => {
    const remaining = ids.filter((_, current) => current !== index)
    onRemoveSection(index)
    setIDs(remaining)
    setFocusTarget(remaining[index] ? sectionFocus(remaining[index].section) : 'add-section')
  }
  const addParagraph = (index: number) => {
    const id = crypto.randomUUID()
    onAddParagraph(index)
    setIDs((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, paragraphs: [...row.paragraphs, id] } : row))
    setFocusTarget(paragraphFocus(id))
  }
  const removeParagraph = (sectionIndex: number, paragraphIndex: number) => {
    const row = ids[sectionIndex]
    if (!row) return
    const remaining = row.paragraphs.filter((_, current) => current !== paragraphIndex)
    const focusID = remaining[paragraphIndex] ?? remaining[paragraphIndex - 1]
    onRemoveParagraph(sectionIndex, paragraphIndex)
    setIDs((current) => current.map((currentRow, rowIndex) => rowIndex === sectionIndex ? { ...currentRow, paragraphs: remaining } : currentRow))
    setFocusTarget(focusID ? paragraphFocus(focusID) : addParagraphFocus(row.section))
  }
  const hasContent = (index: number) => [sourceValue, value].some((content) => { const section = content.data.sections[index]; return Boolean(section && (section.title.trim() || section.body.some((paragraph) => paragraph.trim()))) })
  const removeSectionButton = (index: number) => {
    const button = (onPress?: () => void) => <Button aria-label={messages.removeSection} className="mobile-icon-action legal-remove-action" type="button" variant="ghost" onPress={onPress}><Trash2 size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.remove}</span></Button>
    return hasContent(index)
      ? <AlertDialog trigger={button()} title={messages.removeNonemptySectionTitle} description={messages.removeNonemptySectionDescription} confirmLabel={messages.remove} cancelLabel={messages.cancel} confirmVariant="danger" onConfirm={() => removeSection(index)} />
      : button(() => removeSection(index))
  }

  return <div className="translation-fields" ref={container}>
    <section className="fixed-editor-card legal-page-card" id="legal-page-header"><header><div><h2>{messages.pageInformation}</h2></div></header>
      {pair((content, update) => <Field label={messages.contentPageTitle} value={content.data.heroTitle} onChange={(heroTitle) => updateData(content, update, { heroTitle })} />)}
      {pair((content, update) => <Field label={messages.heroSubtitle} value={content.data.heroSubtitle ?? ''} onChange={(heroSubtitle) => updateData(content, update, { heroSubtitle })} />)}
      {pair((content, update) => <div className="legal-date-fields"><Field label={messages.updatedDateLabel} value={content.data.updatedAtLabel} onChange={(updatedAtLabel) => updateData(content, update, { updatedAtLabel })} /><Field label={messages.updatedDate} value={content.data.updatedAt} onChange={(updatedAt) => updateData(content, update, { updatedAt })} /></div>)}
      {pair((content, update) => <TextArea label={messages.introduction} value={content.data.intro} onChange={(intro) => updateData(content, update, { intro })} />)}
    </section>
    {shape.map((paragraphs, index) => <fieldset aria-label={numbered(messages.legalSection, index)} className="fixed-editor-card legal-section-card" data-focus-key={sectionFocus(ids[index]?.section ?? String(index))} id={`legal-section-${index}`} key={ids[index]?.section ?? index} tabIndex={-1}>
      <legend className="sr-only">{numbered(messages.legalSection, index)}</legend>
      <header><span aria-hidden="true" className="legal-section-mark">§</span><div><span>{numbered(messages.legalSection, index)}</span></div>{removeSectionButton(index)}</header>
      {pair((content, update) => <input aria-label={messages.sectionTitle} className="legal-section-title" value={content.data.sections[index]?.title ?? ''} onChange={(event) => update(withSection(content, index, (section) => ({ ...section, title: event.target.value })))} />)}
      {Array.from({ length: paragraphs }, (_, paragraphIndex) => <div className="legal-paragraph-card" key={ids[index]?.paragraphs[paragraphIndex] ?? paragraphIndex}>
        <div className="legal-paragraph-header"><strong>{numbered(messages.paragraphNumber, paragraphIndex)}</strong><Button aria-label={numbered(messages.removeParagraphNumber, paragraphIndex)} className="mobile-icon-action legal-remove-action" type="button" variant="ghost" onPress={() => removeParagraph(index, paragraphIndex)}><Trash2 size={15} aria-hidden="true" /><span className="mobile-action-label">{messages.remove}</span></Button></div>
        {pair((content, update, isSource) => <textarea aria-label={numbered(messages.paragraphNumber, paragraphIndex)} data-focus-key={isSource ? paragraphFocus(ids[index]?.paragraphs[paragraphIndex] ?? String(paragraphIndex)) : undefined} value={content.data.sections[index]?.body[paragraphIndex] ?? ''} onChange={(event) => update(withParagraph(content, index, paragraphIndex, event.target.value))} />)}
      </div>)}
      <Button className="legal-add-paragraph" data-focus-key={addParagraphFocus(ids[index]?.section ?? String(index))} type="button" variant="ghost" onPress={() => addParagraph(index)}><Plus size={15} aria-hidden="true" />{messages.addParagraph}</Button>
    </fieldset>)}
    <Button className="legal-add-section" data-focus-key="add-section" type="button" variant="secondary" onPress={addSection}><Plus size={16} aria-hidden="true" />{messages.addSection}</Button>
  </div>
}

// Paragraph count of every section row across both locales.
function rowShape(source: LegalContent, target: LegalContent) {
  const [a, b] = [source.data.sections, target.data.sections]
  return Array.from({ length: Math.max(a.length, b.length) }, (_, index) => Math.max(a[index]?.body.length ?? 0, b[index]?.body.length ?? 0))
}
function withSection(content: LegalContent, index: number, transform: (section: LegalSection) => LegalSection): LegalContent {
  const sections = [...content.data.sections]
  while (sections.length <= index) sections.push({ title: '', body: [] })
  sections[index] = transform(sections[index])
  return { ...content, data: { ...content.data, sections } }
}
function withParagraph(content: LegalContent, sectionIndex: number, paragraphIndex: number, paragraph: string): LegalContent {
  return withSection(content, sectionIndex, (section) => {
    const body = [...section.body]
    while (body.length <= paragraphIndex) body.push('')
    body[paragraphIndex] = paragraph
    return { ...section, body }
  })
}
function newRow(paragraphs: number): IDs { return { section: crypto.randomUUID(), paragraphs: Array.from({ length: paragraphs }, () => crypto.randomUUID()) } }
function numbered(template: string, index: number) { return template.replace('{number}', String(index + 1)) }
function sectionFocus(id: string) { return `section-${id}` }
function paragraphFocus(id: string) { return `paragraph-${id}` }
function addParagraphFocus(id: string) { return `add-paragraph-${id}` }

function TextArea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="content-field"><span>{label}</span><textarea aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} /></label>
}
