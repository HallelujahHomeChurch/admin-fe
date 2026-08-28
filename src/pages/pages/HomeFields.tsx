import { Field } from '@hallelujahhomechurch/ui'
import type { PageContent } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'

type HomeContent = Extract<PageContent, { template: 'home.v1' }>

export function HomeFields({ value, onChange }: { value: HomeContent; onChange: (value: HomeContent) => void }) {
  const { messages } = useLocale()
  const update = (key: keyof HomeContent['data'], next: string) => onChange({ ...value, data: { ...value.data, [key]: next } })
  return <div className="translation-fields">
    <FieldGroup label={messages.heroTitle} fields={['heroTitle', 'heroSubtitle']} value={value} onChange={update} />
    <FieldGroup label={messages.latestNews} fields={['newsTitle', 'moreNews']} value={value} onChange={update} />
    <FieldGroup label={messages.weeklyBulletins} fields={['weeklyTitle', 'downloadWeekly']} value={value} onChange={update} />
    <FieldGroup label={messages.kingdomJoy} fields={['videosTitle', 'videosSubtitle', 'watchMore']} value={value} onChange={update} />
    <fieldset className="content-editor-section">
      <legend>{messages.fixedPageAbout}</legend>
      <Field label={messages.aboutTitle} value={value.data.aboutTitle} onChange={(next) => update('aboutTitle', next)} />
      <TextArea label={messages.aboutBody} value={value.data.aboutBody} onChange={(next) => update('aboutBody', next)} />
      <Field label={messages.aboutCta} value={value.data.aboutCta} onChange={(next) => update('aboutCta', next)} />
    </fieldset>
    <FieldGroup label={messages.locations} fields={['locationsTitle', 'mapLink']} value={value} onChange={update} />
  </div>
}

function FieldGroup({ label, fields, value, onChange }: { label: string; fields: readonly (keyof HomeContent['data'])[]; value: HomeContent; onChange: (key: keyof HomeContent['data'], value: string) => void }) {
  const { messages } = useLocale()
  return <fieldset className="content-editor-section"><legend>{label}</legend>{fields.map((key) => <Field key={key} label={messages[key]} value={value.data[key]} onChange={(next) => onChange(key, next)} />)}</fieldset>
}

function TextArea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="content-field"><span>{label}</span><textarea aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} /></label>
}
