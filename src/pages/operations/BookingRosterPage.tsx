import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { Button } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { operationFailure, type BookingMember, type BookingRoster, type BookingRosterPage as RosterList } from '../../lib/operations-api'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { useLocale } from '../../preferences/locale-context'
import { BookingMemberPicker } from './BookingMemberPicker'
import { rosterLabels } from './booking-roster-labels'
import { OperationNotice, type OperationFeedback } from './operation-feedback'
import './booking-roster.css'

const blank = { name: '', members: [] as BookingMember[], resourceIds: [] as string[] }
type Draft = typeof blank

function sameIds(a: string[], b: string[]) {
  return a.length === b.length && a.every(id => b.includes(id))
}

export function BookingRosterPage() {
  const { profile } = useAuth()
  return <BookingRosterWorkspace key={profile?.id} />
}

function BookingRosterWorkspace() {
  const { operationsApi } = useAuth()
  const { locale, messages } = useLocale()
  const t = rosterLabels[locale]
  const [screen, setScreen] = useState<'list' | 'edit' | 'review'>('list')
  const [catalog, setCatalog] = useState<RosterList | null>(null)
  const [original, setOriginal] = useState<BookingRoster | null>(null)
  const [draft, setDraft] = useState<Draft>(blank)
  const [uncertainCreate, setUncertainCreate] = useState(false)
  const [feedback, setFeedback] = useState<OperationFeedback | null>(null)
  const request = useRef<AbortController | null>(null)
  const opening = useRef<string | null>(null)
  const key = useRef<{ payload: string; value: string } | null>(null)
  const saving = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const memberIds = draft.members.map(member => member.id)
  const dirty = screen !== 'list' && (draft.name !== (original?.name ?? '')
    || !sameIds(memberIds, original?.memberIds ?? []) || !sameIds(draft.resourceIds, original?.resourceIds ?? []))
  const busy = feedback === 'pending'
  const unsaved = useUnsavedChanges(dirty, busy)
  const search = useCallback((q: string, signal: AbortSignal) => operationsApi.findBookingRosterMembers(q, signal), [operationsApi])
  const load = useCallback(async (id: string | null, edit: boolean) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    opening.current = id
    setFeedback('loading')
    try {
      const [page, detail] = await Promise.all([
        operationsApi.listBookingRosters(controller.signal),
        id ? operationsApi.getBookingRoster(id, controller.signal) : null,
      ])
      if (controller.signal.aborted) return
      setCatalog(page)
      setOriginal(detail)
      const directory = new Map(detail?.members.map(member => [member.id, member]))
      setDraft(detail ? {
        name: detail.name, members: detail.memberIds.map(id => directory.get(id) ?? { id, displayName: id }), resourceIds: detail.resourceIds,
      } : blank)
      key.current = null
      setUncertainCreate(false)
      setScreen(edit ? 'edit' : 'list')
      setFeedback(null)
    } catch {
      if (!controller.signal.aborted) setFeedback('reloadFailed')
    }
  }, [operationsApi])

  useEffect(() => {
    void load(null, false)
    return () => request.current?.abort()
  }, [load])
  useEffect(() => { heading.current?.focus() }, [screen])

  function showList() {
    setScreen('list')
    setUncertainCreate(false)
    setOriginal(null)
    setDraft(blank)
    opening.current = null
    setFeedback(null)
  }

  async function save() {
    if (screen !== 'review' || !dirty || saving.current || !catalog) return
    saving.current = true
    setFeedback('pending')
    const input = { name: draft.name.trim(), memberIds, resourceIds: draft.resourceIds }
    const payload = JSON.stringify(input)
    if (key.current?.payload !== payload) key.current = { payload, value: crypto.randomUUID() }
    const active = request.current
    try {
      const saved = original ? await operationsApi.updateBookingRoster(original.id, original.version, input)
        : await operationsApi.createBookingRoster(input, key.current.value)
      if (active?.signal.aborted) return
      setCatalog({ ...catalog, items: [...catalog.items.filter(item => item.id !== saved.id), saved] })
      showList()
      setFeedback('saved')
    } catch (error) {
      if (active?.signal.aborted) return
      const definitiveRejection = error instanceof OperationsApiError && error.status >= 400 && error.status < 500 && error.status !== 408
      if (!original && !definitiveRejection) setUncertainCreate(true)
      setFeedback(operationFailure(error))
    } finally {
      saving.current = false
    }
  }

  const resources = new Map([...(original?.resources ?? []), ...(catalog?.resources ?? [])].map(item => [item.id, item.name]))
  const eligible = new Set(catalog?.resources.map(item => item.id))
  const resourceName = (id: string) => eligible.has(id) ? resources.get(id) ?? id : `${resources.get(id) ?? id} (${t.paused})`
  const paused = original?.resourceIds.some(id => !eligible.has(id))
  const unavailable = busy || feedback === 'stale' || feedback === 'loading' || feedback === 'reloadFailed' || feedback === 'conflict'
  const removed = original?.members.filter(member => !memberIds.includes(member.id)) ?? []
  const detached = original?.resources.filter(item => !draft.resourceIds.includes(item.id)) ?? []
  const names = (values: string[]) => values.length ? <ul>{values.map((value, index) => <li key={index}>{value}</li>)}</ul> : <p>{t.none}</p>

  return <section className="page-stack booking-roster-page">
    <Link to="/operations/resources">{t.back}</Link>
    <h1 ref={heading} tabIndex={-1}>{screen === 'review' ? t.reviewTitle : screen === 'edit' ? original?.name || t.create : t.title}</h1>
    {uncertainCreate && feedback === 'failed' && <p role="alert">{t.retryCreate}</p>}
    <OperationNotice state={uncertainCreate && feedback === 'failed' ? null : feedback} reloadConflict
      onReload={() => unsaved.confirmDiscard(() => uncertainCreate ? void load(null, false) : void load(opening.current, screen !== 'list' || opening.current !== null))} />
    {screen === 'list' && catalog && <>
      <div><Button isDisabled={unavailable} onPress={() => void load(null, true)}>{t.create}</Button></div>
      {catalog.items.length ? <ul className="booking-roster-rows">{catalog.items.map(item => <li key={item.id}>
        <strong>{item.name}</strong><span>{t.members} ({item.memberCount})</span>
        <Button variant="outline" size="sm" isDisabled={unavailable} aria-label={`${messages.edit} ${item.name}`} onPress={() => void load(item.id, true)}>{messages.edit}</Button>
      </li>)}</ul> : <p>{t.empty}</p>}
    </>}
    {screen === 'edit' && <form className="operations-form-grid" onSubmit={event => {
      event.preventDefault()
      if (dirty && !unavailable && draft.name.trim()) setScreen('review')
    }}>
      <label className="operations-field">{t.name}<input disabled={unavailable} type="text" name="rosterName" required maxLength={100} pattern=".*\S.*" value={draft.name}
        onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
      <BookingMemberPicker legend={t.members} members={draft.members} disabled={unavailable} search={search}
        onChange={members => setDraft({ ...draft, members })} />
      <fieldset className="booking-roster-group" disabled={unavailable}><legend>{t.resources}</legend><p>{t.eligible}</p>
        {paused && <p>{t.pausedHelp}</p>}
        {[...resources.keys()].map(id => <label className="booking-resource-option" key={id}>
          <input type="checkbox" name="rosterResources" checked={draft.resourceIds.includes(id)} onChange={event => setDraft({ ...draft, resourceIds: event.target.checked
            ? [...draft.resourceIds, id] : draft.resourceIds.filter(value => value !== id) })} /> {resourceName(id)}
        </label>)}
      </fieldset>
      <div className="booking-roster-actions"><Button variant="secondary" type="button" onPress={() => unsaved.confirmDiscard(showList)}>{messages.cancel}</Button>
        <Button type="submit" isDisabled={!dirty || unavailable}>{t.review}</Button></div>
    </form>}
    {screen === 'review' && <div className="operations-form-grid">
      <p>{t.impact}</p><h2>{draft.name.trim()}</h2>
      <section><h3>{t.members}</h3>{names(draft.members.map(member => member.displayName || member.id))}</section>
      <section><h3>{t.resources}</h3>{names(draft.resourceIds.map(resourceName))}</section>
      {!!removed.length && <section><h3>{t.removed}</h3>{names(removed.map(member => member.displayName || member.id))}</section>}
      {!!detached.length && <section><h3>{t.detached}</h3>{names(detached.map(item => item.name))}</section>}
      <div className="booking-roster-actions"><Button variant="secondary" isDisabled={busy || uncertainCreate} onPress={() => setScreen('edit')}>{messages.edit}</Button>
        <Button isDisabled={unavailable} onPress={() => void save()}>{t.confirm}</Button></div>
    </div>}
    {unsaved.dialog}
  </section>
}
