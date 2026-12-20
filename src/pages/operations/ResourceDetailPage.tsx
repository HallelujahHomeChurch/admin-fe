import { Button, Field, Modal, Switch } from '@hallelujahhomechurch/ui'
import { Pencil, Plus } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { hasCapability, hasPermission, routeCapabilities } from '../../lib/access-control'
import { operationFailure, type ArchiveImpact, type ApprovalMode, type BookingPolicy, type OperationsResource, type ResourceFacilitiesInput, type ReservationSettings, type ResourceMaintenanceBlock } from '../../lib/operations-api'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { useLocale } from '../../preferences/locale-context'
import { BookingAudienceFields } from './BookingAudienceFields'
import { ResourceFacilities } from './ResourceFacilities'
import { facilitiesChanges, type FacilitiesDraft } from './resource-facilities'
import { ResourceManagers } from './ResourceManagers'
import { ResourceGallery } from './ResourceGallery'
import { ResourceSchedule } from './ResourceSchedule'
import { WeeklyException } from './WeeklyException'
import { bookingDetailCopy } from './booking-detail-copy'
import { bookingLabels } from './booking-policy-labels'
import { emptyMaintenance, formatMaintenance, maintenanceInterval, maintenanceLabels } from './maintenance-schedule'
import { OperationNotice, type OperationFeedback } from './operation-feedback'
import { ResourceBackLink } from './ResourceBackLink'
import { reservationDetailPath, reservationListPath, resourceListPath, resourceListReturn } from './resource-routes'
import { resourceLabels } from './resource-labels'
import { AddMaintenanceModal } from './AddMaintenanceModal'
import { rosterLabels } from './booking-roster-labels'
import { AdminSectionCard } from '../../components/patterns/AdminSectionCard'
import { workspaceLabels } from './resource-workspace-labels'
import { reservationLabels } from './reservation-labels'
import './resource-workspace-nav.css'
import './resource-pages.css'
import './resource-detail.css'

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

  if (failed) return <section className="page-stack"><ResourceBackLink /><div className="error-notice" role="alert">{labels.error} <Button size="sm" variant="secondary" onPress={() => setAttempt(current => current + 1)}>{messages.retry}</Button></div></section>
  if (resource?.id !== resourceId) return <p role="status">{messages.loading}</p>
  const params = new URLSearchParams(location.search)
  const showSettings = edit || params.get('view') === 'settings'
  if (canManage) return <ResourceSettings showSettings={showSettings} key={JSON.stringify([resource.id, params.get('date'), showSettings, edit])} resource={resource} onMetadata={setResource} edit={edit} />
  return <section className="page-stack resource-editor-page" aria-label={resource.name}>
    <ResourceHeading resource={resource} />
    <AdminSectionCard className="resource-agenda" title={details.schedule}>
      <ResourceSchedule key={resource.id + location.search} id={resource.id} date={new URLSearchParams(location.search).get('date') ?? undefined} />
    </AdminSectionCard>
  </section>
}

function ResourceHeading({resource}: {resource: OperationsResource}) {
  const { locale, messages } = useLocale()
  const labels = resourceLabels[locale]
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { title.current?.focus() }, [])
  return <header className="editor-page-header resource-workspace-header">
    <ResourceBackLink text={labels.title} />
    <div className="resource-identity"><h1 tabIndex={-1} ref={title} className="editor-page-title">{resource.name}</h1>
      <div className="resource-identity-meta"><span>{labels[resource.kind]}</span>
        <span aria-hidden="true">·</span><span className="resource-availability" data-enabled={resource.status === 'active' && resource.reservationEnabled}>{resource.status === 'paused' ? messages.pausedMeetingStatus : resource.reservationEnabled ? labels.enabled : labels.disabled}</span>
      </div>
    </div>
  </header>
}

