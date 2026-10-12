import { Button } from '@hallelujahhomechurch/ui'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import type { EntitlementBatch, EntitlementBatchOptions } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { MemberFeatureGrantDialog } from './MemberFeatureGrantDialog'
import { grantCopy } from './member-feature-grant-copy'

const opaqueId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const confirmationKey = (value: EntitlementBatch) => `entitlement-batch-confirm-${value.id}-${value.version}`
function readPending(key: string): string[] {
  try { const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string' && opaqueId.test(id)))] : [] } catch { return [] }
}
function savePending(key: string, ids: string[]) { try { if (ids.length) localStorage.setItem(key, JSON.stringify(ids)); else localStorage.removeItem(key) } catch { /* Recovery is unavailable when browser storage is disabled. */ } }

export function MemberFeatureGrantAction({ churchId }: { churchId?: string }) {
  const { profile } = useAuth()
  return profile?.id ? <ActorFeatureGrantAction key={profile.id} actorId={profile.id} churchId={churchId} /> : null
}

function ActorFeatureGrantAction({ actorId, churchId }: { actorId: string; churchId?: string }) {
  const { operationsApi } = useAuth(); const { locale } = useLocale(); const labels = grantCopy[locale]
  const [params, setParams] = useSearchParams()
  const storageKey = `hhc:feature-grants:${actorId}`
  const [pending, setPending] = useState(() => readPending(storageKey))
  const [unresolved, setUnresolved] = useState(() => new Set(pending))
  const [options, setOptions] = useState<EntitlementBatchOptions | null>(null)
  const [open, setOpen] = useState(false); const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<'' | 'processing' | 'completed' | 'incomplete' | 'checking' | 'unknown' | 'permission'>('')
  const [submissionError, setSubmissionError] = useState('')
  const alive = useRef(true); const activeSubmission = useRef(''); const busy = useRef(new Set<string>())
  const incomplete = useRef(false)
  const denied = useRef(false); const pendingRef = useRef(pending); pendingRef.current = pending
  const initialParams = useRef({ open: params.get('grantFeature') === '1', churchId: params.get('churchId') ?? undefined, id: params.get('grantJob') ?? '' })
  const initialChurch = churchId ?? initialParams.current.churchId
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const remember = useCallback((id: string) => {
    const previous = [...readPending(storageKey), ...pendingRef.current]
    if (!previous.length) incomplete.current = false
    const ids = [...new Set([...previous, id])]
    savePending(storageKey, ids); pendingRef.current = ids; setPending(ids)
    setUnresolved(value => new Set([...value, id]))
  }, [storageKey])
  const forget = useCallback((id: string) => {
    const ids = [...new Set([...readPending(storageKey), ...pendingRef.current])].filter(value => value !== id)
    savePending(storageKey, ids); pendingRef.current = ids; setPending(ids)
    setUnresolved(value => new Set([...value].filter(key => key !== id)))
  }, [storageKey])
  const deny = useCallback(() => {
    denied.current = true; setOptions(null); setOpen(false); setSubmitting(false); activeSubmission.current = ''; setSubmissionError(''); setFeedback('permission')
    savePending(storageKey, []); pendingRef.current = []; setPending([]); setUnresolved(new Set())
  }, [storageKey])
  useEffect(() => {
    const controller = new AbortController()
    operationsApi.getEntitlementBatchOptions(controller.signal).then(value => { if (!controller.signal.aborted && !denied.current) { setOptions(value); if (initialParams.current.open) setOpen(true) } }).catch(cause => { if (!controller.signal.aborted && cause instanceof OperationsApiError && cause.status === 403) deny() })
    return () => controller.abort()
  }, [operationsApi, deny])
  const receive = useCallback((value: EntitlementBatch) => {
    if (!alive.current || denied.current) return
    if (value.status === 'preview' && value.executionState !== 'stopped') { setFeedback('checking'); return }
    setUnresolved(current => new Set([...current].filter(id => id !== value.id)))
    if (activeSubmission.current === value.id) { activeSubmission.current = ''; setSubmitting(false); setOpen(false); setSubmissionError('') }
    if (value.status === 'completed' || value.status === 'expired' || value.executionState === 'stopped') {
      forget(value.id)
      if (value.executionState === 'stopped' || value.status !== 'completed' || value.counts.failed || value.counts.skippedChanged || value.counts.pending) incomplete.current = true
      setFeedback(incomplete.current ? 'incomplete' : pendingRef.current.length ? 'processing' : 'completed')
    } else setFeedback('processing')
  }, [forget])
  useEffect(() => {
    const initial = initialParams.current
    const controller = new AbortController()
    if (opaqueId.test(initial.id)) {
      void operationsApi.getEntitlementBatch(initial.id, controller.signal).then(value => {
        if (controller.signal.aborted || denied.current || value.id !== initial.id) return
        // Old preview bookmarks never authorized Confirm; only recover their status.
        if (value.status === 'preview') setFeedback('incomplete')
        else { if (value.status === 'confirmed') remember(value.id); receive(value) }
      }).catch(cause => { if (!controller.signal.aborted) { if (cause instanceof OperationsApiError && cause.status === 403) deny(); else setFeedback('unknown') } })
    }
    return () => controller.abort()
  }, [operationsApi, remember, receive, deny])
  useEffect(() => {
    if (params.has('grantFeature') || params.has('grantJob')) { const next = new URLSearchParams(params); next.delete('grantFeature'); next.delete('grantJob'); next.delete('churchId'); setParams(next, { replace: true }) }
  }, [params, setParams])
  const failed = useCallback((cause: unknown, id: string) => {
    if (!alive.current || denied.current) return
    if (cause instanceof OperationsApiError && cause.status === 403) { deny(); return }
    if (cause instanceof OperationsApiError && [400, 404, 409, 410, 412].includes(cause.status)) {
      forget(id); incomplete.current = true; setFeedback('incomplete')
      if (activeSubmission.current === id) { activeSubmission.current = ''; setOpen(false); setSubmitting(false) }
    } else { setUnresolved(value => new Set([...value, id])); setFeedback('checking'); if (activeSubmission.current === id) setSubmissionError(labels.checking) }
  }, [deny, forget, labels.checking])
  useEffect(() => {
    if (!pending.length || denied.current) return
    const controller = new AbortController(); let attempts = 0; let timer: number
    async function poll() {
      await Promise.all(pending.map(async id => {
        if (busy.current.has(id)) return
        busy.current.add(id)
        try {
          let value = await operationsApi.getEntitlementBatch(id, controller.signal)
          if (controller.signal.aborted || denied.current) return
          if (value.id !== id) throw new OperationsApiError(502, 'invalid_response')
          // A stored ID records an attempted Confirm. Replaying an immutable preview keeps the original operation identity.
          if (value.status === 'preview' && value.executionState !== 'stopped') value = await operationsApi.confirmEntitlementBatch(id, value.version, confirmationKey(value))
          if (!controller.signal.aborted) receive(value)
        } catch (cause) { if (!controller.signal.aborted) failed(cause, id) }
        finally { busy.current.delete(id) }
      }))
      if (!controller.signal.aborted) {
        if (++attempts < 60) timer = window.setTimeout(() => void poll(), 2000)
        else { setFeedback('unknown'); if (activeSubmission.current) { activeSubmission.current = ''; setOpen(false); setSubmitting(false) } }
      }
    }
    void poll()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [operationsApi, pending, receive, failed])
  async function confirm(snapshot: EntitlementBatch) {
    if (activeSubmission.current || denied.current || !opaqueId.test(snapshot.id)) return
    activeSubmission.current = snapshot.id; busy.current.add(snapshot.id); setSubmitting(true); setSubmissionError(''); remember(snapshot.id)
    try {
      const value = await operationsApi.confirmEntitlementBatch(snapshot.id, snapshot.version, confirmationKey(snapshot))
      if (value.id !== snapshot.id) throw new OperationsApiError(502, 'invalid_response')
      receive(value)
    } catch (cause) { failed(cause, snapshot.id) }
    finally { busy.current.delete(snapshot.id) }
  }
  const allowed = options && options.entitlementCodes.length > 0 && options.audienceKinds.length > 0 && (!initialChurch || options.audienceKinds.includes('church') && options.units.some(unit => unit.id === initialChurch && unit.kind === 'church' && unit.entitlementCodes.length > 0))
  return <div className="member-feature-grant-action">
    {allowed ? <Button variant="outline" isDisabled={submitting || unresolved.size > 0} onPress={() => { setSubmissionError(''); setOpen(true) }}>{labels.title}</Button> : null}
    {feedback ? <p role={feedback === 'permission' ? 'alert' : 'status'} className={feedback === 'permission' ? 'error-notice' : 'muted-copy'}>{labels[feedback]}</p> : null}
    {open && allowed ? <MemberFeatureGrantDialog options={options} churchId={initialChurch} submitting={submitting} submissionError={submissionError} onClose={() => setOpen(false)} onDenied={deny} onConfirm={snapshot => void confirm(snapshot)} /> : null}
  </div>
}
