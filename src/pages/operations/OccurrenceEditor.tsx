import { Button, DatePicker, Modal, Select } from '@hallelujahhomechurch/ui'
import { Link } from 'react-router-dom'
import { useState } from 'react'
import type { MeetingDetail, MeetingOccurrenceOverrideInput, OperationsResource } from '../../lib/operations-api'
import { instantToWallTime, wallInput, wallTimeToISOString } from '../../lib/schedule-time'
import { useLocale } from '../../preferences/locale-context'
import { bookingDetailCopy } from './booking-detail-copy'
import { MeetingVenues } from './MeetingVenues'

function originalOccurrence(meeting: MeetingDetail, date: string) {
  const override = meeting.overrides.find(item => item.occurrenceDate === date)
  const venueId = override?.venueResourceId || meeting.venueResourceId
  const additional = (override?.additionalVenueResourceIds ?? meeting.additionalVenueResourceIds ?? []).filter(id => id !== venueId)
  const start = date && (override?.startsAt || (meeting.schedule.type === 'once' ? meeting.schedule.startsAt
    : meeting.schedule.startTime && wallTimeToISOString(date, meeting.schedule.startTime, meeting.timezone)))
  const end = start && new Date(Date.parse(start) + (override?.durationMinutes ?? meeting.durationMinutes) * 60_000).toISOString()
  return { date, start: wallInput(start || undefined), end: wallInput(end || undefined), venueId, additional, reason: override?.reason ?? '', cancelled: override?.cancelled ?? false }
}

