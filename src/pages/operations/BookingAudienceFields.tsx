import { Button } from '@hallelujahhomechurch/ui'
import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import type { BookingMember, BookingPolicy, ReservationSettings } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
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
  const [query, setQuery] = useState('')
  const [candidates, setCandidates] = useState<BookingMember[]>([])
  const [directory, setDirectory] = useState<Record<string, string>>({})
  const [state, setState] = useState<'idle'|'loading'|'ready'|'error'>('idle')
  const term = query.trim()
  useEffect(() => {
    setCandidates([])
    setState('idle')
    if (audience !== 'designated' || term.length < 2) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setState('loading')
      try {
        const result = await operationsApi.getResourceReservationSettings(settings.resourceId, controller.signal, term)
        if (controller.signal.aborted) return
        const options = result.candidates ?? []
        setCandidates(options)
        setDirectory(previous => ({...previous, ...Object.fromEntries(options.map(member => [member.id, member.displayName]))}))
        setState('ready')
      } catch {
        if (!controller.signal.aborted) setState('error')
      }
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [audience, operationsApi, settings.resourceId, term])

  const names = {...Object.fromEntries((settings.designatedMembers ?? []).map(member => [member.id, member.displayName])), ...directory}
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
      <ul>{selected.map(id => <li key={id}>{names[id] || id}{' '}
        <Button size="sm" type="button" variant="ghost" aria-label={`${t.remove} ${names[id] || id}`} onPress={() => onChange({...draft, designatedMemberIds:selected.filter(value => value !== id)})}>{t.remove}</Button>
      </li>)}</ul>
      <label className="operations-field">{t.find}<input type="search" maxLength={100} value={query} onChange={event => setQuery(event.target.value)} /></label>
      {state === 'error' && <p role="alert">{t.unavailable}</p>}
      {state === 'ready' && !candidates.length && <p role="status">{t.none}</p>}
      <ul aria-busy={state === 'loading'}>{candidates.filter(item => !selected.includes(item.id)).map(item =>
        <li key={item.id}>{item.displayName || item.id}{' '}
          <Button type="button" size="sm" variant="outline" aria-label={`${t.add} ${item.displayName || item.id}`} onPress={() => onChange({...draft, designatedMemberIds:[...selected,item.id]})}>{t.add}</Button>
        </li>)}</ul>
    </>}
  </fieldset>
}
