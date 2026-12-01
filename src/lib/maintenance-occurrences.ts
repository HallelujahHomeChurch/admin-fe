import { fromDate, parseDate, toCalendarDate, toCalendarDateTime, toZoned } from '@internationalized/date'

const zone = 'Asia/Taipei'

export function taipeiDate(instant: Date) {
  return toCalendarDate(fromDate(instant, zone))
}

export function occurrenceStart(startsAt: string, date: string) {
  const first = toCalendarDateTime(fromDate(new Date(startsAt), zone))
  const day = parseDate(date)
  const distance = day.compare(toCalendarDate(first))
  if (distance < 0 || distance % 7 !== 0) return null
  return toZoned(first.add({ days: distance }), zone).toDate()
}

export function nextClosedDate(block: { startsAt: string; excludedDates?: string[] }, now: Date) {
  const first = taipeiDate(new Date(block.startsAt))
  const days = Math.max(0, taipeiDate(now).compare(first))
  let candidate = first.add({ weeks: Math.ceil(days / 7) })
  while ((occurrenceStart(block.startsAt, candidate.toString())?.getTime() ?? 0) <= now.getTime() || block.excludedDates?.includes(candidate.toString())) {
    candidate = candidate.add({ weeks: 1 })
  }
  return candidate.toString()
}
