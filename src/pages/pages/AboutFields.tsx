import { Field } from '@hallelujahhomechurch/ui'
import type { PageContent } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'

type AboutContent = Extract<PageContent, { template: 'about.v1' }>

export function AboutFields({ value, onChange }: { value: AboutContent; onChange: (value: AboutContent) => void }) {
  const { messages } = useLocale()
  const updateData = (patch: Partial<AboutContent['data']>) => onChange({ ...value, data: { ...value.data, ...patch } })
  const updateVision = (patch: Partial<AboutContent['data']['vision']>) => updateData({ vision: { ...value.data.vision, ...patch } })
  const updateHistory = (patch: Partial<AboutContent['data']['history']>) => updateData({ history: { ...value.data.history, ...patch } })
  return <div className="translation-fields">
    <Field label={messages.heroTitle} value={value.data.heroTitle} onChange={(heroTitle) => updateData({ heroTitle })} />
    <Field label={messages.heroSubtitle} value={value.data.heroSubtitle} onChange={(heroSubtitle) => updateData({ heroSubtitle })} />
    <TextArea label={messages.visionIntro} value={value.data.vision.intro} onChange={(intro) => updateVision({ intro })} />
    <Field label={messages.visionImageDescription} value={value.data.vision.imageAlt} onChange={(imageAlt) => updateVision({ imageAlt })} />
    <Field label={messages.actionsImageDescription} value={value.data.vision.actionsImageAlt} onChange={(actionsImageAlt) => updateVision({ actionsImageAlt })} />
    {value.data.vision.sections.map((section, index) => <fieldset aria-label={numbered(messages.visionSection, index)} className="content-editor-section" key={index}>
      <legend>{numbered(messages.visionSection, index)}</legend>
      <Field label={messages.sectionEyebrow} value={section.eyebrow} onChange={(eyebrow) => updateVisionSection(value, index, { ...section, eyebrow }, onChange)} />
      <Field label={messages.sectionTitle} value={section.title} onChange={(title) => updateVisionSection(value, index, { ...section, title }, onChange)} />
      {'body' in section ? <TextArea label={messages.sectionBody} value={section.body} onChange={(body) => updateVisionSection(value, index, { ...section, body }, onChange)} /> : section.cards.map((card, cardIndex) => <div className="content-fields" key={cardIndex}><Field label={messages.cardTitle} value={card.title} onChange={(title) => updateCard(value, index, cardIndex, { ...card, title }, onChange)} /><TextArea label={messages.cardBody} value={card.body} onChange={(body) => updateCard(value, index, cardIndex, { ...card, body }, onChange)} /></div>)}
    </fieldset>)}
    <Field label={messages.historyTitle} value={value.data.history.title} onChange={(title) => updateHistory({ title })} />
    <TextArea label={messages.historyIntro} value={value.data.history.intro} onChange={(intro) => updateHistory({ intro })} />
    <Field label={messages.historyImageDescription} value={value.data.history.imageAlt} onChange={(imageAlt) => updateHistory({ imageAlt })} />
    {value.data.history.scripture.map((quote, index) => <fieldset aria-label={numbered(messages.scriptureQuote, index)} className="content-editor-section" key={index}>
      <legend>{numbered(messages.scriptureQuote, index)}</legend>
      <TextArea label={messages.scriptureLines} value={quote.lines.join('\n')} onChange={(lines) => updateScripture(value, index, { ...quote, lines: lines.split('\n') }, onChange)} />
      <Field label={messages.scriptureCitation} value={quote.cite} onChange={(cite) => updateScripture(value, index, { ...quote, cite }, onChange)} />
    </fieldset>)}
  </div>
}

function updateVisionSection(value: AboutContent, index: number, section: AboutContent['data']['vision']['sections'][number], onChange: (value: AboutContent) => void) {
  const sections = [...value.data.vision.sections] as unknown as AboutContent['data']['vision']['sections']
  sections[index] = section as never
  onChange({ ...value, data: { ...value.data, vision: { ...value.data.vision, sections } } })
}

function updateCard(value: AboutContent, sectionIndex: number, cardIndex: number, card: { title: string; body: string }, onChange: (value: AboutContent) => void) {
  const section = value.data.vision.sections[sectionIndex]
  if (!('cards' in section)) return
  const cards = section.cards.map((current, index) => index === cardIndex ? card : current)
  updateVisionSection(value, sectionIndex, { ...section, cards }, onChange)
}

function updateScripture(value: AboutContent, index: number, quote: { lines: string[]; cite: string }, onChange: (value: AboutContent) => void) {
  const scripture = value.data.history.scripture.map((current, currentIndex) => currentIndex === index ? quote : current)
  onChange({ ...value, data: { ...value.data, history: { ...value.data.history, scripture } } })
}

function TextArea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="content-field"><span>{label}</span><textarea aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} /></label>
}

function numbered(template: string, index: number) { return template.replace('{number}', String(index + 1)) }
