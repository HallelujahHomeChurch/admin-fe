import { useEffect, useState } from 'react'
import type { ResourceReservation } from '../../lib/operations-api'
import { awaitsReview, reviewDeadline } from './reservation-queue'

export function useReservationClock(reservations: ResourceReservation[] | ResourceReservation | null) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const update = () => setNow(Date.now())
    const current = Date.now()
    // A suspended tab may wake after the deadline; refresh both on the timer and on return.
    const items = Array.isArray(reservations) ? reservations : reservations ? [reservations] : []
    const deadlines = items.filter(awaitsReview).map(reviewDeadline)
    const next = deadlines.reduce((soonest, value) => value > current ? Math.min(soonest, value) : soonest, Infinity)
    if (deadlines.some(value => value > now && value <= current)) update()
    const timer = Number.isFinite(next) ? window.setTimeout(update, Math.min(next - current, 2_147_483_647)) : undefined
    document.addEventListener('visibilitychange', update)
    window.addEventListener('focus', update)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('focus', update)
    }
  }, [reservations, now])
  return now
}
