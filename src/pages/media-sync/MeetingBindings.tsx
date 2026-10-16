import { Button, Card, SearchableSelect } from '@hallelujahhomechurch/ui'
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { ChurchUnit, MeetingBindingSummary } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

export function MeetingBindings({ collectionId }: { collectionId: string }) {
  const { operationsApi, profile, operationsAccess } = useAuth()
  const { messages } = useLocale()
  const [meetings, setMeetings] = useState<MeetingBindingSummary[]>([])
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const globalWrite = hasPermission(profile, 'operations:meetings:write')
  const roles = operationsAccess.status === 'available' ? operationsAccess.snapshot.orgRoles.filter(({ role }) => role === 'meeting_manager') : []
  const scopedUnitIds = roles.map(({ orgUnit }) => orgUnit.id).sort().join('\0')
  function canWrite(meeting: MeetingBindingSummary) {
    if (globalWrite) return true
    const visited = new Set<string>()
    let id: string | undefined = meeting.churchUnitId
    while (id && !visited.has(id)) {
      if (roles.some(({ orgUnit }) => orgUnit.id === id)) return true
      visited.add(id)
      id = units.find((unit) => unit.id === id)?.parentId
    }
    return false
  }
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setMeetings([]); setUnits([])
    void Promise.all([
      operationsApi.listMeetingBindingSummaries(controller.signal),
      globalWrite || !scopedUnitIds ? Promise.resolve(null) : operationsApi.getOperationOptions('meetings', controller.signal),
    ]).then(([details, options]) => {
      if (!controller.signal.aborted) setUnits(options?.orgUnits ?? [])
      if (!controller.signal.aborted) { setMeetings(details); setError(details.some(item => !item.collectionIds) ? messages.loadMeetingsError : null) }
    }).catch(() => {
      if (!controller.signal.aborted) { setMeetings([]); setUnits([]); setError(messages.loadMeetingsError) }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [operationsApi, messages.loadMeetingsError, retry, globalWrite, scopedUnitIds, collectionId])

  async function change(meeting: MeetingBindingSummary, selected: boolean) {
    if (!meeting.collectionIds || !canWrite(meeting) || saving.current) return
    saving.current = true; setBusy(true); setError(null)
    try {
      const fresh = await operationsApi.getMeeting(meeting.id)
      if (!canWrite(fresh)) throw new Error('meeting_access_changed')
      const collectionIds = fresh.collectionIds.filter((id) => id !== collectionId)
      if (selected) collectionIds.push(collectionId)
      const updated = await operationsApi.replaceMeetingCollectionBindings(fresh.id, fresh.version, collectionIds)
      setMeetings((items) => items.map((item) => item.id === updated.id ? { ...fresh, ...updated, collectionIds } : item))
    } catch (cause) {
      setError(typeof cause === 'object' && cause !== null && 'status' in cause && cause.status === 412 ? messages.meetingVersionConflict : messages.saveMeetingError)
    } finally { saving.current = false; setBusy(false) }
  }
  const linked = meetings.filter((meeting) => meeting.collectionIds?.includes(collectionId))
  const nextWindow = linked.filter((meeting) => meeting.status === 'active' && meeting.nextOccurrence?.status === 'scheduled').map((meeting) => meeting.nextOccurrence!).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0]
  return <Card className="media-sync-card media-sync-meetings-card">
    <Card.Header><Card.Title>{messages.linkedMeetings}</Card.Title></Card.Header>
    <Card.Content className="media-sync-card-content">
      {error ? <div role="alert"><p>{error}</p><Button variant="ghost" isDisabled={busy} onPress={() => { setLoading(true); setRetry((value) => value + 1) }}>{messages.reloadMeeting}</Button></div> : null}
      {loading ? <p>{messages.loading}</p> : <>
        <SearchableSelect
          label={messages.meetings}
          inputValue={query}
          onInputChange={setQuery}
          emptyText="—"
          loadingText={messages.loading}
          items={meetings.filter((meeting) => meeting.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map((meeting) => ({ id: meeting.id, label: meeting.name, isDisabled: busy || !meeting.collectionIds || !canWrite(meeting) || meeting.collectionIds?.includes(collectionId) }))}
          onSelectionChange={(id) => {
            const meeting = meetings.find((item) => item.id === id)
            if (meeting && !meeting.collectionIds?.includes(collectionId)) void change(meeting, true)
          }}
        />
        {linked.length ? <ul className="media-sync-acl-chips media-sync-meeting-chips">{linked.map((meeting) => <li key={meeting.id}>
          <span className="media-sync-acl-chip-label media-sync-acl-chip-name" title={meeting.name}>{meeting.name}</span>
          <Button size="sm" variant="ghost" className="media-sync-chip-remove" aria-label={`${messages.remove} ${meeting.name}`} isDisabled={busy || !canWrite(meeting)} onPress={() => void change(meeting, false)}><X size={14} aria-hidden="true" /></Button>
        </li>)}</ul> : <p>{messages.noLinkedMeetings}</p>}
        <p className="media-sync-quick-window">{messages.mediaSyncQuickWindow}: {nextWindow ? `${new Date(nextWindow.startsAt).toLocaleString()} – ${new Date(nextWindow.endsAt).toLocaleString()}` : '—'}</p>
      </>}
    </Card.Content>
  </Card>
}
