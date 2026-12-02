import { parseDate } from '@internationalized/date'
import { occurrenceStart } from './maintenance-occurrences'
import { instantToWallTime, wallTimeToISOString } from './schedule-time'
import type { MeetingDetail, ResourceMaintenanceBlock, ResourceReservation, ResourceScheduleItem } from './operations-api'

export function mockBookingSchedule(id: string, from: string, to: string, meetings: MeetingDetail[], reservations: ResourceReservation[], blocks: ResourceMaintenanceBlock[]) {
  const items: ResourceScheduleItem[] = []
  const intersects = (start: string, end: string) => Date.parse(start) < Date.parse(to) && Date.parse(end) > Date.parse(from)
  const add = (item: ResourceScheduleItem) => { if (intersects(item.startsAt,item.endsAt)) items.push(item) }
  const first = parseDate(instantToWallTime(from,'Asia/Taipei').date).subtract({days: 1})
  const last = parseDate(instantToWallTime(to,'Asia/Taipei').date)
  for (const meeting of meetings.filter(item => item.status === 'active')) {
    const dates = new Set(meeting.overrides.map(item => item.occurrenceDate))
    if (meeting.schedule.type === 'once' && meeting.schedule.startsAt) dates.add(instantToWallTime(meeting.schedule.startsAt,meeting.timezone).date)
    else for (let day = first; day.compare(last) <= 0; day = day.add({days:1})) {
      if (meeting.schedule.daysOfWeek?.includes(day.toDate('UTC').getUTCDay())) dates.add(day.toString())
    }
    for (const date of dates) {
      const override = meeting.overrides.find(item => item.occurrenceDate === date)
      const venues = [override?.venueResourceId || meeting.venueResourceId,...(override?.additionalVenueResourceIds ?? meeting.additionalVenueResourceIds ?? [])]
      if (override?.cancelled || !venues.includes(id)) continue
      const startsAt = override?.startsAt || meeting.schedule.startsAt || wallTimeToISOString(date,meeting.schedule.startTime!,meeting.timezone)
      const endsAt = new Date(Date.parse(startsAt) + (override?.durationMinutes ?? meeting.durationMinutes)*60_000).toISOString()
      add({kind:'meeting',startsAt,endsAt,sourceId:meeting.id,occurrenceDate:date,recurring:meeting.schedule.type === 'weekly' && !override})
    }
  }
  for (const item of reservations.filter(item => item.resourceId === id && item.status === 'approved')) {
    add({kind:'reservation',startsAt:item.startsAt,endsAt:item.endsAt,sourceId:item.id,recurring:false})
  }
  for (const item of blocks.filter(item => item.resourceId === id && item.status === 'active')) {
    if (item.recurrence !== 'weekly') add({kind:'maintenance',startsAt:item.startsAt,endsAt:item.endsAt,sourceId:item.id,recurring:false})
    else for (let day = first; day.compare(last) <= 0; day = day.add({days:1})) {
      const date = day.toString()
      const start = occurrenceStart(item.startsAt,date)
      if (start && !item.excludedDates?.includes(date)) {
        const end = start.getTime() + Date.parse(item.endsAt) - Date.parse(item.startsAt)
        add({kind:'maintenance',startsAt:start.toISOString(),endsAt:new Date(end).toISOString(),sourceId:item.id,occurrenceDate:date,recurring:true})
      }
    }
  }
  return {items: items.sort((a,b) => Date.parse(a.startsAt)-Date.parse(b.startsAt))}
}
