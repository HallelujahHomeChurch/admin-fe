import { Button, DatePicker } from '@hallelujahhomechurch/ui'
import { getDayOfWeek, parseDate, today } from '@internationalized/date'
import { ArrowUpRight, ChevronLeft, ChevronRight, CalendarDays, List } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { hasCapability, hasPermission, routeCapabilities } from '../../lib/access-control'
import type { ResourceMaintenanceBlock, ResourceReservation, ResourceScheduleItem } from '../../lib/operations-api'
import { instantToWallTime } from '../../lib/schedule-time'
import { useLocale } from '../../preferences/locale-context'
import { bookingDetailCopy } from './booking-detail-copy'
import { maintenanceLabels } from './maintenance-schedule'
import { reservationDetailPath, reservationListPath } from './resource-routes'
import { resourceScheduleLabels } from './resource-schedule-labels'
import { ResourceWeekGrid, type ScheduleDay } from './ResourceWeekGrid'
import { displayAccountName } from '../../lib/account-display'
import { awaitsReview, queueLabels, reviewExpired } from './reservation-queue'
import { reservationLabels } from './reservation-labels'
import { useReservationClock } from './useReservationClock'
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
  const location = useLocation()
  const navigate = useNavigate()
  const saved = location.state?.resourceAgenda
  const restored = saved?.id === id && saved.date === date ? saved : undefined
  const selected = initialDate(restored?.selected ?? date)
  const weekView = restored?.week === true
  function select(nextDate: typeof selected, week = weekView) {
    void navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, {
      replace: true, state: { ...location.state, resourceAgenda: { id, date, selected: nextDate.toString(), week } },
    })
  }
  const [mobile, setMobile] = useState(() => window.matchMedia?.(mobileQuery).matches ?? false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const media = window.matchMedia?.(mobileQuery)
    const change = (event: MediaQueryListEvent) => setMobile(event.matches)
    media?.addEventListener?.('change', change)
    return () => media?.removeEventListener?.('change', change)
  }, [])
  const days = 7
  const first = !mobile && weekView ? selected.subtract({ days: getDayOfWeek(selected, 'en-US') }) : selected
  const format = new Intl.DateTimeFormat(locale, { timeZone: zone, year: 'numeric', month: 'short', day: 'numeric' })
  const range = format.formatRange(first.toDate(zone), first.add({ days: 6 }).toDate(zone))
  const step = mobile ? 1 : days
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
          <Button size="sm" variant="outline" aria-label={prev} onPress={() => select(selected.subtract({ days: step }))}><ChevronLeft size={17} aria-hidden="true" /></Button>
          <Button size="sm" variant="outline" onPress={() => select(today(zone))}>{labels.today}</Button>
          <Button size="sm" variant="outline" aria-label={next} onPress={() => select(selected.add({ days: step }))}><ChevronRight size={17} aria-hidden="true" /></Button>
        </div>
        <DatePicker label={t.date} value={selected.toString()} onChange={value => value && select(parseDate(value))}
          labels={{ calendar: t.date, previous: messages.previous, next: messages.next }} />
        {!mobile && <div className="booking-view-switch">
          <button type="button" aria-pressed={!weekView} onClick={() => select(selected, false)}><List size={15} aria-hidden="true" />{t.listView}</button>
          <button type="button" aria-pressed={weekView} onClick={() => select(selected, true)}><CalendarDays size={15} aria-hidden="true" />{t.weekView}</button>
        </div>}
      </div>
    </div>
    <ScheduleSources key={JSON.stringify([id, profile?.id, scopeVersion, canReadMeetings, canReadBookings, refreshKey, attempt])}
      weekView={!mobile && weekView} id={id} firstDate={first.toString()} days={days} selected={selected.toString()} onMaintenance={onMaintenance} maintenanceBlocks={maintenanceBlocks}
      canReadMeetings={canReadMeetings} canReadBookings={canReadBookings} retry={() => setAttempt(current => current + 1)} />
  </section>
}

type DayProps = Pick<ScheduleProps, 'id' | 'onMaintenance' | 'maintenanceBlocks'> & {
  weekView: boolean; firstDate: string; days: number; selected: string; canReadMeetings: boolean; canReadBookings: boolean; retry: () => void
}

