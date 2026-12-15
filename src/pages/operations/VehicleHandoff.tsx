import { Button } from '@hallelujahhomechurch/ui'
import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import type { HandoffReason, ResourceReservation } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { attentionCopy, queueTime } from './booking-attention-copy'
import { hasHandoffIssue } from './pending-review'
import { ReservationInterval } from './ReservationInterval'
import { reservationLabels } from './reservation-labels'
import type { ReviewControls } from './useReservationReview'
import './booking-attention.css'

type Props = {item:ResourceReservation; controls:ReviewControls; pending:boolean}

export function VehicleHandoff({item,controls,pending}: Props) {
  const {locale} = useLocale()
  const t = attentionCopy[locale]
  const [reason,setReason] = useState<HandoffReason>()
  if (item.handoffState === 'confirmed_by_staff') return <p>{t.verified}
    {item.handoffReason && ' · '+t[item.handoffReason]}
    {item.handoffConfirmedAt && ' · '+queueTime(item.handoffConfirmedAt,locale)}
    {item.handoffConfirmedBy && ' · '+item.handoffConfirmedBy}</p>
  if (item.handoffState !== 'return_unconfirmed') return null
  return <section className="reservation-return-report">
    <h3>{t.missing}</h3>
    {controls.allowed(item,'confirm-handoff') && <>
      <div className="booking-impact">{(['returned_verified','unused_verified'] as const).map(key =>
        <label key={key}><input type="radio" name="handoff-reason" checked={reason === key} disabled={pending}
          onChange={() => setReason(key)}/>{t[key]}</label>)}</div>
      <Button isDisabled={!reason || pending} onPress={() => void controls.run(item,'confirm-handoff',reason)}>{t.confirm}</Button>
    </>}
    <AffectedBookings item={item} pending={pending} controls={controls}/>
  </section>
}

export function AffectedBookings({item,controls,pending}: {item:ResourceReservation; controls?:ReviewControls; pending?:boolean}) {
  const {operationsApi} = useAuth()
  const {locale,messages} = useLocale()
  const t = attentionCopy[locale]
  const labels = reservationLabels[locale]
  const [attempt,retry] = useState(0)
  const [records,setRecords] = useState<ResourceReservation[] | 'error'>()
  // Require a scoped queue item or an explicit handoff projection from the new API.
  // A legacy revision may silently ignore unknown query parameters.
  const row = controls?.row
  const readable = row === undefined ? hasHandoffIssue(item) : item.canReview === true && row?.reservationId === item.id &&
    row.version === item.version && row.resourceId === item.resourceId && row.kind === 'vehicle' &&
    row.reasons.some(reason => ['vehicle_issue','return_unconfirmed','handoff_soon'].includes(reason))
  useEffect(() => {
    if (!readable) return
    const controller = new AbortController()
    setRecords(undefined)
    void operationsApi.listResourceReservations({affectedBy:item.id,signal:controller.signal}).then(results => {
      if (controller.signal.aborted) return
      setRecords(results.filter(target => target.id !== item.id && target.resourceId === item.resourceId &&
        target.canReview === true && target.availableActions !== undefined && !target.handoffConfirmedAt && (target.status === 'requested' || target.status === 'approved') && !target.vehicleReturn))
    }).catch(() => { if (!controller.signal.aborted) setRecords('error') })
    return () => controller.abort()
  },[operationsApi,readable,item.id,item.resourceId,attempt])
  if (!readable) return null
  return <>
    {controls && <h3>{t.affected}</h3>}
    {!records ? <p role="status">{messages.loading}</p> : records === 'error'
      ? <p role="alert">{labels.error} <Button variant="outline" onPress={() => retry(n => n+1)}>{messages.retry}</Button></p>
      : !records.length ? <p>{t.none}</p>
      : <ul className="booking-impact">{records.map(target =>
        <li key={target.id}>
          <strong>{target.purpose}</strong>
          <span>{labels.statuses[target.status]}</span>
          <ReservationInterval item={target} zone="Asia/Taipei"/>
          {target.status === 'approved' && controls?.allowed(item,'notify-affected') && (
            controls.wasQueued(item,target) ? <p role="status">{t.queued}</p> :
              <Button variant="outline" aria-label={t.notify+' '+target.purpose} isDisabled={pending}
                onPress={() => void controls.run(item,'notify-affected',target)}>{t.notify}</Button>
          )}
        </li>)}</ul>}
  </>
}
