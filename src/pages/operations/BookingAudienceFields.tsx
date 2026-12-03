import { Select } from '@hallelujahhomechurch/ui'
import { useCallback, useId, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { BookingMember, BookingPolicy, ReservationSettings } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { bookingDetailCopy } from './booking-detail-copy'
import { bookingMemberCopy } from './booking-member-copy'
import { bookingLabels } from './booking-policy-labels'
import { rosterLabels } from './booking-roster-labels'
import { BookingMemberPicker } from './BookingMemberPicker'
import { resourceListPath } from './resource-routes'

type Props = {
  settings: ReservationSettings
  draft: BookingPolicy
  isPublic: boolean
  disabled: boolean
  onChange: (patch: BookingPolicy) => void
}

const noChurchKey = 'no-church'

export function BookingAudienceFields({ settings, draft, isPublic, disabled, onChange }: Props) {
  const { operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const t = bookingLabels[locale]
  const details = bookingDetailCopy[locale]
  const copy = bookingMemberCopy[locale]
  const rosters = rosterLabels[locale]
  const id = useId()
  const churchId = draft.bookingChurchId ?? settings.bookingChurchId ?? ''
  const church = settings.churchOptions?.find(item => item.id === churchId)
  const requiresChoice = settings.audience === 'church_members' && churchId !== (settings.bookingChurchId ?? '')
  const audience = draft.audience ?? (requiresChoice ? undefined : settings.audience)
  const selected = draft.designatedMemberIds ?? settings.designatedMemberIds ?? []
  const [choices, setChoices] = useState<BookingMember[]>([])
  const names = new Map([...choices, ...(settings.designatedMembers ?? [])].map(member => [member.id, member.displayName]))
  const rosterNames = new Map(settings.bookingRosters?.map(item => [item.id, item.name]))
  const rosterIds = settings.bookingRosterIds ?? [...rosterNames.keys()]
  const manageRosters = hasPermission(profile, 'operations:resources:write') && !disabled
  const rosterPath = resourceListPath + '/rosters'
  const search = useCallback(async (term: string, signal: AbortSignal) => {
    const result = await operationsApi.getResourceReservationSettings(settings.resourceId, signal, term)
    return result.candidates ?? []
  }, [operationsApi, settings.resourceId])

  return <>
    {settings.churchOptions && <div className="booking-church-field">
      <Select label={details.church} selectedKey={churchId || noChurchKey} isDisabled={disabled}
        items={[{ id: noChurchKey, label: details.noChurch }, ...settings.churchOptions.map(item => ({ id: item.id, label: item.name }))]}
        onSelectionChange={key => {
          const next = { ...draft, bookingChurchId: key === noChurchKey ? '' : key }
          if (settings.audience === 'church_members' || draft.audience === 'church_members') delete next.audience
          onChange(next)
        }} />
      {!church && !!settings.churchOptions.length && <small className="booking-member-hint">{copy.churchHint}</small>}
    </div>}
    <fieldset disabled={disabled} className="booking-audience-options">
      <legend>{t.audience}</legend>
      {requiresChoice && !draft.audience && <p role="status">{details.changeChurch}</p>}
      {(['members', 'designated', 'everyone'] as const).map(value =>
        <label key={value}><input type="radio" required name="booking-audience" value={value} checked={audience === value}
          disabled={value === 'everyone' && !isPublic} aria-describedby={value === 'everyone' && !isPublic ? id + '-public' : undefined}
          onChange={() => onChange({ ...draft, audience: value })} /> {t[value]}</label>
      )}
      {!isPublic && <small id={id + '-public'} className="booking-member-hint booking-audience-hint">{copy.publicOnly}</small>}
      {church && <label><input type="radio" required name="booking-audience" value="church_members" checked={audience === 'church_members'}
        onChange={() => onChange({ ...draft, audience: 'church_members' })} /> {details.membersOf(church.name)}</label>}
    </fieldset>
    {audience === 'everyone' && <label className="operations-field">{t.limit}
      <input type="number" min={1} max={1000} step={1} required disabled={disabled} value={draft.nonmemberLimit ?? settings.nonmemberLimit ?? 2}
        onChange={event => onChange({ ...draft, nonmemberLimit: event.target.valueAsNumber || 0 })} />
    </label>}
    {audience === 'designated' && <div className="booking-designated-sources">
      <section className="booking-roster-source" aria-labelledby={id + '-source'}>
        <h3 id={id + '-source'}>{rosters.title}</h3>
        {rosterIds.length ? <>
          <ul role="list" className="booking-roster-sources">{rosterIds.map(rosterId =>
            <li key={rosterId}>{manageRosters
              ? <Link to={rosterPath + '/' + encodeURIComponent(rosterId)}>{rosterNames.get(rosterId) || rosterId}</Link>
              : rosterNames.get(rosterId) || rosterId}</li>)}</ul>
          <p className="booking-member-hint">{copy.inherited}</p>
        </> : <p className="booking-member-hint">{copy.noRoster}{manageRosters && <> <Link to={rosterPath}>{copy.manageRosters}</Link></>}</p>}
      </section>
      <BookingMemberPicker legend={rosters.individual} emptyLabel={copy.emptyIndividual} disabled={disabled} search={search}
        members={selected.map(id => ({ id, displayName: names.get(id) || '' }))} onChange={members => {
          setChoices(members)
          onChange({ ...draft, designatedMemberIds: members.map(member => member.id) })
        }} />
    </div>}
  </>
}
