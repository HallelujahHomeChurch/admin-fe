import { Button, Select } from '@hallelujahhomechurch/ui'
import { Save } from 'lucide-react'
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
import { resourceLabels } from './resource-labels'
import './resource-pages.css'

const emptyResource = { key: '', name: '', timezone: 'Asia/Taipei', kind: 'venue' as OperationsResource['kind'], visibility: 'internal' as 'public' | 'internal' }

export function ResourceCreatePage() {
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
      unsaved.allowNavigation(() => void navigate(returnTo, { replace: true, state: { resourceSaved: true } }))
    } catch (error) {
      setFeedback(operationFailure(error))
    } finally {
      saving.current = false
    }
  }

  return <section className="page-stack resource-editor-page">
    <header className="editor-page-header"><ResourceBackLink /><h1 tabIndex={-1} ref={heading} className="editor-page-title">{labels.createAction}</h1>
      <div className="editor-header-actions"><Button type="submit" form="resource-create-form" isDisabled={pending}><Save size={16} aria-hidden="true" />{labels.createAction}</Button></div>
    </header>
    <OperationNotice state={feedback} />
    <section className="operations-editor-card"><h2>{labels.metadata}</h2>
      <form className="operations-form-grid resource-create-form" aria-label={labels.createAction} id="resource-create-form" onSubmit={event => void submit(event)}>
        <label className="operations-field">{labels.key}<input required aria-label={labels.key} value={draft.key} disabled={pending} onChange={(event) => setDraft({ ...draft, key: event.target.value })} /></label>
        <label className="operations-field">{labels.name}<input required aria-label={labels.name} value={draft.name} disabled={pending} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
        <fieldset disabled={pending}><legend>{labels.kind}</legend>
          {(['venue', 'vehicle'] as const).map((kind) => <label key={kind}><input name="resource-kind" type="radio" value={kind} checked={draft.kind === kind} onChange={() => setDraft({ ...draft, kind })} /> {labels[kind]}</label>)}
        </fieldset>
        <label className="operations-field">{labels.timezone}<input aria-label={labels.timezone} value={draft.timezone} disabled={pending} onChange={(event) => setDraft({ ...draft, timezone: event.target.value })} /></label>
        <Select isDisabled={pending} label={labels.visibility} items={[{ id: 'internal', label: labels.internal }, { id: 'public', label: labels.public }]} selectedKey={draft.visibility} onSelectionChange={(visibility) => setDraft({ ...draft, visibility: visibility as 'public' | 'internal' })} />
      </form>
    </section>
    {unsaved.dialog}
  </section>
}
