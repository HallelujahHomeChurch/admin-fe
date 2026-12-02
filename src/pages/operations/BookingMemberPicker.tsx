import { Button } from '@hallelujahhomechurch/ui'
import { useId, useEffect, useState } from 'react'

import type { BookingMember } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { rosterLabels } from './booking-roster-labels'
import './booking-roster.css'
import { bookingLabels } from './booking-policy-labels'

type Props = {
  legend: string
  members: BookingMember[]
  disabled: boolean
  search: (term: string, signal: AbortSignal) => Promise<BookingMember[]>
  onChange: (members: BookingMember[]) => void
}

export function BookingMemberPicker({ legend, members, disabled, search, onChange }: Props) {
  const { locale } = useLocale()
  const t = bookingLabels[locale]
  const hint = useId()
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<{ term: string; items: BookingMember[]; error?: boolean } | null>(null)
  const term = query.trim()
  useEffect(() => {
    if (term.length < 2) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const items = await search(term, controller.signal)
        if (!controller.signal.aborted) setResult({ term, items })
      } catch {
        if (!controller.signal.aborted) setResult({ term, items: [], error: true })
      }
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [term, search])
  const current = term.length >= 2 && result?.term === term ? result : null
  return <fieldset disabled={disabled} className="booking-roster-group">
    <legend>{legend}</legend>
    {members.length > 0 && <ul className="booking-member-list">{members.map(member => <li key={member.id}>{member.displayName || member.id}
      <Button type="button" size="sm" variant="ghost" isDisabled={disabled} aria-label={`${t.remove} ${member.displayName || member.id}`}
        onPress={() => onChange(members.filter(item => item.id !== member.id))}>{t.remove}</Button>
    </li>)}</ul>}
    <label className="operations-field">{t.find}
      <input aria-describedby={hint} name="memberSearch" type="search" maxLength={100} value={query} onChange={event => { setQuery(event.target.value); setResult(null) }} />
    </label>
    <small id={hint}>{rosterLabels[locale].minimum}</small>
    {current?.error && <p role="alert">{t.unavailable}</p>}
    {current && !current.error && !current.items.length && <p role="status">{t.none}</p>}
    <ul className="booking-member-list" aria-busy={term.length >= 2 && !current}>{current?.items.filter(item => !members.some(member => member.id === item.id)).map(item =>
      <li key={item.id}>{item.displayName || item.id}
        <Button type="button" size="sm" variant="outline" isDisabled={disabled} aria-label={`${t.add} ${item.displayName || item.id}`}
          onPress={() => onChange([...members, item])}>{t.add}</Button>
      </li>)}</ul>
  </fieldset>
}
