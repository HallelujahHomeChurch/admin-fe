import { Button, Select, StatusBadge } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Plus, Save } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasCapability, hasPermission, routeCapabilities } from '../../lib/access-control'
import type { ChurchUnit, MeetingDetail, MeetingInput, MeetingOccurrenceOverrideInput, OperationsResource, OperationsStatusAction } from '../../lib/operations-api'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { useLocale } from '../../preferences/locale-context'

import { OccurrenceEditor } from './OccurrenceEditor'
import { MeetingVenues } from './MeetingVenues'
import { bookingDetailCopy } from './booking-detail-copy'
import { wallTimeToISOString, wallInput } from '../../lib/schedule-time'
import './booking-schedule.css'

type MeetingDraft = {
  key: string; name: string; description: string; churchUnitId: string; venueResourceId: string; additionalVenueResourceIds: string[]; timezone: string
  scheduleType: 'weekly' | 'once'; daysOfWeek: number[]; startTime: string; startsAt: string
  durationMinutes: string; visibility: 'public' | 'internal'
}

const emptyDraft: MeetingDraft = { key: '', name: '', description: '', churchUnitId: '', venueResourceId: '', additionalVenueResourceIds: [], timezone: 'Asia/Taipei', scheduleType: 'weekly', daysOfWeek: [], startTime: '10:00', startsAt: '', durationMinutes: '90', visibility: 'public' }
const weekdayKeys = ['weekdaySunday', 'weekdayMonday', 'weekdayTuesday', 'weekdayWednesday', 'weekdayThursday', 'weekdayFriday', 'weekdaySaturday'] as const

