import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { Button, Input, TextField } from '@hallelujahhomechurch/ui'
import { ArrowDown, ArrowUp, ChevronRight, Plus, Search, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { operationFailure, type BookingMember, type BookingRoster, type BookingRosterPage as RosterList } from '../../lib/operations-api'
import { nextSort, sortTableRows } from '../../lib/table-sort'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { useLocale } from '../../preferences/locale-context'
import { BookingMemberPicker } from './BookingMemberPicker'
import { rosterLabels } from './booking-roster-labels'
import { OperationNotice, type OperationFeedback } from './operation-feedback'
import { ResourceWorkspaceNav } from './ResourceWorkspaceNav'
import { AdminSectionCard } from '../../components/patterns'
import './booking-roster.css'

const listPath = '/operations/resources/rosters'
const blank = { name: '', members: [] as BookingMember[], resourceIds: [] as string[] }
type Draft = typeof blank

function sameIds(a: string[], b: string[]) {
  return a.length === b.length && a.every(id => b.includes(id))
}

export function BookingRosterPage() {
  const { profile } = useAuth()
  const { rosterId } = useParams()
  const [savedListKey, setSavedListKey] = useState<string>()
  return <BookingRosterWorkspace savedListKey={savedListKey} onSave={setSavedListKey} key={JSON.stringify([profile?.id, rosterId])} rosterId={rosterId} />
}

function BookingRosterWorkspace({ rosterId, savedListKey, onSave }: { rosterId?: string; savedListKey?: string; onSave: (key: string) => void }) {
  const { operationsApi } = useAuth()
  const { locale, messages } = useLocale()
  const t = rosterLabels[locale]
  const navigate = useNavigate()
  const { key: locationKey, state, search: listSearch } = useLocation()
  const editorOrigin = rosterId ? state : { rosterListKey: locationKey, rosterListSearch: listSearch, resourceSearch: state?.resourceSearch }
  const fromList = Boolean(state?.rosterListKey && listSearch === state.rosterListSearch)
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const sortKey = (['name', 'memberCount'] as const).find(key => key === params.get('sort'))
  const direction = params.get('direction') === 'desc' ? 'desc' : 'asc'
  const returnTo = listPath + listSearch
  const [review, setReview] = useState(false)
  const [catalog, setCatalog] = useState<RosterList | null>(null)
  const [original, setOriginal] = useState<BookingRoster | null>(null)
  const [draft, setDraft] = useState<Draft>(blank)
  const [uncertainCreate, setUncertainCreate] = useState(false)
  const [feedback, setFeedback] = useState<OperationFeedback | null>('loading')
  const request = useRef<AbortController | null>(null)
  const key = useRef<{ payload: string; value: string } | null>(null)
  const saving = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const memberIds = draft.members.map(member => member.id)
  const dirty = draft.name !== (original?.name ?? '')
    || !sameIds(memberIds, original?.memberIds ?? []) || !sameIds(draft.resourceIds, original?.resourceIds ?? [])
  const busy = feedback === 'pending'
  const unsaved = useUnsavedChanges(dirty && feedback !== 'saved', busy)
  const search = useCallback((q: string, signal: AbortSignal) => operationsApi.findBookingRosterMembers(q, signal), [operationsApi])
  const load = useCallback(async () => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setFeedback('loading')
    try {
      const [, detail] = await Promise.all([
        operationsApi.listBookingRosters(controller.signal).then(page => {
          if (!controller.signal.aborted) setCatalog(page)
        }),
        rosterId && rosterId !== 'new' ? operationsApi.getBookingRoster(rosterId, controller.signal) : null,
      ])
      if (controller.signal.aborted) return
      setOriginal(detail)
      const directory = new Map(detail?.members.map(member => [member.id, member]))
      setDraft(detail ? {
        name: detail.name, members: detail.memberIds.map(id => directory.get(id) ?? { id, displayName: id }), resourceIds: detail.resourceIds,
      } : blank)
      key.current = null
      setUncertainCreate(false)
      setReview(false)
      setFeedback(null)
    } catch {
      if (!controller.signal.aborted) setFeedback('reloadFailed')
    }
  }, [operationsApi, rosterId])

  useEffect(() => {
    void load()
    return () => request.current?.abort()
  }, [load])
  useEffect(() => { heading.current?.focus() }, [review])

  async function save() {
    if (!review || !dirty || saving.current || !catalog) return
    saving.current = true
    setFeedback('pending')
    const input = { name: draft.name.trim(), memberIds, resourceIds: draft.resourceIds }
    const payload = JSON.stringify(input)
    if (key.current?.payload !== payload) key.current = { payload, value: crypto.randomUUID() }
    const active = request.current
    try {
      if (original) await operationsApi.updateBookingRoster(original.id, original.version, input)
      else await operationsApi.createBookingRoster(input, key.current.value)
      if (active?.signal.aborted) return
      // Browser history delivers a POP after the save callback returns.
      flushSync(() => setFeedback('saved'))
      if (fromList) {
        onSave(state.rosterListKey)
        void navigate(-1)
      } else {
        void navigate(returnTo, { replace: true, state: { rosterSaved: true, resourceSearch: state?.resourceSearch } })
      }
    } catch (error) {
      if (active?.signal.aborted) return
      const definitiveRejection = error instanceof OperationsApiError && error.status >= 400 && error.status < 500 && error.status !== 408
      if (!original && !definitiveRejection) setUncertainCreate(true)
      setFeedback(operationFailure(error))
    } finally {
      saving.current = false
    }
  }

  function reloadAfterFailure() {
    if (uncertainCreate) {
      unsaved.confirmDiscard(() => navigate(returnTo, { replace: true, state: { resourceSearch: state?.resourceSearch } }))
    } else {
      unsaved.confirmDiscard(load)
    }
  }

  const resources = new Map([...(original?.resources ?? []), ...(catalog?.resources ?? [])].map(item => [item.id, item.name]))
  const eligible = new Set(catalog?.resources.map(item => item.id))
  const resourceName = (id: string) => eligible.has(id) ? resources.get(id) ?? id : `${resources.get(id) ?? id} (${t.paused})`
  const paused = original?.resourceIds.some(id => !eligible.has(id))
  const unavailable = busy || feedback === 'stale' || feedback === 'loading' || feedback === 'reloadFailed' || feedback === 'conflict'
  const originalNames = new Map(original?.members.map(member => [member.id, member.displayName]))
  const removed = original?.memberIds.filter(id => !memberIds.includes(id)).map(id => originalNames.get(id)?.trim() || id) ?? []
  const detached = original?.resourceIds.filter(id => !draft.resourceIds.includes(id)) ?? []
  const names = (values: string[]) => values.length ? <ul>{values.map((value, index) => <li key={index}>{value}</li>)}</ul> : <p>{t.none}</p>

  const term = query.trim().toLocaleLowerCase(locale)
  const filtered = catalog?.items.filter(item => item.name.toLocaleLowerCase(locale).includes(term))
  const sorted = filtered && sortKey ? sortTableRows(filtered, item => item[sortKey], direction, locale) : filtered
  function updateDirectory(next: URLSearchParams) {
    // Filtering this pane keeps the current editor and its draft mounted.
    unsaved.allowNavigation(() => setParams(next, { replace: true, state }))
  }
  function changeSort(key: 'name' | 'memberCount') {
    const sort = nextSort(sortKey ? { key: sortKey, direction } : null, key)
    const next = new URLSearchParams(params)
    next.set('sort', sort.key)
    next.set('direction', sort.direction)
    updateDirectory(next)
  }
  const closeEditor = () => fromList ? navigate(-1) : navigate(returnTo, { replace: true, state: { resourceSearch: state?.resourceSearch } })
  return <section className="page-stack booking-roster-workspace" data-editor={Boolean(rosterId)}>
    <ResourceWorkspaceNav action={<Link aria-label={t.create}
      className="hhc-button hhc-button--primary hhc-button--md" replace={Boolean(rosterId)} state={editorOrigin} to={listPath + '/new' + listSearch}>
      <Plus size={16} aria-hidden="true" />{t.create}
    </Link>} />
    {uncertainCreate && feedback === 'failed' && <p role="alert">{t.retryCreate}</p>}
    <OperationNotice state={uncertainCreate && feedback === 'failed' ? null : feedback ?? (!rosterId && (state?.rosterSaved || savedListKey === locationKey) ? 'saved' : null)}
      reloadConflict onReload={reloadAfterFailure} />
    <div className="booking-roster-toolbar">
      <span>{sorted && t.count(sorted.length)}</span>
      <TextField type="search" aria-label={t.search} value={query} onChange={value => {
        const next = new URLSearchParams(params)
        if (value) next.set('q', value)
        else next.delete('q')
        updateDirectory(next)
      }}><Search size={16} aria-hidden="true" /><Input placeholder={t.search} /></TextField>
    </div>
    <div className="booking-roster-split">
      <div className="booking-roster-directory">
        <div className="booking-roster-sort">
          {(['name', 'memberCount'] as const).map(key => <Button variant="ghost" size="sm" key={key}
            aria-label={key === 'name' ? t.sortName : t.sortMembers} aria-pressed={sortKey === key}
            onPress={() => changeSort(key)}>{t[key]}{sortKey === key && (direction === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}</Button>)}
        </div>
        <ul aria-label={t.title} aria-busy={feedback === 'loading'}>
          {sorted?.map(item => <li key={item.id}>
            <Link aria-label={`${messages.edit} ${item.name}`} aria-current={rosterId === item.id ? 'page' : undefined}
              replace={Boolean(rosterId)} state={editorOrigin} to={`${listPath}/${encodeURIComponent(item.id)}${listSearch}`}>
              <span><strong>{item.name}</strong><small>{t.memberSummary(item.memberCount)}</small></span>
              {rosterId === item.id ? <small>{t.editing}</small> : <ChevronRight size={16} aria-hidden="true" />}
            </Link>
          </li>)}
        </ul>
        {sorted?.length === 0 && <p>{term ? t.noMatches : t.empty}</p>}
      </div>
      {rosterId && <AdminSectionCard flush className="booking-roster-editor">
        <div className="booking-roster-panel-header">
          <h2 ref={heading} tabIndex={-1}>{review ? t.reviewTitle : original?.name ?? (rosterId === 'new' ? t.create : t.title)}</h2>
          <Button variant="ghost" aria-label={messages.back} isDisabled={busy} onPress={closeEditor}><X size={18} aria-hidden="true" /></Button>
        </div>
        {catalog && (rosterId === 'new' || original) && !review && <form id="booking-roster-editor" className="booking-roster-form" onSubmit={event => {
          event.preventDefault()
          if (dirty && !unavailable && draft.name.trim()) setReview(true)
        }}>
          <fieldset disabled={unavailable}>
            <section className="booking-roster-section">
              <label className="operations-field">{t.name}<input type="text" name="rosterName" required maxLength={100} pattern=".*\S.*" value={draft.name}
                onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
            </section>
            <section className="booking-roster-section">
              <BookingMemberPicker inlineSearch legend={t.members} members={draft.members} disabled={unavailable} search={search}
                onChange={members => setDraft({ ...draft, members })} />
            </section>
            <section className="booking-roster-section">
              <fieldset className="booking-roster-group"><legend>{t.resources}</legend><p>{t.eligible}</p>
                {paused && <p>{t.pausedHelp}</p>}
                {[...resources.keys()].map(id => <label className="booking-resource-option" key={id}>
                  <input type="checkbox" name="rosterResources" checked={draft.resourceIds.includes(id)} onChange={event => setDraft({ ...draft, resourceIds: event.target.checked
                    ? [...draft.resourceIds, id] : draft.resourceIds.filter(value => value !== id) })} /> {resourceName(id)}
                </label>)}
              </fieldset>
            </section>
          </fieldset>
          <div className="booking-roster-footer"><small>{t.beforeSave}</small>
            <Button variant="ghost" isDisabled={busy} onPress={closeEditor}>{messages.cancel}</Button>
            <Button type="submit" isDisabled={!dirty || unavailable}>{t.review}</Button>
          </div>
        </form>}
        {review && <section className="booking-roster-section">
          <h3>{draft.name.trim()}</h3><p>{t.impact}</p>
          <div className="operations-form-grid">
            <section><h3>{t.members}</h3>{names(draft.members.map(member => member.displayName || member.id))}</section>
            <section><h3>{t.resources}</h3>{names(draft.resourceIds.map(resourceName))}</section>
            {!!removed.length && <section><h3>{t.removed}</h3>{names(removed)}</section>}
            {!!detached.length && <section><h3>{t.detached}</h3>{names(detached.map(resourceName))}</section>}
          </div>
        </section>}
        {review && <div className="booking-roster-footer">
          <Button variant="ghost" isDisabled={busy || uncertainCreate} onPress={() => setReview(false)}>{messages.edit}</Button>
          <Button isDisabled={unavailable} onPress={() => void save()}>{t.confirm}</Button>
        </div>}
      </AdminSectionCard>}
    </div>
    {unsaved.dialog}
  </section>
}
