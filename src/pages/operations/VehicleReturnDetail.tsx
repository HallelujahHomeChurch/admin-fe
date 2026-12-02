import { Button } from '@hallelujahhomechurch/ui'
import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import type { ResourceReservation } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { bookingDetailCopy } from './booking-detail-copy'

export function VehicleReturnDetail({reservation, canReview, onUpdated}: {
  reservation: ResourceReservation
  canReview: boolean
  onUpdated: (next: ResourceReservation) => void
}) {
  const {operationsApi} = useAuth()
  const {locale, messages} = useLocale()
  const t = bookingDetailCopy[locale]
  const [showPhoto, setShowPhoto] = useState(false)
  const [photo, setPhoto] = useState('')
  const [confirmRelease, setConfirmRelease] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const result = reservation.vehicleReturn
  useEffect(() => {
    if (!canReview || !showPhoto || !result?.photoId) return
    const request = new AbortController()
    let url = ''
    void operationsApi.getReturnPhoto(reservation.id,request.signal).then(blob => {
      if (request.signal.aborted) return
      url = URL.createObjectURL(blob)
      setPhoto(url)
    }).catch(() => { if (!request.signal.aborted) { setError(true); setShowPhoto(false) } })
    return () => { request.abort(); if (url) URL.revokeObjectURL(url) }
  }, [canReview, operationsApi, reservation.id, result?.photoId, showPhoto])
  async function finish(action: 'resolve-return'|'release-return') {
    setPending(true); setError(false)
    try { onUpdated(await operationsApi.finishReturnAction(reservation.id, action)) }
    catch { setError(true) }
    finally { setPending(false) }
  }
  if (!result || !canReview) return null
  return <section className="operations-editor-card">
    <h3>{result.condition === 'issue' ? t.attention : t.normal}</h3>
    <p>{t.returned} · {new Date(result.returnedAt).toLocaleString(locale, {timeZone:'Asia/Taipei'})}</p>
    {result.note && <p>{result.note}</p>}
    {result.photoId && (!showPhoto ? <Button variant="outline" onPress={() => { setError(false); setShowPhoto(true) }}>{t.photo}</Button>
      : photo ? <img alt={t.photo} src={photo} style={{maxWidth:'100%',maxHeight:'24rem'}}/> : <p role="status">{messages.loading}</p>)}
    {result.condition === 'issue' && (result.resolvedAt ? <p>{t.resolved}</p> : canReview && <Button isDisabled={pending} onPress={() => void finish('resolve-return')}>{t.resolve}</Button>)}
    {canReview && !result.releasedAt && Date.parse(reservation.endsAt) > Date.now() && <div>
      {confirmRelease && <p>{t.release} · {new Date(reservation.endsAt).toLocaleString(locale,{timeZone:'Asia/Taipei'})}</p>}
      <Button isDisabled={pending} variant={confirmRelease ? 'danger' : 'outline'} onPress={() => {
        if (confirmRelease) void finish('release-return')
        else setConfirmRelease(true)
      }}>{confirmRelease ? t.confirm : t.release}</Button>
      {confirmRelease && <Button isDisabled={pending} variant="ghost" onPress={() => setConfirmRelease(false)}>{messages.cancel}</Button>}
    </div>}
    {error && <p role="alert">{messages.loadMeetingError}</p>}
  </section>
}