export function MeetingEditorPage() {
  const { meetingId } = useParams<{ meetingId: string }>()
  const isNew = meetingId === 'new'
  const navigate = useNavigate()
  const { operationsApi, operationsAccess, profile } = useAuth()
  const { messages, locale } = useLocale()
  const t = bookingDetailCopy[locale ?? 'en']
  const canWrite = hasPermission(profile, 'operations:meetings:write') || operationsAccess.status === 'available' && operationsAccess.snapshot.orgRoles.some(({ role }) => role === 'meeting_manager')
  const canCreateUnit = hasPermission(profile, 'memberships:manage')
  const canCreateVenue = hasPermission(profile, 'operations:resources:write')
  const loadErrorRef = useRef(messages.loadMeetingError)
  useEffect(() => { loadErrorRef.current = messages.loadMeetingError }, [messages.loadMeetingError])
  const nameRef = useRef<HTMLInputElement>(null)
  const [meeting, setMeeting] = useState<MeetingDetail | null>(null)
  const [draft, setDraft] = useState<MeetingDraft>(emptyDraft)
  const [savedDraft, setSavedDraft] = useState<MeetingDraft>(emptyDraft)
  const [childDirty, setChildDirty] = useState(false)
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [venues, setVenues] = useState<OperationsResource[]>([])
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [conflictRoute, setConflictRoute] = useState('')
  const [conflict, setConflict] = useState(false)
  const [searchParams] = useSearchParams()
  const initialDate = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.get('date') ?? '') ? searchParams.get('date')! : ''
  const [dialog, setDialog] = useState<'unit' | 'venue' | 'occurrence' | null>(initialDate ? 'occurrence' : null)

  const draftDirty = JSON.stringify(draft) !== JSON.stringify(savedDraft)
  const unsaved = useUnsavedChanges(draftDirty || childDirty, pending)
  function closeDialog() { unsaved.confirmDiscard(() => { setDialog(null); setChildDirty(false); setError(null) }, childDirty) }
  function writeError(cause: unknown, fallback: string) {
    setConflictRoute('')
    if (isVersionConflict(cause)) { setConflict(true); setError(messages.meetingVersionConflict); return }
    if (typeof cause === 'object' && cause && 'status' in cause && cause.status === 409) {
      if ('startsAt' in cause && typeof cause.startsAt === 'string' && Number.isFinite(Date.parse(cause.startsAt))
        && 'endsAt' in cause && typeof cause.endsAt === 'string' && Number.isFinite(Date.parse(cause.endsAt))) {
        const resource = 'resourceId' in cause && venues.find(item => item.id === cause.resourceId)
        if (resource && hasCapability(profile, routeCapabilities['/operations/resources'],operationsAccess)) setConflictRoute('/operations/resources?' + new URLSearchParams({resource:resource.id,date:wallInput(cause.startsAt).slice(0,10)}))
        setError([resource && resource.name, wallInput(cause.startsAt).replace('T',' '), '–', wallInput(cause.endsAt).replace('T',' '), t.timeUsed].filter(Boolean).join(' '))
      } else setError(t.timeUsed)
      return
    }
    setError(fallback)
  }

  const load = useCallback(async (focus = false, resetDraft = true) => {
    const [options, nextMeeting] = await Promise.all([
      operationsApi.getOperationOptions('meetings'),
      isNew ? Promise.resolve(null) : operationsApi.getMeeting(meetingId!),
    ])
    const nextUnits = options.orgUnits
    const nextVenues = options.resources.filter((resource) => resource.kind === 'venue')
    setUnits(nextUnits)
    setVenues(nextVenues)
    setMeeting(nextMeeting)
    if (resetDraft) { const nextDraft = nextMeeting ? meetingDraft(nextMeeting) : { ...emptyDraft, churchUnitId: nextUnits[0]?.id ?? '', venueResourceId: nextVenues[0]?.id ?? '' }; setDraft(nextDraft); setSavedDraft(nextDraft) }
    setError(null)
    setConflict(false); setConflictRoute('')
    if (focus) window.setTimeout(() => nameRef.current?.focus(), 0)
  }, [isNew, meetingId, operationsApi])

  useEffect(() => {
    let active = true
    setLoading(true)
    void load().catch(() => { if (active) setError(loadErrorRef.current) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [load])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!canWrite || pending) return
    if ((draft.scheduleType === 'weekly' && draft.daysOfWeek.length === 0) || (draft.scheduleType === 'once' && !draft.startsAt)) { setError(messages.saveMeetingError); return }
    setPending(true); setError(null); setConflict(false)
    try {
      const input = meetingInput(draft)
      const saved = isNew ? await operationsApi.createMeeting(input, crypto.randomUUID()) : await operationsApi.updateMeeting(meeting!.id, meeting!.version, input)
      if (isNew) unsaved.allowNavigation(() => navigate(`/operations/meetings/${encodeURIComponent(saved.id)}`, { replace: true }))
      else await load()
    } catch (cause) {
      writeError(cause, messages.saveMeetingError)
    } finally { setPending(false) }
  }

  async function changeStatus(action: OperationsStatusAction) {
    if (!meeting || pending) return
    setPending(true); setError(null)
    try { await operationsApi.setMeetingStatus(meeting.id, meeting.version, action); await load(false, false) }
    catch (cause) { if (isVersionConflict(cause)) { setConflict(true); setError(messages.meetingVersionConflict) } else setError(messages.saveMeetingError) }
    finally { setPending(false) }
  }

  async function saveOccurrence(date: string, input: MeetingOccurrenceOverrideInput) {
    if (!meeting || !canWrite || pending) return
    setPending(true); setError(null)
    try {
      await operationsApi.putMeetingOccurrenceOverride(meeting.id, date, meeting.version, input)
      setDialog(null); setChildDirty(false); await load(false, false)
    } catch (cause) { writeError(cause, messages.saveOccurrenceError) }
    finally { setPending(false) }
  }

  async function restoreOccurrence(date: string) {
    if (!meeting || pending) return
    setPending(true); setError(null)
    try { await operationsApi.deleteMeetingOccurrenceOverride(meeting.id, date, meeting.version); await load(false, false) }
    catch (cause) { if (isVersionConflict(cause)) { setConflict(true); setError(messages.meetingVersionConflict) } else setError(messages.saveOccurrenceError) }
    finally { setPending(false) }
  }

  if (loading) return <p>{messages.loading}</p>

  return <section className="page-stack operations-meeting-editor">
    <header className="editor-page-header">
      <Link aria-label={messages.back} className="hhc-button hhc-button--ghost hhc-button--md" to="/operations/meetings"><ArrowLeft size={17} aria-hidden="true" /> {messages.back}</Link>
      <div className="editor-title-group"><h1>{isNew ? messages.createMeeting : meeting?.name ?? messages.meetings}</h1>{meeting ? <StatusBadge tone={meeting.status === 'active' ? 'success' : 'neutral'}>{messages[`${meeting.status}MeetingStatus`]}</StatusBadge> : null}</div>
      <div className="editor-header-actions">{canWrite ? <Button aria-label={messages.saveMeeting} className="mobile-icon-action" form="meeting-editor" type="submit" isPending={pending}><Save size={16} aria-hidden="true" /><span className="mobile-action-label">{messages.save}</span></Button> : null}</div>
    </header>
    {error && dialog !== 'occurrence' ? <div className="error-notice" role="alert"><span>{error}</span>{conflictRoute && <Link to={conflictRoute} target="_blank" rel="noopener noreferrer">{t.viewConflict}</Link>}{conflict ? <Button size="sm" variant="outline" onPress={() => unsaved.confirmDiscard(() => { setDialog(null); setChildDirty(false); void load(true) })}>{messages.reloadMeeting}</Button> : null}</div> : null}
    <form className="operations-editor-form" id="meeting-editor" onSubmit={(event) => void save(event)}>
      <fieldset disabled={!canWrite || pending}>
        <section className="operations-editor-card"><h2>{messages.meetingDetails}</h2><div className="operations-form-grid">
          <Field label={messages.meetingName}><input ref={nameRef} aria-label={messages.meetingName} required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.currentTarget.value })} /></Field>
          <Field label={messages.meetingDescription}><textarea aria-label={messages.meetingDescription} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.currentTarget.value })} /></Field>
          <div className="operations-field"><Select label={messages.churchUnit} items={units.map((item) => ({ id: item.id, label: item.name }))} selectedKey={draft.churchUnitId} onSelectionChange={(churchUnitId) => setDraft({ ...draft, churchUnitId: String(churchUnitId) })} />{canCreateUnit ? <Button size="sm" type="button" variant="ghost" onPress={() => setDialog('unit')}><Plus size={14} aria-hidden="true" />{messages.createChurchUnit}</Button> : null}</div>

        </div></section>
        <section className="operations-editor-card"><h2>{messages.meetingSchedule}</h2><div className="operations-form-grid">
          <div className="operations-field"><Select label={t.primary} items={venues.map((item) => ({ id: item.id, label: item.name }))} selectedKey={draft.venueResourceId} onSelectionChange={(venueResourceId) => setDraft({ ...draft, venueResourceId: String(venueResourceId), additionalVenueResourceIds: draft.additionalVenueResourceIds.filter(id => id !== venueResourceId) })} />{canCreateVenue ? <Button size="sm" type="button" variant="ghost" onPress={() => setDialog('venue')}><Plus size={14} aria-hidden="true" />{messages.createVenue}</Button> : null}</div>
          <MeetingVenues venues={venues} primary={draft.venueResourceId} selected={draft.additionalVenueResourceIds} onChange={additionalVenueResourceIds => setDraft({...draft, additionalVenueResourceIds})} />
          <Field label={messages.meetingDuration}><input aria-label={messages.meetingDuration} min="1" required type="number" value={draft.durationMinutes} onChange={(event) => setDraft({ ...draft, durationMinutes: event.currentTarget.value })} /></Field>
          <Select label={messages.meetingScheduleType} items={[{ id: 'weekly', label: messages.weeklySchedule }, { id: 'once', label: messages.oneTimeSchedule }]} selectedKey={draft.scheduleType} onSelectionChange={(scheduleType) => setDraft({ ...draft, scheduleType: scheduleType as MeetingDraft['scheduleType'] })} />
          {draft.scheduleType === 'weekly' ? <><fieldset className="weekday-picker"><legend>{messages.meetingWeekdays}</legend>{weekdayKeys.map((key, day) => <label key={key}><input aria-label={messages[key]} checked={draft.daysOfWeek.includes(day)} type="checkbox" onChange={(event) => setDraft({ ...draft, daysOfWeek: event.currentTarget.checked ? [...draft.daysOfWeek, day].sort() : draft.daysOfWeek.filter((value) => value !== day) })} /> {messages[key]}</label>)}</fieldset><Field label={messages.meetingStartTime}><input aria-label={messages.meetingStartTime} required type="time" value={draft.startTime} onChange={(event) => setDraft({ ...draft, startTime: event.currentTarget.value })} /></Field></> : <Field label={messages.meetingStartsAt}><input aria-label={messages.meetingStartsAt} required type="datetime-local" value={draft.startsAt} onChange={(event) => setDraft({ ...draft, startsAt: event.currentTarget.value })} /></Field>}
          <p className="booking-period-summary">{t.period} · {draft.scheduleType === 'weekly' ? [messages.weeklySchedule, ...draft.daysOfWeek.map(day => messages[weekdayKeys[day]]), draft.startTime].join(' · ') : draft.startsAt.replace('T',' ')} · {draft.durationMinutes} min · {draft.timezone}</p>
        </div></section>
        <details className="operations-editor-card" open={isNew}><summary>{messages.advancedSettings}</summary><div className="operations-form-grid">
          <Field label={messages.meetingKey}><input aria-label={messages.meetingKey} readOnly={!isNew} required value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.currentTarget.value })} /></Field>
          <Field label={messages.meetingTimezone}><input aria-label={messages.meetingTimezone} required value={draft.timezone} onChange={(event) => setDraft({ ...draft, timezone: event.currentTarget.value })} /></Field>
          <Select label={messages.visibility} items={[{ id: 'public', label: messages.publicVisibility }, { id: 'internal', label: messages.internalVisibility }]} selectedKey={draft.visibility} onSelectionChange={(visibility) => setDraft({ ...draft, visibility: visibility as MeetingDraft['visibility'] })} />
        </div></details>
      </fieldset>
    </form>
    {meeting ? <section className="operations-editor-card"><header className="operations-card-header"><h2>{messages.occurrenceChanges}</h2>{canWrite ? <Button variant="outline" onPress={() => { setError(null); setChildDirty(false); setDialog('occurrence') }}>{messages.changeOccurrence}</Button> : null}</header>{meeting.overrides.length ? <ul className="operations-override-list">{meeting.overrides.map((item) => <li key={item.occurrenceDate}><span>{item.occurrenceDate} · {item.cancelled ? messages.cancelledOccurrence : messages.changedOccurrence}{item.reason ? ` · ${item.reason}` : ''}</span>{canWrite ? <Button aria-label={`${messages.restoreOccurrence} ${item.occurrenceDate}`} size="sm" variant="ghost" onPress={() => void restoreOccurrence(item.occurrenceDate)}>{messages.restoreOccurrence}</Button> : null}</li>)}</ul> : <p>{messages.noOccurrenceChanges}</p>}</section> : null}
    {meeting && canWrite ? <section className="operations-editor-card"><h2>{messages.meetingStatusActions}</h2><div className="operations-status-actions">{statusActions(meeting.status).map((action) => <Button key={action} variant={action === 'archive' ? 'danger' : 'outline'} onPress={() => void changeStatus(action)}>{messages[`${action}Meeting`]}</Button>)}</div></section> : null}
    {dialog === 'unit' ? <CreateUnitDialog onClose={closeDialog} onDirtyChange={setChildDirty} onCreate={async (name) => { const created = await operationsApi.createChurchUnit({ kind: 'church', name }, crypto.randomUUID()); await load(false, false); setChildDirty(false); setDraft((current) => ({ ...current, churchUnitId: created.id })); setDialog(null) }} /> : null}
    {dialog === 'venue' ? <CreateVenueDialog onClose={closeDialog} onDirtyChange={setChildDirty} onCreate={async (input) => { const created = await operationsApi.createOperationsResource(input, crypto.randomUUID()); await load(false, false); setChildDirty(false); setDraft((current) => ({ ...current, venueResourceId: created.id, timezone: created.timezone })); setDialog(null) }} /> : null}
    {dialog === 'occurrence' && meeting && canWrite && <OccurrenceEditor meeting={meeting} venues={venues} initialDate={initialDate} pending={pending} error={error} conflictRoute={conflictRoute}
      onReload={conflict ? () => unsaved.confirmDiscard(() => { setDialog(null); setChildDirty(false); void load(true) }) : undefined}
      onClose={closeDialog} onDirty={setChildDirty} onSave={saveOccurrence} />}
    {unsaved.dialog}
  </section>
}

