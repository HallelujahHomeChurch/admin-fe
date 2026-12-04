import type { ResourceReservation } from '../../lib/operations-api'
import { awaitsReview, reviewExpired } from './reservation-queue'

export function isPendingReview(item: ResourceReservation, now: number, globalApproval: boolean) {
  return (awaitsReview(item) && !reviewExpired(item, now)) ||
    ((globalApproval || item.canReview === true) && item.vehicleReturn?.condition === 'issue' && !item.vehicleReturn.resolvedAt)
}
