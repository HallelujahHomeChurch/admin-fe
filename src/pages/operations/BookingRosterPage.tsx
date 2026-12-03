import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { Button, DataTableFrame, SortableColumnHeader } from '@hallelujahhomechurch/ui'
import { ArrowLeft, ClipboardCheck, Pencil, Plus, Save } from 'lucide-react'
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
import { ResourceBackLink } from './ResourceBackLink'
import { resourceListReturn } from './resource-routes'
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
  const editorOrigin = { rosterListKey: locationKey, resourceSearch: state?.resourceSearch }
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
      const [page, detail] = await Promise.all([
        operationsApi.listBookingRosters(controller.signal),
        rosterId && rosterId !== 'new' ? operationsApi.getBookingRoster(rosterId, controller.signal) : null,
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
      if (state?.rosterListKey) {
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

  if (!rosterId) {
    return <section className="page-stack cms-list-page booking-roster-list">
      <header className="editor-page-header">
        <ResourceBackLink to={resourceListReturn(state?.resourceSearch ?? '')} fromList={Boolean(state?.fromResourceList)} label={t.back} />
        <h1 className="editor-page-title" ref={heading} tabIndex={-1}>{t.title}</h1>
        <div className="editor-header-actions">
          <Link aria-label={t.create} className="hhc-button hhc-button--primary hhc-button--md mobile-icon-action" state={editorOrigin} to={listPath + '/new' + listSearch}>
            <Plus size={17} aria-hidden="true" /><span className="mobile-action-label">{t.create}</span>
          </Link>
        </div>
      </header>
      <OperationNotice state={feedback ?? ((state?.rosterSaved || savedListKey === locationKey) ? 'saved' : null)} onReload={load} />
      <RosterTable items={catalog?.items} loading={feedback === 'loading'} listSearch={listSearch} editorOrigin={editorOrigin} />
    </section>
  }

  const resources = new Map([...(original?.resources ?? []), ...(catalog?.resources ?? [])].map(item => [item.id, item.name]))
  const eligible = new Set(catalog?.resources.map(item => item.id))
  const resourceName = (id: string) => eligible.has(id) ? resources.get(id) ?? id : `${resources.get(id) ?? id} (${t.paused})`
  const paused = original?.resourceIds.some(id => !eligible.has(id))
  const unavailable = busy || feedback === 'stale' || feedback === 'loading' || feedback === 'reloadFailed' || feedback === 'conflict'
  const originalNames = new Map(original?.members.map(member => [member.id, member.displayName]))
  const removed = original?.memberIds.filter(id => !memberIds.includes(id)).map(id => originalNames.get(id)?.trim() || id) ?? []
  const detached = original?.resources.filter(item => !draft.resourceIds.includes(item.id)) ?? []
  const names = (values: string[]) => values.length ? <ul>{values.map((value, index) => <li key={index}>{value}</li>)}</ul> : <p>{t.none}</p>

  return <section className="page-stack booking-roster-editor">
    <header className="editor-page-header">
      {review ? <Button aria-label={messages.edit} variant="ghost" isDisabled={busy || uncertainCreate} onPress={() => setReview(false)}>
        <ArrowLeft size={17} aria-hidden="true" />{messages.edit}
      </Button> : <ResourceBackLink to={returnTo} fromList={Boolean(state?.rosterListKey)} />}
      <h1 ref={heading} className="editor-page-title" tabIndex={-1}>{review ? t.reviewTitle : rosterId === 'new' ? t.create : original?.name ?? t.title}</h1>
      <div className="editor-header-actions">
        {review ? <Button aria-label={t.confirm} className="mobile-icon-action" isDisabled={unavailable} onPress={() => void save()}>
          <Save size={16} aria-hidden="true" /><span className="mobile-action-label">{t.confirm}</span>
        </Button> : <Button aria-label={t.review} className="mobile-icon-action" form="booking-roster-editor" type="submit" isDisabled={!dirty || unavailable}>
          <ClipboardCheck size={16} aria-hidden="true" /><span className="mobile-action-label">{t.review}</span>
        </Button>}
      </div>
    </header>
    {uncertainCreate && feedback === 'failed' && <p role="alert">{t.retryCreate}</p>}
    <OperationNotice state={uncertainCreate && feedback === 'failed' ? null : feedback} reloadConflict onReload={reloadAfterFailure} />
    {catalog && !review && <form id="booking-roster-editor" className="operations-editor-form" onSubmit={event => {
      event.preventDefault()
      if (dirty && !unavailable && draft.name.trim()) setReview(true)
    }}>
      <fieldset disabled={unavailable}>
        <section className="operations-editor-card">
          <label className="operations-field">{t.name}<input type="text" name="rosterName" required maxLength={100} pattern=".*\S.*" value={draft.name}
            onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
        </section>
        <section className="operations-editor-card">
          <BookingMemberPicker legend={t.members} members={draft.members} disabled={unavailable} search={search}
            onChange={members => setDraft({ ...draft, members })} />
        </section>
        <section className="operations-editor-card">
          <fieldset className="booking-roster-group"><legend>{t.resources}</legend><p>{t.eligible}</p>
            {paused && <p>{t.pausedHelp}</p>}
            {[...resources.keys()].map(id => <label className="booking-resource-option" key={id}>
              <input type="checkbox" name="rosterResources" checked={draft.resourceIds.includes(id)} onChange={event => setDraft({ ...draft, resourceIds: event.target.checked
                ? [...draft.resourceIds, id] : draft.resourceIds.filter(value => value !== id) })} /> {resourceName(id)}
            </label>)}
          </fieldset>
        </section>
      </fieldset>
    </form>}
    {review && <section className="operations-editor-card">
      <h2>{draft.name.trim()}</h2><p>{t.impact}</p>
      <div className="operations-form-grid">
        <section><h3>{t.members}</h3>{names(draft.members.map(member => member.displayName || member.id))}</section>
        <section><h3>{t.resources}</h3>{names(draft.resourceIds.map(resourceName))}</section>
        {!!removed.length && <section><h3>{t.removed}</h3>{names(removed)}</section>}
        {!!detached.length && <section><h3>{t.detached}</h3>{names(detached.map(item => item.name))}</section>}
      </div>
    </section>}
    {unsaved.dialog}
  </section>
}

function RosterTable({ items, loading, listSearch, editorOrigin }: { items?: RosterList['items']; loading: boolean; listSearch: string; editorOrigin: { rosterListKey: string; resourceSearch?: string } }) {
  const { locale, messages } = useLocale()
  const t = rosterLabels[locale]
  const { state } = useLocation()
  const [params, setParams] = useSearchParams()
  const sortKey = (['name', 'memberCount'] as const).find(key => key === params.get('sort'))
  const direction = params.get('direction') === 'desc' ? 'desc' : 'asc'
  function changeSort(key: 'name' | 'memberCount') {
    const sort = nextSort(sortKey ? { key: sortKey, direction } : null, key)
    const next = new URLSearchParams(params)
    next.set('sort', sort.key)
    next.set('direction', sort.direction)
    setParams(next, { replace: true, state })
  }
  const query = new URLSearchParams(listSearch).get('q')?.trim().toLocaleLowerCase(locale)
  const filtered = query ? items?.filter(item => item.name.toLocaleLowerCase(locale).includes(query)) : items
  const sorted = filtered && sortKey ? sortTableRows(filtered, item => item[sortKey], direction, locale) : filtered
  return <DataTableFrame className="cms-list-frame">
    <table aria-label={t.title} aria-busy={loading} className="data-table booking-roster-table">
      <thead><tr>
        {(['name', 'memberCount'] as const).map(key => <SortableColumnHeader key={key} direction={sortKey === key ? direction : undefined}
          onSort={() => changeSort(key)}>{t[key]}</SortableColumnHeader>)}
        <th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{messages.edit}</span></th>
      </tr></thead>
      <tbody>
        {sorted?.map(item => <tr key={item.id}>
          <td data-column-kind="primary"><strong>{item.name}</strong></td><td>{item.memberCount}</td>
          <td className="data-table-actions"><div className="table-row-actions">
            <Link aria-label={`${messages.edit} ${item.name}`} className="table-icon-action" state={editorOrigin} to={`${listPath}/${encodeURIComponent(item.id)}${listSearch}`}>
              <Pencil size={16} aria-hidden="true" />
            </Link>
          </div></td>
        </tr>)}
        {sorted?.length === 0 && <tr><td className="empty-table-cell" colSpan={3}>{query ? t.noMatches : t.empty}</td></tr>}
      </tbody>
    </table>
  </DataTableFrame>
}
