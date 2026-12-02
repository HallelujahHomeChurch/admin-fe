import { Button, DataTableFrame, Modal, Select, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { Link } from 'react-router-dom'
import { rosterLabels } from './booking-roster-labels'
import { Plus } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'

import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import { operationFailure, type ArchiveImpact, type ApprovalMode, type BookingPolicy, type OperationsResource, type ReservationSettings, type ResourceMaintenanceBlock } from '../../lib/operations-api'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { useLocale } from '../../preferences/locale-context'
import { OperationNotice, type OperationFeedback } from './operation-feedback'

import { ResourceSchedule } from './ResourceSchedule'
import { bookingDetailCopy } from './booking-detail-copy'
import { WeeklyException } from './WeeklyException'
import { BookingAudienceFields } from './BookingAudienceFields'
import { formatMaintenance, maintenanceInterval, maintenanceLabels } from './maintenance-schedule'
import { bookingLabels } from './booking-policy-labels'

const copy = {
  'zh-Hant': { kind: '類型', venue: '場地', vehicle: '車輛', approval: '預約審核方式', manual: '由同工審核', automatic: '有空檔即成立', savePolicy: '儲存審核方式', title: '場地與車輛', description: '管理場地與車輛，設定預約方式與禁借時段。', add: '新增場地或車輛', create: '建立場地或車輛', cancel: '取消', key: '識別碼', name: '名稱', timezone: '時區', visibility: '可見範圍', public: '公開', internal: '內部', status: '狀態', reservations: '預約', enabled: '可借用', disabled: '未開放借用', configure: '設定', close: '關閉', reservationEnabled: '開放預約', maintenance: '禁借時段', maintenanceReason: '禁借原因', maintenanceStarts: '開始時間', maintenanceEnds: '結束時間', addMaintenance: '新增禁借時段', actions: '操作', empty: '尚未新增場地或車輛', error: '無法載入場地與車輛。' },
  'zh-Hans': { kind: '类型', venue: '场地', vehicle: '车辆', approval: '预约审核方式', manual: '由同工审核', automatic: '有空档即成立', savePolicy: '保存审核方式', title: '场地与车辆', description: '管理场地与车辆，设置预约方式与禁借时段。', add: '新增场地或车辆', create: '创建场地或车辆', cancel: '取消', key: '识别码', name: '名称', timezone: '时区', visibility: '可见范围', public: '公开', internal: '内部', status: '状态', reservations: '预约', enabled: '可借用', disabled: '未开放借用', configure: '设置', close: '关闭', reservationEnabled: '开放预约', maintenance: '禁借时段', maintenanceReason: '禁借原因', maintenanceStarts: '开始时间', maintenanceEnds: '结束时间', addMaintenance: '新增禁借时段', actions: '操作', empty: '尚未新增场地或车辆', error: '无法加载场地与车辆。' },
  en: { kind: 'Type', venue: 'Venue', vehicle: 'Vehicle', approval: 'Approval policy', manual: 'Staff review', automatic: 'Confirm when available', savePolicy: 'Save approval policy', title: 'Venues and vehicles', description: 'Manage venues, vehicles, booking policies, and periods when bookings are blocked.', add: 'Add venue or vehicle', create: 'Create venue or vehicle', cancel: 'Cancel', key: 'Key', name: 'Name', timezone: 'Timezone', visibility: 'Visibility', public: 'Public', internal: 'Internal', status: 'Status', reservations: 'Reservations', enabled: 'Enabled', disabled: 'Disabled', configure: 'Configure', close: 'Close', reservationEnabled: 'Reservations enabled', maintenance: 'Unavailable periods', maintenanceReason: 'Reason for blocking bookings', maintenanceStarts: 'Start time', maintenanceEnds: 'End time', addMaintenance: 'Add unavailable period', actions: 'Actions', empty: 'No venues or vehicles yet.', error: 'Venues and vehicles could not be loaded.' },
  ja: { kind: '種類', venue: '会場', vehicle: '車両', approval: '予約の承認方法', manual: '担当者が審査', automatic: '空きがあれば確定', savePolicy: '承認方法を保存', title: '会場・車両', description: '会場と車両の予約方法や予約不可の時間帯を管理します。', add: '会場・車両を追加', create: '会場・車両を作成', cancel: 'キャンセル', key: 'キー', name: '名前', timezone: 'タイムゾーン', visibility: '公開範囲', public: '公開', internal: '内部', status: '状態', reservations: '予約', enabled: '有効', disabled: '無効', configure: '設定', close: '閉じる', reservationEnabled: '予約を有効化', maintenance: '予約不可の時間帯', maintenanceReason: '予約不可の理由', maintenanceStarts: '開始日時', maintenanceEnds: '終了日時', addMaintenance: '予約不可の時間帯を追加', actions: '操作', empty: '会場・車両はありません。', error: '会場・車両を読み込めません。' },
  ko: { kind: '유형', venue: '장소', vehicle: '차량', approval: '예약 승인 방식', manual: '담당자 검토', automatic: '빈 시간대 즉시 확정', savePolicy: '승인 방식 저장', title: '장소 및 차량', description: '장소와 차량의 예약 방식 및 예약 불가 시간대를 관리합니다.', add: '장소 또는 차량 추가', create: '장소 또는 차량 등록', cancel: '취소', key: '키', name: '이름', timezone: '시간대', visibility: '공개 범위', public: '공개', internal: '내부', status: '상태', reservations: '예약', enabled: '사용', disabled: '사용 안 함', configure: '설정', close: '닫기', reservationEnabled: '예약 사용', maintenance: '예약 불가 시간대', maintenanceReason: '예약 불가 사유', maintenanceStarts: '시작 시간', maintenanceEnds: '종료 시간', addMaintenance: '예약 불가 시간대 추가', actions: '작업', empty: '아직 등록된 장소나 차량이 없습니다.', error: '장소와 차량을 불러올 수 없습니다.' },
} as const

const emptyMaintenance = { reason: '', startsAt: '', endsAt: '', weekly: false }
const emptyResource = { key: '', name: '', timezone: 'Asia/Taipei', kind: 'venue' as OperationsResource['kind'], visibility: 'internal' as 'public' | 'internal' }

function requestKey(previous: { payload: string; key: string } | null, input: unknown) {
  const payload = JSON.stringify(input)
  return previous?.payload === payload ? previous : { payload, key: crypto.randomUUID() }
}

export function ResourceListPage() {
  const { operationsApi, profile } = useAuth()
  const { locale, messages } = useLocale()
  const labels = copy[locale]
  const schedule = maintenanceLabels[locale]
  const details = bookingDetailCopy[locale]
  const [tab, setTab] = useState<'schedule'|'settings'>('schedule')
  const [sourceBlock, setSourceBlock] = useState('')
  const [impact, setImpact] = useState<ArchiveImpact|null>(null)
  const deepLink = useRef(new URLSearchParams(window.location.search))
  const [scheduleDate, setScheduleDate] = useState('')
  const [resourceQuery, setResourceQuery] = useState('')
  const maintenanceId = useId()
  const endField = useRef<HTMLInputElement>(null)
  const createLabel = { 'zh-Hant': '建立', 'zh-Hans': '建立', en: 'Create', ja: '作成', ko: '만들기' }[locale]
  const [resources, setResources] = useState<OperationsResource[]>([])
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState(false)
  const [selected, setSelected] = useState<OperationsResource | null>(null)
  const [settings, setSettings] = useState<ReservationSettings | null>(null)
  const [rename, setRename] = useState('')
  const [policyDraft, setPolicyDraft] = useState<ApprovalMode | null>(null)
  const [accessDraft,setAccessDraft] = useState<BookingPolicy>({})
  const [maintenance, setMaintenance] = useState<ResourceMaintenanceBlock[]>([])
  const [maintenanceDraft, setMaintenanceDraft] = useState(emptyMaintenance)
  const [draft, setDraft] = useState(emptyResource)
  const [createFeedback, setCreateFeedback] = useState<OperationFeedback | null>(null)
  const [configurationFeedback, setConfigurationFeedback] = useState<OperationFeedback | null>(null)
  const configurationRequest = useRef<AbortController | null>(null)
  const configurationSaving = useRef(false)
  const resourceSaving = useRef(false)
  const createKey = useRef<{ payload: string; key: string } | null>(null)
  const maintenanceKey = useRef<{ payload: string; key: string } | null>(null)
  const resourceDirty = creating && (draft.key !== '' || draft.name !== '' || draft.timezone !== 'Asia/Taipei' || draft.visibility !== 'internal' || draft.kind !== 'venue')
  const maintenanceDirty = Boolean(selected && (maintenanceDraft.reason || maintenanceDraft.startsAt || maintenanceDraft.endsAt || maintenanceDraft.weekly))
  const nameDirty = Boolean(selected && rename !== selected.name)
  const configurationDirty = nameDirty || maintenanceDirty || Object.keys(accessDraft).length > 0 || Boolean(policyDraft && policyDraft !== settings?.approvalMode)
  const creatingPending = createFeedback === 'pending'
  const configurationPending = configurationFeedback === 'pending'
  const configurationUnavailable = configurationPending || configurationFeedback === 'stale' || configurationFeedback === 'reloadFailed'
  const unsaved = useUnsavedChanges(resourceDirty || configurationDirty, creatingPending || configurationPending)
  const [sort, setSort] = useState<{ key: 'name' | 'timezone' | 'visibility' | 'reservations' | 'status'; direction: SortDirection } | null>(null)
  const canCreate = hasPermission(profile, 'operations:resources:write')

  const canManage = (resource: OperationsResource | null) => canCreate || resource?.canManage === true

  function closeCreate() {
    unsaved.confirmDiscard(() => {
      setCreating(false)
      setDraft(emptyResource)
      setCreateFeedback(null)
      createKey.current = null
    }, resourceDirty)
  }

  function closeConfiguration() {
    unsaved.confirmDiscard(() => {
      configurationRequest.current?.abort()
      configurationRequest.current = null
      setSelected(null)
      setMaintenanceDraft(emptyMaintenance)
      maintenanceKey.current = null
    }, configurationDirty)
  }

  const load = useCallback(async (signal?: AbortSignal) => {
    setError(false)
    try {
      const nextResources = await operationsApi.listOperationsResources({ signal })
      if (signal?.aborted) return
      setResources(nextResources)
      const targetId = deepLink.current.get('resource')
      const resource = nextResources.find(item => item.id === targetId)
      if (resource) {
        setSelected(resource); setRename(resource.name); setTab('schedule')
        setScheduleDate(deepLink.current.get('date') ?? '')
        deepLink.current.delete('resource')
      }
    } catch {
      if (!signal?.aborted) setError(true)
    }
  }, [operationsApi])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => {
      controller.abort()
      configurationRequest.current?.abort()
    }
  }, [load])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!canCreate || resourceSaving.current || !draft.key.trim() || !draft.name.trim()) return
    const input = { ...draft, ...(draft.kind === 'vehicle' ? {initialBookingPolicy: 'designated_vehicle' as const} : {}), key: draft.key.trim(), name: draft.name.trim() }
    createKey.current = requestKey(createKey.current, input)
    resourceSaving.current = true
    setCreateFeedback('pending')
    try {
      await operationsApi.createOperationsResource(input, createKey.current.key)
      setCreating(false)
      setDraft(emptyResource)
      setCreateFeedback('saved')
      createKey.current = null
      await load()
    } catch (error) {
      setCreateFeedback(operationFailure(error))
    } finally {
      resourceSaving.current = false
    }
  }

  async function loadConfiguration(resource: OperationsResource) {
    configurationRequest.current?.abort()
    const request = new AbortController()
    configurationRequest.current = request
    setSettings(null)
    setPolicyDraft(null)
    setAccessDraft({})
    setMaintenance([])
    setConfigurationFeedback('loading')
    try {
      const [nextSettings, nextMaintenance] = await Promise.all([
        operationsApi.getResourceReservationSettings(resource.id, request.signal),
        operationsApi.listResourceMaintenanceBlocks(resource.id, request.signal),
      ])
      if (request.signal.aborted) return
      setSettings(nextSettings)
      setMaintenance(nextMaintenance)
      setConfigurationFeedback(null)
    } catch {
      if (!request.signal.aborted) setConfigurationFeedback('reloadFailed')
    }
  }

  function configure(resource: OperationsResource, view: typeof tab = 'settings') {
    setImpact(null)
    setRename(resource.name)
    setScheduleDate('')
    setTab(view)
    setSourceBlock('')
    setSelected(resource)
    setMaintenanceDraft(emptyMaintenance)
    maintenanceKey.current = null
    if (canManage(resource)) void loadConfiguration(resource)
    else { configurationRequest.current?.abort(); setSettings(null); setConfigurationFeedback(null) }
  }

  async function updateConfiguration(action: (signal: AbortSignal) => Promise<void>) {
    const request = configurationRequest.current
    if (!request || request.signal.aborted || !canManage(selected) || configurationUnavailable || configurationSaving.current) return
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
    if (!selected || !settings) return
    await updateConfiguration(async (signal) => {
      const next = await operationsApi.updateResourceReservationSettings(selected.id, settings.version, enabled, ...policy)
      if (signal.aborted) return
      setSettings(next)
      if (policy.length) {setPolicyDraft(null);setAccessDraft({})}
      setResources((current) => current.map((resource) => resource.id === selected.id ? { ...resource, reservationEnabled: next.enabled } : resource))
    })
  }

  async function updateResourceMetadata(change: {name: string} | {visibility: 'public'}) {
    if (!selected || !settings) return
    await updateConfiguration(async signal => {
      const current = await operationsApi.getOperationsResource(selected.id, signal)
      if (signal.aborted) return
      const {key, name, description, kind, locationContentId, timezone} = current
      const updated = await operationsApi.updateOperationsResource(current.id, settings.version, {
        key, name, description, kind, locationContentId, timezone, visibility: current.visibility, ...change,
      })
      if (signal.aborted) return
      setSelected(updated)
      setRename(updated.name)
      setSettings({...settings, version: updated.version})
      setResources(list => list.map(resource => resource.id === updated.id ? updated : resource))
    })
  }

  async function addMaintenance(event: React.FormEvent) {
    event.preventDefault()
    if (!selected || !maintenanceDraft.reason.trim() || !maintenanceDraft.startsAt || !maintenanceDraft.endsAt) return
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
      maintenanceKey.current = null
      setMaintenance((current) => [...current.filter((block) => block.id !== next.id), next])
    })
  }

  async function cancelMaintenance(block: ResourceMaintenanceBlock) {
    if (!selected || block.resourceId !== selected.id) return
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
  const matchingResources = resources.filter(item => item.name.toLowerCase().includes(resourceQuery.trim().toLowerCase()))
  const visibleResources = sort ? sortTableRows(matchingResources, (resource) => ({ name: resource.name, timezone: resource.timezone, visibility: labels[resource.visibility], reservations: Number(Boolean(resource.reservationEnabled)), status: resource.status })[sort.key], sort.direction, locale) : matchingResources
  const header = (key: typeof sort extends { key: infer K } | null ? K : never, label: string) => <SortableColumnHeader direction={sort?.key === key ? sort.direction : undefined} onSort={() => setSort((current) => nextSort(current, key))}>{label}</SortableColumnHeader>
  return <section className="page-stack cms-list-page operations-resource-list">
    <h1 className="sr-only">{labels.title}</h1>
    <div className="list-toolbar"><label className="operations-field">{details.search}<input type="search" value={resourceQuery} onChange={event => setResourceQuery(event.target.value)} /></label>{canCreate && <Link className="hhc-button hhc-button--secondary hhc-button--md" to="/operations/resources/rosters">{rosterLabels[locale].title}</Link>}<OperationNotice state={!creating ? createFeedback : null} />{canCreate ? <Button aria-label={labels.add} className="mobile-icon-action" onPress={() => { setCreateFeedback(null); setCreating(true) }}><Plus size={17} aria-hidden="true" /><span className="mobile-action-label">{createLabel}</span></Button> : null}</div>
    {creating ? <form className="operations-form-grid" aria-label={labels.create} onSubmit={(event) => void submit(event)}>
      <label className="operations-field">{labels.key}<input required aria-label={labels.key} value={draft.key} disabled={creatingPending} onChange={(event) => setDraft({ ...draft, key: event.target.value })} /></label>
      <label className="operations-field">{labels.name}<input required aria-label={labels.name} value={draft.name} disabled={creatingPending} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
      <fieldset disabled={creatingPending}><legend>{labels.kind}</legend>
        {(['venue', 'vehicle'] as const).map((kind) => <label key={kind}><input name="resource-kind" type="radio" value={kind} checked={draft.kind === kind} onChange={() => setDraft({ ...draft, kind })} /> {labels[kind]}</label>)}
      </fieldset>
      <label className="operations-field">{labels.timezone}<input aria-label={labels.timezone} value={draft.timezone} disabled={creatingPending} onChange={(event) => setDraft({ ...draft, timezone: event.target.value })} /></label>
      <Select isDisabled={creatingPending} label={labels.visibility} items={[{ id: 'internal', label: labels.internal }, { id: 'public', label: labels.public }]} selectedKey={draft.visibility} onSelectionChange={(visibility) => setDraft({ ...draft, visibility: visibility as 'public' | 'internal' })} />
      <div><Button type="button" variant="secondary" isDisabled={creatingPending} onPress={closeCreate}>{labels.cancel}</Button> <Button type="submit" isDisabled={creatingPending}>{labels.create}</Button></div>
      <OperationNotice state={createFeedback} />
    </form> : null}
    {error ? <p role="alert">{labels.error}</p> : null}
    <DataTableFrame><table className="data-table"><thead><tr>{header('name', labels.name)}{header('timezone', labels.timezone)}{header('visibility', labels.visibility)}{header('reservations', labels.reservations)}{header('status', labels.status)}<th data-sort-excluded="action"><span className="sr-only">{labels.actions}</span></th></tr></thead><tbody>
      {visibleResources.map((resource) => <tr key={resource.id}><td><button type="button" className="table-row-action" onClick={() => unsaved.confirmDiscard(() => configure(resource,'schedule'), configurationDirty)}>{resource.name}</button></td><td>{resource.timezone}</td><td>{labels[resource.visibility]}</td><td>{resource.reservationEnabled ? labels.enabled : labels.disabled}</td><td><StatusBadge tone={resource.status === 'active' ? 'success' : 'neutral'}>{resource.status}</StatusBadge></td><td>{canManage(resource) ? <Button size="sm" variant="outline" onPress={() => unsaved.confirmDiscard(() => configure(resource), configurationDirty)}>{labels.configure} {resource.name}</Button> : null}</td></tr>)}
      {!visibleResources.length ? <tr><td colSpan={6}>{labels.empty}</td></tr> : null}
    </tbody></table></DataTableFrame>
    {selected ? <Modal isOpen onOpenChange={(open) => { if (!open) closeConfiguration() }}>
      <Modal.Backdrop className="modal-backdrop">
        <Modal.Container className="operations-resource-settings">
          <Modal.Dialog className="operations-resource-settings-dialog">
            <Modal.Header>
              <div><Modal.Heading>{selected.name}</Modal.Heading><StatusBadge tone={(settings?.enabled ?? selected.reservationEnabled) ? 'success' : 'neutral'}>{(settings?.enabled ?? selected.reservationEnabled) ? labels.enabled : labels.disabled}</StatusBadge></div>
              <Button autoFocus variant="ghost" isDisabled={configurationPending} onPress={closeConfiguration}>{labels.close}</Button>
            </Modal.Header>
            <div className="booking-resource-tabs">
              <Button size="sm" aria-pressed={tab === 'schedule'} variant={tab === 'schedule' ? 'primary' : 'outline'} onPress={() => setTab('schedule')}>{details.schedule}</Button>
              {canManage(selected) && <Button size="sm" aria-pressed={tab === 'settings'} variant={tab === 'settings' ? 'primary' : 'outline'} onPress={() => { setTab('settings'); if (!settings) void loadConfiguration(selected) }}>{details.settings}</Button>}
            </div>
            {tab === 'schedule' && <Modal.Body className="operations-resource-settings-body"><ResourceSchedule key={selected.id} id={selected.id} date={scheduleDate} onMaintenance={id => {
              if (!canManage(selected)) return
              setSourceBlock(id); setTab('settings'); if (!settings) void loadConfiguration(selected)
            }} /></Modal.Body>}
            {tab === 'settings' && <OperationNotice id={rangeError} state={configurationFeedback} onReload={() => void loadConfiguration(selected)} />}
            {tab === 'settings' && settings ? <Modal.Body className="operations-resource-settings-body">
                {settings.audience && selected.visibility === 'internal' && <Button
                  type="button" variant="outline" isDisabled={configurationUnavailable || configurationDirty}
                  onPress={() => void updateResourceMetadata({visibility:'public'})}>{bookingLabels[locale].makePublic}</Button>}
                <label><input type="checkbox" checked={settings.enabled} disabled={configurationUnavailable || Object.keys(accessDraft).length > 0 || Boolean(policyDraft && policyDraft !== settings.approvalMode)} onChange={() => void saveSettings(!settings.enabled)} /> {labels.reservationEnabled}</label>
                {settings.approvalMode && <form onSubmit={(event) => {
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
                <h3 id={maintenanceId}>{labels.maintenance}</h3>
                <form className="operations-form-grid" aria-labelledby={maintenanceId} onSubmit={(event) => void addMaintenance(event)}>
                  <fieldset className="operations-maintenance-frequency" disabled={configurationUnavailable}>
                    <legend>{schedule.frequency}</legend>
                    <label><input type="radio" name="maintenance-frequency" checked={!maintenanceDraft.weekly} onChange={() => changeMaintenance({ weekly: false })} /> {schedule.once}</label>
                    <label><input type="radio" name="maintenance-frequency" checked={maintenanceDraft.weekly} onChange={() => changeMaintenance({ weekly: true })} /> {schedule.weekly}</label>
                  </fieldset>
                  <label className="operations-field">{labels.maintenanceReason}<input name="reason" required maxLength={1000} value={maintenanceDraft.reason} disabled={configurationUnavailable} onChange={(event) => changeMaintenance({ reason: event.target.value })} /></label>
                  <p className="operations-maintenance-time" id={timeHint}>{schedule.zone}{maintenanceDraft.weekly && ` · ${schedule.hint}`}</p>
                  <label className="operations-field">{maintenanceDraft.weekly ? schedule.firstStart : labels.maintenanceStarts}
                    <input required name="startsAt" type="datetime-local" aria-describedby={timeHint} value={maintenanceDraft.startsAt} disabled={configurationUnavailable} onChange={(event) => changeMaintenance({ startsAt: event.target.value })} />
                  </label>
                  <label className="operations-field">{maintenanceDraft.weekly ? schedule.firstEnd : labels.maintenanceEnds}
                    <input required name="endsAt" type="datetime-local" ref={endField} aria-invalid={invalidRange || undefined} aria-describedby={invalidRange ? `${timeHint} ${rangeError}` : timeHint} value={maintenanceDraft.endsAt} disabled={configurationUnavailable} onChange={(event) => changeMaintenance({ endsAt: event.target.value })} />
                  </label>
                  <div><Button type="submit" isDisabled={configurationUnavailable}>{labels.addMaintenance}</Button></div>
                </form>
                {canManage(selected) && <form className="operations-form-grid" onSubmit={event => {
                  event.preventDefault()
                  if (nameDirty && rename.trim()) void updateResourceMetadata({name:rename.trim()})
                }}><label className="operations-field">{labels.name}<input required value={rename} disabled={configurationUnavailable} onChange={event => setRename(event.target.value)}/></label>
                  <Button type="submit" isDisabled={configurationUnavailable || !nameDirty || !rename.trim()}>{messages.save} {labels.name}</Button>
                </form>}
                {canManage(selected) && <section><Button variant="outline" isDisabled={configurationUnavailable || configurationDirty} onPress={() => void updateConfiguration(async signal => {
                  const next = await operationsApi.getArchiveImpact(selected.id,signal)
                  if (!signal.aborted) setImpact(next)
                })}>{details.impact}</Button>
                  {impact && <div><p>{impact.items.length ? details.impact + ' · ' + impact.items.length : details.clear}</p>
                    {impact.items.length > 0 ? <ul>{impact.items.map((item,index) => <li key={index}>{item.sourceId
                      ? <Link to={item.kind === 'meeting' ? '/operations/meetings/'+encodeURIComponent(item.sourceId) : '/operations/reservations?id='+encodeURIComponent(item.sourceId)}>{details[item.kind]} · {item.status}</Link>
                      : <span>{details[item.kind]} · {item.status}</span>}</li>)}</ul>
                    : <Button variant="danger" isDisabled={configurationUnavailable || configurationDirty} onPress={() => void updateConfiguration(async signal => {
                      await operationsApi.setOperationsResourceStatus(selected.id,settings.version,'archive')
                      if (!signal.aborted) { setSelected(null); await load(signal) }
                    })}>{messages.archive} {selected.name}</Button>}
                  </div>}
                </section>}
                {maintenance.length ? <ul className="operations-maintenance-list">{maintenance.map((block) => <li key={block.id} tabIndex={sourceBlock === block.id ? -1 : undefined} ref={node => { if (node && sourceBlock === block.id) { node.focus(); setSourceBlock('') } }}>
                  <div><strong>{block.reason}</strong><div id={`${maintenanceId}-${block.id}`}>{formatMaintenance(block, locale)} · {schedule.zone}</div></div>
                  {block.recurrence === 'weekly' && <WeeklyException block={block} disabled={configurationUnavailable}
                    onUpdate={next => setMaintenance(current => current.map(item => item.id === next.id && item.version <= next.version ? next : item))} />}
                  {block.status === 'active'
                    ? <Button size="sm" variant="danger" aria-describedby={`${maintenanceId}-${block.id}`}
                        aria-label={`${block.recurrence === 'weekly' ? schedule.cancelSeries : labels.cancel} ${block.reason}`}
                        isDisabled={configurationUnavailable} onPress={() => void cancelMaintenance(block)}>{block.recurrence === 'weekly' ? schedule.cancelSeries : labels.cancel}</Button>
                    : <span>{schedule.cancelled}</span>}
                </li>)}</ul> : null}
            </Modal.Body> : null}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal> : null}
    {unsaved.dialog}
  </section>
}
