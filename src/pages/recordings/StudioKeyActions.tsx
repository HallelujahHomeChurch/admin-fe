import { AlertDialog, Button } from '@hallelujahhomechurch/ui'
import { HhcWebApiError, type StudioSource, type StudioSourceInput } from '@hallelujahhomechurch/hhc-web-client'
import { Copy, RotateCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import { useLocale } from '../../preferences/locale-context'
import { studioLabels } from './studio-labels'
import { newKey } from './studio-key'

export function StudioKeyActions({ source, disabled, onChanged, onBusyChange, copyOnly = false }: {
  source: StudioSource; disabled: boolean; copyOnly?: boolean; onChanged?: () => void; onBusyChange: (busy: boolean) => void
}) {
  const { cmsApi } = useAuth(), { locale } = useLocale(), t = studioLabels[locale]
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [copied, setCopied] = useState(false)
  const disclosure = useRef(0)
  const request = useRef<AbortController | null>(null), pending = useRef<StudioSourceInput | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => { onBusyChange(busy || Boolean(pending.current)); return () => onBusyChange(false) }, [busy, error, onBusyChange])
  useEffect(() => {
    const hide = () => { if (document.hidden) { disclosure.current++ } }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])
  const act = async (action: 'copy' | 'reset') => {
    if (request.current || disabled) return
    const generation = disclosure.current
    const c = new AbortController(); request.current = c; setBusy(true); setError(''); setCopied(false)
    try {
      let key: string
      if (action === 'reset') {
        pending.current ??= { operationKey: crypto.randomUUID(), expectedRevision: source.revision, streamKey: newKey() }
        await cmsApi.setStudioSourceKey(source.id, pending.current, c.signal)
        key = pending.current.streamKey!; pending.current = null
        if (!c.signal.aborted) onChanged?.()
      } else key = (await cmsApi.revealStudioSourceKey(source.id, c.signal)).streamKey
      if (c.signal.aborted || document.hidden || generation !== disclosure.current) return
      if (action === 'copy') { await navigator.clipboard.writeText(key); if (!c.signal.aborted) setCopied(true) }
    } catch (e) {
      if (c.signal.aborted) return
      const terminal = e instanceof HhcWebApiError && [400, 401, 403, 404, 409, 412].includes(e.status)
      if (terminal) pending.current = null
      setError(e instanceof HhcWebApiError && e.code === 'stream_key_not_retained' ? t.legacyKey : terminal ? t.conflict : t.error)
    } finally { request.current = null; if (!c.signal.aborted) setBusy(false) }
  }
  return <div className="studio-key-actions">
    {!copyOnly && <AlertDialog title={t.rotate} description={t.rotateConfirm} confirmLabel={t.rotate} cancelLabel={t.cancel}
      trigger={<Button className="studio-icon-button" variant="secondary" aria-label={t.rotate} isDisabled={disabled || busy || !source.canRotate || Boolean(pending.current)}><RotateCw size={18}/></Button>}
      onConfirm={() => act('reset')}/>}
    <Button className={copyOnly?undefined:"studio-icon-button"} variant="secondary" aria-label={copied ? t.copied : t.copy} isDisabled={disabled || busy || Boolean(pending.current)} onPress={() => void act('copy')}>{copyOnly?(copied?t.copied:t.copy):<Copy size={18}/>}</Button>
    {copied ? <span role="status">{t.copied}</span> : null}
    {error ? <div role="alert" className="error-notice">{error}{pending.current ? <Button isDisabled={busy} onPress={() => void act('reset')}>{t.retry}</Button> : null}</div> : null}
  </div>
}