function ScheduleSources(props: DayProps) {
  const { operationsApi } = useAuth()
  const { locale, messages } = useLocale()
  const { id, canReadBookings } = props
  const [bookings, setBookings] = useState<ResourceReservation[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!canReadBookings) return
    const controller = new AbortController()
    void operationsApi.listResourceReservations({ resourceId: id, signal: controller.signal }).then(items => {
      if (!controller.signal.aborted) setBookings(items.filter(item => item.resourceId === id))
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [operationsApi, id, canReadBookings])
  return <>
    {failed && <p role="alert">{reservationLabels[locale].error} <Button size="sm" variant="outline" onPress={props.retry}>{messages.retry}</Button></p>}
    <ScheduleDays key={props.firstDate + '/' + props.days} {...props} bookings={bookings ?? []} bookingLoadPending={canReadBookings && !failed && !bookings} />
  </>
}

function ScheduleDays({ weekView, id, firstDate, days, selected, onMaintenance, maintenanceBlocks, canReadMeetings, bookings, bookingLoadPending, retry }: DayProps & { bookings: ResourceReservation[]; bookingLoadPending: boolean }) {
  const { operationsApi, api } = useAuth()
  const { locale, messages } = useLocale()
  const labels = resourceScheduleLabels[locale]
  const [items, setItems] = useState<ResourceScheduleItem[] | null>(null)
  const [names, setNames] = useState(new Map<string, string>())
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
      if (canReadMeetings && sorted.some(item => item.kind === 'meeting' && item.sourceId)) {
        const meetings = await operationsApi.listMeetings({ signal }).catch(() => [])
        if (!signal.aborted) setNames(new Map(meetings.map(item => [item.id, item.name])))
      }
    }
    void load().catch(() => { if (!signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [operationsApi, id, firstDate, days, canReadMeetings])

  const reasons = new Map(maintenanceBlocks?.filter(block => block.resourceId === id).map(block => [block.id, block.reason]))
  const first = parseDate(firstDate)
  const formatDay = new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: 'short', month: 'numeric', day: 'numeric' })
  const now = useReservationClock(bookings)
  const bookingById = new Map(bookings.map(item => [item.id, item]))
  // The week grid shows effective occupation only. Unapproved requests belong in the agenda.
  const entries: AgendaEntry[] = [...(items ?? [])]
  if (!weekView) {
    for (const booking of bookings) {
      if (!awaitsReview(booking)) continue
      const interval = booking.pendingReschedule ?? booking
      entries.push({ kind: 'reservation', sourceId: booking.id, recurring: false, startsAt: interval.startsAt,
        endsAt: interval.endsAt, request: booking.pendingReschedule ? 'change' : 'new' })
    }
    entries.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
  }
  const rangeStart = first.toDate(zone).valueOf()
  const rangeEnd = first.add({ days }).toDate(zone).valueOf()
  const visibleRequesters = new Set<string>()
  for (const item of entries) {
    if (item.kind !== 'reservation' || !item.sourceId || Date.parse(item.startsAt) >= rangeEnd || Date.parse(item.endsAt) <= rangeStart) continue
    const userId = bookingById.get(item.sourceId)?.requesterUserId
    if (userId) visibleRequesters.add(userId)
  }
  const requesterIds = JSON.stringify([...visibleRequesters].sort())
  const [requesters, setRequesters] = useState(new Map<string, string>())
  useEffect(() => {
    if (weekView) return
    const controller = new AbortController()
    const ids: string[] = JSON.parse(requesterIds)
    void Promise.all(ids.map(async id => {
      try {
        const user = await api.getMembershipDirectoryUser(id, controller.signal)
        return [id, displayAccountName(user, user.email || id)] as const
      } catch { return [id, id] as const }
    })).then(values => { if (!controller.signal.aborted) setRequesters(new Map(values)) })
    return () => controller.abort()
  }, [api, requesterIds, weekView])
  if (failed) return <p role="alert">{labels.failed} <Button size="sm" variant="outline" onPress={retry}>{messages.retry}</Button></p>
  if (!items) return <p role="status">{messages.loading}</p>
  const scheduleDays = Array.from({ length: days }, (_, offset) => {
    const day = first.add({ days: offset })
    const start = day.toDate(zone).valueOf()
    const end = day.add({ days: 1 }).toDate(zone).valueOf()
    return { date: day.toString(), label: formatDay.format(start), start, end,
      entries: entries.filter(item => Date.parse(item.startsAt) < end && Date.parse(item.endsAt) > start) }
  })
  const renderEvent = (item: AgendaEntry, day: ScheduleDay) => {
    const booking = item.kind === 'reservation' && item.sourceId ? bookingById.get(item.sourceId) : undefined
    return <ScheduleEvent item={item} start={day.start} end={day.end}
      name={booking?.purpose || (item.kind === 'meeting' && item.sourceId ? names.get(item.sourceId) : undefined)}
      booking={booking} requester={booking && (requesters.get(booking.requesterUserId) ?? booking.requesterUserId)}
      expired={Boolean(booking && reviewExpired(booking, now))}
      reason={item.sourceId && reasons.get(item.sourceId)} onMaintenance={onMaintenance} weekView={weekView} />
  }
  if (weekView) return <ResourceWeekGrid days={scheduleDays} selected={selected} renderEvent={renderEvent} />
  const columns = reservationLabels[locale]
  const visibleDays = scheduleDays.filter(day => day.entries.length)
  if (!visibleDays.length && bookingLoadPending) return <p role="status">{messages.loading}</p>
  if (!visibleDays.length) return <p className="booking-agenda-empty">{labels.empty}</p>
  return <div className="booking-schedule-days">
    {visibleDays.map(day => <section className="booking-schedule-day" key={day.date} data-selected={day.date === selected}>
      <h3><time dateTime={day.date}>{day.label}</time><small>{labels.count(day.entries.length)}</small></h3>
      <div className="booking-agenda-columns" aria-hidden="true">
          {[columns.time, columns.status, columns.purpose, columns.requester, columns.actions].map(label => <span key={label}>{label}</span>)}
      </div>
      <ul>{day.entries.map((item, index) => <li key={index}>{renderEvent(item, day)}</li>)}</ul>
    </section>)}
  </div>
}

