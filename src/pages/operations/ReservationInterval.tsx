import type { ResourceReservation } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { bookingLabels } from './booking-policy-labels'

export function ReservationInterval({ item, zone }: { item: ResourceReservation; zone: string }) {
  const { locale } = useLocale()
  const formatter = new Intl.DateTimeFormat(locale, { timeZone: zone, month: 'numeric', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  function period(start: string, end: string) {
    const first = Date.parse(start)
    const last = Date.parse(end)
    if (!Number.isFinite(first) || !Number.isFinite(last) || last < first) return '—'
    return formatter.formatRange(first, last)
  }
  const original = period(item.startsAt, item.endsAt)
  const proposed = item.pendingReschedule
  return <span className="reservation-interval">
    {proposed ? <><del>{original}</del> → <b><span className="sr-only">{bookingLabels[locale].requestedTime} </span>{period(proposed.startsAt, proposed.endsAt)}</b></> : original}
    {' '}<small title={zone}>{zone === 'Asia/Taipei' ? 'GMT+8' : zone}</small>
  </span>
}
