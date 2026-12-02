import { fromDate, parseDateTime, toZoned } from '@internationalized/date'

export function wallTimeToISOString(date: string, time: string, timeZone: string) {
  return toZoned(parseDateTime(`${date}T${time}`), timeZone, 'reject').toDate().toISOString()
}

export function instantToWallTime(value: string, timeZone: string) {
  const date = fromDate(new Date(value), timeZone)
  return { date: `${date.year}-${pad(date.month)}-${pad(date.day)}`, time: `${pad(date.hour)}:${pad(date.minute)}` }
}

function pad(value: number) { return String(value).padStart(2, '0') }

export function wallInput(value?: string, zone = 'Asia/Taipei') {
  if (!value) return ''
  const { date, time } = instantToWallTime(value, zone)
  return `${date}T${time}`
}