type AgendaEntry = ResourceScheduleItem & { request?: 'new' | 'change' }

function ScheduleEvent({ item, start, end, name, reason, booking, requester, expired, onMaintenance, weekView }: {
  item: AgendaEntry; start: number; end: number; name?: string; reason?: string; booking?: ResourceReservation
  requester?: string; expired: boolean; onMaintenance?: (id: string) => void; weekView: boolean
}) {
  const { profile } = useAuth()
  const { locale } = useLocale()
  const t = bookingDetailCopy[locale]
  const labels = resourceScheduleLabels[locale]
  const sourceId = item.sourceId
  const maintenance = item.kind === 'maintenance' && sourceId
  const visible = Boolean(maintenance || name)
  const title = maintenance ? reason?.trim() || t.maintenance : name || t.occupied
  const source = sourceId && name && (item.kind === 'meeting'
    ? `/operations/meetings/${encodeURIComponent(sourceId)}${item.occurrenceDate ? '?date=' + encodeURIComponent(item.occurrenceDate) : ''}`
    : item.kind === 'reservation' ? reservationDetailPath(sourceId) : undefined)
  const from = Date.parse(item.startsAt) < start ? '00:00' : instantToWallTime(item.startsAt, zone).time
  const to = Date.parse(item.endsAt) >= end ? '24:00' : instantToWallTime(item.endsAt, zone).time
  let status = booking?.status ? reservationLabels[locale].statuses[booking.status] : visible ? t[item.kind] : undefined
  if (item.request === 'change') status = expired ? queueLabels[locale].changeExpired : labels.change
  if (item.request === 'new' && expired) status = queueLabels[locale].expired
  const review = item.request && !expired && (booking?.canReview || hasPermission(profile, 'operations:reservations:approve'))
  const returnState = booking ? { fromResourceSchedule: true } : undefined
  return <div className="booking-schedule-event" data-kind={visible ? item.kind : 'occupied'} data-request={item.request}>
    <span className="booking-event-time">{from} – {to}</span>
    {!weekView && <div className="booking-event-status">{status && <span>{status}</span>}</div>}
    <div className="booking-event-detail">
      {source ? <Link className="booking-event-title" state={returnState} to={source}>{title}<ArrowUpRight size={14} aria-hidden="true" /></Link>
        : maintenance && reason !== undefined && onMaintenance ? <button type="button" className="booking-event-title" onClick={() => onMaintenance(sourceId)}>{title}<ChevronRight size={14} aria-hidden="true" /></button>
        : <span className="booking-event-title">{title}</span>}
      {visible && item.recurring && <small className="booking-event-source">{maintenanceLabels[locale].weekly}</small>}
    </div>
    {!weekView && <>
      <span className="booking-event-requester">{requester}</span>
      {review && source && <Link className="booking-event-review" state={returnState} to={source} aria-label={labels.review + ' ' + title}>{labels.review}</Link>}
    </>}
  </div>
}
