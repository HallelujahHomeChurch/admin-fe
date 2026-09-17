import { Button, IconButton, SearchableSelect, StatusBadge } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Plus, Save, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { MediaSyncApi, type MediaSyncManagedCollection } from '../../lib/media-sync-api'
import { readRuntimeConfig } from '../../auth/runtime-config'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { ChurchUnit, MeetingDetail, MeetingInput, MeetingOccurrenceOverrideInput, OperationsResource, OperationsStatusAction } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

type MeetingDraft = {
  key: string; name: string; description: string; churchUnitId: string; venueResourceId: string; timezone: string
  scheduleType: 'weekly' | 'once'; daysOfWeek: number[]; startTime: string; startsAt: string
  durationMinutes: string; visibility: 'public' | 'internal'; collectionIds: string[]
}

const emptyDraft: MeetingDraft = { key: '', name: '', description: '', churchUnitId: '', venueResourceId: '', timezone: 'Asia/Taipei', scheduleType: 'weekly', daysOfWeek: [], startTime: '10:00', startsAt: '', durationMinutes: '90', visibility: 'public', collectionIds: [] }
const weekdayKeys = ['weekdaySunday', 'weekdayMonday', 'weekdayTuesday', 'weekdayWednesday', 'weekdayThursday', 'weekdayFriday', 'weekdaySaturday'] as const

