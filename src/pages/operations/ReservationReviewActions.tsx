import { Button } from '@hallelujahhomechurch/ui'
import type { ResourceReservation } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { bookingLabels } from './booking-policy-labels'
import { OperationNotice } from './operation-feedback'
import { reservationLabels } from './reservation-labels'
import { awaitsReview, reviewExpired } from './reservation-queue'

import type { ReviewControls } from './useReservationReview'

export function ReservationReviewActions({ item, controls, now }: {
  item: ResourceReservation
  controls: ReviewControls
  now: number
}) {
  const { locale } = useLocale()
  const labels = reservationLabels[locale]
  const policy = bookingLabels[locale]
  const state = controls.states[item.id]
  if (!controls.canReview(item)) return null
  const blocked = state === 'pending' || state === 'loading' || state === 'stale' || state === 'reloadFailed'
  const approve = item.pendingReschedule ? policy.approveChange : labels.approve
  const reject = item.pendingReschedule ? policy.rejectChange : labels.reject
  return <>
    <div className="operations-reservation-actions">
      {awaitsReview(item) && <>
        <Button size="sm" isDisabled={blocked || state === 'conflict' || item.hasConflict || reviewExpired(item, now)} aria-label={`${approve} ${item.purpose}`} onPress={() => void controls.run(item, 'approve')}>{approve}</Button>
        <Button size="sm" variant="outline" isDisabled={blocked} aria-label={`${reject} ${item.purpose}`} onPress={() => void controls.run(item, 'reject')}>{reject}</Button>
      </>}
      {item.status === 'approved' && !item.vehicleReturn && <Button size="sm" variant="outline" isDisabled={blocked} aria-label={`${labels.cancel} ${item.purpose}`} onPress={() => void controls.run(item, 'cancel')}>{labels.cancel}</Button>}
    </div>
    <OperationNotice reloadConflict state={state} onReload={() => void controls.run(item, 'reload')} />
  </>
}