export function OccurrenceEditor({meeting, venues, pending, error, conflictRoute, initialDate = '', onReload, onClose, onDirty, onSave}: {
  meeting: MeetingDetail
  venues: OperationsResource[]
  pending: boolean
  error: string | null
  conflictRoute: string
  initialDate?: string
  onReload?: () => void
  onClose: () => void
  onDirty: (dirty: boolean) => void
  onSave: (date: string, input: MeetingOccurrenceOverrideInput) => Promise<void>
}) {
  const {locale, messages} = useLocale()
  const t = bookingDetailCopy[locale ?? 'en']
  const [draft, setDraft] = useState(() => {
    const next = meeting.nextOccurrence
    const nextDate = next?.occurrenceDate || (next?.startsAt ? instantToWallTime(next.startsAt,meeting.timezone).date : '')
    try { return originalOccurrence(meeting, initialDate || nextDate) } catch { return originalOccurrence(meeting,'') }
  })
  const [invalid, setInvalid] = useState(false)
  const original = originalOccurrence(meeting, draft.date)
  const names = (primary: string, other: string[]) => [primary, ...other].map(id => venues.find(item => item.id === id)?.name ?? id).join(' · ')
  const validDate = !draft.date || meeting.overrides.some(item => item.occurrenceDate === draft.date) || (meeting.schedule.type === 'weekly'
    ? meeting.schedule.daysOfWeek?.includes(new Date(draft.date+'T00:00:00Z').getUTCDay())
    : meeting.schedule.startsAt && instantToWallTime(meeting.schedule.startsAt,meeting.timezone).date === draft.date)
  const range = (start: string, end: string) => `${start.replace('T', ' ')} – ${start.slice(0,10) === end.slice(0,10) ? end.slice(11) : end.replace('T',' ')}`
  function change(next: typeof draft) { setDraft(next); setInvalid(false); onDirty(true) }
  async function submit(cancelled: boolean) {
    if (!validDate || !draft.date || (!cancelled && (!draft.start || !draft.end || draft.end <= draft.start))) { setInvalid(true); return }
    const body: MeetingOccurrenceOverrideInput = {cancelled}
    if (!cancelled) {
      const instant = (value: string) => wallTimeToISOString(value.slice(0,10), value.slice(11), 'Asia/Taipei')
      const existing = meeting.overrides.find(item => item.occurrenceDate === draft.date)
      if (existing?.startsAt || draft.start !== original.start) body.startsAt = instant(draft.start)
      const duration = (Date.parse(instant(draft.end)) - Date.parse(instant(draft.start))) / 60_000
      if (existing?.durationMinutes || duration !== meeting.durationMinutes) body.durationMinutes = duration
      if (existing?.venueResourceId || draft.venueId !== meeting.venueResourceId) body.venueResourceId = draft.venueId
      if (existing?.additionalVenueResourceIds || draft.additional.join() !== original.additional.join()) body.additionalVenueResourceIds = draft.additional
    }
    if (draft.reason.trim()) body.reason = draft.reason.trim()
    await onSave(draft.date, body)
  }
  return <Modal isOpen onOpenChange={open => { if (!open && !pending) onClose() }}>
    <Modal.Backdrop className="modal-backdrop"><Modal.Container className="operations-resource-settings">
      <Modal.Dialog className="operations-resource-settings-dialog">
        <Modal.Header><Modal.Heading>{messages.changeOccurrence}</Modal.Heading><Button variant="ghost" isDisabled={pending} onPress={onClose}>{t.close}</Button></Modal.Header>
        <Modal.Body className="operations-resource-settings-body">
          <form className="operations-form-grid" onSubmit={event => { event.preventDefault(); void submit(false) }}>
            <DatePicker label={messages.occurrenceDate} value={draft.date || null} isRequired isDisabled={pending}
              onChange={date => change(originalOccurrence(meeting, date ?? ''))} labels={{calendar: messages.occurrenceDate, previous: messages.previous, next: messages.next}} />
            <p>Asia/Taipei</p>
            <label className="operations-field">{messages.occurrenceStartsAt}<input required type="datetime-local" disabled={pending || !draft.date} value={draft.start} onChange={event => {
              const start = event.currentTarget.value
              const duration = (Date.parse(draft.end + '+08:00') - Date.parse(draft.start + '+08:00')) || meeting.durationMinutes * 60_000
              change({...draft, start, end: start ? wallInput(new Date(Date.parse(start + '+08:00') + duration).toISOString()) : ''})
            }} /></label>
            <label className="operations-field">{t.end}<input required type="datetime-local" disabled={pending || !draft.date} value={draft.end} onChange={event => change({...draft, end: event.target.value})} /></label>
            <Select isDisabled={pending || !draft.date} label={messages.occurrenceVenue} items={venues.map(item => ({id:item.id, label:item.name}))} selectedKey={draft.venueId}
              onSelectionChange={key => change({...draft, venueId: String(key), additional: draft.additional.filter(id => id !== key)})} />
            <fieldset disabled={pending || !draft.date}><MeetingVenues venues={venues} primary={draft.venueId} selected={draft.additional} onChange={additional => change({...draft,additional})} /></fieldset>
            <label className="operations-field">{messages.occurrenceReason}<input disabled={pending} value={draft.reason} onChange={event => change({...draft, reason:event.target.value})} /></label>
            {draft.date && <section className="booking-period-summary"><h3>{t.confirmation} · {draft.date}</h3>
              <dl><dt>{t.before}</dt><dd>{original.cancelled ? messages.cancelledOccurrence : range(original.start, original.end)} · {names(original.venueId, original.additional)}</dd>
              <dt>{t.after}</dt><dd>{range(draft.start,draft.end)} · {names(draft.venueId, draft.additional)}</dd></dl>
            </section>}
            {(error || invalid || !validDate) && <p role="alert">{error || t.invalid}</p>}
            {error && conflictRoute && <Link to={conflictRoute} target="_blank" rel="noopener noreferrer">{t.viewConflict}</Link>}
            {onReload && <Button type="button" variant="outline" onPress={onReload}>{messages.reloadMeeting}</Button>}
            <div className="modal-actions"><Button variant="danger" type="button" isDisabled={!validDate || !draft.date || pending} onPress={() => void submit(true)}>{messages.cancelOccurrence}</Button>
              <Button type="submit" isDisabled={!validDate || !draft.date || pending}>{messages.saveOccurrence}</Button></div>
          </form>
        </Modal.Body>
      </Modal.Dialog>
    </Modal.Container></Modal.Backdrop>
  </Modal>
}
