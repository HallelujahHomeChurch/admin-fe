import { Button, DataTableFrame, Select, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { ChurchUnit, OperationsResource, ReservationSettings, ResourceMaintenanceBlock } from '../../lib/operations-api'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { useLocale } from '../../preferences/locale-context'

const copy = {
  'zh-Hant': { title: '資源', description: '管理會堂、教室等可預約場地，以及開放預約與維護時段。', add: '新增資源', create: '建立資源', cancel: '取消', key: '識別碼', name: '名稱', unit: '組織單位', timezone: '時區', visibility: '可見範圍', public: '公開', internal: '內部', status: '狀態', reservations: '預約', enabled: '已開啟', disabled: '未開啟', configure: '設定', close: '關閉', reservationEnabled: '開放預約', maintenance: '維護時段', maintenanceReason: '維護原因', maintenanceStarts: '維護開始', maintenanceEnds: '維護結束', addMaintenance: '新增維護時段', actions: '操作', empty: '尚無資源', error: '無法載入資源。' },
  'zh-Hans': { title: '资源', description: '管理会堂、教室等可预约场地，以及开放预约与维护时段。', add: '新增资源', create: '建立资源', cancel: '取消', key: '识别码', name: '名称', unit: '组织单位', timezone: '时区', visibility: '可见范围', public: '公开', internal: '内部', status: '状态', reservations: '预约', enabled: '已开启', disabled: '未开启', configure: '设置', close: '关闭', reservationEnabled: '开放预约', maintenance: '维护时段', maintenanceReason: '维护原因', maintenanceStarts: '维护开始', maintenanceEnds: '维护结束', addMaintenance: '新增维护时段', actions: '操作', empty: '尚无资源', error: '无法加载资源。' },
  en: { title: 'Resources', description: 'Manage reservable venues, reservation availability, and maintenance windows.', add: 'Add resource', create: 'Create resource', cancel: 'Cancel', key: 'Key', name: 'Name', unit: 'Organization unit', timezone: 'Timezone', visibility: 'Visibility', public: 'Public', internal: 'Internal', status: 'Status', reservations: 'Reservations', enabled: 'Enabled', disabled: 'Disabled', configure: 'Configure', close: 'Close', reservationEnabled: 'Reservations enabled', maintenance: 'Maintenance', maintenanceReason: 'Maintenance reason', maintenanceStarts: 'Maintenance starts', maintenanceEnds: 'Maintenance ends', addMaintenance: 'Add maintenance', actions: 'Actions', empty: 'No resources yet.', error: 'Resources could not be loaded.' },
  ja: { title: 'リソース', description: '予約可能な会場、予約可否、メンテナンス時間を管理します。', add: 'リソースを追加', create: 'リソースを作成', cancel: 'キャンセル', key: 'キー', name: '名前', unit: '組織単位', timezone: 'タイムゾーン', visibility: '公開範囲', public: '公開', internal: '内部', status: '状態', reservations: '予約', enabled: '有効', disabled: '無効', configure: '設定', close: '閉じる', reservationEnabled: '予約を有効化', maintenance: 'メンテナンス', maintenanceReason: '理由', maintenanceStarts: '開始', maintenanceEnds: '終了', addMaintenance: 'メンテナンスを追加', actions: '操作', empty: 'リソースはありません。', error: 'リソースを読み込めません。' },
  ko: { title: '리소스', description: '예약 가능한 장소, 예약 여부, 유지보수 시간을 관리합니다.', add: '리소스 추가', create: '리소스 만들기', cancel: '취소', key: '키', name: '이름', unit: '조직 단위', timezone: '시간대', visibility: '공개 범위', public: '공개', internal: '내부', status: '상태', reservations: '예약', enabled: '사용', disabled: '사용 안 함', configure: '설정', close: '닫기', reservationEnabled: '예약 사용', maintenance: '유지보수', maintenanceReason: '유지보수 사유', maintenanceStarts: '시작', maintenanceEnds: '종료', addMaintenance: '유지보수 추가', actions: '작업', empty: '리소스가 없습니다.', error: '리소스를 불러올 수 없습니다.' },
} as const

export function ResourceListPage() {
  const { operationsApi, operationsAccess, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const createLabel = { 'zh-Hant': '建立', 'zh-Hans': '建立', en: 'Create', ja: '作成', ko: '만들기' }[locale]
  const [resources, setResources] = useState<OperationsResource[]>([])
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState(false)
  const [selected, setSelected] = useState<OperationsResource | null>(null)
  const [settings, setSettings] = useState<ReservationSettings | null>(null)
  const [maintenance, setMaintenance] = useState<ResourceMaintenanceBlock[]>([])
  const [maintenanceDraft, setMaintenanceDraft] = useState({ reason: '', startsAt: '', endsAt: '' })
  const [draft, setDraft] = useState({ key: '', name: '', churchUnitId: '', timezone: 'Asia/Taipei', visibility: 'internal' as 'public' | 'internal' })
  const resourceDirty = creating && (draft.key !== '' || draft.name !== '' || draft.churchUnitId !== '' || draft.timezone !== 'Asia/Taipei' || draft.visibility !== 'internal')
  const maintenanceDirty = Boolean(selected && (maintenanceDraft.reason || maintenanceDraft.startsAt || maintenanceDraft.endsAt))
  const unsaved = useUnsavedChanges(resourceDirty || maintenanceDirty)
  function closeCreate() { unsaved.confirmDiscard(() => { setCreating(false); setDraft({ key: '', name: '', churchUnitId: '', timezone: 'Asia/Taipei', visibility: 'internal' }) }, resourceDirty) }
  function closeConfiguration() { unsaved.confirmDiscard(() => { setSelected(null); setMaintenanceDraft({ reason: '', startsAt: '', endsAt: '' }) }, maintenanceDirty) }
  const [sort, setSort] = useState<{ key: 'name' | 'unit' | 'timezone' | 'visibility' | 'reservations' | 'status'; direction: SortDirection } | null>(null)
  const canWrite = hasPermission(profile, 'operations:resources:write') || operationsAccess.status === 'available' && operationsAccess.snapshot.orgRoles.some(({ role }) => role === 'resource_manager')

  const load = useCallback((signal?: AbortSignal) => {
    setError(false)
    return Promise.all([
      operationsApi.listOperationsResources({ signal }),
      operationsApi.getOperationOptions('resources', signal),
    ]).then(([nextResources, options]) => { setResources(nextResources); setUnits(options.orgUnits) }).catch(() => setError(true))
  }, [operationsApi])

  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort() }, [load])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!canWrite || !draft.key.trim() || !draft.name.trim() || !draft.churchUnitId) return
    await operationsApi.createOperationsResource({ ...draft, key: draft.key.trim(), name: draft.name.trim(), kind: 'venue' }, crypto.randomUUID())
    setCreating(false)
    setDraft({ key: '', name: '', churchUnitId: '', timezone: 'Asia/Taipei', visibility: 'internal' })
    await load()
  }

  async function configure(resource: OperationsResource) {
    setSelected(resource)
    setSettings(null)
    setMaintenanceDraft({ reason: '', startsAt: '', endsAt: '' })
    setError(false)
    try {
      const [nextSettings, nextMaintenance] = await Promise.all([
        operationsApi.getResourceReservationSettings(resource.id),
        operationsApi.listResourceMaintenanceBlocks(resource.id),
      ])
      setSettings(nextSettings)
      setMaintenance(nextMaintenance)
    } catch { setError(true) }
  }

  async function toggleReservations() {
    if (!selected || !settings || !canWrite) return
    try { setSettings(await operationsApi.updateResourceReservationSettings(selected.id, settings.version, !settings.enabled)) }
    catch { setError(true) }
  }

  async function addMaintenance(event: React.FormEvent) {
    event.preventDefault()
    if (!selected || !canWrite || !maintenanceDraft.reason.trim() || !maintenanceDraft.startsAt || !maintenanceDraft.endsAt) return
    try {
      await operationsApi.createResourceMaintenanceBlock({ resourceId: selected.id, reason: maintenanceDraft.reason.trim(), startsAt: new Date(maintenanceDraft.startsAt).toISOString(), endsAt: new Date(maintenanceDraft.endsAt).toISOString() }, crypto.randomUUID())
      setMaintenanceDraft({ reason: '', startsAt: '', endsAt: '' })
      setMaintenance(await operationsApi.listResourceMaintenanceBlocks(selected.id))
    } catch { setError(true) }
  }

  async function cancelMaintenance(block: ResourceMaintenanceBlock) {
    if (!canWrite) return
    try {
      await operationsApi.cancelResourceMaintenanceBlock(block.id, block.version)
      if (selected) setMaintenance(await operationsApi.listResourceMaintenanceBlocks(selected.id))
    } catch { setError(true) }
  }

  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]))
  const visibleResources = sort ? sortTableRows(resources, (resource) => ({ name: resource.name, unit: unitNames.get(resource.churchUnitId) ?? resource.churchUnitId, timezone: resource.timezone, visibility: labels[resource.visibility], reservations: Number(Boolean(resource.reservationEnabled)), status: resource.status })[sort.key], sort.direction, locale) : resources
  const header = (key: typeof sort extends { key: infer K } | null ? K : never, label: string) => <SortableColumnHeader direction={sort?.key === key ? sort.direction : undefined} onSort={() => setSort((current) => nextSort(current, key))}>{label}</SortableColumnHeader>
  return <section className="page-stack cms-list-page operations-resource-list">
    <h1 className="sr-only">{labels.title}</h1>
    <div className="list-toolbar"><span />{canWrite ? <Button aria-label={labels.add} className="mobile-icon-action" onPress={() => setCreating(true)}><Plus size={17} aria-hidden="true" /><span className="mobile-action-label">{createLabel}</span></Button> : null}</div>
    {creating ? <form className="operations-form-grid" onSubmit={(event) => void submit(event)}>
      <label className="operations-field">{labels.key}<input aria-label={labels.key} value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.target.value })} /></label>
      <label className="operations-field">{labels.name}<input aria-label={labels.name} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
      <Select label={labels.unit} items={[{ id: '', label: '—' }, ...units.filter((unit) => unit.status === 'active').map((unit) => ({ id: unit.id, label: unit.name }))]} selectedKey={draft.churchUnitId} onSelectionChange={(churchUnitId) => setDraft({ ...draft, churchUnitId: String(churchUnitId) })} />
      <label className="operations-field">{labels.timezone}<input aria-label={labels.timezone} value={draft.timezone} onChange={(event) => setDraft({ ...draft, timezone: event.target.value })} /></label>
      <Select label={labels.visibility} items={[{ id: 'internal', label: labels.internal }, { id: 'public', label: labels.public }]} selectedKey={draft.visibility} onSelectionChange={(visibility) => setDraft({ ...draft, visibility: visibility as 'public' | 'internal' })} />
      <div><Button type="button" variant="secondary" onPress={closeCreate}>{labels.cancel}</Button> <Button type="submit">{labels.create}</Button></div>
    </form> : null}
    {error ? <p role="alert">{labels.error}</p> : null}
    <DataTableFrame><table className="data-table"><thead><tr>{header('name', labels.name)}{header('unit', labels.unit)}{header('timezone', labels.timezone)}{header('visibility', labels.visibility)}{header('reservations', labels.reservations)}{header('status', labels.status)}<th data-sort-excluded="action"><span className="sr-only">{labels.actions}</span></th></tr></thead><tbody>
      {visibleResources.map((resource) => <tr key={resource.id}><td><strong>{resource.name}</strong></td><td>{unitNames.get(resource.churchUnitId) ?? resource.churchUnitId}</td><td>{resource.timezone}</td><td>{labels[resource.visibility]}</td><td>{resource.reservationEnabled ? labels.enabled : labels.disabled}</td><td><StatusBadge tone={resource.status === 'active' ? 'success' : 'neutral'}>{resource.status}</StatusBadge></td><td>{canWrite ? <Button size="sm" variant="outline" onPress={() => unsaved.confirmDiscard(() => void configure(resource), maintenanceDirty)}>{labels.configure} {resource.name}</Button> : null}</td></tr>)}
      {!resources.length ? <tr><td colSpan={7}>{labels.empty}</td></tr> : null}
    </tbody></table></DataTableFrame>
    {selected && settings ? <section className="data-request-detail" aria-label={`${labels.configure} ${selected.name}`}><header><h2>{selected.name}</h2><Button variant="ghost" onPress={closeConfiguration}>{labels.close}</Button></header>
      <label><input aria-label={labels.reservationEnabled} type="checkbox" checked={settings.enabled} onChange={() => void toggleReservations()} /> {labels.reservationEnabled}</label>
      <h3>{labels.maintenance}</h3>
      <form className="operations-form-grid" onSubmit={(event) => void addMaintenance(event)}><label className="operations-field">{labels.maintenanceReason}<input aria-label={labels.maintenanceReason} value={maintenanceDraft.reason} onChange={(event) => setMaintenanceDraft({ ...maintenanceDraft, reason: event.target.value })} /></label><label className="operations-field">{labels.maintenanceStarts}<input aria-label={labels.maintenanceStarts} type="datetime-local" value={maintenanceDraft.startsAt} onChange={(event) => setMaintenanceDraft({ ...maintenanceDraft, startsAt: event.target.value })} /></label><label className="operations-field">{labels.maintenanceEnds}<input aria-label={labels.maintenanceEnds} type="datetime-local" value={maintenanceDraft.endsAt} onChange={(event) => setMaintenanceDraft({ ...maintenanceDraft, endsAt: event.target.value })} /></label><div><Button type="submit">{labels.addMaintenance}</Button></div></form>
      <ul>{maintenance.map((block) => <li key={block.id}><strong>{block.reason}</strong> {new Date(block.startsAt).toLocaleString(locale)} – {new Date(block.endsAt).toLocaleString(locale)} {block.status === 'active' ? <Button size="sm" variant="danger" onPress={() => void cancelMaintenance(block)}>{labels.cancel} {block.reason}</Button> : null}</li>)}</ul>
    </section> : null}
    {unsaved.dialog}
  </section>
}
