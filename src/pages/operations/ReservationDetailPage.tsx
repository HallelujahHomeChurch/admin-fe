import { useEffect, useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { OperationsResource, ResourceReservation } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { bookingLabels } from './booking-policy-labels'
import { reservationLabels } from './reservation-labels'
import { queueLabels, reviewExpired } from './reservation-queue'
import { reservationListPath } from './resource-routes'
import { ResourceBackLink } from './ResourceBackLink'
import { useReservationClock } from './useReservationClock'
import { VehicleReturnDetail } from './VehicleReturnDetail'

export function ReservationDetailPage() {
  const { reservationId } = useParams()
  const { profile } = useAuth()
  return reservationId ? <ReservationDetail key={JSON.stringify([profile?.id, reservationId])} id={reservationId} /> : null
}

function ReservationDetail({ id }: { id: string }) {
  const { api, operationsApi, profile } = useAuth()
  const { locale, messages } = useLocale()
  const location = useLocation()
  const labels = reservationLabels[locale]
  const [detail, setDetail] = useState<ResourceReservation | null>(null)
  const [resource, setResource] = useState<OperationsResource>()
  const [email, setEmail] = useState('')
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    void operationsApi.getResourceReservation(id, signal).then(async item => {
      if (signal.aborted) return
      setDetail(item)
      await Promise.all([
        api.getMembershipDirectoryUser(item.requesterUserId, signal).then(user => {
          if (!signal.aborted) setEmail(user.email)
        }).catch(() => {}),
        operationsApi.getOperationOptions('reservations', signal).then(options => {
          if (!signal.aborted) setResource(options.resources.find(candidate => candidate.id === item.resourceId))
        }).catch(() => {}),
      ])
    }).catch(() => { if (!signal.aborted) setError(true) })
    return () => controller.abort()
  }, [api, operationsApi, id])

  const zone = resource?.timezone || 'UTC'
  const formatTime = (value: string) => new Date(value).toLocaleString(locale, { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' })
  const now = useReservationClock(detail)
  const queue = queueLabels[locale]
  const status = detail && (reviewExpired(detail, now)
    ? detail.pendingReschedule ? labels.statuses[detail.status] + ' · ' + queue.changeExpired : queue.expired
    : labels.statuses[detail.status])

  return <section className="page-stack operations-editor">
    <header className="editor-page-header">
      <ResourceBackLink to={reservationListPath + location.search} fromList={Boolean(location.state?.fromReservationList)} />
      <h1>{labels.details}</h1>
    </header>
    {error ? <p role="alert" className="error-notice">{labels.error}</p> : !detail ? <p role="status">{messages.loading}</p> : <>
      <dl className="operations-editor-card data-request-facts">
        <div><dt>{labels.resource}</dt><dd>{resource?.name ?? detail.resourceName ?? detail.resourceId}</dd></div>
        <div><dt>{labels.requester}</dt><dd>{email || detail.requesterUserId}</dd></div>
        <div><dt>{labels.purpose}</dt><dd>{detail.purpose}</dd></div>
        <div><dt>{labels.time}</dt><dd>{formatTime(detail.startsAt)} – {formatTime(detail.endsAt)} · {zone}</dd></div>
        {detail.pendingReschedule && <div><dt>{bookingLabels[locale].requestedTime}</dt><dd>{formatTime(detail.pendingReschedule.startsAt)} – {formatTime(detail.pendingReschedule.endsAt)} · {zone}</dd></div>}
        <div><dt>{labels.status}</dt><dd>{status}</dd></div>
        <div><dt>{labels.created}</dt><dd>{formatTime(detail.createdAt)}</dd></div>
        <div><dt>{labels.updated}</dt><dd>{formatTime(detail.updatedAt)}</dd></div>
      </dl>
      <VehicleReturnDetail reservation={detail} canReview={hasPermission(profile, 'operations:reservations:approve') || detail.canReview === true} onUpdated={setDetail} />
    </>}
  </section>
}
