import { AlertDialog, Button, Input, Label, TextField } from '@hallelujahhomechurch/ui'
import { HhcWebApiError, type StudioSource, type StudioSourceInput } from '@hallelujahhomechurch/hhc-web-client'
import { Copy, Eye, EyeOff, RotateCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import { useLocale } from '../../preferences/locale-context'
import { studioLabels } from './studio-labels'
import { newKey } from './studio-key'

export function StudioKeyActions({ source, disabled, onChanged, onBusyChange }: {
  source: StudioSource; disabled: boolean; onChanged: () => void; onBusyChange: (busy: boolean) => void
}) {
  const { cmsApi } = useAuth(), { locale } = useLocale(), t = studioLabels[locale]
  const [secret, setSecret] = useState(''), [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [copied, setCopied] = useState(false)
  const disclosure = useRef(0)
  const request = useRef<AbortController | null>(null), pending = useRef<StudioSourceInput | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => { onBusyChange(busy || Boolean(pending.current)); return () => onBusyChange(false) }, [busy, error, onBusyChange])
  useEffect(() => {
    const hide = () => { if (document.hidden) { disclosure.current++; setSecret(''); setVisible(false) } }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])
  const act = async (action: 'copy' | 'show' | 'reset') => {
    if (request.current || disabled) return
    if (action === 'reset') { setSecret(''); setVisible(false) }
    const generation = disclosure.current
    const c = new AbortController(); request.current = c; setBusy(true); setError(''); setCopied(false)
    try {
      let key: string
      if (action === 'reset') {
        pending.current ??= { operationKey: crypto.randomUUID(), expectedRevision: source.revision, streamKey: newKey() }
        await cmsApi.setStudioSourceKey(source.id, pending.current, c.signal)
        key = pending.current.streamKey!; pending.current = null
        if (!c.signal.aborted) onChanged()
      } else key = (await cmsApi.revealStudioSourceKey(source.id, c.signal)).streamKey
      if (c.signal.aborted || document.hidden || generation !== disclosure.current) return
      if (action === 'copy') { await navigator.clipboard.writeText(key); if (!c.signal.aborted) setCopied(true) }
      else { setSecret(key); setVisible(action === 'show') }
    } catch (e) {
      if (c.signal.aborted) return
      const terminal = e instanceof HhcWebApiError && [400, 401, 403, 404, 409, 412].includes(e.status)
      if (terminal) pending.current = null
      setError(e instanceof HhcWebApiError && e.code === 'stream_key_not_retained' ? t.legacyKey : terminal ? t.conflict : t.error)
    } finally { request.current = null; if (!c.signal.aborted) setBusy(false) }
  }
  return <div className="studio-key-actions">
    <AlertDialog title={t.rotate} description={t.rotateConfirm} confirmLabel={t.rotate} cancelLabel={t.cancel}
      trigger={<Button className="studio-icon-button" variant="secondary" aria-label={t.rotate} isDisabled={disabled || busy || !source.canRotate || Boolean(pending.current)}><RotateCw size={18}/></Button>}
      onConfirm={() => act('reset')}/>
    <Button className="studio-icon-button" variant="secondary" aria-label={copied ? t.copied : t.copy} isDisabled={disabled || busy || Boolean(pending.current)} onPress={() => void act('copy')}><Copy size={18}/></Button>
    <Button className="studio-icon-button" variant="secondary" aria-label={visible ? t.hideKey : t.showKey} isDisabled={disabled || busy || Boolean(pending.current)} onPress={() => visible ? (setVisible(false), setSecret('')) : void act('show')}>{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</Button>
    {secret ? <TextField value={secret} isReadOnly className="studio-revealed-key sentry-mask"><Label>{t.key}</Label><Input type={visible ? 'text' : 'password'} autoComplete="off"/></TextField> : null}
    {copied ? <span role="status">{t.copied}</span> : null}
    {error ? <div role="alert" className="error-notice">{error}{pending.current ? <Button isDisabled={busy} onPress={() => void act('reset')}>{t.retry}</Button> : null}</div> : null}
  </div>
}
