import { useRef, useState } from 'react'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import { operationFailure, type BookingQueueItem, type HandoffReason, type ResourceReservation } from '../../lib/operations-api'
import type { OperationFeedback } from './operation-feedback'
import { mayReview } from './pending-review'
import { awaitsReview, reviewExpired } from './reservation-queue'

type Decision = 'approve' | 'reject' | 'cancel' | 'resolve-return' | 'release-return' | 'confirm-handoff' | 'notify-affected'
type UpdateReservation = (record: ResourceReservation, changed: boolean) => void

export function useReservationReview(onUpdated: UpdateReservation, row?: BookingQueueItem | null) {
  const { operationsApi, profile } = useAuth()
  const inFlight = useRef(new Set<string>())
  const keys = useRef(new Map<string,string>())
  const revision = useRef(0)
  const [results, setResults] = useState<Record<string, { item: ResourceReservation; revision: number }>>({})
  const [states, setStates] = useState<Record<string, OperationFeedback | undefined>>({})
  const [queued,setQueued] = useState(new Set<string>())
  const [changed,setChanged] = useState<string>()
  const canReview = (item: ResourceReservation) => row === undefined
    ? mayReview(item,hasPermission(profile,'operations:reservations:approve'))
    : item.canReview === true
  function allowed(item: ResourceReservation, decision: Decision) {
    if (!canReview(item)) return false
    if (row !== undefined && (!row || row.reservationId !== item.id || row.resourceId !== item.resourceId ||
        row.version !== item.version || !row.availableActions.some(action => action === decision.replace('-', '_')))) return false
    const result = item.vehicleReturn
    const issue = result?.condition === 'issue' && !result.resolvedAt
    const missing = item.handoffState === 'return_unconfirmed' && !result && !item.handoffConfirmedAt
    if (decision === 'notify-affected') return Boolean(row && (issue || missing))
    if (decision === 'confirm-handoff') return Boolean(row && missing)
    if (decision === 'resolve-return') return issue
    if (decision === 'release-return') return Boolean(result && !issue && !result.releasedAt && (row || Date.parse(item.endsAt) > Date.now()))
    if (item.availableActions !== undefined && !item.availableActions.includes(decision)) return false
    if (decision === 'cancel') return !result && !item.handoffConfirmedAt && (item.status === 'approved' || item.availableActions?.includes('cancel') === true)
    return awaitsReview(item) && !reviewExpired(item,Date.now())
  }

  function notifyId(item: ResourceReservation, target: ResourceReservation) {
    return JSON.stringify([item.id,item.version,target.id,target.version])
  }
  function retryKey(scope: string) {
    const key = keys.current.get(scope) ?? crypto.randomUUID()
    keys.current.set(scope,key)
    return key
  }
  async function run(item: ResourceReservation, decision: Decision | 'reload', choice?: HandoffReason | ResourceReservation) {
    const {id,version} = item
    if (inFlight.current.has(id) || !canReview(item)) return
    const state = states[id]
    if (decision !== 'reload' && (!allowed(item,decision) || state === 'stale' || state === 'reloadFailed')) return
    if (decision === 'approve' && (state === 'conflict' || item.hasConflict)) return
    inFlight.current.add(id)
    const feedback = (value?: OperationFeedback) => setStates(current => ({...current,[id]:value}))
    setChanged(undefined)
    feedback(decision === 'reload' ? 'loading' : 'pending')
    try {
      let updated: ResourceReservation
      if (decision === 'reload') updated = await operationsApi.getResourceReservation(id)
      else if (decision === 'resolve-return' || decision === 'release-return') updated = await operationsApi.finishReturnAction(id, decision)
      else if (decision === 'confirm-handoff') {
        if (typeof choice !== 'string' || !('confirmHandoff' in operationsApi)) throw new Error()
        updated = await operationsApi.confirmHandoff(id,version,choice,retryKey(JSON.stringify([id,version,choice])))
      } else if (decision === 'notify-affected') {
        if (!choice || typeof choice === 'string' || choice.resourceId !== item.resourceId || choice.id === id ||
            choice.status !== 'approved' || choice.canReview !== true || choice.vehicleReturn || !('notifyAffected' in operationsApi)) throw new Error()
        const key = notifyId(item,choice)
        const response = await operationsApi.notifyAffected(id,version,choice.id,choice.version,retryKey(key))
        if (response.queued !== true) throw new Error()
        setQueued(current => new Set([...current,key]))
        feedback()
        return
      } else updated = await operationsApi[`${decision}ResourceReservation`](id, version)
      const result = {item: updated, revision: ++revision.current}
      setResults(current => ({ ...current, [id]: result }))
      onUpdated(updated, decision !== 'reload')
      feedback(decision === 'reload' ? undefined : 'saved')
    } catch (error) {
      const failure = operationFailure(error)
      if (row !== undefined && error instanceof OperationsApiError && [401,403,404,409,412].includes(error.status)) {
        // Refresh both projections. Never reapply a decision to a new version or a different target.
        setChanged(id)
        feedback()
        onUpdated(item,false)
      } else feedback(decision === 'reload' ? 'reloadFailed' : failure)
    } finally {
      inFlight.current.delete(id)
    }
  }

  return { canReview, allowed, run, states, results, revision, row, changed,
    wasQueued: (item:ResourceReservation,target:ResourceReservation) => queued.has(notifyId(item,target)) }
}

export type ReviewControls = ReturnType<typeof useReservationReview>