export function MeetingEditorPage() {
  const { meetingId } = useParams<{ meetingId: string }>()
  const isNew = meetingId === 'new'
  const navigate = useNavigate()
  const { operationsApi, operationsAccess, profile } = useAuth()
  const { messages } = useLocale()
  const canWrite = hasPermission(profile, 'operations:meetings:write') || operationsAccess.status === 'available' && operationsAccess.snapshot.orgRoles.some(({ role }) => role === 'meeting_manager')
  const canCreateUnit = hasPermission(profile, 'memberships:manage')
  const canCreateVenue = hasPermission(profile, 'operations:resources:write') || operationsAccess.status === 'available' && operationsAccess.snapshot.orgRoles.some(({ role }) => role === 'resource_manager')
  const nameRef = useRef<HTMLInputElement>(null)
  const [meeting, setMeeting] = useState<MeetingDetail | null>(null)
  const [draft, setDraft] = useState<MeetingDraft>(emptyDraft)
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [venues, setVenues] = useState<OperationsResource[]>([])
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [dialog, setDialog] = useState<'unit' | 'venue' | 'occurrence' | null>(null)
  const [occurrence, setOccurrence] = useState({ date: '', startsAt: '', duration: '', venueId: '', reason: '' })

  const load = useCallback(async (focus = false) => {
    const [options, nextMeeting] = await Promise.all([
      operationsApi.getOperationOptions('meetings'),
      isNew ? Promise.resolve(null) : operationsApi.getMeeting(meetingId!),
    ])
    const nextUnits = options.orgUnits
    const nextVenues = options.resources
    setUnits(nextUnits)
    setVenues(nextVenues)
    setMeeting(nextMeeting)
    setDraft(nextMeeting ? meetingDraft(nextMeeting) : { ...emptyDraft, churchUnitId: nextUnits[0]?.id ?? '', venueResourceId: nextVenues[0]?.id ?? '' })
    setError(null)
    setConflict(false)
    if (focus) window.setTimeout(() => nameRef.current?.focus(), 0)
  }, [isNew, meetingId, operationsApi])

  useEffect(() => {
    let active = true
    setLoading(true)
    void load().catch(() => { if (active) setError(messages.loadMeetingError) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [load, messages.loadMeetingError])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!canWrite || pending) return
    if ((draft.scheduleType === 'weekly' && draft.daysOfWeek.length === 0) || (draft.scheduleType === 'once' && !draft.startsAt)) { setError(messages.saveMeetingError); return }
    setPending(true); setError(null); setConflict(false)
    try {
      const input = meetingInput(draft)
      const saved = isNew ? await operationsApi.createMeeting(input, crypto.randomUUID()) : await operationsApi.updateMeeting(meeting!.id, meeting!.version, input)
      const collectionIds = draft.collectionIds
      if (collectionIds.length || !isNew) await operationsApi.replaceMeetingCollectionBindings(saved.id, saved.version, collectionIds)
      if (isNew) navigate(`/operations/meetings/${encodeURIComponent(saved.id)}`, { replace: true })
      else await load()
    } catch (cause) {
      if (isVersionConflict(cause)) { setConflict(true); setError(messages.meetingVersionConflict) }
      else setError(messages.saveMeetingError)
    } finally { setPending(false) }
  }

  async function changeStatus(action: OperationsStatusAction) {
    if (!meeting || pending) return
    setPending(true); setError(null)
    try { await operationsApi.setMeetingStatus(meeting.id, meeting.version, action); await load() }
    catch (cause) { if (isVersionConflict(cause)) { setConflict(true); setError(messages.meetingVersionConflict) } else setError(messages.saveMeetingError) }
    finally { setPending(false) }
  }

  async function saveOccurrence(cancelled: boolean) {
    if (!meeting || !occurrence.date || pending) return
    const input: MeetingOccurrenceOverrideInput = {
      cancelled,
      ...(occurrence.startsAt ? { startsAt: new Date(occurrence.startsAt).toISOString() } : {}),
      ...(occurrence.duration ? { durationMinutes: Number(occurrence.duration) } : {}),
      ...(occurrence.venueId ? { venueResourceId: occurrence.venueId } : {}),
      ...(occurrence.reason.trim() ? { reason: occurrence.reason.trim() } : {}),
    }
    setPending(true); setError(null)
    try { await operationsApi.putMeetingOccurrenceOverride(meeting.id, occurrence.date, meeting.version, input); setDialog(null); await load() }
    catch (cause) { if (isVersionConflict(cause)) { setConflict(true); setError(messages.meetingVersionConflict) } else setError(messages.saveOccurrenceError) }
    finally { setPending(false) }
  }

  async function restoreOccurrence(date: string) {
    if (!meeting || pending) return
    setPending(true); setError(null)
    try { await operationsApi.deleteMeetingOccurrenceOverride(meeting.id, date, meeting.version); await load() }
    catch (cause) { if (isVersionConflict(cause)) { setConflict(true); setError(messages.meetingVersionConflict) } else setError(messages.saveOccurrenceError) }
    finally { setPending(false) }
  }

  if (loading) return <p>{messages.loading}</p>

  return <section className="page-stack operations-meeting-editor">
    <header className="editor-page-header">
      <Link aria-label={messages.back} className="hhc-button hhc-button--ghost hhc-button--md" to="/operations/meetings"><ArrowLeft size={17} aria-hidden="true" /> {messages.back}</Link>
      <div className="editor-title-group"><h1>{isNew ? messages.createMeeting : meeting?.name ?? messages.meetings}</h1>{meeting ? <StatusBadge tone={meeting.status === 'active' ? 'success' : 'neutral'}>{messages[`${meeting.status}MeetingStatus`]}</StatusBadge> : null}</div>
      <div className="editor-header-actions">{canWrite ? <Button form="meeting-editor" type="submit" isPending={pending}><Save size={16} aria-hidden="true" />{messages.saveMeeting}</Button> : null}</div>
    </header>
    {error ? <div className="error-notice" role="alert"><span>{error}</span>{conflict ? <Button size="sm" variant="outline" onPress={() => void load(true)}>{messages.reloadMeeting}</Button> : null}</div> : null}
    <form className="operations-editor-form" id="meeting-editor" onSubmit={(event) => void save(event)}>
      <fieldset disabled={!canWrite || pending}>
        <section className="operations-editor-card"><h2>{messages.meetingDetails}</h2><div className="operations-form-grid">
          <Field label={messages.meetingName}><input ref={nameRef} aria-label={messages.meetingName} required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.currentTarget.value })} /></Field>
          <Field label={messages.meetingDescription}><textarea aria-label={messages.meetingDescription} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.currentTarget.value })} /></Field>
          <Field label={messages.churchUnit}><select aria-label={messages.churchUnit} required value={draft.churchUnitId} onChange={(event) => setDraft({ ...draft, churchUnitId: event.currentTarget.value })}>{units.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{canCreateUnit ? <Button size="sm" type="button" variant="ghost" onPress={() => setDialog('unit')}><Plus size={14} aria-hidden="true" />{messages.createChurchUnit}</Button> : null}</Field>
          <Field label={messages.venue}><select aria-label={messages.venue} required value={draft.venueResourceId} onChange={(event) => setDraft({ ...draft, venueResourceId: event.currentTarget.value })}>{venues.filter((item) => !draft.churchUnitId || item.churchUnitId === draft.churchUnitId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{canCreateVenue ? <Button size="sm" type="button" variant="ghost" onPress={() => setDialog('venue')}><Plus size={14} aria-hidden="true" />{messages.createVenue}</Button> : null}</Field>
        </div></section>
        <section className="operations-editor-card"><h2>{messages.meetingSchedule}</h2><div className="operations-form-grid">
          <Field label={messages.meetingDuration}><input aria-label={messages.meetingDuration} min="1" required type="number" value={draft.durationMinutes} onChange={(event) => setDraft({ ...draft, durationMinutes: event.currentTarget.value })} /></Field>
          <Field label={messages.meetingScheduleType}><select aria-label={messages.meetingScheduleType} value={draft.scheduleType} onChange={(event) => setDraft({ ...draft, scheduleType: event.currentTarget.value as MeetingDraft['scheduleType'] })}><option value="weekly">{messages.weeklySchedule}</option><option value="once">{messages.oneTimeSchedule}</option></select></Field>
          {draft.scheduleType === 'weekly' ? <><fieldset className="weekday-picker"><legend>{messages.meetingWeekdays}</legend>{weekdayKeys.map((key, day) => <label key={key}><input aria-label={messages[key]} checked={draft.daysOfWeek.includes(day)} type="checkbox" onChange={(event) => setDraft({ ...draft, daysOfWeek: event.currentTarget.checked ? [...draft.daysOfWeek, day].sort() : draft.daysOfWeek.filter((value) => value !== day) })} /> {messages[key]}</label>)}</fieldset><Field label={messages.meetingStartTime}><input aria-label={messages.meetingStartTime} required type="time" value={draft.startTime} onChange={(event) => setDraft({ ...draft, startTime: event.currentTarget.value })} /></Field></> : <Field label={messages.meetingStartsAt}><input aria-label={messages.meetingStartsAt} required type="datetime-local" value={draft.startsAt} onChange={(event) => setDraft({ ...draft, startsAt: event.currentTarget.value })} /></Field>}
        </div></section>
        <section className="operations-editor-card"><h2>{messages.lineMediaCollections}</h2><MeetingCollections value={draft.collectionIds} onChange={(collectionIds) => setDraft({ ...draft, collectionIds })} /><p><strong>{messages.nextQuickSyncWindow}</strong> {formatDateTime(meeting?.nextOccurrence?.startsAt)}</p></section>
        <details className="operations-editor-card" open={isNew}><summary>{messages.advancedSettings}</summary><div className="operations-form-grid">
          <Field label={messages.meetingKey}><input aria-label={messages.meetingKey} readOnly={!isNew} required value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.currentTarget.value })} /></Field>
          <Field label={messages.meetingTimezone}><input aria-label={messages.meetingTimezone} required value={draft.timezone} onChange={(event) => setDraft({ ...draft, timezone: event.currentTarget.value })} /></Field>
          <Field label={messages.visibility}><select aria-label={messages.visibility} value={draft.visibility} onChange={(event) => setDraft({ ...draft, visibility: event.currentTarget.value as MeetingDraft['visibility'] })}><option value="public">{messages.publicVisibility}</option><option value="internal">{messages.internalVisibility}</option></select></Field>
        </div></details>
      </fieldset>
    </form>
    {meeting ? <section className="operations-editor-card"><header className="operations-card-header"><h2>{messages.occurrenceChanges}</h2>{canWrite ? <Button variant="outline" onPress={() => { setOccurrence({ date: '', startsAt: '', duration: '', venueId: meeting.venueResourceId, reason: '' }); setDialog('occurrence') }}>{messages.changeOccurrence}</Button> : null}</header>{meeting.overrides.length ? <ul className="operations-override-list">{meeting.overrides.map((item) => <li key={item.occurrenceDate}><span>{item.occurrenceDate} · {item.cancelled ? messages.cancelledOccurrence : messages.changedOccurrence}{item.reason ? ` · ${item.reason}` : ''}</span>{canWrite ? <Button aria-label={`${messages.restoreOccurrence} ${item.occurrenceDate}`} size="sm" variant="ghost" onPress={() => void restoreOccurrence(item.occurrenceDate)}>{messages.restoreOccurrence}</Button> : null}</li>)}</ul> : <p>{messages.noOccurrenceChanges}</p>}</section> : null}
    {meeting && canWrite ? <section className="operations-editor-card"><h2>{messages.meetingStatusActions}</h2><div className="operations-status-actions">{statusActions(meeting.status).map((action) => <Button key={action} variant={action === 'archive' ? 'danger' : 'outline'} onPress={() => void changeStatus(action)}>{messages[`${action}Meeting`]}</Button>)}</div></section> : null}
    {dialog === 'unit' ? <CreateUnitDialog onClose={() => setDialog(null)} onCreate={async (key, name) => { const created = await operationsApi.createChurchUnit({ key, kind: 'congregation', name }, crypto.randomUUID()); await load(); setDraft((current) => ({ ...current, churchUnitId: created.id })); setDialog(null) }} /> : null}
    {dialog === 'venue' ? <CreateVenueDialog units={units} defaultUnitId={draft.churchUnitId} onClose={() => setDialog(null)} onCreate={async (input) => { const created = await operationsApi.createOperationsResource(input, crypto.randomUUID()); await load(); setDraft((current) => ({ ...current, churchUnitId: created.churchUnitId, venueResourceId: created.id, timezone: created.timezone })); setDialog(null) }} /> : null}
    {dialog === 'occurrence' ? <dialog aria-labelledby="occurrence-dialog-title" onKeyDown={(event) => { if (event.key === 'Escape') setDialog(null) }} open><h2 id="occurrence-dialog-title">{messages.changeOccurrence}</h2><div className="operations-form-grid"><Field label={messages.occurrenceDate}><input aria-label={messages.occurrenceDate} required type="date" value={occurrence.date} onChange={(event) => setOccurrence({ ...occurrence, date: event.currentTarget.value })} /></Field><Field label={messages.occurrenceStartsAt}><input aria-label={messages.occurrenceStartsAt} type="datetime-local" value={occurrence.startsAt} onChange={(event) => setOccurrence({ ...occurrence, startsAt: event.currentTarget.value })} /></Field><Field label={messages.occurrenceDuration}><input aria-label={messages.occurrenceDuration} min="1" type="number" value={occurrence.duration} onChange={(event) => setOccurrence({ ...occurrence, duration: event.currentTarget.value })} /></Field><Field label={messages.occurrenceVenue}><select aria-label={messages.occurrenceVenue} value={occurrence.venueId} onChange={(event) => setOccurrence({ ...occurrence, venueId: event.currentTarget.value })}>{venues.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field><Field label={messages.occurrenceReason}><input aria-label={messages.occurrenceReason} value={occurrence.reason} onChange={(event) => setOccurrence({ ...occurrence, reason: event.currentTarget.value })} /></Field></div><div className="modal-actions"><Button variant="ghost" onPress={() => setDialog(null)}>{messages.cancel}</Button><Button variant="danger" onPress={() => void saveOccurrence(true)}>{messages.cancelOccurrence}</Button><Button onPress={() => void saveOccurrence(false)}>{messages.saveOccurrence}</Button></div></dialog> : null}
  </section>
}

