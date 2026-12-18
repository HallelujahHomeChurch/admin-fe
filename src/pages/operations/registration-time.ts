import type { OperationsApi } from '../../lib/operations-api'

type EventRow = Awaited<ReturnType<OperationsApi['registrations']['queryRegistrationEvents']>>['rows'][number]

export function taipei(value: string) {
  return new Date(value).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'medium', timeStyle: 'short' })
}
export function eventTitle(event: EventRow) {
  return event.eventId.slice(0, 8).toUpperCase() + ' · ' + taipei(event.endsAt) + ' 結束'
}

export const phaseLabel = { scheduled: '待開放', open: '開放中', closed: '已截止', paused: '已暫停' }