function ResourceSettings({ resource: selected, onMetadata: setSelected, edit, showSettings }: { resource: OperationsResource; onMetadata: (resource: OperationsResource) => void; edit: boolean; showSettings: boolean }) {
  const { operationsApi, profile, operationsAccess } = useAuth()
  const { locale, messages } = useLocale()
  const labels = resourceLabels[locale]
  const schedule = maintenanceLabels[locale]
  const details = bookingDetailCopy[locale]
  const location = useLocation()
  const navigate = useNavigate()
  const resourceId = selected.id
  const text = workspaceLabels[locale]
  const policyLabels = bookingLabels[locale]
  const [panel, setPanel] = useState<'metadata' | null>(null)
  const [editingPolicy, setEditingPolicy] = useState(edit)
  const [sourceBlock, setSourceBlock] = useState<string>(location.state?.sourceBlock ?? '')
  const activeDate = new URLSearchParams(location.search).get('date') ?? ''
  const [agendaRevision, setAgendaRevision] = useState(0)
  const [enabledDraft, setEnabledDraft] = useState<boolean | null>(null)
  const [feedbackSection, setFeedbackSection] = useState<'metadata' | 'facilities' | 'archive' | 'policy' | 'schedule'>('policy')
  const policyHeading = useRef<HTMLHeadingElement>(null)
  const openPolicyOnLoad = useRef(edit)
  const panelHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (panel) panelHeading.current?.focus() }, [panel])
  const [impact, setImpact] = useState<ArchiveImpact | null>(null)
  const [impactFailed, setImpactFailed] = useState(false)
  const [impactAttempt, setImpactAttempt] = useState(0)
  const archiveOpen = showSettings && location.hash === '#archive-impact'
  useEffect(() => {
    if (!showSettings) return
    const controller = new AbortController()
    setImpact(null)
    setImpactFailed(false)
    void operationsApi.getArchiveImpact(resourceId, controller.signal).then(result => {
      if (!controller.signal.aborted) setImpact(result)
    }).catch(() => { if (!controller.signal.aborted) setImpactFailed(true) })
    return () => controller.abort()
  }, [showSettings, operationsApi, resourceId, selected.version, impactAttempt, archiveOpen])
  const canReadMeetings = hasCapability(profile, routeCapabilities['/operations/meetings'], operationsAccess)
  const canReadBookings = hasCapability(profile, routeCapabilities[reservationListPath], operationsAccess)
  const [impactNames, setImpactNames] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    setImpactNames(new Map())
    if (!archiveOpen || !impact?.items.length) return
    const controller = new AbortController()
    const {signal} = controller
    // Each authorized source is read at most once for the whole impact list.
    const includes = (kind: 'meeting' | 'reservation') => impact.items.some(item => item.kind === kind && item.sourceId)
    void Promise.allSettled([
      canReadMeetings && includes('meeting') ? operationsApi.listMeetings({signal}) : [],
      canReadBookings && includes('reservation') ? operationsApi.listResourceReservations({resourceId, signal}) : [],
    ]).then(([meetings, reservations]) => {
      if (signal.aborted) return
      const names = new Map<string, string>()
      if (meetings.status === 'fulfilled') {
        for (const meeting of meetings.value) names.set('meeting:' + meeting.id, meeting.name)
      }
      if (reservations.status === 'fulfilled') {
        for (const booking of reservations.value) {
          if (booking.resourceId === resourceId) names.set('reservation:' + booking.id, booking.purpose)
        }
      }
      setImpactNames(names)
    })
    return () => controller.abort()
  }, [archiveOpen, impact, canReadMeetings, canReadBookings, operationsApi, resourceId])
  const maintenanceId = useId()
  const endField = useRef<HTMLDivElement>(null)
  const [settings, setSettings] = useState<ReservationSettings | null>(null)
  const [facilities, setFacilities] = useState<FacilitiesDraft | null>(null)
  const facilitiesDirty = Boolean(facilities && Object.keys(facilitiesChanges(selected, facilities)).length)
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
  const maintenanceDirty = Boolean(maintenanceDraft.reason || maintenanceDraft.startDate || maintenanceDraft.endDate || maintenanceDraft.startTime || maintenanceDraft.endTime || maintenanceDraft.weekly)
  const nameDirty = rename !== selected.name
  const policyDirty = Object.keys(accessDraft).length > 0 || (enabledDraft !== null && enabledDraft !== settings?.enabled) || Boolean(policyDraft && policyDraft !== settings?.approvalMode)
  const [galleryState,setGalleryState] = useState({dirty:false,busy:false})
  const [managerState,setManagerState] = useState({dirty:false,busy:false})
  const configurationDirty = galleryState.dirty || managerState.dirty || facilitiesDirty || nameDirty || maintenanceDirty || policyDirty
  useEffect(() => {
    if (openPolicyOnLoad.current && settings) {
      openPolicyOnLoad.current = false
      policyHeading.current?.focus()
      policyHeading.current?.scrollIntoView?.({block: 'start'})
    }
  }, [settings])
  const configurationPending = configurationFeedback === 'pending'
  const configurationUnavailable = configurationPending || configurationFeedback === 'loading' || configurationFeedback === 'stale' || configurationFeedback === 'reloadFailed'
  const unsaved = useUnsavedChanges(configurationDirty, configurationPending || galleryState.busy || managerState.busy)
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
        setFacilities(null)
        setAccessDraft({})
        setPolicyDraft(null)
        setEnabledDraft(null)
        setMaintenanceDraft(emptyMaintenance)
        setAddingMaintenance(false)
        maintenanceKey.current = null
        setImpactAttempt(value => value + 1)
        setAgendaRevision(value => value + 1)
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

  async function updateConfiguration(section: typeof feedbackSection, action: (signal: AbortSignal) => Promise<void>, savedNotice = true) {
    const request = configurationRequest.current
    if (!request || request.signal.aborted || configurationUnavailable || configurationSaving.current) return
    configurationSaving.current = true
    setFeedbackSection(section)
    setConfigurationFeedback('pending')
    try {
      await action(request.signal)
      if (!request.signal.aborted) setConfigurationFeedback(savedNotice ? 'saved' : null)
    } catch (error) {
      if (!request.signal.aborted) setConfigurationFeedback(operationFailure(error))
    } finally {
      configurationSaving.current = false
    }
  }

  async function saveSettings(enabled: boolean, ...policy: [mode?: ApprovalMode, access?: BookingPolicy]) {
    if (!settings) return
    await updateConfiguration('policy', async (signal) => {
      const next = await operationsApi.updateResourceReservationSettings(selected.id, settings.version, enabled, ...policy)
      if (signal.aborted) return
      setSettings(next)
      setSelected({
        ...selected, reservationEnabled: next.enabled, approvalMode: next.approvalMode ?? selected.approvalMode,
        version: selected.version === settings.version ? next.version : selected.version,
      })
      setEnabledDraft(null)
      setPolicyDraft(null)
      setAccessDraft({})
      setEditingPolicy(false)
      policyHeading.current?.focus()
    })
  }

  async function updateResourceMetadata(change: {name: string} | {visibility: 'public'} | ResourceFacilitiesInput) {
    if (!settings) return
    const isFacilities = !('name' in change || 'visibility' in change)
    await updateConfiguration(isFacilities ? 'facilities' : 'metadata', async signal => {
      const current = await operationsApi.getOperationsResource(selected.id, signal)
      if (signal.aborted) return
      if (current.id !== selected.id || current.status === 'archived') throw new Error('Resource unavailable')
      if (!hasPermission(profile, 'operations:resources:write') && !current.canManage) {
        setSelected(current)
        return
      }
      const {key, name, description, kind, locationContentId, timezone} = current
      const updated = await operationsApi.updateOperationsResource(current.id, selected.version, {
        key, name, description, kind, locationContentId, timezone, visibility: current.visibility, ...change,
      })
      if (signal.aborted) return
      if (updated.id !== selected.id || updated.version <= selected.version) throw new Error('Unconfirmed resource update')
      if (isFacilities && facilities) {
        // A successful response from a legacy producer might omit the requested changes.
        if (Object.keys(facilitiesChanges(updated, facilities)).length) throw new Error('Unconfirmed booking information')
        setFacilities(null)
      }
      setSelected(updated)
      if (!isFacilities) setRename(updated.name)
      setSettings({...settings, version: updated.version})
    })
  }

  async function addMaintenance(event: React.FormEvent) {
    event.preventDefault()
    if (!maintenanceDraft.reason.trim()) return
    const interval = maintenanceInterval(maintenanceDraft.startDate + 'T' + maintenanceDraft.startTime, maintenanceDraft.endDate + 'T' + maintenanceDraft.endTime, maintenanceDraft.weekly)
    if (!interval) {
      setConfigurationFeedback(maintenanceDraft.weekly ? 'invalidWeeklyRange' : 'invalidRange')
      setFeedbackSection('schedule')
      endField.current?.querySelector<HTMLButtonElement>('.resource-clock button')?.focus()
      return
    }
    const input = { resourceId: selected.id, reason: maintenanceDraft.reason.trim(), ...interval }
    await updateConfiguration('schedule', async (signal) => {
      maintenanceKey.current = requestKey(maintenanceKey.current, input)
      const next = await operationsApi.createResourceMaintenanceBlock(input, maintenanceKey.current.key)
      if (signal.aborted) return
      setMaintenanceDraft(emptyMaintenance)
      setAddingMaintenance(false)
      maintenanceKey.current = null
      setMaintenance((current) => [...current.filter((block) => block.id !== next.id), next])
      const day = maintenanceDraft.startDate
      void navigate({pathname: location.pathname, search: location.search}, {
        replace: true, state: {...location.state, resourceAgenda: {id: selected.id, date: activeDate, selected: day, week: location.state?.resourceAgenda?.week === true}},
      })
      setAgendaRevision(value => value + 1)
    })
  }

  async function cancelMaintenance(block: ResourceMaintenanceBlock) {
    if (block.resourceId !== selected.id) return
    await updateConfiguration('schedule', async (signal) => {
      await operationsApi.cancelResourceMaintenanceBlock(block.id, block.version)
      if (!signal.aborted) {
        setMaintenance(current => current.filter(item => item.id !== block.id))
        setAgendaRevision(value => value + 1)
      }
    })
  }

  const invalidRange = configurationFeedback === 'invalidRange' || configurationFeedback === 'invalidWeeklyRange'
  function changeMaintenance(change: Partial<typeof emptyMaintenance>) {
    setMaintenanceDraft(current => ({ ...current, ...change }))
    if (invalidRange) setConfigurationFeedback(null)
  }
  const timeHint = `${maintenanceId}-time`
  const rangeError = `${maintenanceId}-error`
  const needsReload = configurationFeedback === 'stale' || configurationFeedback === 'reloadFailed'
  const reload = () => unsaved.confirmDiscard(() => void loadConfiguration(true), configurationDirty)
  const notice = (section: typeof feedbackSection) => !needsReload && feedbackSection === section &&
    <OperationNotice id={section === 'schedule' ? rangeError : undefined} state={configurationFeedback}
      onReload={reload} />
  const activeRules = maintenance.filter(block => block.status === 'active')
  const closeMaintenance = () => unsaved.confirmDiscard(() => {
    setMaintenanceDraft(emptyMaintenance)
    setAddingMaintenance(false)
    maintenanceKey.current = null
    if (!needsReload) setConfigurationFeedback(null)
  }, maintenanceDirty)
  const rosters = rosterLabels[locale]
  const rosterNames = new Map(settings?.bookingRosters?.map(item => [item.id, item.name]))
  const rosterIds = settings?.bookingRosterIds ?? [...rosterNames.keys()]
  const memberNames = new Map(settings?.designatedMembers?.map(item => [item.id, item.displayName]))
  const memberIds = settings?.designatedMemberIds ?? [...memberNames.keys()]
  const individualSummary = memberIds.length > 2
    ? [memberNames.get(memberIds[0]), rosters.memberSummary(memberIds.length)].filter(Boolean).join(' · ')
    : new Intl.ListFormat(locale).format(memberIds.map(id => memberNames.get(id) || id))
  const audienceName = settings?.audience === 'church_members'
    ? details.membersOf(settings.churchOptions?.find(church => church.id === settings.bookingChurchId)?.name ?? settings.bookingChurchId ?? details.noChurch)
    : settings?.audience && policyLabels[settings.audience]
  const basePath = resourceListPath + '/' + encodeURIComponent(resourceId)
  const params = new URLSearchParams(location.search)
  params.delete('view')
  const agendaUrl = basePath + (params.size ? '?' + params.toString() : '')
  params.set('view', 'settings')
  const settingsUrl = basePath + '?' + params.toString()
  const closeArchive = () => {
    if (!configurationPending) void navigate(location.pathname + location.search, {replace: true, state: location.state})
  }
  return <section className="page-stack resource-editor-page resource-workspace" aria-label={selected.name}>
    <ResourceHeading resource={selected} />
    <nav className="resource-workspace-nav resource-detail-nav" aria-label={selected.name}>
      <Link replace state={location.state} aria-current={!showSettings ? 'page' : undefined} to={agendaUrl}>{text.agenda}</Link>
      <Link replace state={location.state} aria-current={showSettings ? 'page' : undefined} to={showSettings ? location.pathname + location.search : settingsUrl}>{text.settings}</Link>
    </nav>
    {needsReload && !addingMaintenance && !archiveOpen && <OperationNotice state={configurationFeedback} onReload={reload} />}
    {!showSettings ? <div className="resource-detail-agenda">
        <div className="resource-section-title">
          <h2>{details.schedule}</h2>
          {settings && <Button isDisabled={configurationUnavailable} onPress={() => {
            setFeedbackSection('schedule')
            setConfigurationFeedback(null)
            setAddingMaintenance(true)
          }}><Plus size={16} aria-hidden="true" />{labels.addMaintenance}</Button>}
        </div>
        <AdminSectionCard className="resource-agenda" flush>
          <ResourceSchedule id={selected.id} date={activeDate} refreshKey={agendaRevision}
            maintenanceBlocks={activeRules} onMaintenance={setSourceBlock} />
        </AdminSectionCard>
        <AdminSectionCard title={settings ? text.rules + ' (' + activeRules.length + ')' : text.rules}>
          {settings && !activeRules.length && <p className="resource-maintenance-empty">{labels.emptyMaintenance}</p>}
          <ul className="operations-maintenance-list">{activeRules.map((block) => <li key={block.id} tabIndex={-1} ref={node => { if (node && sourceBlock === block.id) { node.focus(); setSourceBlock('') } }}>
            <div><strong>{block.reason}</strong><div id={`${maintenanceId}-${block.id}`}>{formatMaintenance(block, locale)} · {schedule.zone}</div></div>
            {block.recurrence === 'weekly' ? <WeeklyException resourceName={selected.name} onCancel={cancelMaintenance}
              descriptionId={`${maintenanceId}-${block.id}`} block={block} disabled={configurationUnavailable}
              onUpdate={next => { setMaintenance(current => current.map(item => item.id === next.id && item.version <= next.version ? next : item)); setAgendaRevision(value => value + 1) }} /> :
            <Button size="sm" variant="ghost" className="resource-rule-cancel" aria-describedby={`${maintenanceId}-${block.id}`}
                  aria-label={`${labels.cancel} ${block.reason}`}
                  isDisabled={configurationUnavailable} onPress={() => void cancelMaintenance(block)}>{labels.cancel}</Button>}
          </li>)}</ul>

          {!addingMaintenance && notice('schedule')}
        </AdminSectionCard>
      </div> : <div className="resource-detail-settings" role="region" aria-label={text.settings}>
        <AdminSectionCard>
          <section className="resource-basic-details">
            <div className="resource-section-title"><h2 ref={panel === 'metadata' ? panelHeading : undefined} tabIndex={-1}>{labels.metadata}</h2>
              {panel !== 'metadata' && <Button size="sm" variant="ghost" onPress={() => setPanel('metadata')}>{messages.edit}</Button>}
            </div>
            <dl className="resource-metadata">
              <div><dt>{labels.name}</dt><dd>{selected.name}</dd></div>
              <div><dt>{labels.kind}</dt><dd>{labels[selected.kind]}</dd></div>
              <div><dt>{labels.key}</dt><dd><code>{selected.key}</code></dd></div>
              <div><dt>{labels.timezone}</dt><dd>{selected.timezone}</dd></div>
              <div><dt>{labels.visibility}</dt><dd>{labels[selected.visibility]} {settings?.audience && selected.visibility === 'internal' && <Button
              type="button" className="resource-card-action" variant="ghost" size="sm" isDisabled={configurationUnavailable || configurationDirty}
              onPress={() => void updateResourceMetadata({visibility:'public'})}>{text.public}</Button>}</dd></div>
            </dl>
            {panel === 'metadata' && <>
              <form className="operations-form-grid" onSubmit={event => {
                  event.preventDefault()
                  if (nameDirty && rename.trim()) void updateResourceMetadata({name:rename.trim()})
                }}><Field label={labels.name} value={rename} isRequired isDisabled={!settings || configurationUnavailable} onChange={setRename} />
                  <Button type="submit" isDisabled={configurationUnavailable || !nameDirty || !rename.trim()}>{messages.save} {labels.name}</Button>
              </form>
              <Button variant="ghost" size="sm" isDisabled={configurationPending} onPress={() => unsaved.confirmDiscard(() => {
                setRename(selected.name); setPanel(null)
              }, nameDirty)}>{details.close}</Button>
            </>}
            {notice('metadata')}
          </section>
        </AdminSectionCard>
        <ResourceFacilities resource={selected} draft={facilities} disabled={!settings || configurationUnavailable}
          notice={notice('facilities')} onSave={changes => void updateResourceMetadata(changes)}
          onChange={draft => {
            if (feedbackSection === 'facilities' && !configurationUnavailable) setConfigurationFeedback(null)
            setFacilities(draft)
          }}
          onCancel={() => unsaved.confirmDiscard(() => {
            setFacilities(null)
            if (feedbackSection === 'facilities') setConfigurationFeedback(null)
          }, facilitiesDirty)} />
        <AdminSectionCard>
          <section className="resource-booking-policy">
            <div className="resource-section-title"><h2 ref={policyHeading} tabIndex={-1}>{details.settings}</h2>
              {!editingPolicy && settings && <Button size="sm" variant="secondary" isDisabled={configurationUnavailable} aria-label={text.edit} onPress={() => setEditingPolicy(true)}>
                <Pencil size={15} aria-hidden="true"/>{messages.edit}</Button>}</div>
            {notice('policy')}
            {settings && !editingPolicy && <dl className="resource-policy-summary">
              <div><dt>{labels.reservationEnabled}</dt><dd>{settings.enabled ? labels.enabled : labels.disabled}</dd></div>
              {audienceName && <div><dt>{text.members}</dt><dd>{audienceName}</dd></div>}
              {settings.approvalMode && <div><dt>{text.policy}</dt><dd>{labels[settings.approvalMode]}</dd></div>}
              {settings.churchOptions && <div><dt>{details.churchSummary}</dt><dd>{settings.churchOptions.find(church => church.id === settings.bookingChurchId)?.name || settings.bookingChurchId || details.noChurch}</dd></div>}
              {settings.audience === 'designated' && <>
                <div><dt>{rosters.title}</dt><dd>{rosterIds.length ? rosterIds.map(id => <span key={id}>{hasPermission(profile, 'operations:resources:write')
                  ? <Link to={resourceListPath + '/rosters/' + encodeURIComponent(id)}>{rosterNames.get(id) || id}</Link> : rosterNames.get(id) || id}</span>) : '—'}</dd></div>
                <div><dt>{rosters.individual}</dt><dd>{individualSummary || '—'}</dd></div>
              </>}
            </dl>}
            {settings && editingPolicy && <form className="resource-policy-form" onSubmit={event => {
              event.preventDefault()
              const enabled = enabledDraft ?? settings.enabled
              const mode = policyDraft ?? settings.approvalMode
              if (Object.keys(accessDraft).length && mode) void saveSettings(enabled, mode, accessDraft)
              else if (policyDraft) void saveSettings(enabled, policyDraft)
              else void saveSettings(enabled)
            }}>
              <Switch label={labels.reservationEnabled} isSelected={enabledDraft ?? settings.enabled} isDisabled={configurationUnavailable} onChange={setEnabledDraft} />
              <div className="resource-policy-columns"><div>
                  {settings.audience && <BookingAudienceFields key={settings.resourceId} settings={settings} draft={accessDraft} isPublic={selected.visibility === 'public'} disabled={configurationUnavailable} onChange={draft => {
                    const normalized = {...draft}
                    if (normalized.bookingChurchId === (settings.bookingChurchId ?? '')) delete normalized.bookingChurchId
                    if (normalized.audience === settings.audience && !(settings.audience === 'church_members' && normalized.bookingChurchId !== undefined)) delete normalized.audience
                    if (normalized.nonmemberLimit === settings.nonmemberLimit) delete normalized.nonmemberLimit
                    if (normalized.designatedMemberIds && [...normalized.designatedMemberIds].sort().join() === [...(settings.designatedMemberIds ?? [])].sort().join()) delete normalized.designatedMemberIds
                    setAccessDraft(normalized)
                  }} />}
              </div>
                  {settings.approvalMode && <fieldset disabled={configurationUnavailable}><legend>{labels.approval}</legend>
                    {(['manual', 'automatic'] as const).map((mode) => <label key={mode}><input type="radio" name="approval-mode" value={mode} checked={(policyDraft ?? settings.approvalMode) === mode} onChange={() => setPolicyDraft(mode)} /> {labels[mode]}</label>)}
                  </fieldset>}
              </div>
                  <div className="toolbar-actions resource-policy-actions">
                    <Button type="submit" isDisabled={configurationUnavailable || !policyDirty || (settings.audience === 'church_members' && accessDraft.bookingChurchId !== undefined && !accessDraft.audience)}>{policyLabels.save}</Button>
                    <Button variant="ghost" isDisabled={configurationPending} onPress={() => unsaved.confirmDiscard(() => {
                      setEnabledDraft(null); setPolicyDraft(null); setAccessDraft({}); setEditingPolicy(false); policyHeading.current?.focus()
                    }, policyDirty)}>{labels.cancel}</Button>
                  </div>
            </form>}
          </section>
        </AdminSectionCard>
        <ResourceGallery resourceId={resourceId} onState={setGalleryState}/>
        <ResourceManagers resourceId={resourceId} onState={setManagerState}/>
        <AdminSectionCard title={text.archive} tone="danger">
          {impactFailed ? <p role="alert">{text.impactFailed} <Button variant="secondary" size="sm" onPress={() => setImpactAttempt(value => value + 1)}>{messages.retry}</Button></p>
            : impact ? <div className="resource-section-title">
              <p>{impact.items.length ? text.affected(impact.items.length) : details.clear}</p>
              <Button variant="secondary" isDisabled={configurationDirty || !settings || configurationUnavailable}
                onPress={() => {
                  setImpact(null)
                  void navigate(location.pathname + location.search + '#archive-impact', {replace:true, state:location.state})
                }}>
                {impact.items.length ? text.viewAffected(impact.items.length) : text.archive}
              </Button>
            </div> : <p role="status">{messages.loading}</p>}
        </AdminSectionCard>
      </div>}
    {archiveOpen && <Modal isOpen onOpenChange={open => { if (!open) closeArchive() }}>
      <Modal.Backdrop className="modal-backdrop"><Modal.Container className="resource-archive-modal">
        <Modal.Dialog><Modal.Header><Modal.Heading>{impact?.items.length ? details.impact : text.archive} · {selected.name}</Modal.Heading></Modal.Header>
          <Modal.Body>
            {needsReload ? <OperationNotice state={configurationFeedback} onReload={reload} /> : notice('archive')}
            {impactFailed && <p role="alert">{text.impactFailed} <Button size="sm" onPress={() => setImpactAttempt(value => value + 1)}>{messages.retry}</Button></p>}
            {!impact && !impactFailed && <p role="status">{messages.loading}</p>}
            {impact && (impact.items.length ? <>
              <p>{text.affected(impact.items.length)}</p>
              <ul className="resource-impact-list">{impact.items.map((item, index) => {
                const meeting = item.kind === 'meeting'
                const canOpen = meeting ? canReadMeetings : canReadBookings
                const status = item.status === 'scheduled' ? text.scheduled : reservationLabels[locale].statuses[item.status]
                const name = canOpen && item.sourceId && impactNames.get(item.kind + ':' + item.sourceId)
                const label = [name || details[item.kind], status, name ? undefined : item.sourceId].filter(Boolean).join(' · ')
                return <li key={item.sourceId ?? index}>{item.sourceId && canOpen
                  ? <Link state={{fromResourceSchedule: true}} to={meeting ? '/operations/meetings/' + encodeURIComponent(item.sourceId) : reservationDetailPath(item.sourceId)}>{label}</Link>
                  : label}</li>
              })}</ul>
            </> : <p>{details.clear}</p>)}
          </Modal.Body><Modal.Footer>
            <Button variant="secondary" isDisabled={configurationPending} onPress={closeArchive}>{details.close}</Button>
            {impact?.items.length === 0 && <Button variant="danger" isDisabled={configurationUnavailable || configurationDirty || !settings}
              onPress={() => void updateConfiguration('archive', async signal => {
                if (!settings) return
                await operationsApi.setOperationsResourceStatus(selected.id, settings.version, 'archive')
                if (!signal.aborted) unsaved.allowNavigation(() => void navigate(resourceListReturn(location.search), { replace: true, state: { resourceSaved: true } }))
              })}>{messages.archive} {selected.name}</Button>}
          </Modal.Footer>
        </Modal.Dialog></Modal.Container></Modal.Backdrop>
    </Modal>}
    {addingMaintenance && <AddMaintenanceModal resourceName={selected.name} draft={maintenanceDraft} onChange={changeMaintenance}
      onSubmit={addMaintenance} disabled={configurationUnavailable} pending={configurationPending} onClose={closeMaintenance}
      timeHint={timeHint} rangeError={rangeError} endField={endField} invalidRange={invalidRange}
      notice={needsReload ? <OperationNotice state={configurationFeedback} onReload={reload} /> : notice('schedule')} />}
    {unsaved.dialog}
  </section>
}
