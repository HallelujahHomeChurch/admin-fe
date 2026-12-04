import { Button, DatePicker } from '@hallelujahhomechurch/ui'
import { getDayOfWeek, parseDate, today } from '@internationalized/date'
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth, type OperationsApiClient } from '../../auth/auth-context'
import { hasCapability, routeCapabilities } from '../../lib/access-control'
import type { ResourceMaintenanceBlock, ResourceScheduleItem } from '../../lib/operations-api'
import { instantToWallTime } from '../../lib/schedule-time'
import { useLocale } from '../../preferences/locale-context'
import { bookingDetailCopy } from './booking-detail-copy'
import { maintenanceLabels } from './maintenance-schedule'
import { reservationDetailPath, reservationListPath } from './resource-routes'
import { resourceScheduleLabels } from './resource-schedule-labels'
import { ResourceWeekGrid, type ScheduleDay } from './ResourceWeekGrid'
import './booking-schedule.css'

const zone = 'Asia/Taipei'
const mobileQuery = '(width < 700px)'


type ScheduleProps = {
  id: string
  date?: string
  onMaintenance?: (id: string) => void
  maintenanceBlocks?: readonly ResourceMaintenanceBlock[]
  refreshKey?: number
}

function initialDate(date?: string) {
  if (date) {
    try { return parseDate(date) } catch { /* Invalid bookmarked dates open today. */ }
  }
  return today(zone)
}

export function ResourceSchedule({ id, date, onMaintenance, maintenanceBlocks, refreshKey = 0 }: ScheduleProps) {
  const { profile, operationsAccess } = useAuth()
  const { locale, messages } = useLocale()
  const t = bookingDetailCopy[locale]
  const labels = resourceScheduleLabels[locale]
  const [selected, setSelected] = useState(() => initialDate(date))
  const [mobile, setMobile] = useState(() => window.matchMedia?.(mobileQuery).matches ?? false)
  const [weekView, setWeekView] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const media = window.matchMedia?.(mobileQuery)
    const change = (event: MediaQueryListEvent) => setMobile(event.matches)
    media?.addEventListener?.('change', change)
    return () => media?.removeEventListener?.('change', change)
  }, [])
  const days = mobile ? 1 : 7
  const first = mobile ? selected : selected.subtract({ days: getDayOfWeek(selected, 'en-US') })
  const format = new Intl.DateTimeFormat(locale, { timeZone: zone, year: 'numeric', month: 'short', day: 'numeric', weekday: mobile ? 'long' : undefined })
  const range = mobile ? format.format(first.toDate(zone)) : format.formatRange(first.toDate(zone), first.add({ days: 6 }).toDate(zone))
  const prev = mobile ? labels.previousDay : labels.previousWeek
  const next = mobile ? labels.nextDay : labels.nextWeek
  const canReadMeetings = hasCapability(profile, routeCapabilities['/operations/meetings'], operationsAccess)
  const canReadBookings = hasCapability(profile, routeCapabilities[reservationListPath], operationsAccess)
  const scopeVersion = operationsAccess?.status === 'available' ? operationsAccess.snapshot.version : ''

  return <section className="booking-schedule" aria-label={t.schedule}>
    <div className="booking-schedule-toolbar">
      <div className="booking-schedule-range">
        <p aria-live="polite">{range}</p>
        <span title={maintenanceLabels[locale].zone}>GMT+8</span>
      </div>
      <div className="booking-schedule-controls">
        <div className="booking-schedule-nav">
          <Button size="sm" variant="outline" aria-label={prev} onPress={() => setSelected(selected.subtract({ days }))}><ChevronLeft size={17} aria-hidden="true" /></Button>
          <Button size="sm" variant="outline" onPress={() => setSelected(today(zone))}>{labels.today}</Button>
          <Button size="sm" variant="outline" aria-label={next} onPress={() => setSelected(selected.add({ days }))}><ChevronRight size={17} aria-hidden="true" /></Button>
        </div>
        <DatePicker label={t.date} value={selected.toString()} onChange={value => value && setSelected(parseDate(value))}
          labels={{ calendar: t.date, previous: messages.previous, next: messages.next }} />
        {!mobile && <div className="booking-view-switch">
          <button type="button" aria-pressed={!weekView} onClick={() => setWeekView(false)}>{t.listView}</button>
          <button type="button" aria-pressed={weekView} onClick={() => setWeekView(true)}>{t.weekView}</button>
        </div>}
      </div>
    </div>
    <ScheduleDays key={JSON.stringify([id, profile?.id, scopeVersion, canReadMeetings, canReadBookings, first.toString(), days, refreshKey, attempt])}
      weekView={!mobile && weekView} id={id} firstDate={first.toString()} days={days} selected={selected.toString()} onMaintenance={onMaintenance} maintenanceBlocks={maintenanceBlocks}
      canReadMeetings={canReadMeetings} canReadBookings={canReadBookings} retry={() => setAttempt(current => current + 1)} />
  </section>
}

type DayProps = Pick<ScheduleProps, 'id' | 'onMaintenance' | 'maintenanceBlocks'> & {
  weekView: boolean; firstDate: string; days: number; selected: string; canReadMeetings: boolean; canReadBookings: boolean; retry: () => void
}

type SourceNames = Partial<Record<ResourceScheduleItem['kind'], Map<string, string>>>

