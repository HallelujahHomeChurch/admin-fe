import { Button, Field } from '@hallelujahhomechurch/ui'
import { Pencil } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { AdminSectionCard } from '../../components/patterns/AdminSectionCard'
import { equipmentCodes, type OperationsResource, type ResourceFacilitiesInput } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { facilitiesChanges, initialDraft, type FacilitiesDraft } from './resource-facilities'
import { facilitiesCopy } from './resource-facilities-copy'
import { resourceLabels } from './resource-labels'

type Props = {
  resource: OperationsResource
  draft: FacilitiesDraft | null
  onChange: (draft: FacilitiesDraft) => void
  onCancel: () => void
  onSave: (changes: ResourceFacilitiesInput) => void
  disabled: boolean
  notice: ReactNode
}

export function ResourceFacilities({resource, draft, onChange, onCancel, onSave, disabled, notice}: Props) {
  const {locale, messages} = useLocale()
  const t = facilitiesCopy[locale]
  const venue = resource.kind === 'venue'
  const id = useId()
  const editing = draft !== null
  const wasEditing = useRef(false)
  useEffect(() => {
    if (disabled) return
    if (!editing && wasEditing.current) document.getElementById(id)?.focus()
    wasEditing.current = editing
  }, [disabled, editing, id])

  if (!draft) {
    const saved = initialDraft(resource)
    return <AdminSectionCard title={t.title} actions={
      <Button id={id} size="sm" variant="secondary" aria-label={t.edit} isDisabled={disabled} onPress={() => onChange(saved)}>
        <Pencil size={15} aria-hidden="true"/>{messages.edit}
      </Button>
    }>
      <dl className="resource-metadata">
        {venue && <div><dt>{t.capacity}</dt><dd>{saved.capacity || t.missing}</dd></div>}
        {venue && <div><dt>{t.equipment}</dt><dd>{new Intl.ListFormat(locale).format(saved.equipmentCodes.map(code => t[code])) || t.missing}</dd></div>}
        <div><dt>{t.location}</dt><dd>{saved.locationLabel || t.missing}</dd></div>
        <div><dt>{t.notes}</dt><dd className="whitespace-pre-wrap">{saved.usageNotes || t.missing}</dd></div>
      </dl>
      {venue && (!saved.capacity || !saved.equipmentCodes.length) && <p className="resource-rule-preview">{t.hint}</p>}
      {notice}
    </AdminSectionCard>
  }

  const changes = facilitiesChanges(resource, draft)
  const invalidCapacity = venue && draft.capacity !== '' && (!/^\d+$/.test(draft.capacity) || Number(draft.capacity) < 1 || Number(draft.capacity) > 2147483647)
  const invalidLocation = Array.from(draft.locationLabel.trim()).length > 120
  const invalidNotes = Array.from(draft.usageNotes.trim()).length > 600
  const reviewRequired = Boolean(changes.locationLabel || changes.usageNotes)
  const canSave = !disabled && Object.keys(changes).length > 0 && !invalidCapacity && !invalidLocation && !invalidNotes && (!reviewRequired || draft.reviewed)
  return <AdminSectionCard title={t.title} description={t.review}>
    <form aria-label={t.title} className="resource-policy-form" onSubmit={event => {
      event.preventDefault()
      if (canSave) onSave(changes)
    }}>
      <div className="operations-form-grid">
        {venue && <Field autoFocus label={t.capacity} inputMode="numeric" value={draft.capacity} isDisabled={disabled}
          errorMessage={invalidCapacity ? t.invalid : undefined} onChange={capacity => onChange({...draft, capacity})} />}
        <Field autoFocus={!venue} label={t.location} value={draft.locationLabel} isDisabled={disabled}
          errorMessage={invalidLocation ? t.limit(120) : undefined} onChange={locationLabel => onChange({...draft, locationLabel, reviewed: false})} />
      </div>
      {venue && <fieldset className="flex flex-wrap gap-x-6" disabled={disabled}>
        <legend>{t.equipment}</legend>
        {equipmentCodes.map(code => <label key={code}>
          <input type="checkbox" checked={draft.equipmentCodes.includes(code)} onChange={event => onChange({
            ...draft, equipmentCodes: event.target.checked ? [...draft.equipmentCodes, code] : draft.equipmentCodes.filter(item => item !== code),
          })} />{t[code]}
        </label>)}
      </fieldset>}
      <div className="operations-field">
        <label htmlFor={id + '-notes'}>{t.notes}</label>
        <textarea id={id + '-notes'} value={draft.usageNotes} disabled={disabled} aria-invalid={invalidNotes}
          aria-describedby={invalidNotes ? id + '-limit' : undefined} onChange={event => onChange({...draft, usageNotes: event.target.value, reviewed: false})} />
        {invalidNotes && <span role="alert" id={id + '-limit'}>{t.limit(600)}</span>}
      </div>
      {reviewRequired && <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={draft.reviewed} disabled={disabled} onChange={event => onChange({...draft, reviewed: event.target.checked})} />
        {t.checked}
      </label>}
      {notice}
      <div className="toolbar-actions resource-policy-actions flex-wrap">
        <Button type="submit" isDisabled={!canSave}>{t.save}</Button>
        <Button type="button" variant="ghost" isDisabled={disabled} onPress={onCancel}>{resourceLabels[locale].cancel}</Button>
      </div>
    </form>
  </AdminSectionCard>
}
