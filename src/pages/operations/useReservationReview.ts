import { useRef, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import { operationFailure, type ResourceReservation } from '../../lib/operations-api'
import type { OperationFeedback } from './operation-feedback'
import { reviewExpired } from './reservation-queue'

type Decision = 'approve' | 'reject' | 'cancel' | 'reload' | 'resolve-return' | 'release-return'
type UpdateReservation = (record: ResourceReservation, changed: boolean) => void

export function useReservationReview(onUpdated: UpdateReservation) {
  const { operationsApi, profile } = useAuth()
  const inFlight = useRef(new Set<string>())
  // A response from a read started before a mutation must not restore older data,
  // including return metadata and conflict flags which can change at the same version.
  const revision = useRef(0)
  const [results, setResults] = useState<Record<string, { item: ResourceReservation; revision: number }>>({})
  const [states, setStates] = useState<Record<string, OperationFeedback | undefined>>({})
  const canReview = (item: ResourceReservation) => hasPermission(profile, 'operations:reservations:approve') || item.canReview === true

  async function run(item: ResourceReservation, decision: Decision) {
    const { id, version } = item
    if (!canReview(item) || inFlight.current.has(id)) return
    if (decision !== 'reload' && (states[id] === 'stale' || states[id] === 'reloadFailed')) return
    if (decision === 'approve' && (states[id] === 'conflict' || item.hasConflict || reviewExpired(item, Date.now()))) return
    if (decision === 'resolve-return' && (item.vehicleReturn?.condition !== 'issue' || item.vehicleReturn.resolvedAt)) return
    if (decision === 'release-return' && (!item.vehicleReturn || item.vehicleReturn.releasedAt || Date.parse(item.endsAt) <= Date.now())) return
    inFlight.current.add(id)
    setStates(current => ({ ...current, [id]: decision === 'reload' ? 'loading' : 'pending' }))
    try {
      let updated: ResourceReservation
      if (decision === 'reload') updated = await operationsApi.getResourceReservation(id)
      else if (decision === 'resolve-return' || decision === 'release-return') updated = await operationsApi.finishReturnAction(id, decision)
      else updated = await operationsApi[`${decision}ResourceReservation`](id, version)
      const result = { item: updated, revision: ++revision.current }
      setResults(current => ({ ...current, [id]: result }))
      onUpdated(updated, decision !== 'reload')
      setStates(current => ({ ...current, [id]: decision === 'reload' ? undefined : 'saved' }))
    } catch (error) {
      setStates(current => ({ ...current, [id]: decision === 'reload' ? 'reloadFailed' : operationFailure(error) }))
    } finally {
      inFlight.current.delete(id)
    }
  }

  return { canReview, run, states, results, revision }
}

export type ReviewControls = ReturnType<typeof useReservationReview>
