import { Button, StatusBadge } from '@hallelujahhomechurch/ui'
import { CalendarDays, Pencil, Plus } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import { operationFailure, type ArchiveImpact, type ApprovalMode, type BookingPolicy, type OperationsResource, type ReservationSettings, type ResourceMaintenanceBlock } from '../../lib/operations-api'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { useLocale } from '../../preferences/locale-context'
import { BookingAudienceFields } from './BookingAudienceFields'
import { ResourceSchedule } from './ResourceSchedule'
import { WeeklyException } from './WeeklyException'
import { bookingDetailCopy } from './booking-detail-copy'
import { bookingLabels } from './booking-policy-labels'
import { formatMaintenance, maintenanceInterval, maintenanceLabels } from './maintenance-schedule'
import { OperationNotice, type OperationFeedback } from './operation-feedback'
import { ResourceBackLink } from './ResourceBackLink'
import { resourceListPath, resourceListReturn } from './resource-routes'
import { resourceLabels } from './resource-labels'
import './resource-pages.css'

const emptyMaintenance = { reason: '', startsAt: '', endsAt: '', weekly: false }
function requestKey(previous: { payload: string; key: string } | null, input: unknown) {
  const payload = JSON.stringify(input)
  return previous?.payload === payload ? previous : { payload, key: crypto.randomUUID() }
}

export function ResourceDetailPage({ edit = false }: { edit?: boolean }) {
  const { resourceId = '' } = useParams()
  const { operationsApi, profile } = useAuth()
  const { locale, messages } = useLocale()
  const location = useLocation()
  const labels = resourceLabels[locale]
  const details = bookingDetailCopy[locale]
  const [resource, setResource] = useState<OperationsResource | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (resource?.id === resourceId) heading.current?.focus()
  }, [resource?.id, resourceId, edit])
  // The detail response includes the current actor's resource-specific management grant.
  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    setResource(null)
    void operationsApi.getOperationsResource(resourceId, controller.signal).then(found => {
      if (controller.signal.aborted) return
      if (found.id === resourceId && found.status !== 'archived') setResource(found)
      else setFailed(true)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [operationsApi, profile?.id, resourceId, attempt])

  const canManage = hasPermission(profile, 'operations:resources:write') || resource?.canManage === true
  const basePath = resourceListPath + '/' + encodeURIComponent(resourceId)
  if (resource?.id === resourceId && edit && !canManage) return <Navigate replace to={basePath + location.search} state={location.state} />

  return <section className="page-stack resource-editor-page" aria-label={resource?.name ?? labels.title}>
    <header className="editor-page-header">
      <ResourceBackLink /><h1 tabIndex={-1} ref={heading} className="editor-page-title">{resource?.name ?? labels.title}</h1>
      {resource?.id === resourceId && canManage && <div className="editor-header-actions">
        <Link className="hhc-button hhc-button--secondary hhc-button--md" replace state={{ fromResourceList: location.state?.fromResourceList }}
          to={basePath + (edit ? '' : '/edit') + location.search}>
          {edit ? <CalendarDays size={17} aria-hidden="true" /> : <Pencil size={16} aria-hidden="true" />}
          {edit ? details.schedule : details.settings}
        </Link>
      </div>}
    </header>
    {failed ? <div className="error-notice" role="alert">{labels.error} <Button size="sm" variant="secondary" onPress={() => setAttempt(current => current + 1)}>{messages.retry}</Button></div>
      : resource?.id !== resourceId ? <p role="status">{messages.loading}</p>
      : edit ? <ResourceSettings key={resource.id} resource={resource} onMetadata={setResource} />
      : <section className="operations-editor-card">
        <div className="resource-section-title"><h2>{details.schedule}</h2><StatusBadge tone={resource.reservationEnabled ? 'success' : 'neutral'}>{resource.reservationEnabled ? labels.enabled : labels.disabled}</StatusBadge></div>
        <ResourceCalendar resourceId={resource.id} canManage={canManage} />
      </section>}
  </section>
}

function ResourceCalendar({ resourceId, canManage }: { resourceId: string; canManage: boolean }) {
  const location = useLocation()
  const navigate = useNavigate()
  const date = new URLSearchParams(location.search).get('date') ?? ''
  return <ResourceSchedule key={resourceId + date} id={resourceId} date={date} onMaintenance={canManage ? sourceBlock => {
    void navigate(resourceListPath + '/' + encodeURIComponent(resourceId) + '/edit' + location.search, { replace: true, state: { fromResourceList: location.state?.fromResourceList, sourceBlock } })
  } : undefined} />
}

