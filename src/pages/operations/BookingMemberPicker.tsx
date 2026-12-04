import { Button, Input, Label, TextField } from '@hallelujahhomechurch/ui'
import { Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

import type { BookingMember } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { bookingMemberCopy } from './booking-member-copy'
import { bookingLabels } from './booking-policy-labels'
import { rosterLabels } from './booking-roster-labels'
import './booking-roster.css'

type Props = {
  legend: string
  inlineSearch?: boolean
  emptyLabel?: string
  members: BookingMember[]
  disabled: boolean
  search: (term: string, signal: AbortSignal) => Promise<BookingMember[]>
  onChange: (members: BookingMember[]) => void
}

function MemberName({ member }: { member: BookingMember }) {
  const name = member.displayName?.trim()
  return <span className="booking-member-name">
    <strong>{name || member.id}</strong>
    {name && name !== member.id && <small>{member.id}</small>}
  </span>
}

export function BookingMemberPicker({ legend, emptyLabel, inlineSearch = false, members, disabled, search, onChange }: Props) {
  const { locale } = useLocale()
  const t = bookingLabels[locale]
  const copy = bookingMemberCopy[locale]
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [feedback, setFeedback] = useState('')
  const [result, setResult] = useState<{ items: BookingMember[]; error?: boolean } | null>(null)
  const term = query.trim()
  const searchVisible = inlineSearch || expanded
  const searchable = searchVisible && !disabled && term.length >= 2

  useEffect(() => {
    if (!searchable) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const items = await search(term, controller.signal)
        if (!controller.signal.aborted) setResult({ items })
      } catch {
        if (!controller.signal.aborted) setResult({ items: [], error: true })
      }
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [searchable, term, search, attempt])

  function closeSearch() {
    setExpanded(false)
    setQuery('')
    setResult(null)
    document.getElementById(id + '-toggle')?.focus()
  }
  const selected = new Set(members.map(member => member.id))
  const candidates = result?.items.filter(item => !selected.has(item.id)) ?? []

  const selectedMembers = members.length ? <ul role="list" className="booking-member-list">
    {members.map(member => <li key={member.id}>
      <MemberName member={member} />
      <Button type="button" size="sm" variant="ghost" isDisabled={disabled} aria-label={`${t.remove} ${member.displayName?.trim() || member.id}`}
        onPress={() => {
          onChange(members.filter(item => item.id !== member.id))
          setFeedback(copy.removed(member.displayName?.trim() || member.id))
          if (inlineSearch) input.current?.focus()
          else document.getElementById(id + '-toggle')?.focus()
        }}>{t.remove}</Button>
    </li>)}
  </ul> : <p className="booking-member-hint">{emptyLabel ?? copy.empty}</p>

  return <section className="booking-member-picker" aria-labelledby={id + '-title'}>
    <div className="booking-member-header">
      <h3 id={id + '-title'}>{legend} <span className="booking-member-count">{copy.count(members.length)}</span></h3>
      {!inlineSearch && <Button type="button" id={id + '-toggle'} size="sm" variant="outline" isDisabled={disabled} aria-expanded={expanded}
        aria-controls={id + '-search'} onPress={() => expanded ? closeSearch() : setExpanded(true)}>
        {expanded ? <X size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
        {expanded ? copy.close : copy.addMember}
      </Button>}
    </div>
    {!inlineSearch && selectedMembers}
    <div id={id + '-search'} hidden={!searchVisible}>
      {searchVisible && <div className="booking-member-search" onKeyDown={event => {
        if (!inlineSearch && event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault()
          closeSearch()
        }
      }}>
        <TextField type="search" name="memberSearch" value={query} isDisabled={disabled} onChange={value => {
          if (value.trim() !== term) setResult(null)
          setQuery(value)
          setFeedback('')
        }}>
          <Label>{t.find}</Label>
          <Input autoFocus={!inlineSearch} ref={input} maxLength={100} aria-describedby={id + '-hint'} onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault()
          }} />
        </TextField>
        <small className="booking-member-hint" id={id + '-hint'}>{rosterLabels[locale].minimum}</small>
        <div role="status" className="booking-member-hint">
          {searchable && !result && copy.searching}
          {searchable && result && !result.error && !candidates.length && (result.items.length ? copy.allSelected : t.none)}
          {searchable && !!candidates.length && <span className="sr-only">{copy.count(candidates.length)}</span>}
        </div>
        {searchable && result?.error && <div className="booking-member-error"><span role="alert">{t.unavailable}</span>
          <Button type="button" size="sm" variant="outline" onPress={() => {
            input.current?.focus()
            setResult(null)
            setAttempt(value => value + 1)
          }}>{copy.retry}</Button>
        </div>}
        {searchable && !!candidates.length && <ul role="list" className="booking-member-list">
          {candidates.map(item => <li key={item.id}><MemberName member={item} />
            <Button type="button" size="sm" variant="outline" aria-label={`${t.add} ${item.displayName?.trim() || item.id}`}
              onPress={() => {
                onChange([...members, item])
                setFeedback(copy.added(item.displayName?.trim() || item.id))
                input.current?.focus()
              }}>{t.add}</Button>
          </li>)}
        </ul>}
      </div>}
    </div>
    {inlineSearch && selectedMembers}
    <span role="status" className="sr-only">{feedback}</span>
  </section>
}
