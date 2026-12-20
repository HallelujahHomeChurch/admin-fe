import type { ReactNode } from 'react'
import type { ResourceScheduleItem } from '../../lib/operations-api'

export type ScheduleDay = { date: string; label: string; start: number; end: number; entries: ResourceScheduleItem[] }

const hour = 3_600_000

// Overlapping events share the day column. A later, disjoint group gets its full width back.
function positioned(day: ScheduleDay) {
  const segments = day.entries.map(item => ({
    item, start: Math.max(0, (Date.parse(item.startsAt) - day.start) / hour),
    end: Math.min(24, (Date.parse(item.endsAt) - day.start) / hour), lane: 0, lanes: 1,
  }))
  let group: typeof segments = []
  let laneEnds: number[] = []
  function finishGroup() {
    for (const event of group) event.lanes = laneEnds.length
    laneEnds = []
    group = []
  }
  for (const event of segments) {
    if (laneEnds.every(end => end <= event.start)) finishGroup()
    const free = laneEnds.findIndex(end => end <= event.start)
    event.lane = free < 0 ? laneEnds.length : free
    laneEnds[event.lane] = event.end
    group.push(event)
  }
  finishGroup()
  return segments
}

export function ResourceWeekGrid({ days, selected, renderEvent }: {
  days: ScheduleDay[]; selected: string; renderEvent: (item: ResourceScheduleItem, day: ScheduleDay) => ReactNode
}) {
  const columns = days.map(positioned)
  let first = 8
  let last = 22
  for (const column of columns) for (const event of column) {
    first = Math.min(first, Math.floor(event.start))
    last = Math.max(last, Math.ceil(event.end))
  }
  const hours = Array.from({ length: last - first + 1 }, (_, offset) => first + offset)
  return <div className="resource-week-grid">
    <div className="resource-week-axis" aria-hidden="true">
      <div className="resource-week-header" />
      <div className="resource-week-body" style={{ height: (last - first) * 3 + 'rem' }}>
        {hours.map(value => <span key={value} style={{ top: (value - first) * 3 + 'rem' }}>{String(value).padStart(2, '0')}:00</span>)}
      </div>
    </div>
    {days.map((day, index) => <section key={day.date} data-selected={day.date === selected}>
      <h3 className="resource-week-header"><time dateTime={day.date}>{day.label}</time></h3>
      <ul className="resource-week-body" style={{ height: (last - first) * 3 + 'rem' }}>
        {columns[index].map(({ item, start, end, lane, lanes }, i) => <li key={i} data-late={start > last - 4 || undefined} style={{
          top: (start - first) * 3 + 'rem', height: (end - start) * 3 + 'rem',
          insetInlineStart: (lane / lanes) * 100 + '%', width: (100 / lanes) + '%',
        }}>{renderEvent(item, day)}</li>)}
      </ul>
    </section>)}
  </div>
}