function ResourceSettings({ resource: selected, onMetadata: setSelected }: { resource: OperationsResource; onMetadata: (resource: OperationsResource) => void }) {
  const { operationsApi } = useAuth()
  const { locale, messages } = useLocale()
  const labels = resourceLabels[locale]
  const schedule = maintenanceLabels[locale]
  const details = bookingDetailCopy[locale]
  const location = useLocation()
  const navigate = useNavigate()
  const resourceId = selected.id
  const [sourceBlock, setSourceBlock] = useState(location.state?.sourceBlock ?? '')
  const [impact, setImpact] = useState<ArchiveImpact | null>(null)
  const maintenanceId = useId()
  const endField = useRef<HTMLInputElement>(null)
  const [settings, setSettings] = useState<ReservationSettings | null>(null)
  const [rename, setRename] = useState(selected.name)
  const [policyDraft, setPolicyDraft] = useState<ApprovalMode | null>(null)
  const [accessDraft,setAccessDraft] = useState<BookingPolicy>({})
  const [maintenance, setMaintenance] = useState<ResourceMaintenanceBlock[]>([])
  const [addingMaintenance, setAddingMaintenance] = useState(false)
  const [maintenanceDraft, setMaintenanceDraft] = useState(emptyMaintenance)
  const [configurationFeedback, setConfigurationFeedback] = useState<OperationFeedback | null>(null)
  const configurationRequest = useRef<AbortController | null>(null)
  const configurationSaving = useRef(false)
  const maintenanceKey = useRef<{ payload: string; key: string } | null>(null)
  const maintenanceDirty = Boolean(maintenanceDraft.reason || maintenanceDraft.startsAt || maintenanceDraft.endsAt || maintenanceDraft.weekly)
  const nameDirty = rename !== selected.name
  const configurationDirty = nameDirty || maintenanceDirty || Object.keys(accessDraft).length > 0 || Boolean(policyDraft && policyDraft !== settings?.approvalMode)
  const configurationPending = configurationFeedback === 'pending'
  const configurationUnavailable = configurationPending || configurationFeedback === 'loading' || configurationFeedback === 'stale' || configurationFeedback === 'reloadFailed'
  const unsaved = useUnsavedChanges(configurationDirty, configurationPending)
  const loadConfiguration = useCallback(async (refreshResource = false) => {
    configurationRequest.current?.abort()
    const request = new AbortController()
    configurationRequest.current = request
    setConfigurationFeedback('loading')
    try {
      const [nextSettings, nextMaintenance, nextResource] = await Promise.all([
        operationsApi.getResourceReservationSettings(resourceId, request.signal),
        operationsApi.listResourceMaintenanceBlocks(resourceId, request.signal),
        refreshResource ? operationsApi.getOperationsResource(resourceId, request.signal) : null,
      ])
      if (request.signal.aborted) return
      if (nextResource) {
        if (nextResource.version !== nextSettings.version) {
          setConfigurationFeedback('reloadFailed')
          return
        }
        setSelected(nextResource)
        setRename(nextResource.name)
        setAccessDraft({})
        setPolicyDraft(null)
        setMaintenanceDraft(emptyMaintenance)
        setAddingMaintenance(false)
        maintenanceKey.current = null
        setImpact(null)
      }
      setSettings(nextSettings)
      setMaintenance(nextMaintenance)
      setConfigurationFeedback(null)
    } catch {
      if (!request.signal.aborted) setConfigurationFeedback('reloadFailed')
    }
  }, [operationsApi, resourceId, setSelected])

  useEffect(() => {
    void loadConfiguration()
    return () => configurationRequest.current?.abort()
  }, [loadConfiguration])

  async function updateConfiguration(action: (signal: AbortSignal) => Promise<void>) {
    const request = configurationRequest.current
    if (!request || request.signal.aborted || configurationUnavailable || configurationSaving.current) return
    configurationSaving.current = true
    setConfigurationFeedback('pending')
    try {
      await action(request.signal)
      if (!request.signal.aborted) setConfigurationFeedback('saved')
    } catch (error) {
      if (!request.signal.aborted) setConfigurationFeedback(operationFailure(error))
    } finally {
      configurationSaving.current = false
    }
  }

  async function saveSettings(enabled: boolean, ...policy: [mode?: ApprovalMode, access?: BookingPolicy]) {
    if (!settings) return
    await updateConfiguration(async (signal) => {
      const next = await operationsApi.updateResourceReservationSettings(selected.id, settings.version, enabled, ...policy)
      if (signal.aborted) return
      setSettings(next)
      setSelected({
        ...selected, reservationEnabled: next.enabled,
        version: selected.version === settings.version ? next.version : selected.version,
      })
      if (policy.length) {
        setPolicyDraft(null)
        setAccessDraft({})
      }
    })
  }

  async function updateResourceMetadata(change: {name: string} | {visibility: 'public'}) {
    if (!settings) return
    await updateConfiguration(async signal => {
      const current = await operationsApi.getOperationsResource(selected.id, signal)
      if (signal.aborted) return
      const {key, name, description, kind, locationContentId, timezone} = current
      const updated = await operationsApi.updateOperationsResource(current.id, selected.version, {
        key, name, description, kind, locationContentId, timezone, visibility: current.visibility, ...change,
      })
      if (signal.aborted) return
      setSelected(updated)
      setRename(updated.name)
      setSettings({...settings, version: updated.version})
    })
  }

  async function addMaintenance(event: React.FormEvent) {
    event.preventDefault()
    if (!maintenanceDraft.reason.trim() || !maintenanceDraft.startsAt || !maintenanceDraft.endsAt) return
    const interval = maintenanceInterval(maintenanceDraft.startsAt, maintenanceDraft.endsAt, maintenanceDraft.weekly)
    if (!interval) {
      setConfigurationFeedback(maintenanceDraft.weekly ? 'invalidWeeklyRange' : 'invalidRange')
      endField.current?.focus()
      return
    }
    const input = { resourceId: selected.id, reason: maintenanceDraft.reason.trim(), ...interval }
    await updateConfiguration(async (signal) => {
      maintenanceKey.current = requestKey(maintenanceKey.current, input)
      const next = await operationsApi.createResourceMaintenanceBlock(input, maintenanceKey.current.key)
      if (signal.aborted) return
      setMaintenanceDraft(emptyMaintenance)
      setAddingMaintenance(false)
      maintenanceKey.current = null
      setMaintenance((current) => [...current.filter((block) => block.id !== next.id), next])
    })
  }

  async function cancelMaintenance(block: ResourceMaintenanceBlock) {
    if (block.resourceId !== selected.id) return
    await updateConfiguration(async (signal) => {
      const next = await operationsApi.cancelResourceMaintenanceBlock(block.id, block.version)
      if (!signal.aborted) setMaintenance((current) => current.map((item) => item.id === block.id ? next : item))
    })
  }

  const invalidRange = configurationFeedback === 'invalidRange' || configurationFeedback === 'invalidWeeklyRange'
  function changeMaintenance(change: Partial<typeof emptyMaintenance>) {
    setMaintenanceDraft(current => ({ ...current, ...change }))
    if (invalidRange) setConfigurationFeedback(null)
  }
  const timeHint = `${maintenanceId}-time`
  const rangeError = `${maintenanceId}-error`
  return <>
    <OperationNotice id={rangeError} state={configurationFeedback} onReload={() => unsaved.confirmDiscard(() => void loadConfiguration(true), configurationDirty)} />
    {settings && <div className="resource-settings-grid">
      <div className="resource-settings-column">
        <section className="operations-editor-card">
          <div className="resource-section-title"><h2>{labels.metadata}</h2><StatusBadge tone={settings.enabled ? 'success' : 'neutral'}>{settings.enabled ? labels.enabled : labels.disabled}</StatusBadge></div>
          <dl className="resource-metadata">
            <div><dt>{labels.kind}</dt><dd>{labels[selected.kind]}</dd></div>
            <div><dt>{labels.key}</dt><dd>{selected.key}</dd></div>
            <div><dt>{labels.timezone}</dt><dd>{selected.timezone}</dd></div>
            <div><dt>{labels.visibility}</dt><dd>{labels[selected.visibility]}</dd></div>
          </dl>
          <form className="operations-form-grid" onSubmit={event => {
            event.preventDefault()
            if (nameDirty && rename.trim()) void updateResourceMetadata({name:rename.trim()})
          }}><label className="operations-field">{labels.name}<input required value={rename} disabled={configurationUnavailable} onChange={event => setRename(event.target.value)}/></label>
            <Button type="submit" isDisabled={configurationUnavailable || !nameDirty || !rename.trim()}>{messages.save} {labels.name}</Button>
          </form>
          {settings.audience && selected.visibility === 'internal' && <Button
            type="button" className="resource-card-action" variant="outline" isDisabled={configurationUnavailable || configurationDirty}
            onPress={() => void updateResourceMetadata({visibility:'public'})}>{bookingLabels[locale].makePublic}</Button>}
        </section>
        <section className="operations-editor-card"><h2>{details.settings}</h2>
          <label><input type="checkbox" checked={settings.enabled} disabled={configurationUnavailable || Object.keys(accessDraft).length > 0 || Boolean(policyDraft && policyDraft !== settings.approvalMode)} onChange={() => void saveSettings(!settings.enabled)} /> {labels.reservationEnabled}</label>
          {settings.approvalMode && <form className="resource-policy-form" onSubmit={(event) => {
            event.preventDefault()
            if (Object.keys(accessDraft).length && settings.approvalMode) void saveSettings(settings.enabled, policyDraft ?? settings.approvalMode, accessDraft)
            else if (policyDraft && policyDraft !== settings.approvalMode) void saveSettings(settings.enabled, policyDraft)
          }}>
            {settings.audience && <BookingAudienceFields key={settings.resourceId} settings={settings} draft={accessDraft} isPublic={selected.visibility === 'public'} disabled={configurationUnavailable} onChange={draft => {
              const normalized = {...draft}
              if (normalized.bookingChurchId === (settings.bookingChurchId ?? '')) delete normalized.bookingChurchId
              if (normalized.audience === settings.audience && !(settings.audience === 'church_members' && normalized.bookingChurchId !== undefined)) delete normalized.audience
              if (normalized.nonmemberLimit === settings.nonmemberLimit) delete normalized.nonmemberLimit
              if (normalized.designatedMemberIds && [...normalized.designatedMemberIds].sort().join() === [...(settings.designatedMemberIds ?? [])].sort().join()) delete normalized.designatedMemberIds
              setAccessDraft(normalized)
            }} />}
            <fieldset disabled={configurationUnavailable}><legend>{labels.approval}</legend>
              {(['manual', 'automatic'] as const).map((mode) => <label key={mode}><input type="radio" name="approval-mode" value={mode} checked={(policyDraft ?? settings.approvalMode) === mode} onChange={() => setPolicyDraft(mode)} /> {labels[mode]}</label>)}
            </fieldset>
            <Button type="submit" isDisabled={configurationUnavailable || (settings.audience === 'church_members' && accessDraft.bookingChurchId !== undefined && !accessDraft.audience) || (!Object.keys(accessDraft).length && (!policyDraft || policyDraft === settings.approvalMode))}>{settings.audience ? bookingLabels[locale].save : labels.savePolicy}</Button>
          </form>}
        </section>
      </div>
      <div className="resource-settings-column">
        <section className="operations-editor-card">
          <div className="resource-section-title"><h2 id={maintenanceId}>{labels.maintenance}</h2>
            {!addingMaintenance && <Button size="sm" variant="outline" isDisabled={configurationUnavailable} onPress={() => setAddingMaintenance(true)}>
              <Plus size={15} aria-hidden="true" />{labels.addMaintenance}
            </Button>}
          </div>
          {maintenance.length ? <ul className="operations-maintenance-list">{maintenance.map((block) => <li key={block.id} tabIndex={-1} ref={node => { if (node && sourceBlock === block.id) { node.focus(); setSourceBlock('') } }}>
            <div><strong>{block.reason}</strong><div id={`${maintenanceId}-${block.id}`}>{formatMaintenance(block, locale)} · {schedule.zone}</div></div>
            {block.recurrence === 'weekly' && <WeeklyException block={block} disabled={configurationUnavailable}
              onUpdate={next => setMaintenance(current => current.map(item => item.id === next.id && item.version <= next.version ? next : item))} />}
            {block.status === 'active'
              ? <Button size="sm" variant="danger" aria-describedby={`${maintenanceId}-${block.id}`}
                  aria-label={`${block.recurrence === 'weekly' ? schedule.cancelSeries : labels.cancel} ${block.reason}`}
                  isDisabled={configurationUnavailable} onPress={() => void cancelMaintenance(block)}>{block.recurrence === 'weekly' ? schedule.cancelSeries : labels.cancel}</Button>
              : <span>{schedule.cancelled}</span>}
          </li>)}</ul> : <p className="resource-maintenance-empty">{labels.emptyMaintenance}</p>}
          {addingMaintenance && <form className="operations-form-grid" aria-labelledby={maintenanceId} onSubmit={(event) => void addMaintenance(event)}>
            <fieldset className="operations-maintenance-frequency" disabled={configurationUnavailable}>
              <legend>{schedule.frequency}</legend>
              <label><input type="radio" name="maintenance-frequency" checked={!maintenanceDraft.weekly} onChange={() => changeMaintenance({ weekly: false })} /> {schedule.once}</label>
              <label><input type="radio" name="maintenance-frequency" checked={maintenanceDraft.weekly} onChange={() => changeMaintenance({ weekly: true })} /> {schedule.weekly}</label>
            </fieldset>
            <label className="operations-field">{labels.maintenanceReason}<input autoFocus name="reason" required maxLength={1000} value={maintenanceDraft.reason} disabled={configurationUnavailable} onChange={(event) => changeMaintenance({ reason: event.target.value })} /></label>
            <p className="operations-maintenance-time" id={timeHint}>{schedule.zone}{maintenanceDraft.weekly && ` · ${schedule.hint}`}</p>
            <label className="operations-field">{maintenanceDraft.weekly ? schedule.firstStart : labels.maintenanceStarts}
              <input required name="startsAt" type="datetime-local" aria-describedby={timeHint} value={maintenanceDraft.startsAt} disabled={configurationUnavailable} onChange={(event) => changeMaintenance({ startsAt: event.target.value })} />
            </label>
            <label className="operations-field">{maintenanceDraft.weekly ? schedule.firstEnd : labels.maintenanceEnds}
              <input required name="endsAt" type="datetime-local" ref={endField} aria-invalid={invalidRange || undefined} aria-describedby={invalidRange ? `${timeHint} ${rangeError}` : timeHint} value={maintenanceDraft.endsAt} disabled={configurationUnavailable} onChange={(event) => changeMaintenance({ endsAt: event.target.value })} />
            </label>
            <div className="toolbar-actions resource-maintenance-actions">
              <Button type="button" variant="secondary" isDisabled={configurationPending} onPress={() => unsaved.confirmDiscard(() => {
                setMaintenanceDraft(emptyMaintenance)
                setAddingMaintenance(false)
                maintenanceKey.current = null
                if (invalidRange) setConfigurationFeedback(null)
              }, maintenanceDirty)}>{labels.cancel}</Button>
              <Button type="submit" isDisabled={configurationUnavailable}>{labels.addMaintenance}</Button>
            </div>
          </form>}
        </section>
        <section className="operations-editor-card">
          <div className="resource-section-title"><h2>{labels.management}</h2>
            <Button size="sm" variant="outline" isDisabled={configurationUnavailable || configurationDirty} onPress={() => void updateConfiguration(async signal => {
            const next = await operationsApi.getArchiveImpact(selected.id,signal)
            if (!signal.aborted) setImpact(next)
          })}>{details.impact}</Button></div>
            {impact && <div><p>{impact.items.length ? details.impact + ' · ' + impact.items.length : details.clear}</p>
              {impact.items.length > 0 ? <ul>{impact.items.map((item,index) => <li key={index}>{item.sourceId
                ? <Link to={item.kind === 'meeting' ? '/operations/meetings/'+encodeURIComponent(item.sourceId) : '/operations/reservations?id='+encodeURIComponent(item.sourceId)}>{details[item.kind]} · {item.status}</Link>
                : <span>{details[item.kind]} · {item.status}</span>}</li>)}</ul>
              : <Button variant="danger" isDisabled={configurationUnavailable || configurationDirty} onPress={() => void updateConfiguration(async signal => {
                await operationsApi.setOperationsResourceStatus(selected.id,settings.version,'archive')
                if (!signal.aborted) unsaved.allowNavigation(() => void navigate(resourceListReturn(location.search), { replace: true, state: { resourceSaved: true } }))
              })}>{messages.archive} {selected.name}</Button>}
            </div>}
        </section>
      </div>
    </div>}
    {unsaved.dialog}
  </>
}