function Field({ children, label }: { children: ReactNode; label: string }) { return <label className="operations-field"><span>{label}</span>{children}</label> }
function meetingDraft(item: MeetingDetail): MeetingDraft { return { key: item.key, name: item.name, description: item.description ?? '', churchUnitId: item.churchUnitId, venueResourceId: item.venueResourceId, timezone: item.timezone, scheduleType: item.schedule.type, daysOfWeek: item.schedule.daysOfWeek ?? [], startTime: item.schedule.startTime ?? '', startsAt: toLocalDateTime(item.schedule.startsAt), durationMinutes: String(item.durationMinutes), visibility: item.visibility, collectionIds: [...item.collectionIds] } }
function meetingInput(draft: MeetingDraft): MeetingInput { return { key: draft.key.trim(), name: draft.name.trim(), ...(draft.description.trim() ? { description: draft.description.trim() } : {}), churchUnitId: draft.churchUnitId, venueResourceId: draft.venueResourceId, timezone: draft.timezone.trim(), schedule: draft.scheduleType === 'weekly' ? { type: 'weekly', daysOfWeek: draft.daysOfWeek, startTime: draft.startTime } : { type: 'once', startsAt: new Date(draft.startsAt).toISOString() }, durationMinutes: Number(draft.durationMinutes), visibility: draft.visibility } }
function toLocalDateTime(value?: string) { if (!value) return ''; const date = new Date(value); const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000); return local.toISOString().slice(0, 16) }
function formatDateTime(value?: string) { return value ? new Date(value).toLocaleString() : '—' }
function statusActions(status: MeetingDetail['status']): OperationsStatusAction[] { return status === 'active' ? ['pause', 'archive'] : status === 'paused' ? ['resume', 'archive'] : ['restore'] }
function isVersionConflict(cause: unknown) { return typeof cause === 'object' && cause !== null && 'status' in cause && cause.status === 412 }

function CreateUnitDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (key: string, name: string) => Promise<void> }) { const { messages } = useLocale(); const [key, setKey] = useState(''); const [name, setName] = useState(''); return <dialog aria-labelledby="unit-dialog-title" onKeyDown={(event) => { if (event.key === 'Escape') onClose() }} open><h2 id="unit-dialog-title">{messages.createChurchUnit}</h2><form onSubmit={(event) => { event.preventDefault(); void onCreate(key.trim(), name.trim()) }}><Field label={messages.stableKey}><input autoFocus required value={key} onChange={(event) => setKey(event.currentTarget.value)} /></Field><Field label={messages.name}><input required value={name} onChange={(event) => setName(event.currentTarget.value)} /></Field><div className="modal-actions"><Button variant="ghost" onPress={onClose}>{messages.cancel}</Button><Button type="submit">{messages.create}</Button></div></form></dialog> }
function CreateVenueDialog({ defaultUnitId, onClose, onCreate, units }: { defaultUnitId: string; onClose: () => void; onCreate: (input: { key: string; name: string; kind: 'venue'; churchUnitId: string; timezone: string; visibility: 'public' }) => Promise<void>; units: ChurchUnit[] }) { const { messages } = useLocale(); const [key, setKey] = useState(''); const [name, setName] = useState(''); const [unitId, setUnitId] = useState(defaultUnitId); const [timezone, setTimezone] = useState('Asia/Taipei'); return <dialog aria-labelledby="venue-dialog-title" onKeyDown={(event) => { if (event.key === 'Escape') onClose() }} open><h2 id="venue-dialog-title">{messages.createVenue}</h2><form onSubmit={(event) => { event.preventDefault(); void onCreate({ key: key.trim(), name: name.trim(), kind: 'venue', churchUnitId: unitId, timezone, visibility: 'public' }) }}><Field label={messages.stableKey}><input autoFocus required value={key} onChange={(event) => setKey(event.currentTarget.value)} /></Field><Field label={messages.name}><input required value={name} onChange={(event) => setName(event.currentTarget.value)} /></Field><Field label={messages.churchUnit}><select required value={unitId} onChange={(event) => setUnitId(event.currentTarget.value)}>{units.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field><Field label={messages.meetingTimezone}><input required value={timezone} onChange={(event) => setTimezone(event.currentTarget.value)} /></Field><div className="modal-actions"><Button variant="ghost" onPress={onClose}>{messages.cancel}</Button><Button type="submit">{messages.create}</Button></div></form></dialog> }


function MeetingCollections({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { getAccessToken, refreshAccessToken } = useAuth()
  const { messages } = useLocale()
  const api = useMemo(() => new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: readRuntimeConfig().accountApiBaseUrl, getAccessToken, refreshAccessToken }), [getAccessToken, refreshAccessToken])
  const [collections, setCollections] = useState<MediaSyncManagedCollection[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [retry, setRetry] = useState(0)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  useEffect(() => {
    let active = true
    setStatus('loading')
    void api.listAllCollections().then((items) => {
      if (active) { setCollections(items); setStatus('ready') }
    }).catch(() => { if (active) setStatus('error') })
    return () => { active = false }
  }, [api, retry])
  const options = collections.filter(({ collection, binding }) => !value.includes(collection.id) && `${collection.name} ${binding?.groupDisplayName ?? ''}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
  return <fieldset aria-label={messages.linkedCollections}>
    {status === 'loading' ? <p role="status">{messages.loading}</p> : null}
    {status === 'error' ? <div role="alert">{messages.loadMediaSyncError} <Button type="button" variant="ghost" onPress={() => setRetry((count) => count + 1)}>{messages.retry}</Button></div> : null}
    {status === 'ready' ? <>
      {collections.length === 0 ? <p>{messages.noMediaCollections}</p> : null}
      <div className="meeting-collection-picker"><SearchableSelect label={messages.searchMediaCollections} placeholder={collections.find(({ collection }) => collection.id === selected)?.collection.name ?? messages.searchMediaCollections} inputValue={query} emptyText={messages.noMediaCollections} loadingText={messages.loading} sectionLabels={{ selected: messages.lineMediaCollections }} items={options.map(({ collection, binding }) => ({ id: collection.id, label: collection.name, description: binding?.groupDisplayName ?? messages.meetingCollectionUnbound, section: 'selected' }))} onInputChange={setQuery} onSelectionChange={(id) => { setSelected(id); setQuery(collections.find(({ collection }) => collection.id === id)?.collection.name ?? '') }} /><Button type="button" isDisabled={!selected || value.includes(selected)} onPress={() => { if (selected && !value.includes(selected)) onChange([...value, selected]); setSelected(''); setQuery('') }}>{messages.bindCollection}</Button></div>
    </> : null}
    <ul className="media-sync-acl-chips">{value.map((id) => {
      const name = collections.find(({ collection }) => collection.id === id)?.collection.name ?? (status === 'ready' ? messages.meetingCollectionUnavailable : messages.loading)
      return <li key={id}><span className="media-sync-acl-chip-name">{name}</span><IconButton aria-label={`${messages.remove} ${name}`} icon={<X size={14} aria-hidden="true" />} size="sm" variant="ghost" onPress={() => onChange(value.filter((item) => item !== id))} /></li>
    })}</ul>
    <Link to="/operations/media-sync">{messages.lineMediaCollections}</Link>
  </fieldset>
}
