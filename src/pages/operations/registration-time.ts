import type { OperationsApi } from '../../lib/operations-api'

type EventRow = Awaited<ReturnType<OperationsApi['registrations']['queryRegistrationEvents']>>['rows'][number]

export function taipei(value: string) {
  return new Date(value).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'medium', timeStyle: 'short' })
}
// Registration windows use an exclusive upper bound.
export function lastSecond(value: string) {
  return new Date(Date.parse(value) - 1).toLocaleString('zh-TW', {
    timeZone: 'Asia/Taipei', dateStyle: 'medium', timeStyle: 'medium', hourCycle: 'h23',
  })
}
export function windowTimes(event: { opensAt: string; closesAt: string }) {
  return '台灣時間 ' + taipei(event.opensAt) + ' 全面開放，最後可報名時間 ' + lastSecond(event.closesAt)
}
export function eventTitle(event: EventRow) {
  return event.eventId.slice(0, 8).toUpperCase() + ' · ' + taipei(event.endsAt) + ' 結束'
}

export const phaseLabel = { scheduled: '尚未全面開放', open: '全面開放中', closed: '已截止', paused: '已暫停' }
