import { Button, DatePicker } from '@hallelujahhomechurch/ui'
import { CalendarDays, CarFront, Clock, Wrench } from 'lucide-react'
import { parseDate } from '@internationalized/date'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { instantToWallTime, wallTimeToISOString } from '../../lib/schedule-time'
import type { ResourceScheduleItem } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { bookingDetailCopy } from './booking-detail-copy'
import { maintenanceLabels } from './maintenance-schedule'
import './booking-schedule.css'

const zone = 'Asia/Taipei'
function shiftDate(value: string, days: number) {
  const date = new Date(value + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0,10)
}
function narrow() { return window.matchMedia?.('(max-width: 700px)').matches ?? false }
const icons = {meeting: CalendarDays, reservation: CarFront, maintenance: Wrench}

export function ResourceSchedule({id, date, onMaintenance}: {id: string; date?: string; onMaintenance?: (id: string) => void}) {
  const {operationsApi} = useAuth()
  const {locale, messages} = useLocale()
  const t = bookingDetailCopy[locale]
  const labels = maintenanceLabels[locale]
  const [selected, setSelected] = useState(() => {
    if (date) { try { return parseDate(date).toString() } catch { /* Fall back to today for invalid links. */ } }
    return instantToWallTime(new Date().toISOString(), zone).date
  })
  const [mobile, setMobile] = useState(narrow)
  const [items, setItems] = useState<ResourceScheduleItem[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 700px)')
    const change = () => setMobile(narrow())
    media?.addEventListener?.('change', change)
    return () => media?.removeEventListener?.('change', change)
  }, [])
  const days = mobile ? 1 : 7
  const first = mobile ? selected : shiftDate(selected,-new Date(selected + 'T00:00:00Z').getUTCDay())
  useEffect(() => {
    const controller = new AbortController()
    setItems(null); setFailed(false)
    const from = wallTimeToISOString(first, '00:00', zone)
    const to = wallTimeToISOString(shiftDate(first, days), '00:00', zone)
    void operationsApi.listResourceSchedule(id,from,to,controller.signal).then(result => {
      if (!controller.signal.aborted) setItems(result.items)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [operationsApi,id,first,days,attempt])
  const clock = (value: string) => instantToWallTime(value, zone).time
  return <section className="booking-schedule" aria-label={t.schedule}>
    <div className="booking-schedule-toolbar"><Button size="sm" variant="outline" onPress={() => setSelected(shiftDate(selected,-days))}>{messages.previous}</Button>
      <DatePicker label={t.date} value={selected} onChange={date => date && setSelected(date)} labels={{calendar:t.date, previous:messages.previous, next:messages.next}}/>
      <Button size="sm" variant="outline" onPress={() => setSelected(shiftDate(selected,days))}>{messages.next}</Button></div>
    <p><Clock size={14} aria-hidden="true"/> {labels.zone}</p>
    {failed ? <p role="alert">{messages.loadMeetingError} <Button size="sm" variant="outline" onPress={() => setAttempt(attempt+1)}>{messages.reloadMeeting}</Button></p>
      : !items ? <p role="status">{messages.loading}</p> : <div className="booking-schedule-days">
        {Array.from({length: days}, (_, offset) => {
          const day = shiftDate(first, offset)
          const start = wallTimeToISOString(day,'00:00',zone)
          const end = wallTimeToISOString(shiftDate(day,1),'00:00',zone)
          const entries = items.filter(item => Date.parse(item.startsAt) < Date.parse(end) && Date.parse(item.endsAt) > Date.parse(start))
            .sort((a,b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
          return <section key={day}><h3>{new Date(start).toLocaleDateString(locale, {timeZone:zone,weekday:'short', month:'numeric',day:'numeric'})}</h3>
            {entries.length ? <ul>{entries.map((item,index) => {
              const Icon = icons[item.kind]
              const title = !item.sourceId ? t.occupied : <><Icon size={15} aria-hidden="true"/> {t[item.kind]} · {item.recurring ? labels.weekly : labels.once}</>
              const path = item.sourceId && (item.kind === 'meeting' ? '/operations/meetings/' + encodeURIComponent(item.sourceId) + (item.occurrenceDate ? '?date=' + encodeURIComponent(item.occurrenceDate) : '')
                : item.kind === 'reservation' ? '/operations/reservations?id=' + encodeURIComponent(item.sourceId) : '')
              return <li key={index}><time>{Date.parse(item.startsAt) < Date.parse(start) ? '00:00' : clock(item.startsAt)} – {Date.parse(item.endsAt) >= Date.parse(end) ? '24:00' : clock(item.endsAt)}</time>
                {path ? <Link to={path}>{title}</Link> : item.kind === 'maintenance' && item.sourceId && onMaintenance ? <button type="button" onClick={() => onMaintenance(item.sourceId!)}>{title}</button> : <span>{title}</span>}</li>
            })}</ul> : <p>{t.none}</p>}
          </section>
        })}
      </div>}
  </section>
}
