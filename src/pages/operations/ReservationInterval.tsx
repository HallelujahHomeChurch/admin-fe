import type { ResourceReservation } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { reviewCopy } from './reservation-review-copy'

export function ReservationPeriod({ startsAt, endsAt, zone }: { startsAt: string; endsAt: string; zone: string }) {
  const { locale } = useLocale()
  const start = Date.parse(startsAt)
  const end = Date.parse(endsAt)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return <>—</>
  const formatter = new Intl.DateTimeFormat(locale, { timeZone: zone, month: 'numeric', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return <span className="reservation-interval">{formatter.formatRange(start, end)} <small title={zone}>{zone === 'Asia/Taipei' ? 'GMT+8' : zone}</small></span>
}

export function ReservationInterval({ item, zone }: { item: ResourceReservation; zone: string }) {
  const { locale } = useLocale()
  const copy = reviewCopy[locale]
  if (!item.pendingReschedule) return <ReservationPeriod {...item} zone={zone} />
  return <div className="reservation-periods">
    <div><span>{copy.effective}</span><ReservationPeriod {...item} zone={zone} /></div>
    <div><span>{copy.proposed}</span><ReservationPeriod {...item.pendingReschedule} zone={zone} /></div>
  </div>
}
