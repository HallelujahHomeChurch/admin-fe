import { useCallback, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import type { BookingMember, BookingPolicy, ReservationSettings } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { rosterLabels } from './booking-roster-labels'
import { BookingMemberPicker } from './BookingMemberPicker'
import { bookingLabels } from './booking-policy-labels'

type Props = {
  settings: ReservationSettings
  draft: BookingPolicy
  isPublic: boolean
  disabled: boolean
  onChange: (patch: BookingPolicy) => void
}

export function BookingAudienceFields({settings, draft, isPublic, disabled, onChange}: Props) {
  const {operationsApi} = useAuth()
  const {locale} = useLocale()
  const t = bookingLabels[locale]
  const audience = draft.audience ?? settings.audience
  const selected = draft.designatedMemberIds ?? settings.designatedMemberIds ?? []
  const [choices, setChoices] = useState<BookingMember[]>([])
  const names = new Map([...(settings.designatedMembers ?? []), ...choices].map(member => [member.id, member.displayName]))
  const search = useCallback(async (term: string, signal: AbortSignal) => {
    const result = await operationsApi.getResourceReservationSettings(settings.resourceId, signal, term)
    return result.candidates ?? []
  }, [operationsApi, settings.resourceId])
  return <fieldset disabled={disabled}>
    <legend>{t.audience}</legend>
    {(['members','designated','everyone'] as const).map(value =>
      <label key={value}><input type="radio" name="booking-audience" checked={audience === value}
        disabled={value === 'everyone' && !isPublic}
        onChange={() => onChange({...draft, audience: value})} /> {t[value]}</label>
    )}
    {audience === 'everyone' && <label className="operations-field">{t.limit}
      <input type="number" min={1} max={1000} step={1} required value={draft.nonmemberLimit ?? settings.nonmemberLimit ?? 2}
        onChange={event => onChange({...draft, nonmemberLimit: event.target.valueAsNumber || 0})} />
    </label>}
    {audience === 'designated' && <>
      {!!settings.bookingRosters?.length && <div><strong>{rosterLabels[locale].title}</strong>
        <ul>{settings.bookingRosters.map(item => <li key={item.id}>{item.name}</li>)}</ul>
      </div>}
      <BookingMemberPicker legend={rosterLabels[locale].individual} disabled={disabled} search={search}
        members={selected.map(id => ({ id, displayName: names.get(id) || id }))} onChange={members => {
          setChoices(members)
          onChange({ ...draft, designatedMemberIds: members.map(member => member.id) })
        }} />
    </>}
  </fieldset>
}