async function loadSourceNames(api: OperationsApiClient, id: string, items: ResourceScheduleItem[], canReadMeetings: boolean, canReadBookings: boolean, signal: AbortSignal) {
  const needs = (kind: ResourceScheduleItem['kind']) => items.some(item => item.kind === kind && item.sourceId)
  const [meetings, bookings] = await Promise.allSettled([
    canReadMeetings && needs('meeting') ? api.listMeetings({ signal }) : [],
    canReadBookings && needs('reservation') ? api.listResourceReservations({ resourceId: id, status: 'approved', signal }) : [],
  ])
  const meetingNames = new Map(meetings.status === 'fulfilled' ? meetings.value.map(item => [item.id, item.name]) : [])
  const bookingNames = new Map(bookings.status === 'fulfilled' ? bookings.value.filter(item => item.resourceId === id).map(item => [item.id, item.purpose]) : [])
  return { meeting: meetingNames, reservation: bookingNames }
}

function ScheduleDays({ weekView, id, firstDate, days, selected, onMaintenance, maintenanceBlocks, canReadMeetings, canReadBookings, retry }: DayProps) {
  const { operationsApi } = useAuth()
  const { locale, messages } = useLocale()
  const labels = resourceScheduleLabels[locale]
  const [items, setItems] = useState<ResourceScheduleItem[] | null>(null)
  const [names, setNames] = useState<SourceNames>({})
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      const first = parseDate(firstDate)
      const from = first.toDate(zone).toISOString()
      const to = first.add({ days }).toDate(zone).toISOString()
      const result = await operationsApi.listResourceSchedule(id, from, to, signal)
      if (signal.aborted) return
      const sorted = [...result.items].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
      setItems(sorted)
      const named = await loadSourceNames(operationsApi, id, sorted, canReadMeetings, canReadBookings, signal)
      if (!signal.aborted) setNames(named)
    }
    void load().catch(() => { if (!signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [operationsApi, id, firstDate, days, canReadMeetings, canReadBookings])

  if (failed) return <p role="alert">{labels.failed} <Button size="sm" variant="outline" onPress={retry}>{messages.retry}</Button></p>
  if (!items) return <p role="status">{messages.loading}</p>
  const reasons = new Map(maintenanceBlocks?.filter(block => block.resourceId === id).map(block => [block.id, block.reason]))
  const first = parseDate(firstDate)
  const formatDay = new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: 'short', month: 'numeric', day: 'numeric' })
  const scheduleDays = Array.from({ length: days }, (_, offset) => {
    const day = first.add({ days: offset })
    const start = day.toDate(zone).valueOf()
    const end = day.add({ days: 1 }).toDate(zone).valueOf()
    return { date: day.toString(), label: formatDay.format(start), start, end,
      entries: items.filter(item => Date.parse(item.startsAt) < end && Date.parse(item.endsAt) > start) }
  })
  const renderEvent = (item: ResourceScheduleItem, day: ScheduleDay) => <ScheduleEvent item={item}
    start={day.start} end={day.end} name={item.sourceId && names[item.kind]?.get(item.sourceId)?.trim()}
    reason={item.sourceId && reasons.get(item.sourceId)} onMaintenance={onMaintenance} />
  if (weekView) return <ResourceWeekGrid days={scheduleDays} selected={selected} renderEvent={renderEvent} />
  return <div className="booking-schedule-days">
    {scheduleDays.map(day => <section className="booking-schedule-day" key={day.date} data-empty={!day.entries.length} data-selected={day.date === selected}>
      <h3><time dateTime={day.date}>{day.label}</time></h3>
      {day.entries.length ? <ul>{day.entries.map((item, index) => <li key={index}>{renderEvent(item, day)}</li>)}</ul>
        : <p>{labels.empty}</p>}
    </section>)}
  </div>
}

function ScheduleEvent({ item, start, end, name, reason, onMaintenance }: {
  item: ResourceScheduleItem; start: number; end: number; name?: string; reason?: string; onMaintenance?: (id: string) => void
}) {
  const { locale } = useLocale()
  const t = bookingDetailCopy[locale]
  const sourceId = item.sourceId
  const maintenance = item.kind === 'maintenance' && sourceId
  const visible = Boolean(maintenance || name)
  const title = maintenance ? reason?.trim() || t.maintenance : name || t.occupied
  const source = sourceId && name && (item.kind === 'meeting'
    ? `/operations/meetings/${encodeURIComponent(sourceId)}${item.occurrenceDate ? '?date=' + encodeURIComponent(item.occurrenceDate) : ''}`
    : item.kind === 'reservation' ? reservationDetailPath(sourceId) : undefined)
  const from = Date.parse(item.startsAt) < start ? '00:00' : instantToWallTime(item.startsAt, zone).time
  const to = Date.parse(item.endsAt) >= end ? '24:00' : instantToWallTime(item.endsAt, zone).time
  return <div className="booking-schedule-event" data-kind={visible ? item.kind : 'occupied'}>
    <span className="booking-event-time">{from} – {to}</span>
    <div className="booking-event-detail">
      {source ? <Link className="booking-event-title" to={source}>{title}<ArrowUpRight size={14} aria-hidden="true" /></Link>
        : maintenance && reason !== undefined && onMaintenance ? <button type="button" className="booking-event-title" onClick={() => onMaintenance(sourceId)}>{title}<ChevronRight size={14} aria-hidden="true" /></button>
        : <span className="booking-event-title">{title}</span>}
      {visible && <span className="booking-event-source">
        {title !== t[item.kind] && <span>{t[item.kind]}</span>}
        {item.recurring && <span>{maintenanceLabels[locale].weekly}</span>}
      </span>}
    </div>
  </div>
}
