import { AlertDialog, Button } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import { MediaSyncApiError, type MediaBindingMutation, type MediaBindingStatus, type MediaSyncApi } from '../../lib/media-sync-api'
import { useLocale } from '../../preferences/locale-context'

type Attempt = { mutation: MediaBindingMutation; key: string }

export function BindingControls({ collectionId, api, onChanged, onControlsEnabled }: { collectionId: string; api: MediaSyncApi; onChanged: () => void; onControlsEnabled?: (enabled: boolean) => void }) {
  const { messages } = useLocale()
  const [state, setState] = useState<MediaBindingStatus | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [actionError, setActionError] = useState<'unknown' | 'conflict' | null>(null)
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [busy, setBusy] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const mounted = useRef(false)
  const mutating = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      if (controller.signal.aborted) return
      if (!document.hidden && !mutating.current) {
        try {
          const next = await api.bindingStatus(collectionId, controller.signal)
          if (!controller.signal.aborted && !mutating.current) { setState(next); setLoadError(false); onControlsEnabled?.(next.controlsEnabled && next.binding?.state === 'active') }
        } catch {
          if (!controller.signal.aborted) { setState(null); setLoadError(true); onControlsEnabled?.(false) }
        }
      }
      if (!controller.signal.aborted) timer = setTimeout(() => void load(), 15_000)
    }
    setState(null); onControlsEnabled?.(false)
    void load()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [api, collectionId, refresh, onControlsEnabled])

  async function execute(next: Attempt) {
    if (mutating.current) return
    mutating.current = true; setBusy(true); setAttempt(next); setActionError(null)
    try {
      await api.mutateBinding(collectionId, next.mutation, next.key)
      if (!mounted.current) return
      setAttempt(null); setRefresh(value => value + 1); onChanged()
    } catch (error) {
      if (!mounted.current) return
      if (error instanceof MediaSyncApiError && [400, 401, 403, 404, 409].includes(error.status)) {
        setAttempt(null); setActionError('conflict'); setRefresh(value => value + 1)
      } else setActionError('unknown')
    } finally {
      mutating.current = false
      if (mounted.current) setBusy(false)
    }
  }
  function change(action: 'pause' | 'resume' | 'unbind') {
    if (!state?.binding || !state.controlsEnabled) return
    void execute({ mutation: { action, bindingId: state.binding.id, expectedVersion: state.binding.version }, key: crypto.randomUUID() })
  }
  const disabled = busy || Boolean(attempt) || !state?.controlsEnabled
  return <section aria-label={messages.bindingControls} className="media-sync-card-content">
    <div className="media-sync-status-heading">
      <h3>{messages.bindingControls}</h3>
      <Button variant="ghost" isDisabled={busy} onPress={() => setRefresh(value => value + 1)}>{messages.syncRefresh}</Button>
    </div>
    {loadError ? <p role="alert">{messages.bindingLoadError}</p> : !state ? <p role="status">{messages.loading}</p> : null}
    {actionError ? <p role="alert">{actionError === 'conflict' ? messages.bindingConflict : messages.bindingMutationError}</p> : null}
    {attempt && actionError === 'unknown' ? <Button isDisabled={busy} onPress={() => void execute(attempt)}>{messages.bindingRetry}</Button> : null}
    {state ? <>
      <p>{messages[`binding_${state.binding?.state ?? 'unbound'}`]}</p>
      {state.binding?.state === 'admission_revoked' ? <p>{messages.bindingAdmissionHelp}</p> : null}
      <p>{messages.bindingPauseHelp}</p>
      {!state.controlsEnabled ? <p>{messages.bindingControlsUnavailable}</p> : null}
      <div className="media-sync-binding-actions">
        {state.binding?.state === 'active' ? <Button variant="outline" isDisabled={disabled} onPress={() => change('pause')}>{messages.bindingPause}</Button> : null}
        {state.binding?.state === 'paused' ? <Button variant="outline" isDisabled={disabled} onPress={() => change('resume')}>{messages.bindingResume}</Button> : null}
        {state.binding && state.binding.state !== 'unbound' ? <AlertDialog key={`${state.binding.id}:${state.binding.version}`} title={messages.bindingUnbind} description={messages.bindingUnbindHelp} confirmLabel={messages.bindingUnbind} cancelLabel={messages.cancel} confirmVariant="danger" trigger={<Button variant="outline" isDisabled={disabled}>{messages.bindingUnbind}</Button>} onConfirm={() => change('unbind')} /> : null}
        {state.pendingCode ? <Button variant="outline" isDisabled={disabled} onPress={() => void execute({ mutation: { action: 'revoke_code', codeId: state.pendingCode!.id }, key: crypto.randomUUID() })}>{messages.bindingRevokeCode}</Button> : null}
      </div>
      {state.settling.inFlight || state.settling.uncertain ? <div role="status">
        <p>{messages.bindingInFlight}: {state.settling.inFlight} · {messages.bindingUncertain}: {state.settling.uncertain}</p>
        <p>{messages.bindingSettlingHelp}</p>
      </div> : null}
      {state.blockedManualCount ? <p>{messages.bindingManualBlocked}: {state.blockedManualCount}</p> : null}
    </> : null}
  </section>
}
