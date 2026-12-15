import type { ResourceReservation } from '../../lib/operations-api'
import { awaitsReview, reviewExpired } from './reservation-queue'

export function mayReview(item: ResourceReservation, globalApproval: boolean) {
  return item.canReview === true || (item.canReview === undefined && item.availableActions === undefined && globalApproval)
}

export function needsDecision(item: ResourceReservation, now: number) {
  return awaitsReview(item) && !reviewExpired(item, now) &&
    (item.availableActions === undefined || item.availableActions.some(action => action === 'approve' || action === 'reject'))
}

export function isPendingReview(item: ResourceReservation, now: number, globalApproval: boolean) {
  return needsDecision(item, now) ||
    (mayReview(item, globalApproval) && item.vehicleReturn?.condition === 'issue' && !item.vehicleReturn.resolvedAt)
}

export function hasHandoffIssue(item: ResourceReservation) {
  return item.canReview === true && item.resourceKind === 'vehicle' &&
    (item.handoffState === 'issue' || item.handoffState === 'return_unconfirmed')
}
