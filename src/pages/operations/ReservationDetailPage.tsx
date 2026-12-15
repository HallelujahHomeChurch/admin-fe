import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { Button } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import type { MembershipDirectoryUser } from '../../lib/api'
import { displayAccountName } from '../../lib/account-display'
import type { OperationsResource, ResourceReservation } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { attentionCopy, queueTime } from './booking-attention-copy'
import { reservationLabels } from './reservation-labels'
import { reviewCopy } from './reservation-review-copy'
import { queueLabels, reviewExpired } from './reservation-queue'
import { reservationListPath } from './resource-routes'
import { ResourceBackLink } from './ResourceBackLink'
import { ReservationConflict } from './ReservationConflict'
import { ReservationInterval } from './ReservationInterval'
import { ReservationReviewActions } from './ReservationReviewActions'
import { useReservationReview, type ReviewControls } from './useReservationReview'
import { useReservationClock } from './useReservationClock'
import { VehicleReturnDetail } from './VehicleReturnDetail'
import './reservation-review.css'

export function ReservationDetailPage() {
  const { reservationId } = useParams()
  const { profile } = useAuth()
  const { locale } = useLocale()
  const location = useLocation()
  const [refreshGeneration, setRefreshGeneration] = useState(0)
  const controls = useReservationReview((_updated, changed) => {
    if (changed) setRefreshGeneration(current => current + 1)
  })
  return reservationId ? <section className="page-stack operations-editor">
    <header className="editor-page-header">
      <ResourceBackLink to={reservationListPath + location.search} fromList={Boolean(location.state?.fromReservationList || location.state?.fromResourceSchedule)} />
      <h1>{reservationLabels[locale].details}</h1>
    </header>
    <div className="reservation-inspect-panel"><ReservationDetail key={JSON.stringify([profile?.id, reservationId])} id={reservationId} refreshGeneration={refreshGeneration} controls={controls} /></div>
  </section> : null
}