function Field({ children, label }: { children: ReactNode; label: string }) { return <label className="operations-field"><span>{label}</span>{children}</label> }
function meetingDraft(item: MeetingDetail): MeetingDraft { return { key: item.key, name: item.name, description: item.description ?? '', churchUnitId: item.churchUnitId, venueResourceId: item.venueResourceId, additionalVenueResourceIds: item.additionalVenueResourceIds ?? [], timezone: item.timezone, scheduleType: item.schedule.type, daysOfWeek: item.schedule.daysOfWeek ?? [], startTime: item.schedule.startTime ?? '', startsAt: wallInput(item.schedule.startsAt, item.timezone), durationMinutes: String(item.durationMinutes), visibility: item.visibility } }
function meetingInput(draft: MeetingDraft): MeetingInput { return { key: draft.key.trim(), name: draft.name.trim(), ...(draft.description.trim() ? { description: draft.description.trim() } : {}), churchUnitId: draft.churchUnitId, venueResourceId: draft.venueResourceId, additionalVenueResourceIds: draft.additionalVenueResourceIds, timezone: draft.timezone.trim(), schedule: draft.scheduleType === 'weekly' ? { type: 'weekly', daysOfWeek: draft.daysOfWeek, startTime: draft.startTime } : { type: 'once', startsAt: wallTimeToISOString(draft.startsAt.slice(0,10), draft.startsAt.slice(11), draft.timezone) }, durationMinutes: Number(draft.durationMinutes), visibility: draft.visibility } }
function statusActions(status: MeetingDetail['status']): OperationsStatusAction[] { return status === 'active' ? ['pause', 'archive'] : status === 'paused' ? ['resume', 'archive'] : ['restore'] }
function isVersionConflict(cause: unknown) { return typeof cause === 'object' && cause !== null && 'status' in cause && cause.status === 412 }

