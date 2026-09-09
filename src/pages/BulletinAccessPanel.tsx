import { AlertDialog, Button, Switch } from '@hallelujahhomechurch/ui'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { hasPermission } from '../lib/access-control'
import { CmsApiError } from '../lib/cms-api'
import { useLocale } from '../preferences/locale-context'
import { accessCopy, type useBulletinAccess } from './bulletin-access'

export function BulletinAccessPanel({ access }: { access: ReturnType<typeof useBulletinAccess> }) {
  const { cmsApi, profile } = useAuth()
  const { locale } = useLocale()
  const copy = accessCopy[locale]
  const [target, setTarget] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const request = useRef<{ target: boolean; version: number; retry: boolean; key: string } | null>(null)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const state = access.state
  const canChange = hasPermission(profile, 'cms:publish')
  async function mutate(enabled: boolean, retry = false) {
    if (!state || !canChange || busy) return
    const previous = request.current
    const operation = previous && previous.target === enabled && previous.version === state.version && previous.retry === retry
      ? previous : { target: enabled, version: state.version, retry, key: crypto.randomUUID() }
    request.current = operation
    controller.current = new AbortController()
    setBusy(true)
    setFailed(false)
    try {
      const value = await (retry ? cmsApi.retryBulletinAccess(operation.version, operation.key, controller.current.signal)
        : cmsApi.setBulletinAccess(enabled, operation.version, operation.key, controller.current.signal))
      access.accept(value)
      request.current = null
      setTarget(null)
    } catch (error) {
      if (controller.current.signal.aborted) return
      setFailed(true)
      if (error instanceof CmsApiError && error.status === 409) { request.current = null; access.refresh() }
      throw error
    } finally { setBusy(false) }
  }
  return <div className="page-stack">
    <Switch label={copy.label} isSelected={state?.effectiveEnabled ?? false} isDisabled={!canChange || !access.stable || busy} onChange={setTarget} />
    {access.error || failed ? <p role="alert">{copy.error} <Button onPress={access.refresh}>{copy.retry}</Button></p> : null}
    {state?.status === 'enabling' || state?.status === 'disabling' ? <p role="status">{state.requestedEnabled ? copy.enabling : copy.disabling}: {copy.progress} ({state.completed}/{state.total})</p> : null}
    {state?.status === 'failed' ? <p role="alert">{state.requestedEnabled ? copy.enabling : copy.disabling}: {copy.failed} {canChange ? <Button isDisabled={busy || access.error} onPress={() => void mutate(state.requestedEnabled, true).catch(() => {})}>{copy.retry}</Button> : null}</p> : null}
    <AlertDialog isOpen={target !== null} onOpenChange={open => { if (!open) setTarget(null) }} title={target ? copy.on : copy.off} description={<>{target ? copy.open : copy.close}{failed ? <span role="alert"> {copy.error}</span> : null}</>} confirmLabel={copy.confirm} cancelLabel={copy.cancel} confirmVariant={target ? 'primary' : 'danger'} onConfirm={() => target !== null ? mutate(target) : undefined} />
  </div>
}
