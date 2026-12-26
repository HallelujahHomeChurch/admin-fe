import type { OperationsApi } from '../../lib/operations-api'

type EventRow = Awaited<ReturnType<OperationsApi['registrations']['queryRegistrationEvents']>>['rows'][number]

export function eventDates(event: {startsAt?:string;endsAt:string}, locale:string) {
  const start=Date.parse(event.startsAt??''), end=Date.parse(event.endsAt)
  if (!(start<end)) return
  const fmt=new Intl.DateTimeFormat(locale,{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'})
  const first=fmt.format(start),last=fmt.format(end-1)
  return first===last?first:`${first} – ${last}`
}

function taipeiParts(ms: number) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(ms)
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? ''
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute') }
}

export function compactEventDates(event: { startsAt?: string; endsAt: string }) {
  const start = Date.parse(event.startsAt ?? '')
  const end = Date.parse(event.endsAt)
  if (!(start < end)) return
  const a = taipeiParts(start)
  const b = taipeiParts(end - 1)
  const first = `${a.y}/${a.m}/${a.d}`
  if (a.y === b.y && a.m === b.m && a.d === b.d) return first
  const last = a.y === b.y ? `${b.m}/${b.d}` : `${b.y}/${b.m}/${b.d}`
  return `${first} – ${last}`
}

export function compactWindowRange(event: { opensAt: string; closesAt: string }) {
  const openMs = Date.parse(event.opensAt)
  const closeMs = Date.parse(event.closesAt) - 1
  if (!Number.isFinite(openMs) || !Number.isFinite(closeMs)) return ''
  const a = taipeiParts(openMs)
  const b = taipeiParts(closeMs)
  const start = `${a.y}/${a.m}/${a.d} ${a.h}:${a.min}`
  const end = a.y === b.y ? `${b.m}/${b.d} ${b.h}:${b.min}` : `${b.y}/${b.m}/${b.d} ${b.h}:${b.min}`
  return `${start} – ${end}`
}

export function taipei(value: string, locale = 'zh-TW') {
  return new Date(value).toLocaleString(locale, { timeZone: 'Asia/Taipei', dateStyle: 'medium', timeStyle: 'short' })
}
// Registration windows use an exclusive upper bound.
export function lastSecond(value: string, locale = 'zh-TW') {
  return new Date(Date.parse(value) - 1).toLocaleString(locale, {
    timeZone: 'Asia/Taipei', dateStyle: 'medium', timeStyle: 'medium', hourCycle: 'h23',
  })
}
type Copy = ReturnType<typeof import('../../preferences/staff-copy').useStaffCopy>
export function windowTimes(event: { opensAt: string; closesAt: string }, tr?: Copy) {
  if (tr) return tr('台灣時間 {0} 全面開放，最後可報名時間 {1}', taipei(event.opensAt,tr.locale), lastSecond(event.closesAt,tr.locale))
  return '台灣時間 ' + taipei(event.opensAt) + ' 全面開放，最後可報名時間 ' + lastSecond(event.closesAt)
}
export function eventTitle(event: EventRow, tr?: Copy) {
  if (tr) return tr('{0} · {1} 結束',event.eventId.slice(0,8).toUpperCase(),taipei(event.endsAt,tr.locale))
  return event.eventId.slice(0, 8).toUpperCase() + ' · ' + taipei(event.endsAt) + ' 結束'
}

export const phaseLabel = { scheduled: '尚未全面開放', open: '全面開放中', closed: '已截止', paused: '已暫停' }
