import { Button, DataTableFrame, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { useEffect, useMemo, useRef, useState } from 'react'

import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import { operationFailure, type OperationsResource, type ResourceReservation } from '../../lib/operations-api'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { useLocale } from '../../preferences/locale-context'
import { reservationDetailPath } from './resource-routes'
import { ResourceWorkspaceNav } from './ResourceWorkspaceNav'
import { reservationLabels } from './reservation-labels'
import { bookingDetailCopy } from './booking-detail-copy'
import { bookingLabels } from './booking-policy-labels'
import { awaitsReview, queueLabels, reviewExpired, reviewTime } from './reservation-queue'
import { useReservationClock } from './useReservationClock'
import { OperationNotice, type OperationFeedback } from './operation-feedback'

export function ReservationListPage() {
  const { api, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = reservationLabels[locale]
  const details = bookingDetailCopy[locale]
  const policy = bookingLabels[locale]
  const refreshGeneration = useRef(0)
  const [reservations, setReservations] = useState<ResourceReservation[]>([])
  const [resources, setResources] = useState<OperationsResource[]>([])
  const [users, setUsers] = useState<Record<string, string>>({})
  const [error, setError] = useState(false)
  const [feedback, setFeedback] = useState<Record<string, OperationFeedback | undefined>>({})
  const acting = useRef(new Set<string>())
  const [loading, setLoading] = useState(true)
  const [sort, setSort] = useState<{ key: 'resource' | 'requester' | 'purpose' | 'time' | 'status'; direction: SortDirection } | null>(null)
  const [params, setParams] = useSearchParams()
  const scope = params.get('view') === 'all' ? 'all' : 'queue'
  const now = useReservationClock(reservations)
  const [lastSaved, setLastSaved] = useState<string | null>(null)
  const queue = queueLabels[locale]
  const globalApproval = hasPermission(profile, 'operations:reservations:approve')
  const canReview = (reservation: ResourceReservation) => globalApproval || reservation.canReview === true

  const rows = useMemo(() => scope === 'all' ? reservations : reservations.filter(item =>
    awaitsReview(item) && !reviewExpired(item, now) || (globalApproval || item.canReview) && item.vehicleReturn?.condition === 'issue' && !item.vehicleReturn.resolvedAt
  ), [scope, reservations, now, globalApproval])
  // Directory entries are scoped to visible requester UUIDs; clock ticks need no extra lookup.
  const visibleRequesterIds = [...new Set(rows.map(item => item.requesterUserId))].sort().join(',')
  useEffect(() => {
    const controller = new AbortController()
    const ids = visibleRequesterIds ? visibleRequesterIds.split(',') : []
    setUsers({})
    void Promise.all(ids.map(async id => {
      try { return [id, (await api.getMembershipDirectoryUser(id, controller.signal)).email] as const }
      catch { return null }
    })).then(entries => {
      if (!controller.signal.aborted) setUsers(Object.fromEntries(entries.filter(entry => entry !== null)))
    })
    return () => controller.abort()
  }, [api, visibleRequesterIds])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(false)
    void Promise.all([operationsApi.listResourceReservations({ signal: controller.signal }), operationsApi.getOperationOptions('reservations', controller.signal)])
      .then(([nextReservations, options]) => {
        if (controller.signal.aborted) return
        setReservations(nextReservations)
        setResources(options.resources)
      })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [api, operationsApi])

  function replaceReservation(next: ResourceReservation) {
    setReservations((current) => current.map((item) => item.id === next.id ? next : item))
  }

  async function runAction(reservation: ResourceReservation, success: 'saved' | undefined, onFailure: (error: unknown) => OperationFeedback, action: () => Promise<ResourceReservation>) {
    const id = reservation.id
    if (!canReview(reservation) || acting.current.has(id)) return
    acting.current.add(id)
    setLastSaved(null)
    setFeedback((current) => ({ ...current, [id]: success ? 'pending' : 'loading' }))
    try {
      const updated = await action()
      replaceReservation(updated)
      if (success) {
        setLastSaved(id)
        const generation = ++refreshGeneration.current
        // A decision changes conflicts on other pending requests even when their versions stay unchanged.
        try {
          const refreshed = await operationsApi.listResourceReservations({})
          if (generation === refreshGeneration.current) {
            setReservations(current => {
              const byID = new Map(current.map(item => [item.id, item]))
              return refreshed.map(latest => {
                const item = byID.get(latest.id)
                return item && item.version > latest.version ? item : latest
              })
            })
          }
        } catch { setError(true) }
      }
      setFeedback((current) => ({ ...current, [id]: success }))
    } catch (error) {
      setFeedback((current) => ({ ...current, [id]: onFailure(error) }))
    } finally {
      acting.current.delete(id)
    }
  }

  function transition(reservation: ResourceReservation, action: 'approve' | 'reject' | 'cancel') {
    const state = feedback[reservation.id]
    if (state === 'stale' || state === 'reloadFailed' || (action === 'approve' && reviewExpired(reservation, Date.now()))) return
    return runAction(reservation, 'saved', operationFailure, () => operationsApi[`${action}ResourceReservation`](reservation.id, reservation.version))
  }

  const resourceById = new Map(resources.map((resource) => [resource.id, resource]))
  const visibleReservations = sort ? sortTableRows(rows, (reservation) => ({
    resource: resourceById.get(reservation.resourceId)?.name ?? reservation.resourceId,
    requester: users[reservation.requesterUserId] ?? reservation.requesterUserId, purpose: reservation.purpose,
    time: reviewTime(reservation), status: labels.statuses[reservation.status],
  })[sort.key], sort.direction, locale) : scope === 'queue' ? [...rows].sort((a, b) => reviewTime(a) - reviewTime(b)) : rows
  const header = (key: typeof sort extends { key: infer K } | null ? K : never, label: string, firstDirection: SortDirection = 'asc') => <SortableColumnHeader direction={sort?.key === key ? sort.direction : undefined} onSort={() => setSort((current) => nextSort(current, key, firstDirection))}>{label}</SortableColumnHeader>
  return <section className="page-stack cms-list-page operations-reservation-list"><ResourceWorkspaceNav />{error ? <div className="error-notice" role="alert">{labels.error}</div> : null}<div className="operations-review-toolbar">
    <fieldset className="operations-review-scope"><legend className="sr-only">{queue.view}</legend>
      {(['queue', 'all'] as const).map(value => <label key={value}><input type="radio" name="reservation-scope" checked={scope === value}
        onChange={() => { setParams(value === 'all' ? { view: 'all' } : {}, { replace: true }); setSort(null); setLastSaved(null) }} />{queue[value]}</label>)}
    </fieldset>
    {lastSaved && !visibleReservations.some(item => item.id === lastSaved) && <OperationNotice state="saved" />}
  </div><DataTableFrame className="cms-list-frame"><table className="data-table" aria-busy={loading}><thead><tr>{header('resource', labels.resource)}{header('requester', labels.requester)}{header('purpose', labels.purpose)}{header('time', labels.time, 'desc')}{header('status', labels.status)}<th data-sort-excluded="action">{labels.actions}</th></tr></thead><tbody>
    {visibleReservations.map((reservation) => {
      const state = feedback[reservation.id]
      const blocked = state === 'pending' || state === 'loading' || state === 'stale' || state === 'reloadFailed'
      const zone = resourceById.get(reservation.resourceId)?.timezone || 'UTC'
      const clock = new Intl.DateTimeFormat(locale, {timeZone: zone, dateStyle: 'medium', timeStyle: 'short'})
      const formatTime = (value: string) => {
        const timestamp = Date.parse(value)
        return Number.isFinite(timestamp) ? clock.format(timestamp) : '—'
      }
      const expired = reviewExpired(reservation, now)
      const proposed = reservation.pendingReschedule
      const approve = proposed ? policy.approveChange : labels.approve
      const reject = proposed ? policy.rejectChange : labels.reject
      return <tr key={reservation.id}>
        <td data-label={labels.resource}>{resourceById.get(reservation.resourceId)?.name ?? reservation.resourceId}</td>
        <td data-label={labels.requester}>{users[reservation.requesterUserId] ?? reservation.requesterUserId}</td>
        <td data-label={labels.purpose}><strong>{reservation.purpose}</strong></td>
        <td data-label={labels.time}>{formatTime(reservation.startsAt)} – {formatTime(reservation.endsAt)} · {zone}
          {proposed && <div>{policy.requestedTime} {formatTime(proposed.startsAt)} – {formatTime(proposed.endsAt)}</div>}
        </td>
        <td data-label={labels.status}><StatusBadge tone={reservation.status === 'approved' ? 'success' : reservation.status === 'requested' ? 'warning' : 'neutral'}>{expired && !proposed ? queue.expired : labels.statuses[reservation.status]}</StatusBadge>
          {canReview(reservation) && reservation.vehicleReturn?.condition === 'issue' && !reservation.vehicleReturn.resolvedAt && <div>{details.attention}</div>}
          {expired && proposed && <div>{queue.changeExpired}</div>}{reservation.hasConflict && <div>{policy.conflict}</div>}</td>
        <td>
          <div className="operations-reservation-actions">
            <Link className="text-link" aria-label={`${labels.view} ${reservation.purpose}`} state={{ fromReservationList: true }} to={{ pathname: reservationDetailPath(reservation.id), search: params.toString() }}>{labels.view}</Link>
            {canReview(reservation) && (reservation.status === 'requested' || proposed) ? <>
              {!expired && <Button size="sm" isDisabled={blocked || reservation.hasConflict} aria-label={`${approve} ${reservation.purpose}`} onPress={() => void transition(reservation, 'approve')}>{approve}</Button>}
              <Button size="sm" isDisabled={blocked} variant="danger" aria-label={`${reject} ${reservation.purpose}`} onPress={() => void transition(reservation, 'reject')}>{reject}</Button>
            </> : null}
            {canReview(reservation) && reservation.status === 'approved' && !reservation.vehicleReturn ? <Button size="sm" isDisabled={blocked} variant="danger" aria-label={`${labels.cancel} ${reservation.purpose}`} onPress={() => void transition(reservation, 'cancel')}>{labels.cancel}</Button> : null}
          </div>
          <OperationNotice state={state} onReload={() => void runAction(reservation, undefined, () => 'reloadFailed', () => operationsApi.getResourceReservation(reservation.id))} />
        </td>
      </tr>
    })}
    {!loading && !error && !visibleReservations.length ? <tr><td className="empty-table-cell" colSpan={6}>{scope === 'queue' ? queue.empty : labels.empty}</td></tr> : null}
  </tbody></table></DataTableFrame>
  </section>
}