function CreateUnitDialog({ onClose, onCreate, onDirtyChange }: { onDirtyChange: (dirty: boolean) => void; onClose: () => void; onCreate: (name: string) => Promise<void> }) { const { messages } = useLocale(); const [name, setName] = useState(''); useEffect(() => onDirtyChange(name !== ''), [name, onDirtyChange]); return <dialog aria-labelledby="unit-dialog-title" onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); onClose() } }} open><h2 id="unit-dialog-title">{messages.createChurchUnit}</h2><form onSubmit={(event) => { event.preventDefault(); void onCreate(name.trim()) }}><Field label={messages.name}><input autoFocus required value={name} onChange={(event) => setName(event.currentTarget.value)} /></Field><div className="modal-actions"><Button variant="ghost" onPress={onClose}>{messages.cancel}</Button><Button type="submit">{messages.create}</Button></div></form></dialog> }
function CreateVenueDialog({ onCreate, onClose, onDirtyChange }: {
  onCreate: (input: {key: string; name: string; kind: 'venue'; timezone: string; visibility: 'public'}) => Promise<void>
  onClose: () => void
  onDirtyChange: (dirty: boolean) => void
}) {
  const { messages } = useLocale()
  const [key, setKey] = useState('')
  const [name, setName] = useState('')
  const [timezone, setTimezone] = useState('Asia/Taipei')
  useEffect(() => onDirtyChange(Boolean(key || name || timezone !== 'Asia/Taipei')), [key, name, timezone, onDirtyChange])

  return <dialog aria-labelledby="venue-dialog-title" onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); onClose() } }} open>
    <h2 id="venue-dialog-title">{messages.createVenue}</h2>
    <form aria-labelledby="venue-dialog-title" onSubmit={(event) => {
      event.preventDefault()
      void onCreate({ key: key.trim(), name: name.trim(), kind: 'venue', timezone, visibility: 'public' })
    }}>
      <Field label={messages.stableKey}><input autoFocus required value={key} onChange={(event) => setKey(event.currentTarget.value)} /></Field>
      <Field label={messages.name}><input required value={name} onChange={(event) => setName(event.currentTarget.value)} /></Field>
      <Field label={messages.meetingTimezone}><input required value={timezone} onChange={(event) => setTimezone(event.currentTarget.value)} /></Field>
      <div className="modal-actions"><Button variant="ghost" onPress={onClose}>{messages.cancel}</Button><Button type="submit">{messages.create}</Button></div>
    </form>
  </dialog>
}
