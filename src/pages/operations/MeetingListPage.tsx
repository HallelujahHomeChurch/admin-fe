import { useMeetingWriter } from './useMeetingWriter'
import { DataTableFrame, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { AdminListPageLayout } from '../../components/patterns'
import type { ChurchUnit, Meeting, OperationsResource } from '../../lib/operations-api'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { useLocale } from '../../preferences/locale-context'

export function MeetingListPage() {
  const { operationsApi } = useAuth()
  const canWrite = useMeetingWriter()
  const { locale, messages } = useLocale()
  const action = canWrite ? messages.edit : ({'zh-Hant':'檢視', 'zh-Hans':'查看', en:'View', ja:'表示', ko:'보기'})[locale ?? 'en']
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [venues, setVenues] = useState<OperationsResource[]>([])
  const [includeArchived, setIncludeArchived] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [sort, setSort] = useState<{ key: 'name' | 'unit' | 'venue' | 'schedule' | 'next' | 'visibility' | 'status'; direction: SortDirection } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(false)
    void Promise.all([
      operationsApi.listMeetings({ includeArchived, signal: controller.signal }),
      operationsApi.getOperationOptions('meetings', controller.signal),
    ]).then(([nextMeetings, options]) => {
      if (controller.signal.aborted) return
      setMeetings(nextMeetings)
      setUnits(options.orgUnits)
      setVenues(options.resources)
    }).catch(() => { if (!controller.signal.aborted) setError(true) }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [operationsApi, includeArchived])

  const unitNames = new Map(units.map((item) => [item.id, item.name]))
  const venueNames = new Map(venues.map((item) => [item.id, item.name]))
  const venueList = (item: Meeting) => [item.venueResourceId, ...(item.additionalVenueResourceIds ?? [])].map(id => venueNames.get(id) ?? id).join(' · ')
  const visibleMeetings = sort ? sortTableRows(meetings, (item) => ({ name: item.name, unit: unitNames.get(item.churchUnitId) ?? item.churchUnitId, venue: venueList(item), schedule: scheduleLabel(item, messages), next: item.nextOccurrence?.startsAt ? Date.parse(item.nextOccurrence.startsAt) : 0, visibility: item.visibility, status: item.status })[sort.key], sort.direction, locale) : meetings
  const header = (key: typeof sort extends { key: infer K } | null ? K : never, label: string, firstDirection: SortDirection = 'asc') => <SortableColumnHeader direction={sort?.key === key ? sort.direction : undefined} onSort={() => setSort((current) => nextSort(current, key, firstDirection))}>{label}</SortableColumnHeader>

  return (
    <AdminListPageLayout
      className="operations-meeting-list"
      title={messages.meetings}
      countLabel={`${visibleMeetings.length} ${messages.items}`}
      headerActions={canWrite && <Link aria-label={messages.createMeeting} className="hhc-button hhc-button--primary hhc-button--md mobile-icon-action" to="/operations/meetings/new"><Plus size={17} aria-hidden="true" /><span className="mobile-action-label">{messages.create}</span></Link>}
      toolbarLeft={<label className="operations-list-toolbar"><input checked={includeArchived} type="checkbox" onChange={(event) => setIncludeArchived(event.currentTarget.checked)} /> {messages.showArchivedMeetings}</label>}
      notices={error ? <div className="error-notice" role="alert">{messages.loadMeetingsError}</div> : null}
    >
      <DataTableFrame className="cms-list-frame">
        <table className="data-table" aria-busy={loading}>
          <thead><tr>
            {header('name', messages.meetingName)}{header('unit', messages.churchUnit)}{header('venue', messages.venue)}{header('schedule', messages.meetingSchedule)}{header('next', messages.nextOccurrence, 'desc')}{header('visibility', messages.visibility)}{header('status', messages.status)}<th data-sort-excluded="action">{action}</th>
          </tr></thead>
          <tbody>{visibleMeetings.map((item) => <tr key={item.id}>
            <td data-column-kind="primary"><strong>{item.name}</strong></td>
            <td>{unitNames.get(item.churchUnitId) ?? item.churchUnitId}</td>
            <td>{venueList(item)}</td>
            <td>{scheduleLabel(item, messages)}</td>
            <td>{formatDateTime(item.nextOccurrence?.startsAt)}</td>
            <td>{messages[item.visibility === 'public' ? 'publicVisibility' : 'internalVisibility']}</td>
            <td><StatusBadge tone={item.status === 'active' ? 'success' : item.status === 'paused' ? 'warning' : 'neutral'}>{messages[`${item.status}MeetingStatus`]}</StatusBadge></td>
            <td><Link className="table-row-action" aria-label={`${action} ${item.name}`} to={`/operations/meetings/${encodeURIComponent(item.id)}`}>{action}</Link></td>
          </tr>)}{!loading && !error && meetings.length === 0 ? <tr><td className="empty-table-cell" colSpan={8}>—</td></tr> : null}</tbody>
        </table>
      </DataTableFrame>
    </AdminListPageLayout>
  )
}

function scheduleLabel(meeting: Meeting, messages: ReturnType<typeof useLocale>['messages']) {
  if (meeting.schedule.type === 'once') return `${messages.oneTimeSchedule} · ${formatDateTime(meeting.schedule.startsAt)}`
  const days = (meeting.schedule.daysOfWeek ?? []).map((day) => messages[weekdayKeys[day] ?? 'weekdaySunday']).join(', ')
  return `${messages.weeklySchedule} · ${days} ${meeting.schedule.startTime ?? ''}`
}

const weekdayKeys = ['weekdaySunday', 'weekdayMonday', 'weekdayTuesday', 'weekdayWednesday', 'weekdayThursday', 'weekdayFriday', 'weekdaySaturday'] as const
function formatDateTime(value?: string) { return value ? new Date(value).toLocaleString() : '—' }
