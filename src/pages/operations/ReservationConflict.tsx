import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import { hasCapability, routeCapabilities } from '../../lib/access-control'
import type { ResourceReservation, ResourceScheduleItem } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { ReservationPeriod } from './ReservationInterval'
import { reviewCopy } from './reservation-review-copy'
import { resourceListPath } from './resource-routes'

export function ReservationConflict({ item, zone, bookings, refreshGeneration }: {
  item: ResourceReservation; zone: string; bookings?: ResourceReservation[]; refreshGeneration: number
}) {
  const { profile, operationsAccess, operationsApi } = useAuth()
  const { locale } = useLocale()
  const copy = reviewCopy[locale]
  const interval = item.pendingReschedule ?? item
  const { startsAt, endsAt } = interval
  const canReadSchedule = hasCapability(profile, routeCapabilities[resourceListPath], operationsAccess)
  const [schedule, setSchedule] = useState<ResourceScheduleItem[] | null>(null)
  useEffect(() => {
    setSchedule(null)
    if (!canReadSchedule) return
    const controller = new AbortController()
    void operationsApi.listResourceSchedule(item.resourceId, startsAt, endsAt, controller.signal).then(result => {
      if (!controller.signal.aborted) setSchedule(result.items)
    }).catch(() => {})
    return () => controller.abort()
  }, [operationsApi, canReadSchedule, startsAt, endsAt, item.resourceId, refreshGeneration])

  const approved = (bookings ?? []).filter(booking =>
    booking.resourceId === item.resourceId && booking.status === 'approved' && booking.id !== item.id)
  const names = new Map(approved.map(booking => [booking.id, booking.purpose]))
  const sources = schedule ?? approved.map(booking => ({ kind: 'reservation' as const, sourceId: booking.id,
    startsAt: booking.startsAt, endsAt: booking.endsAt }))
  return <section className="reservation-conflict-panel">
    <strong>{copy.conflict}</strong>
    {sources.map((slot, index) => {
      // An anonymous reservation overlapping the current booking could be its own occupancy.
      if (slot.kind === 'reservation' && (slot.sourceId === item.id || (!slot.sourceId && item.pendingReschedule &&
        Date.parse(slot.startsAt) < Date.parse(item.endsAt) && Date.parse(slot.endsAt) > Date.parse(item.startsAt)))) return null
      const purpose = slot.kind === 'reservation' && slot.sourceId ? names.get(slot.sourceId) : undefined
      const start = Math.max(Date.parse(startsAt), Date.parse(slot.startsAt))
      const end = Math.min(Date.parse(endsAt), Date.parse(slot.endsAt))
      if (!(start < end)) return null
      return <div key={JSON.stringify([slot.kind, slot.sourceId, slot.startsAt, index])}>{purpose && <b>{purpose}</b>}<span>{copy.overlap}</span>
        <ReservationPeriod startsAt={new Date(start).toISOString()} endsAt={new Date(end).toISOString()} zone={zone} />
      </div>
    })}
  </section>
}
