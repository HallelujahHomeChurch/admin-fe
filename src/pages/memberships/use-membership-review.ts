import { createContext, useContext, useRef, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import type { MembershipQueueItem } from '../../lib/operations-api'

type Decision = MembershipQueueItem['allowedActions'][number]
type Origin = { path: string; id: string; index: number }
type Outcome = { id: string; memberId: string; version: number; checked?: boolean; state: 'busy' | 'unknown' | 'saved' | 'denied' }

export function identifiable(row: MembershipQueueItem) {
  return Boolean((row.displayName?.trim() || row.email?.trim()) && row.churchName?.trim())
}

// Keep navigation and the decision lock across list/detail transitions, never across reviewers.
export function useReview() {
  const { operationsApi, retrySession } = useAuth()
  const [origin, remember] = useState<Origin>()
  const [revision, refresh] = useState(0)
  const [outcome, setOutcome] = useState<Outcome>()
  const [unresolved, setUnresolved] = useState<Outcome[]>([])
  const writing = useRef(false)
  const [queue, setQueue] = useState<{page: number; open: boolean; sort?: { key: 'displayName' | 'email' | 'church'; direction: 'asc' | 'desc' }}>({ page: 1, open: true })
  function blocked(row: MembershipQueueItem) {
    return outcome?.state === 'busy' || (outcome?.state === 'saved' && outcome.id === row.id && outcome.version === row.version)
      || unresolved.some(item => item.id === row.id && item.version === row.version && !item.checked)
  }

  async function decide(row: MembershipQueueItem, action: Decision) {
    if (writing.current || blocked(row) || !identifiable(row) || !row.allowedActions.includes(action)) return
    const { id, version, memberId } = row
    setUnresolved(all => all.filter(item => item.id !== id || item.version !== version))
    writing.current = true
    setOutcome({ id, version, memberId, state: 'busy' })
    let state: Outcome['state'] = 'unknown'
    try {
      const saved = await operationsApi.transitionChurchMembership(id, version, action)
      if (saved.id === id && saved.memberId === memberId && saved.churchOrgUnitId === row.churchOrgUnitId &&
        saved.version === version + 1 && saved.status === (action === 'approve' ? 'active' : 'rejected')) state = 'saved'
    } catch (error) {
      const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0
      if ([401, 403, 409, 412].includes(status)) state = 'denied'
      // A token refresh alone does not prove the reviewer is still the same person.
      if (status === 401 || status === 403) await retrySession()
    } finally {
      writing.current = false
      const result = { id, version, memberId, state }
      setOutcome(result)
      if (state !== 'saved') setUnresolved(all => [...all, result])
      refresh(value => value + 1)
    }
  }

  const [checking, check] = useState(false)
  function recheck() {
    if (writing.current || checking) return
    check(true)
    refresh(value => value + 1)
  }
  // Only a successful, explicitly requested queue read can re-enable a matching
  // row. An absent application is never treated as a successful decision.
  function reviewed(rows: MembershipQueueItem[]) {
    if (!checking) return
    check(false)
    setUnresolved(all => all.map(item => rows.some(row => row.id === item.id && row.memberId === item.memberId &&
      row.version === item.version && identifiable(row) && row.allowedActions.length) ? {...item, checked:true} : item))
  }
  return { queue, setQueue, origin, remember, outcome, revision, decide, blocked, recheck, reviewed, unresolved }
}

export const ReviewContext = createContext<ReturnType<typeof useReview> | null>(null)
export function useMembershipReview() {
  const review = useContext(ReviewContext)
  if (!review) throw new Error('Missing MembershipWorkspace')
  return review
}
