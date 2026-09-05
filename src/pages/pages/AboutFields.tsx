import { Field } from '@hallelujahhomechurch/ui'
import type { ReactNode } from 'react'
import type { PageContent } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'
import { TranslationPair } from './TranslationPair'

type AboutContent = Extract<PageContent, { template: 'about.v1' }>

export function AboutFields({ sourceValue, value, sourceLabel, targetLabel, historyContent, onSourceChange, onChange }: {
  sourceValue: AboutContent
  value: AboutContent
  sourceLabel: string
  targetLabel: string
  historyContent?: ReactNode
  onSourceChange: (value: AboutContent) => void
  onChange: (value: AboutContent) => void
}) {
  const { messages } = useLocale()
  const updateSourceData = (patch: Partial<AboutContent['data']>) => onSourceChange({ ...sourceValue, data: { ...sourceValue.data, ...patch } })
  const updateData = (patch: Partial<AboutContent['data']>) => onChange({ ...value, data: { ...value.data, ...patch } })
  const updateSourceVision = (patch: Partial<AboutContent['data']['vision']>) => updateSourceData({ vision: { ...sourceValue.data.vision, ...patch } })
  const updateVision = (patch: Partial<AboutContent['data']['vision']>) => updateData({ vision: { ...value.data.vision, ...patch } })
  const updateSourceHistory = (patch: Partial<AboutContent['data']['history']>) => updateSourceData({ history: { ...sourceValue.data.history, ...patch } })
  const updateHistory = (patch: Partial<AboutContent['data']['history']>) => updateData({ history: { ...value.data.history, ...patch } })
  return <div className="translation-fields">
    <section className="fixed-editor-card" id="about-page-header"><h2>{messages.contentPageTitle}</h2><TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={<Field label={messages.heroTitle} value={sourceValue.data.heroTitle} onChange={(heroTitle) => updateSourceData({ heroTitle })} />} target={<Field label={messages.heroTitle} value={value.data.heroTitle} onChange={(heroTitle) => updateData({ heroTitle })} />} /><TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={<Field label={messages.heroSubtitle} value={sourceValue.data.heroSubtitle} onChange={(heroSubtitle) => updateSourceData({ heroSubtitle })} />} target={<Field label={messages.heroSubtitle} value={value.data.heroSubtitle} onChange={(heroSubtitle) => updateData({ heroSubtitle })} />} /></section>
    <section className="fixed-editor-card" id="about-vision"><h2>{messages.visionIntro}</h2><TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={<TextArea label={messages.visionIntro} value={sourceValue.data.vision.intro} onChange={(intro) => updateSourceVision({ intro })} />} target={<TextArea label={messages.visionIntro} value={value.data.vision.intro} onChange={(intro) => updateVision({ intro })} />} />
    {value.data.vision.sections.map((section, index) => { const sourceSection = sourceValue.data.vision.sections[index]; return <fieldset aria-label={numbered(messages.visionSection, index)} className="content-editor-section" key={index}>
      <legend>{numbered(messages.visionSection, index)}</legend>
      <TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={<Field label={messages.sectionEyebrow} value={sourceSection.eyebrow} onChange={(eyebrow) => updateVisionSection(sourceValue, index, { ...sourceSection, eyebrow }, onSourceChange)} />} target={<Field label={messages.sectionEyebrow} value={section.eyebrow} onChange={(eyebrow) => updateVisionSection(value, index, { ...section, eyebrow }, onChange)} />} />
      <TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={<Field label={messages.sectionTitle} value={sourceSection.title} onChange={(title) => updateVisionSection(sourceValue, index, { ...sourceSection, title }, onSourceChange)} />} target={<Field label={messages.sectionTitle} value={section.title} onChange={(title) => updateVisionSection(value, index, { ...section, title }, onChange)} />} />
      {'body' in section && 'body' in sourceSection ? <TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={<TextArea label={messages.sectionBody} value={sourceSection.body} onChange={(body) => updateVisionSection(sourceValue, index, { ...sourceSection, body }, onSourceChange)} />} target={<TextArea label={messages.sectionBody} value={section.body} onChange={(body) => updateVisionSection(value, index, { ...section, body }, onChange)} />} /> : 'cards' in section && 'cards' in sourceSection ? <TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel}
        source={<div className="content-fields">{sourceSection.cards.map((card, cardIndex) => <div className="content-fields" key={cardIndex}><Field label={messages.cardTitle} value={card.title} onChange={(title) => updateCard(sourceValue, index, cardIndex, { ...card, title }, onSourceChange)} /><TextArea label={messages.cardBody} value={card.body} onChange={(body) => updateCard(sourceValue, index, cardIndex, { ...card, body }, onSourceChange)} /></div>)}</div>}
        target={<div className="content-fields">{section.cards.map((card, cardIndex) => <div className="content-fields" key={cardIndex}><Field label={messages.cardTitle} value={card.title} onChange={(title) => updateCard(value, index, cardIndex, { ...card, title }, onChange)} /><TextArea label={messages.cardBody} value={card.body} onChange={(body) => updateCard(value, index, cardIndex, { ...card, body }, onChange)} /></div>)}</div>}
      /> : null}
    </fieldset> })}</section>
    <section className="fixed-editor-card" id="about-scripture"><h2>{messages.scriptureQuote.replace(' {number}', '')}</h2><TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel}
      source={<div className="translation-fields">{sourceValue.data.history.scripture.map((quote, index) => <fieldset aria-label={numbered(messages.scriptureQuote, index)} className="content-editor-section" key={index}><legend>{numbered(messages.scriptureQuote, index)}</legend><TextArea label={messages.scriptureLines} value={quote.lines.join('\n')} onChange={(lines) => updateScripture(sourceValue, index, { ...quote, lines: lines.split('\n') }, onSourceChange)} /><Field label={messages.scriptureCitation} value={quote.cite} onChange={(cite) => updateScripture(sourceValue, index, { ...quote, cite }, onSourceChange)} /></fieldset>)}</div>}
      target={<div className="translation-fields">{value.data.history.scripture.map((quote, index) => <fieldset aria-label={numbered(messages.scriptureQuote, index)} className="content-editor-section" key={index}><legend>{numbered(messages.scriptureQuote, index)}</legend><TextArea label={messages.scriptureLines} value={quote.lines.join('\n')} onChange={(lines) => updateScripture(value, index, { ...quote, lines: lines.split('\n') }, onChange)} /><Field label={messages.scriptureCitation} value={quote.cite} onChange={(cite) => updateScripture(value, index, { ...quote, cite }, onChange)} /></fieldset>)}</div>}
    /></section>
    <section className="fixed-editor-card" id="about-history"><h2>{messages.history}</h2><TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={<Field label={messages.historyTitle} value={sourceValue.data.history.title} onChange={(title) => updateSourceHistory({ title })} />} target={<Field label={messages.historyTitle} value={value.data.history.title} onChange={(title) => updateHistory({ title })} />} /><TranslationPair sourceLabel={sourceLabel} targetLabel={targetLabel} source={<TextArea label={messages.historyIntro} value={sourceValue.data.history.intro} onChange={(intro) => updateSourceHistory({ intro })} />} target={<TextArea label={messages.historyIntro} value={value.data.history.intro} onChange={(intro) => updateHistory({ intro })} />} />{historyContent}</section>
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
