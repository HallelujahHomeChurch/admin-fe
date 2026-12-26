import {useEffect, useLayoutEffect, useState} from 'react'
import {Image as ImageIcon} from 'lucide-react'
import {Button} from '@hallelujahhomechurch/ui'
import {PassportPhotoPreview} from '@hallelujahhomechurch/ui/passport'
import {useStaffLocale} from '../../preferences/locale-context'
import {useStaffCopy} from '../../preferences/staff-copy'
import {useVisibleOffice} from './office-session'
import {registrationId} from './registration-receipts'
import type {PassportAccess, Person} from './usePassports'

type Photo = 'loading' | 'missing' | 'failed' | {version: string}
type Preview = 'closed' | 'pending' | 'failed' | {source: string}

// Mounted only for a verified photo grant, keyed by the full roster scope.
export function PassportPhoto({api, event, version, assignment, endsAt, p}: PassportAccess & {p: Person}) {
  const tr = useStaffCopy()
  const locale = useStaffLocale()
  const visible = useVisibleOffice()
  const [photo, setPhoto] = useState<Photo>('loading')
  const [preview, setPreview] = useState<Preview>('closed')
  const open = preview !== 'closed'
  const {Entry, Subject, Revision: Expected} = p
  const expires = Date.parse(endsAt)

  useEffect(() => {
    if (photo !== 'loading' || !(expires > Date.now())) return
    if (!visible()) {
      setPhoto('failed')
      return
    }
    const controller = new AbortController()
    const {signal} = controller
    const request = {Action:'passportPhotoStatus', Event:event, Version:version, Assignment:assignment, Entry, Subject, Expected}
    void api.overseas(request, signal).then(value => {
      if (signal.aborted) return
      const result = value as {present?: boolean; version?: string}
      if (result.present === false) setPhoto('missing')
      else if (result.present === true && registrationId(result.version)) setPhoto({version:result.version})
      else setPhoto('failed')
    }).catch(() => { if (!signal.aborted) setPhoto('failed') })
    return () => controller.abort()
  }, [api, event, version, assignment, Entry, Subject, Expected, expires, visible, photo])

  useLayoutEffect(() => {
    if (!open || typeof photo === 'string') return
    const until = Math.min(expires, Date.now() + 60_000)
    if (!visible() || !(until > Date.now())) {
      setPreview('closed')
      return
    }
    const controller = new AbortController()
    const {signal} = controller
    const timeout = setTimeout(() => setPreview('closed'), until - Date.now())
    const request = {Action:'passportPhotoRead', Event:event, Version:version, Assignment:assignment,
      Entry, Subject, Expected, AttachmentVersion:photo.version}
    void api.overseas(request, signal).then(value => {
      if (signal.aborted) return
      if (!visible() || Date.now() >= until) return setPreview('closed')
      const result = value as {version?: string; imageBase64?: string}
      if (result.version !== photo.version || typeof result.imageBase64 !== 'string' ||
          !/^[A-Za-z0-9_-]+$/.test(result.imageBase64)) throw Error()
      setPreview({source:'data:image/jpeg;base64,' + result.imageBase64.replace(/-/g,'+').replace(/_/g,'/')})
    }).catch(() => { if (!signal.aborted) setPreview('failed') })
    return () => {
      controller.abort()
      clearTimeout(timeout)
    }
  }, [api, event, version, assignment, Entry, Subject, Expected, expires, visible, photo, open])

  if (!(expires > Date.now())) return null
  if (photo === 'loading') return <span role="status">{tr('讀取中…')}</span>
  if (photo === 'missing') return <span>{tr('未附照片')}</span>
  const error = tr('無法讀取護照照片')
  return <>
    <Button variant="ghost" className="min-h-11" onPress={() => {
      if (photo === 'failed') setPhoto('loading')
      else setPreview('pending')
    }}>
      <ImageIcon size={18} aria-hidden="true" />{tr(photo === 'failed' ? '重新載入' : '預覽照片')}
    </Button>
    {photo === 'failed' && <span role="alert">{error}</span>}
    {open && <PassportPhotoPreview
      locale={locale} title={tr('護照照片')} closeLabel={tr('關閉')}
      source={typeof preview === 'object' ? preview.source : undefined}
      pending={preview === 'pending' ? tr('讀取中…') : undefined}
      error={preview === 'failed' ? error : undefined}
      onError={() => setPreview('failed')}
      onClose={() => {
        if (preview === 'failed') setPhoto('failed')
        setPreview('closed')
      }}
    />}
  </>
}
