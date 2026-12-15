import { Button, Dialog } from '@hallelujahhomechurch/ui'
import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import type { ResourceReservation } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { attentionCopy } from './booking-attention-copy'
import { AffectedBookings, VehicleHandoff } from './VehicleHandoff'
import { reviewCopy } from './reservation-review-copy'
import type { ReviewControls } from './useReservationReview'
import { bookingDetailCopy, photoReadCopy } from './booking-detail-copy'

export function VehicleReturnDetail({reservation, controls, onHold}: {
  onHold?: () => void
  reservation: ResourceReservation
  controls: ReviewControls
}) {
  const {operationsApi} = useAuth()
  const {locale, messages} = useLocale()
  const t = bookingDetailCopy[locale]
  const [showPhoto, setShowPhoto] = useState(true)
  const [photo, setPhoto] = useState('')
  const [confirmRelease, setConfirmRelease] = useState(false)
  const canReview = controls.canReview(reservation)
  const state = controls.states[reservation.id]
  const pending = state === 'pending' || state === 'loading' || state === 'stale' || state === 'reloadFailed'
  const [error, setError] = useState<'failed'|'pending'|null>(null)
  const result = reservation.vehicleReturn
  useEffect(() => {
    if (!canReview || !showPhoto || !result?.photoId) return
    const request = new AbortController()
    let url = ''
    void operationsApi.getReturnPhoto(reservation.id,request.signal).then(blob => {
      if (request.signal.aborted) return
      url = URL.createObjectURL(blob)
      setPhoto(url)
    }).catch(cause => {
      if (request.signal.aborted) return
      setError(cause?.code === 'photo_scan_pending' ? 'pending' : 'failed')
      setShowPhoto(false)
    })
    return () => { request.abort(); if (url) URL.revokeObjectURL(url) }
  }, [canReview, operationsApi, reservation.id, result?.photoId, showPhoto])
  if (!canReview) return null
  if (!result) return <VehicleHandoff item={reservation} controls={controls} pending={pending}/>
  const queue = attentionCopy[locale]
  return <section className="reservation-return-report">
    <h3>{result.condition === 'issue' ? t.attention : t.normal}</h3>
    <p>{t.returned} · {new Date(result.returnedAt).toLocaleString(locale, {timeZone:'Asia/Taipei'})}</p>
    {result.note && <p>{result.note}</p>}
    {result.photoId && (!showPhoto ? <Button variant="outline" onPress={() => { setError(null); setShowPhoto(true) }}>{t.photo}</Button>
       : photo ? <div className="reservation-photo-preview">
        <img alt={t.photo} src={photo} />
        <Dialog title={t.photo} closeLabel={t.close} trigger={<Button size="sm" variant="secondary">{reviewCopy[locale].original}</Button>}>
          <img className="reservation-photo-original" alt={t.photo} src={photo} />
        </Dialog>
      </div> : <p role="status">{messages.loading}</p>)}
    {result.condition === 'issue' && (result.resolvedAt ? <p>{t.resolved}</p> : <>
      {onHold && <p>{queue.held}</p>}
      <AffectedBookings item={reservation} controls={controls} pending={pending}/>
      {onHold && <Button variant="outline" isDisabled={pending} onPress={onHold}>{queue.hold}</Button>}
      {controls.allowed(reservation,'resolve-return') && <Button isDisabled={pending} onPress={() => void controls.run(reservation, 'resolve-return')}>{t.resolve}</Button>}
    </>)}
    {controls.allowed(reservation,'release-return') && <div>
      {confirmRelease && <p>{t.release} · {new Date(reservation.endsAt).toLocaleString(locale,{timeZone:'Asia/Taipei'})}</p>}
      <Button isDisabled={pending} variant={confirmRelease ? 'danger' : 'outline'} onPress={() => {
        if (confirmRelease) void controls.run(reservation, 'release-return')
        else setConfirmRelease(true)
      }}>{confirmRelease ? t.confirm : t.release}</Button>
      {confirmRelease && <Button isDisabled={pending} variant="ghost" onPress={() => setConfirmRelease(false)}>{messages.cancel}</Button>}
    </div>}
    {error && <p role={error === 'pending' ? 'status' : 'alert'}>{photoReadCopy[locale][error]}</p>}
  </section>
}