export function ReservationDetail({ id, controls, directory, onHold, onInvalid, refreshGeneration = 0 }: {
  id: string
  controls: ReviewControls
  refreshGeneration?: number
  onHold?: () => void
  onInvalid?: (id: string, version: number | null) => void
  directory?: { resources: OperationsResource[]; reservations: ResourceReservation[]; users: Record<string, MembershipDirectoryUser> }
}) {
  const { api, operationsApi } = useAuth()
  const { locale, messages } = useLocale()
  const labels = reservationLabels[locale]
  const [read, setRead] = useState<{ item: ResourceReservation; revision: number } | null>(null)
  const revision = controls.revision
  const [resource, setResource] = useState<OperationsResource>()
  const [user, setUser] = useState<MembershipDirectoryUser>()
  const [error, setError] = useState(false)
  const hasDirectory = Boolean(directory)
  const inQueue = controls.row !== undefined
  const [attempt,retry] = useState(0)
  const heading = useRef<HTMLElement>(null)
  const t = attentionCopy[locale]
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const startedAt = revision.current
    if (inQueue) { setRead(null); setUser(undefined) }
    setError(false)
    void operationsApi.getResourceReservation(id, signal).then(async item => {
      if (signal.aborted) return
      if (item.id !== id) {
        onInvalid?.(id,null)
        throw new Error()
      }
      setError(false)
      setRead(current => current && current.item.version > item.version ? current : { item, revision: startedAt })
      await Promise.all([
        api.getMembershipDirectoryUser(item.requesterUserId, signal).then(user => {
          if (!signal.aborted) setUser(user)
        }).catch(() => {}),
        !hasDirectory && !inQueue && operationsApi.getOperationOptions('reservations', signal).then(options => {
          if (!signal.aborted) setResource(options.resources.find(candidate => candidate.id === item.resourceId))
        }).catch(() => {}),
      ])
    }).catch(cause => {
      if (signal.aborted) return
      setError(true)
      if (cause instanceof OperationsApiError && [401,403,404].includes(cause.status)) onInvalid?.(id,null)
    })
    return () => controller.abort()
  }, [api, operationsApi, id, hasDirectory, inQueue, refreshGeneration, revision, attempt, onInvalid])

  const row = controls.row
  useEffect(() => {
    if (!row || !read || !onInvalid) return
    const item = read.item
    const privileged = row.reasons.length || row.availableActions.length || row.noticeState || row.affectedCount
    if (row.resourceId !== item.resourceId || (privileged && item.canReview !== true)) onInvalid(id,null)
    else if (row.version !== item.version) onInvalid(id,Math.max(row.version+1,item.version))
  },[row,read,id,onInvalid])

  const mutation = inQueue ? undefined : controls.results[id]
  const detail = read && mutation && (mutation.item.version > read.item.version ||
    (mutation.item.version === read.item.version && mutation.revision > read.revision)) ? mutation.item : read?.item ?? null
  const now = useReservationClock(detail)
  useEffect(() => {
    if (detail && controls.changed === id) heading.current?.focus()
  }, [controls.changed,id,detail])
  if (error) return <p role="alert" className="error-notice">{labels.error} <Button onPress={() => retry(n => n + 1)}>{messages.retry}</Button></p>
  if (!detail) return <p role="status">{messages.loading}</p>
  const selectedResource = directory?.resources.find(option => option.id === detail.resourceId) ?? resource
  const requester = directory?.users[detail.requesterUserId] ?? user
  const zone = selectedResource?.timezone || (directory ? 'UTC' : 'Asia/Taipei')
  const formatTime = (value: string) => new Date(value).toLocaleString(locale, { timeZone: zone, dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' })
  const expired = reviewExpired(detail, now)
  const copy = reviewCopy[locale]
  const queue = queueLabels[locale]
  const status = expired
    ? detail.pendingReschedule || detail.reviewOutcome === 'change_expired' ? labels.statuses[detail.status] + ' · ' + queue.changeExpired : queue.expired
    : labels.statuses[detail.status]
  return <>
    <header ref={heading} tabIndex={-1} className="reservation-record-heading"><small>{detail.id}</small><h3>{detail.purpose}</h3>
      {detail.pendingReschedule && <span>{copy.changes}</span>}
    </header>
    {controls.changed === id && <p role="alert">{t.changed}</p>}
    {controls.canReview(detail) && controls.row?.reasons.includes('notification_failed') &&
      <p className="error-notice">{t.failed} · {t.follow}</p>}
    {detail.reviewDeadline && !expired && <p>{t.by} {queueTime(detail.reviewDeadline,locale)} GMT+8</p>}
    <dl className="reservation-facts">
      <div><dt>{labels.resource}</dt><dd>{selectedResource?.name ?? detail.resourceName ?? controls.row?.resourceName ?? detail.resourceId}</dd></div>
      <div><dt>{labels.requester}</dt><dd>{displayAccountName(requester, requester?.email || detail.requesterUserId)}</dd></div>
      <div><dt>{labels.status}</dt><dd>{status}</dd></div>
      {!hasDirectory && <>
        <div><dt>{labels.created}</dt><dd>{formatTime(detail.createdAt)}</dd></div>
        <div><dt>{labels.updated}</dt><dd>{formatTime(detail.updatedAt)}</dd></div>
      </>}
    </dl>
    <section className="reservation-detail-period" aria-label={labels.time}>
      {detail.status === 'requested' && <div className="reservation-current-empty"><strong>{copy.effective}</strong><p>{copy.noEffective}</p></div>}
      {!detail.pendingReschedule && <strong>{detail.status === 'requested' ? copy.requested : detail.status === 'approved' ? copy.effective : labels.time}</strong>}
      <ReservationInterval item={detail} zone={zone} />
    </section>
    {detail.hasConflict && <ReservationConflict key={JSON.stringify([detail.id, detail.version])} item={detail} zone={zone} bookings={directory?.reservations} refreshGeneration={refreshGeneration} />}
    <VehicleReturnDetail key={JSON.stringify([id,detail.version,refreshGeneration])} reservation={detail} controls={controls} onHold={onHold} />
    <ReservationReviewActions item={detail} controls={controls} now={now} />
  </>
}
