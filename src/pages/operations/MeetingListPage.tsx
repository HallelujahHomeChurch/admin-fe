import { DataTableFrame, StatusBadge } from '@hallelujahhomechurch/ui'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import type { ChurchUnit, Meeting, OperationsResource, PublicMeeting } from '../../lib/cms-api'
import { useLocale } from '../../preferences/locale-context'

export function MeetingListPage() {
  const { cmsApi } = useAuth()
  const { messages } = useLocale()
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [venues, setVenues] = useState<OperationsResource[]>([])
  const [publicMeetings, setPublicMeetings] = useState<PublicMeeting[]>([])
  const [includeArchived, setIncludeArchived] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(false)
    void Promise.all([
      cmsApi.listMeetings({ includeArchived, signal: controller.signal }),
      cmsApi.listChurchUnits({ includeArchived: true, signal: controller.signal }),
      cmsApi.listOperationsResources({ includeArchived: true, signal: controller.signal }),
      cmsApi.listPublicMeetings(controller.signal),
    ]).then(([nextMeetings, nextUnits, nextVenues, nextPublic]) => {
      if (controller.signal.aborted) return
      setMeetings(nextMeetings)
      setUnits(nextUnits)
      setVenues(nextVenues)
      setPublicMeetings(nextPublic)
    }).catch(() => { if (!controller.signal.aborted) setError(true) }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [cmsApi, includeArchived])

  const unitNames = new Map(units.map((item) => [item.id, item.name]))
  const venueNames = new Map(venues.map((item) => [item.id, item.name]))
  const publicByKey = new Map(publicMeetings.map((item) => [item.key, item]))

  return <section className="page-stack cms-list-page operations-meeting-list">
    <h1 className="sr-only">{messages.meetings}</h1>
    <div className="list-toolbar operations-list-toolbar">
      <label><input checked={includeArchived} type="checkbox" onChange={(event) => setIncludeArchived(event.currentTarget.checked)} /> {messages.showArchivedMeetings}</label>
      <Link className="hhc-button hhc-button--primary hhc-button--md" to="/operations/meetings/new">{messages.createMeeting}</Link>
    </div>
    {error ? <div className="error-notice" role="alert">{messages.loadMeetingsError}</div> : null}
    <DataTableFrame className="cms-list-frame">
      <table className="data-table" aria-busy={loading}>
        <thead><tr>
          <th data-column-kind="primary">{messages.meetingName}</th><th>{messages.churchUnit}</th><th>{messages.venue}</th><th>{messages.meetingSchedule}</th><th>{messages.nextOccurrence}</th><th>{messages.visibility}</th><th>{messages.status}</th><th>{messages.edit}</th>
        </tr></thead>
        <tbody>{meetings.map((item) => <tr key={item.id}>
          <td data-column-kind="primary"><strong>{item.name}</strong></td>
          <td>{unitNames.get(item.churchUnitId) ?? item.churchUnitId}</td>
          <td>{venueNames.get(item.venueResourceId) ?? item.venueResourceId}</td>
          <td>{scheduleLabel(item, messages)}</td>
          <td>{formatDateTime(publicByKey.get(item.key)?.nextOccurrence?.startsAt)}</td>
          <td>{messages[item.visibility === 'public' ? 'publicVisibility' : 'internalVisibility']}</td>
          <td><StatusBadge tone={item.status === 'active' ? 'success' : item.status === 'paused' ? 'warning' : 'neutral'}>{messages[`${item.status}MeetingStatus`]}</StatusBadge></td>
          <td><Link className="table-row-action" aria-label={`${messages.edit} ${item.name}`} to={`/operations/meetings/${encodeURIComponent(item.id)}`}>{messages.edit}</Link></td>
        </tr>)}</tbody>
      </table>
    </DataTableFrame>
  </section>
}

function scheduleLabel(meeting: Meeting, messages: ReturnType<typeof useLocale>['messages']) {
  if (meeting.schedule.type === 'once') return `${messages.oneTimeSchedule} · ${formatDateTime(meeting.schedule.startsAt)}`
  const days = (meeting.schedule.daysOfWeek ?? []).map((day) => messages[weekdayKeys[day] ?? 'weekdaySunday']).join(', ')
  return `${messages.weeklySchedule} · ${days} ${meeting.schedule.startTime ?? ''}`
}

const weekdayKeys = ['weekdaySunday', 'weekdayMonday', 'weekdayTuesday', 'weekdayWednesday', 'weekdayThursday', 'weekdayFriday', 'weekdaySaturday'] as const
function formatDateTime(value?: string) { return value ? new Date(value).toLocaleString() : '—' }
