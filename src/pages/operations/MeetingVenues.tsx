import { SearchInput } from '@hallelujahhomechurch/ui'
import { useState } from 'react'
import type { OperationsResource } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { bookingDetailCopy } from './booking-detail-copy'

export function MeetingVenues({ venues, primary, selected, onChange }: {
  venues: OperationsResource[]
  primary: string
  selected: string[]
  onChange: (ids: string[]) => void
}) {
  const {locale, messages} = useLocale()
  const labels = bookingDetailCopy[locale ?? 'en']
  const [query, setQuery] = useState('')
  const others = venues.filter(venue => venue.id !== primary)
  const names = new Map(venues.map(venue => [venue.id, venue.name]))
  return <fieldset className="booking-meeting-venues">
    <legend>{labels.additional}</legend>
    <SearchInput label={labels.search} clearLabel={messages.clearSearch} value={query} onChange={setQuery} />
    <div>{others.filter(venue => venue.name.toLowerCase().includes(query.trim().toLowerCase())).map(venue =>
      <label key={venue.id}><input type="checkbox" checked={selected.includes(venue.id)} onChange={event => onChange(event.target.checked ? [...selected, venue.id] : selected.filter(id => id !== venue.id))} /> {venue.name}</label>
    )}</div>
    {selected.length > 0 && <p>{selected.map(id => names.get(id) ?? id).join(' · ')}</p>}
  </fieldset>
}
