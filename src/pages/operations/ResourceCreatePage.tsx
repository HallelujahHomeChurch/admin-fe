import { Button, Modal } from '@hallelujahhomechurch/ui'
import { Building2, Car, Save, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import { operationFailure, type OperationsResource } from '../../lib/operations-api'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { useLocale } from '../../preferences/locale-context'
import { OperationNotice, type OperationFeedback } from './operation-feedback'
import { ResourceBackLink } from './ResourceBackLink'
import { resourceListReturn } from './resource-routes'
import { bookingDetailCopy } from './booking-detail-copy'
import { resourceLabels } from './resource-labels'
import { resourceListCopy } from './resource-list-copy'
import './resource-pages.css'

const emptyResource = { key: '', name: '', timezone: 'Asia/Taipei', kind: 'venue' as OperationsResource['kind'], visibility: 'internal' as 'public' | 'internal' }

export function ResourceCreatePage() {
  return <ResourceCreateForm />
}

export function ResourceCreateForm({ onClose, onSaved }: { onClose?: () => void; onSaved?: () => void }) {
  const { operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = resourceLabels[locale]
  const location = useLocation()
  const navigate = useNavigate()
  const [draft, setDraft] = useState(emptyResource)
  const [feedback, setFeedback] = useState<OperationFeedback | null>(null)
  const saving = useRef(false)
  const createKey = useRef<{ payload: string; key: string } | null>(null)
  const pending = feedback === 'pending'
  const dirty = draft.key !== '' || draft.name !== '' || draft.timezone !== emptyResource.timezone || draft.kind !== emptyResource.kind || draft.visibility !== emptyResource.visibility
  const unsaved = useUnsavedChanges(dirty, pending)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  const returnTo = resourceListReturn(location.search)
  if (!hasPermission(profile, 'operations:resources:write')) return <Navigate replace to={returnTo} />

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving.current || !draft.key.trim() || !draft.name.trim()) return
    const input = { ...draft, ...(draft.kind === 'vehicle' ? { initialBookingPolicy: 'designated_vehicle' as const } : {}), key: draft.key.trim(), name: draft.name.trim() }
    const payload = JSON.stringify(input)
    if (createKey.current?.payload !== payload) createKey.current = { payload, key: crypto.randomUUID() }
    saving.current = true
    setFeedback('pending')
    try {
      await operationsApi.createOperationsResource(input, createKey.current.key)
      unsaved.allowNavigation(onSaved ?? (() => void navigate(returnTo, { replace: true, state: { resourceSaved: true } })))
    } catch (error) {
      setFeedback(operationFailure(error))
    } finally {
      saving.current = false
    }
  }

  const submitButton = <Button type="submit" form="resource-create-form" isDisabled={pending}><Save size={16} aria-hidden="true" />{labels.createAction}</Button>
  const form = <form className="operations-form-grid resource-create-form" aria-label={labels.createAction} id="resource-create-form" onSubmit={event => void submit(event)}>
    <fieldset className="resource-kind-choices" disabled={pending}><legend>{labels.kind}</legend>
      {(['venue', 'vehicle'] as const).map(kind => <label key={kind}>
        <input name="resource-kind" type="radio" value={kind} checked={draft.kind === kind} onChange={() => setDraft({ ...draft, kind })} />
        {kind === 'venue' ? <Building2 size={18} /> : <Car size={18} />}{labels[kind]}
      </label>)}
    </fieldset>
    <label className="operations-field resource-create-wide">{labels.name}<input required pattern="(?=.*\S).{1,200}" aria-label={labels.name} value={draft.name} disabled={pending} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
    <label className="operations-field resource-create-wide">{labels.key}<input required maxLength={120} pattern="[a-z0-9]+(-[a-z0-9]+)*" aria-describedby="resource-key-hint" placeholder="room-301" aria-label={labels.key} value={draft.key} disabled={pending} onChange={event => setDraft({ ...draft, key: event.target.value })} /><small id="resource-key-hint">{resourceListCopy[locale].keyHint}</small></label>
    <fieldset className="resource-visibility-choices" disabled={pending}><legend>{labels.visibility}</legend>
      {(['internal', 'public'] as const).map(visibility => <label key={visibility}>
        <input name="resource-visibility" type="radio" checked={draft.visibility === visibility} onChange={() => setDraft({ ...draft, visibility })} />{labels[visibility]}
      </label>)}
    </fieldset>
    <label className="operations-field">{labels.timezone}<input required aria-label={labels.timezone} value={draft.timezone} disabled={pending} onChange={event => setDraft({ ...draft, timezone: event.target.value })} /></label>
  </form>
  if (onClose) return <>
    <Modal isOpen onOpenChange={open => { if (!open) unsaved.confirmDiscard(onClose) }}>
      <Modal.Backdrop className="modal-backdrop"><Modal.Container className="modal-container" placement="center"><Modal.Dialog className="modal-dialog">
        <Modal.Header><Modal.Heading>{labels.createAction}</Modal.Heading>
          <Button size="sm" variant="ghost" aria-label={bookingDetailCopy[locale].close} isDisabled={pending} onPress={() => unsaved.confirmDiscard(onClose)}><X size={18} aria-hidden="true" /></Button>
        </Modal.Header>
        <Modal.Body><OperationNotice state={feedback} />{form}</Modal.Body>
        <Modal.Footer className="modal-actions"><Button variant="tertiary" isDisabled={pending} onPress={() => unsaved.confirmDiscard(onClose)}>{labels.cancel}</Button>{submitButton}</Modal.Footer>
      </Modal.Dialog></Modal.Container></Modal.Backdrop>
    </Modal>
    {unsaved.dialog}
  </>
  return <section className="page-stack resource-editor-page">
    <header className="editor-page-header"><ResourceBackLink /><h1 tabIndex={-1} ref={heading} className="editor-page-title">{labels.createAction}</h1>
      <div className="editor-header-actions">{submitButton}</div>
    </header>
    <OperationNotice state={feedback} />
    <section className="operations-editor-card"><h2>{labels.metadata}</h2>{form}</section>
    {unsaved.dialog}
  </section>
}
