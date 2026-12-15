import { Button, Menu, Select, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { ArrowUpDown, Building2, CarFront, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import type { MembershipDirectoryUser } from '../../lib/api'
import { displayAccountName } from '../../lib/account-display'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { hasPermission } from '../../lib/access-control'
import type { OperationsResource, ResourceReservation } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { BookingAttentionPanel } from './BookingAttentionPanel'
import { attentionCopy } from './booking-attention-copy'
import { bookingDetailCopy } from './booking-detail-copy'
import { OperationNotice } from './operation-feedback'
import { isPendingReview } from './pending-review'
import { ReservationDetail } from './ReservationDetailPage'
import { ReservationInspectDrawer } from './ReservationInspectDrawer'
import { ReservationInterval } from './ReservationInterval'
import { useReservationReview } from './useReservationReview'
import { reservationLabels } from './reservation-labels'
import { queueLabels, reviewExpired, reviewTime } from './reservation-queue'
import { reviewCopy } from './reservation-review-copy'
import { resourceLabels } from './resource-labels'
import { ResourceWorkspaceNav } from './ResourceWorkspaceNav'
import { useReservationClock } from './useReservationClock'
import './reservation-review.css'

const sortFields = ['resource', 'requester', 'purpose', 'time', 'status', 'conflict'] as const
type SortField = typeof sortFields[number]

export function ReservationListPage() {
  const {operationsApi} = useAuth()
  const [params,setParams] = useSearchParams()
  function search(open: boolean) {
    const next = new URLSearchParams(params)
    if (open) next.set('search','1')
    else { next.delete('search'); next.delete('searchView'); next.delete('q') }
    setParams(next)
  }
  if (!('getBookingQueue' in operationsApi)) return <ReservationSearch/>
  return params.has('q') || params.has('search') ? <ReservationSearch onBack={() => search(false)}/> : <BookingAttentionPanel onSearch={() => search(true)}/>
}

function ReservationSearch({onBack}: {onBack?: () => void}) {
  const { api, operationsApi, profile } = useAuth()
  const { locale, messages } = useLocale()
  const labels = reservationLabels[locale]
  const copy = reviewCopy[locale]
  const resourceCopy = resourceLabels[locale]
  const queue = queueLabels[locale]
  const refreshGeneration = useRef(0)
  const [reservations, setReservations] = useState<ResourceReservation[]>([])
  const [resources, setResources] = useState<OperationsResource[]>([])
  const [users, setUsers] = useState<Record<string, MembershipDirectoryUser>>({})
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [loading, setLoading] = useState(true)
  const [lastSaved, setLastSaved] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [sort, setSort] = useState<{key: SortField; direction: SortDirection} | null>(null)
  const [detailGeneration, setDetailGeneration] = useState(0)
  const trigger = useRef<HTMLElement | null>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const [params, setParams] = useSearchParams()
  // Search is a legacy projection. Keep its narrower filters independent of the staff queue.
  const scopeKey = onBack ? 'searchView' : 'view'
  const view = params.get(scopeKey)
  const scope = view === 'all' || view === 'changes' || view === 'queue' ? view : onBack ? 'all' : 'queue'
  const scopes = { all:queue.all, queue:onBack ? attentionCopy[locale].reviewIssues : queue.queue, changes:copy.changes }
  const kind = params.get('kind') || 'all'
  const query = params.get('q') || ''
  const now = useReservationClock(reservations)
  const globalApproval = hasPermission(profile, 'operations:reservations:approve')
  const pending = reservations.filter(item => isPendingReview(item, now, globalApproval))
  const changes = pending.filter(item => item.pendingReschedule)
  const rows = scope === 'all' ? reservations : scope === 'changes' ? changes : pending
  const resourceById = new Map(resources.map(resource => [resource.id, resource]))
  const resourceKind = (item: ResourceReservation) => item.resourceKind ?? resourceById.get(item.resourceId)?.kind
  const scoped = rows.filter(item => kind === 'all' || kind === resourceKind(item))
  const [lookupFailed,setLookupFailed] = useState(false)
  const term = query.trim().toLocaleLowerCase(locale)
  useEffect(() => {
    setLookupFailed(false)
    setUsers({})
    if (term.length < 2) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void api.listMembershipDirectoryUsers({search: term, perPage: 30, signal: controller.signal}).then(({users}) => {
        if (!controller.signal.aborted) setUsers(Object.fromEntries(users.map(user => [user.id,user])))
      }).catch(() => { if (!controller.signal.aborted) setLookupFailed(true) })
    },250)
    return () => { window.clearTimeout(timer); controller.abort() }
  },[api,term])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setReservations([])
    setError(false)
    void Promise.all([operationsApi.listResourceReservations({ signal: controller.signal }), operationsApi.getOperationOptions('reservations', controller.signal)])
      .then(([nextReservations, options]) => {
        if (controller.signal.aborted) return
        setReservations(nextReservations)
        setResources(options.resources)
      }).catch(() => { if (!controller.signal.aborted) setError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [operationsApi,retry])

  const requester = (item: ResourceReservation) => displayAccountName(users[item.requesterUserId], users[item.requesterUserId]?.email || item.requesterUserId)
  const filtered = scoped.filter(item => [item.purpose, resourceById.get(item.resourceId)?.name, item.resourceName, item.requesterUserId, requester(item), users[item.requesterUserId]?.email].some(value => value?.toLocaleLowerCase(locale).includes(term)))
  const sortLabels = { ...labels, status: copy.kind, time: copy.requested, conflict: copy.conflictStatus }
  function changeSort(key: SortField) {
    setSort(current => nextSort(current, key, key === 'time' ? 'desc' : 'asc'))
  }
  function column(key: SortField) {
    return <SortableColumnHeader direction={sort?.key === key ? sort.direction : undefined} onSort={() => changeSort(key)}>{sortLabels[key]}</SortableColumnHeader>
  }
  const visible = sort ? sortTableRows(filtered, item => ({
    resource: resourceById.get(item.resourceId)?.name ?? item.resourceName ?? item.resourceId,
    requester: requester(item), purpose: item.purpose, time: reviewTime(item), status: item.pendingReschedule ? copy.changes : item.status === 'requested' ? copy.newRequest : labels.statuses[item.status], conflict: item.hasConflict ? 1 : 0,
  })[sort.key], sort.direction, locale) : scope !== 'all' ? filtered.sort((a, b) => reviewTime(a) - reviewTime(b)) : filtered

  function updateParam(name: string, value: string) {
    setParams(current => {
      const next = new URLSearchParams(current)
      if (value) next.set(name, value)
      else next.delete(name)
      return next
    }, { replace: true })
    if (name === scopeKey) setSort(null)
    setLastSaved(null)
    setSelected(null)
  }

  function updateReservation(updated: ResourceReservation, changed: boolean) {
    setReservations(current => current.map(item => item.id === updated.id ? updated : item))
    if (!changed) return
    setLastSaved(updated.id)
    setDetailGeneration(value => value + 1)
    const generation = ++refreshGeneration.current
    // A decision can change conflicts on other bookings without changing their versions.
    void operationsApi.listResourceReservations({}).then(refreshed => {
      if (generation !== refreshGeneration.current) return
      setReservations(current => {
        const byId = new Map(current.map(item => [item.id, item]))
        return refreshed.map(latest => {
          const previous = byId.get(latest.id)
          return previous && previous.version > latest.version ? previous : latest
        })
      })
      setError(false)
    }).catch(() => {
      if (generation !== refreshGeneration.current) return
      setReservations([])
      setSelected(null)
      setError(true)
    })
  }
  const controls = useReservationReview(updateReservation)
  function closeDetail() {
    setSelected(null)
    requestAnimationFrame(() => (trigger.current?.isConnected ? trigger.current : searchInput.current)?.focus())
  }

  return <section className="page-stack cms-list-page operations-reservation-list">
    <ResourceWorkspaceNav pendingCount={onBack || loading || error ? null : pending.length}
      action={onBack && <Button variant="outline" onPress={onBack}>{attentionCopy[locale].back}</Button>} />
    {lookupFailed && <p role="status">{attentionCopy[locale].names}</p>}
    {error && <div className="error-notice" role="alert">{labels.error} <Button size="sm" onPress={() => setRetry(value => value + 1)}>{messages.retry}</Button></div>}
    <div className="operations-review-toolbar reservation-review-toolbar">
      <fieldset className="operations-review-scope"><legend className="sr-only">{queue.view}</legend>
        {(['all', 'queue', 'changes'] as const).map(value => <label key={value}><input type="radio" name="reservation-scope" aria-label={scopes[value]} checked={scope === value}
          onChange={() => updateParam(scopeKey,value)} />{scopes[value]} <span>{!loading && !error && (value === 'all' ? reservations.length : value === 'changes' ? changes.length : pending.length)}</span></label>)}
      </fieldset>
      <Menu label={copy.sort} trigger={<Button size="sm" variant="ghost" aria-label={copy.sort}><ArrowUpDown size={16} /></Button>}
        items={sortFields.map(field => ({ id: field, label: sortLabels[field] + (sort?.key === field ? sort.direction === 'asc' ? ' ↑' : ' ↓' : '') }))}
        onAction={field => { const key = sortFields.find(candidate => candidate === field); if (key) changeSort(key) }} />
      <Select hideLabel label={resourceCopy.kind} selectedKey={kind} onSelectionChange={key => updateParam('kind', key === 'all' ? '' : key)}
        items={[{id:'all',label:copy.allTypes},{id:'venue',label:resourceCopy.venue},{id:'vehicle',label:resourceCopy.vehicle}]} />
      <label className="reservation-search"><Search size={17} aria-hidden="true" />
        <input type="search" aria-label={copy.search} placeholder={copy.search} ref={searchInput} value={query} onChange={event => updateParam('q', event.target.value)} />
      </label>
    </div>
    {lastSaved && selected !== lastSaved && !visible.some(item => item.id === lastSaved) && <OperationNotice state="saved" />}
    <div className="reservation-review-layout">
      <div className="reservation-review-items" aria-busy={loading}>
        {loading ? <p role="status">{messages.loading}</p> : !error && !visible.length && <p>{term || kind !== 'all' || (onBack && scope !== 'all') ? copy.noMatch : scope === 'queue' ? queue.empty : labels.empty}</p>}
        {visible.length > 0 && <table className="reservation-review-table" aria-label={queue.view}>
          <thead><tr className="reservation-column-head">
            {column('status')}{column('resource')}{column('requester')}{column('time')}{column('conflict')}<th scope="col" data-sort-excluded="action">{labels.actions}</th>
          </tr></thead>
          <tbody>
        {visible.map(item => {
          const resource = resourceById.get(item.resourceId)
          const expired = reviewExpired(item, now)
          const issue = controls.canReview(item) && item.vehicleReturn?.condition === 'issue' && !item.vehicleReturn.resolvedAt
          const warning = issue ? bookingDetailCopy[locale].attention : expired ? item.pendingReschedule || item.reviewOutcome === 'change_expired' ? queue.changeExpired : queue.expired : null
          const Icon = resourceKind(item) === 'vehicle' ? CarFront : Building2
          const active = item.id === selected
          const action = controls.canReview(item) && isPendingReview(item, now, globalApproval) ? copy.review : labels.view
          function inspect(button: Element | null) {
            if (button instanceof HTMLElement) trigger.current = button
            setSelected(item.id)
          }
          return <tr key={item.id} aria-label={item.purpose} className="reservation-review-item" data-active={active}
            onClick={event => {
              if (!(event.target as Element).closest('button, a, input')) inspect(event.currentTarget.querySelector('button[data-inspect]'))
            }}>
            <td className="reservation-row-status"><StatusBadge tone={warning ? 'warning' : 'neutral'}>{warning || (item.pendingReschedule ? copy.changes : item.status === 'requested' ? copy.newRequest : labels.statuses[item.status])}</StatusBadge></td>
            <td className="reservation-row-resource"><div className="reservation-resource-name"><Icon size={17} aria-hidden="true" /><div><b>{resource?.name ?? item.resourceName ?? item.resourceId}</b><strong>{item.purpose}</strong></div></div></td>
            <td className="reservation-row-requester">{requester(item)}</td>
            <td className="reservation-row-period"><ReservationInterval item={item} zone={resource?.timezone || 'UTC'} /></td>
            <td className="reservation-row-conflict">{item.hasConflict ? <StatusBadge tone="warning">{copy.conflict}</StatusBadge> : item.status === 'requested' || item.pendingReschedule ? copy.clear : '—'}</td>
            <td className="reservation-row-inspect"><Button data-inspect size="sm" variant={scope === 'all' ? 'outline' : 'primary'} aria-expanded={active}
              aria-label={`${action} ${item.purpose}`} onPress={event => inspect(event.target)}>{action}</Button></td>
          </tr>
        })}
          </tbody>
        </table>}
      </div>
      {selected && <ReservationInspectDrawer id={selected} onClose={closeDetail}>
        <ReservationDetail key={selected} id={selected} refreshGeneration={detailGeneration} controls={controls} directory={{ resources, users, reservations }} />
      </ReservationInspectDrawer>}
    </div>
  </section>
}
