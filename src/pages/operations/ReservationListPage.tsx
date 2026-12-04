import { Button, Menu, Select, StatusBadge } from '@hallelujahhomechurch/ui'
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
import { bookingDetailCopy } from './booking-detail-copy'
import { OperationNotice } from './operation-feedback'
import { isPendingReview } from './pending-review'
import { ReservationDetail } from './ReservationDetailPage'
import { ReservationInspectDrawer } from './ReservationInspectDrawer'
import { ReservationInterval } from './ReservationInterval'
import { ReservationReviewActions } from './ReservationReviewActions'
import { useReservationReview } from './useReservationReview'
import { reservationLabels } from './reservation-labels'
import { queueLabels, reviewExpired, reviewTime } from './reservation-queue'
import { reviewCopy } from './reservation-review-copy'
import { resourceLabels } from './resource-labels'
import { ResourceWorkspaceNav } from './ResourceWorkspaceNav'
import { useReservationClock } from './useReservationClock'
import './reservation-review.css'

const sortFields = ['resource', 'requester', 'purpose', 'time', 'status'] as const
type SortField = typeof sortFields[number]

export function ReservationListPage() {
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
  const [loading, setLoading] = useState(true)
  const [lastSaved, setLastSaved] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [sort, setSort] = useState<{key: SortField; direction: SortDirection} | null>(null)
  const [detailGeneration, setDetailGeneration] = useState(0)
  const trigger = useRef<HTMLElement | null>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const [params, setParams] = useSearchParams()
  const scope = params.get('view') === 'all' ? 'all' : 'queue'
  const kind = params.get('kind') || 'all'
  const query = params.get('q') || ''
  const now = useReservationClock(reservations)
  const globalApproval = hasPermission(profile, 'operations:reservations:approve')
  const pending = reservations.filter(item => isPendingReview(item, now, globalApproval))
  const rows = scope === 'all' ? reservations : pending
  const resourceById = new Map(resources.map(resource => [resource.id, resource]))
  const resourceKind = (item: ResourceReservation) => item.resourceKind ?? resourceById.get(item.resourceId)?.kind
  const scoped = rows.filter(item => kind === 'all' || kind === resourceKind(item))
  const requesterIds = [...new Set(scoped.map(item => item.requesterUserId))].sort().join(',')
  useEffect(() => {
    const controller = new AbortController()
    const ids = requesterIds ? requesterIds.split(',') : []
    void Promise.all(ids.map(async id => {
      try { return [id, await api.getMembershipDirectoryUser(id, controller.signal)] as const }
      catch { return null }
    })).then(entries => {
      if (!controller.signal.aborted) setUsers(current => ({ ...current, ...Object.fromEntries(entries.filter(entry => entry !== null)) }))
    })
    return () => controller.abort()
  }, [api, requesterIds])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(false)
    void Promise.all([operationsApi.listResourceReservations({ signal: controller.signal }), operationsApi.getOperationOptions('reservations', controller.signal)])
      .then(([nextReservations, options]) => {
        if (controller.signal.aborted) return
        setReservations(nextReservations)
        setResources(options.resources)
      }).catch(() => { if (!controller.signal.aborted) setError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [operationsApi])

  const term = query.trim().toLocaleLowerCase(locale)
  const requester = (item: ResourceReservation) => displayAccountName(users[item.requesterUserId], users[item.requesterUserId]?.email || item.requesterUserId)
  const filtered = scoped.filter(item => [item.purpose, item.requesterUserId, requester(item), users[item.requesterUserId]?.email].some(value => value?.toLocaleLowerCase(locale).includes(term)))
  const visible = sort ? sortTableRows(filtered, item => ({
    resource: resourceById.get(item.resourceId)?.name ?? item.resourceName ?? item.resourceId,
    requester: requester(item), purpose: item.purpose, time: reviewTime(item), status: labels.statuses[item.status],
  })[sort.key], sort.direction, locale) : scope === 'queue' ? filtered.sort((a, b) => reviewTime(a) - reviewTime(b)) : filtered

  function updateParam(name: string, value: string) {
    setParams(current => {
      const next = new URLSearchParams(current)
      if (value) next.set(name, value)
      else next.delete(name)
      return next
    }, { replace: true })
    if (name === 'view') setSort(null)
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
    }).catch(() => { if (generation === refreshGeneration.current) setError(true) })
  }
  const controls = useReservationReview(updateReservation)
  function closeDetail() {
    setSelected(null)
    requestAnimationFrame(() => (trigger.current?.isConnected ? trigger.current : searchInput.current)?.focus())
  }

  return <section className="page-stack cms-list-page operations-reservation-list">
    <ResourceWorkspaceNav pendingCount={loading || error ? null : pending.length} />
    {error && <div className="error-notice" role="alert">{labels.error}</div>}
    <div className="operations-review-toolbar reservation-review-toolbar">
      <fieldset className="operations-review-scope"><legend className="sr-only">{queue.view}</legend>
        {(['queue', 'all'] as const).map(value => <label key={value}><input type="radio" name="reservation-scope" aria-label={queue[value]} checked={scope === value}
          onChange={() => updateParam('view', value === 'all' ? 'all' : '')} />{queue[value]} <span>{!loading && !error && (value === 'all' ? reservations.length : pending.length)}</span></label>)}
      </fieldset>
      <Menu label={copy.sort} trigger={<Button size="sm" variant="ghost" aria-label={copy.sort}><ArrowUpDown size={16} /></Button>}
        items={sortFields.map(field => ({ id: field, label: labels[field] + (sort?.key === field ? sort.direction === 'asc' ? ' ↑' : ' ↓' : '') }))}
        onAction={field => { const key = sortFields.find(candidate => candidate === field); if (key) setSort(current => nextSort(current, key, key === 'time' ? 'desc' : 'asc')) }} />
      <Select hideLabel label={resourceCopy.kind} selectedKey={kind} onSelectionChange={key => updateParam('kind', key === 'all' ? '' : key)}
        items={[{id:'all',label:copy.allTypes},{id:'venue',label:resourceCopy.venue},{id:'vehicle',label:resourceCopy.vehicle}]} />
      <label className="reservation-search"><Search size={17} aria-hidden="true" />
        <input type="search" aria-label={copy.search} placeholder={copy.search} ref={searchInput} value={query} onChange={event => updateParam('q', event.target.value)} />
      </label>
    </div>
    {lastSaved && selected !== lastSaved && !visible.some(item => item.id === lastSaved) && <OperationNotice state="saved" />}
    <div className={`reservation-review-layout${selected ? ' inspecting' : ''}`}>
      <div className="reservation-review-items" aria-busy={loading}>
        {loading ? <p role="status">{messages.loading}</p> : !error && !visible.length && <p>{term || kind !== 'all' ? copy.noMatch : scope === 'queue' ? queue.empty : labels.empty}</p>}
        {visible.map(item => {
          const resource = resourceById.get(item.resourceId)
          const expired = reviewExpired(item, now)
          const issue = controls.canReview(item) && item.vehicleReturn?.condition === 'issue' && !item.vehicleReturn.resolvedAt
          const warning = issue ? bookingDetailCopy[locale].attention : expired ? item.pendingReschedule ? queue.changeExpired : queue.expired : item.hasConflict ? copy.conflict : null
          const Icon = resourceKind(item) === 'vehicle' ? CarFront : Building2
          const active = item.id === selected
          function inspect(button: Element | null) {
            if (button instanceof HTMLElement) trigger.current = button
            setSelected(item.id)
          }
          return <article key={item.id} aria-label={item.purpose} className="reservation-review-item" data-active={active}
            onClick={event => {
              if (!(event.target as Element).closest('button, a, input')) inspect(event.currentTarget.querySelector('button[data-inspect]'))
            }}>
            <div className="reservation-item-icon"><Icon size={19} aria-hidden="true" /></div>
            <div className="reservation-item-body">
              <header><strong>{item.purpose}</strong>{warning ? <StatusBadge tone="warning">{warning}</StatusBadge> : <span>{labels.statuses[item.status]}</span>}</header>
              <p>{resource?.name ?? item.resourceName ?? item.resourceId} · {requester(item)} · <ReservationInterval item={item} zone={resource?.timezone || 'UTC'} /></p>
              <div className="reservation-row-actions">
                <Button data-inspect size="sm" variant="ghost" aria-expanded={active} aria-label={`${labels.view} ${item.purpose}`} onPress={event => inspect(event.target)}>{active ? copy.inspecting : labels.view}</Button>
                {!active && <ReservationReviewActions item={item} controls={controls} now={now} />}
              </div>
            </div>
          </article>
        })}
      </div>
      {selected && <ReservationInspectDrawer id={selected} onClose={closeDetail}>
        <ReservationDetail key={selected} id={selected} refreshGeneration={detailGeneration} controls={controls} directory={{ resources, users }} />
      </ReservationInspectDrawer>}
    </div>
  </section>
}
