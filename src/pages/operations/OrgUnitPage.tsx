import { Button, DataTableFrame, StatusBadge } from '@hallelujahhomechurch/ui'
import { Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { ChurchUnit, OrgRoleAssignment } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

const copy = {
  'zh-Hant': { title: '組織單位', description: '維護教會、會堂、家族與小家的階層；負責人從會員資料中指派。', add: '新增組織單位', create: '建立組織單位', cancel: '取消', key: '識別碼', name: '名稱', kind: '類型', parent: '上層單位', none: '無', status: '狀態', responsibilities: '目前負責人', noResponsibilities: '尚未指派', organization: '教會', congregation: '會堂', family: '家族', small_group: '小家', active: '有效', archived: '已封存', empty: '尚未建立組織單位。', loadError: '無法載入組織單位。', retry: '重試', count: '個組織單位', roleLabels: { pastor: '牧師', family_leader: '家族長', small_group_leader: '小組長', meeting_manager: '聚會管理', resource_manager: '資源管理', reservation_approver: '預約審核' } },
  'zh-Hans': { title: '组织单位', description: '维护教会、会堂、家族与小家的层级；负责人从会员资料中指派。', add: '新增组织单位', create: '建立组织单位', cancel: '取消', key: '识别码', name: '名称', kind: '类型', parent: '上层单位', none: '无', status: '状态', responsibilities: '当前负责人', noResponsibilities: '尚未指派', organization: '教会', congregation: '会堂', family: '家族', small_group: '小家', active: '有效', archived: '已封存', empty: '尚未建立组织单位。', loadError: '无法加载组织单位。', retry: '重试', count: '个组织单位', roleLabels: { pastor: '牧师', family_leader: '家族长', small_group_leader: '小组长', meeting_manager: '聚会管理', resource_manager: '资源管理', reservation_approver: '预约审核' } },
  en: { title: 'Organization units', description: 'Maintain the church, congregation, family, and small-group hierarchy. Assign responsible people from their member profiles.', add: 'Add organization unit', create: 'Create organization unit', cancel: 'Cancel', key: 'Key', name: 'Name', kind: 'Kind', parent: 'Parent', none: 'None', status: 'Status', responsibilities: 'Responsible people', noResponsibilities: 'Not assigned', organization: 'Church', congregation: 'Congregation', family: 'Family', small_group: 'Small group', active: 'Active', archived: 'Archived', empty: 'No organization units yet.', loadError: 'Unable to load organization units.', retry: 'Retry', count: 'organization units', roleLabels: { pastor: 'Pastor', family_leader: 'Family leader', small_group_leader: 'Small-group leader', meeting_manager: 'Meeting manager', resource_manager: 'Resource manager', reservation_approver: 'Reservation approver' } },
  ja: { title: '組織単位', description: '教会、会堂、家族、小グループの階層を管理します。担当者は会員情報から割り当てます。', add: '組織単位を追加', create: '組織単位を作成', cancel: 'キャンセル', key: 'キー', name: '名前', kind: '種類', parent: '上位単位', none: 'なし', status: '状態', responsibilities: '担当者', noResponsibilities: '未割り当て', organization: '教会', congregation: '会堂', family: '家族', small_group: '小グループ', active: '有効', archived: 'アーカイブ', empty: '組織単位はありません。', loadError: '組織単位を読み込めません。', retry: '再試行', count: '件の組織単位', roleLabels: { pastor: '牧師', family_leader: '家族リーダー', small_group_leader: '小グループリーダー', meeting_manager: '集会管理', resource_manager: 'リソース管理', reservation_approver: '予約承認' } },
  ko: { title: '조직 단위', description: '교회, 회당, 가족 및 소그룹 계층을 관리합니다. 담당자는 회원 정보에서 지정합니다.', add: '조직 단위 추가', create: '조직 단위 만들기', cancel: '취소', key: '키', name: '이름', kind: '종류', parent: '상위 단위', none: '없음', status: '상태', responsibilities: '담당자', noResponsibilities: '미지정', organization: '교회', congregation: '회중', family: '가족', small_group: '소그룹', active: '유효', archived: '보관됨', empty: '조직 단위가 없습니다.', loadError: '조직 단위를 불러올 수 없습니다.', retry: '다시 시도', count: '개 조직 단위', roleLabels: { pastor: '목사', family_leader: '가족 리더', small_group_leader: '소그룹 리더', meeting_manager: '모임 관리', resource_manager: '리소스 관리', reservation_approver: '예약 승인' } },
} as const

type UnitRow = { unit: ChurchUnit; depth: number }

export function OrgUnitPage() {
  const { api, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [responsibilities, setResponsibilities] = useState<OrgRoleAssignment[]>([])
  const [users, setUsers] = useState<Record<string, string>>({})
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [draft, setDraft] = useState({ key: '', name: '', kind: 'family' as ChurchUnit['kind'], parentId: '' })
  const canManage = hasPermission(profile, 'memberships:manage')

  const load = useCallback(async () => {
    setIsLoading(true)
    setError(false)
    try {
      const [nextUnits, nextResponsibilities] = await Promise.all([
        operationsApi.listChurchUnits({ includeArchived: true }),
        operationsApi.listOrgRoleAssignments({ limit: 50 }),
      ])
      setUnits(nextUnits)
      setResponsibilities(nextResponsibilities)
      const identities = await Promise.all(
        [...new Set(nextResponsibilities.map((item) => item.userId))]
          .map(async (id) => [id, (await api.getMembershipDirectoryUser(id)).email] as const)
          .map((request) => request.catch(() => null)),
      )
      setUsers(Object.fromEntries(identities.filter((item): item is readonly [string, string] => item !== null)))
    } catch {
      setError(true)
    } finally {
      setIsLoading(false)
    }
  }, [api, operationsApi])

  useEffect(() => { void load() }, [load])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!canManage || !draft.key.trim() || !draft.name.trim()) return
    try {
      await operationsApi.createChurchUnit({ key: draft.key.trim(), name: draft.name.trim(), kind: draft.kind, ...(draft.parentId ? { parentId: draft.parentId } : {}) }, crypto.randomUUID())
      setCreating(false)
      setDraft({ key: '', name: '', kind: 'family', parentId: '' })
      await load()
    } catch {
      setError(true)
    }
  }

  const rows = useMemo(() => flattenUnits(units), [units])
  const names = new Map(units.map((unit) => [unit.id, unit.name]))
  const allowedParentKinds: Partial<Record<ChurchUnit['kind'], ChurchUnit['kind'][]>> = { congregation: ['organization'], family: ['congregation'], small_group: ['family', 'congregation'] }
  const availableParents = units.filter((unit) => unit.status === 'active' && (allowedParentKinds[draft.kind] ?? []).includes(unit.kind))
  const parentRequired = draft.kind !== 'organization'
  const responsibilitiesByUnit = new Map<string, OrgRoleAssignment[]>()
  responsibilities.filter((item) => item.status === 'active').forEach((item) => responsibilitiesByUnit.set(item.orgUnitId, [...(responsibilitiesByUnit.get(item.orgUnitId) ?? []), item]))

  return <section className="page-stack cms-list-page organization-units-page">
    <header className="page-header"><div><h1>{labels.title}</h1><p>{labels.description}</p></div></header>
    <div className="list-toolbar"><span />{canManage ? <Button onPress={() => setCreating((value) => !value)}><Plus size={17} aria-hidden="true" />{labels.add}</Button> : null}</div>
    {creating ? <form className="operations-editor-card organization-unit-form" onSubmit={(event) => void submit(event)}>
      <div className="operations-form-grid">
        <label className="operations-field">{labels.key}<input aria-label={labels.key} value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.target.value })} /></label>
        <label className="operations-field">{labels.name}<input aria-label={labels.name} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
        <label className="operations-field">{labels.kind}<select aria-label={labels.kind} value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value as ChurchUnit['kind'], parentId: '' })}>{(['organization', 'congregation', 'family', 'small_group'] as const).map((kind) => <option key={kind} value={kind}>{labels[kind]}</option>)}</select></label>
        <label className="operations-field">{labels.parent}<select aria-label={labels.parent} disabled={!parentRequired} required={parentRequired} value={draft.parentId} onChange={(event) => setDraft({ ...draft, parentId: event.target.value })}><option value="">{labels.none}</option>{availableParents.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label>
      </div>
      <div className="modal-actions"><Button type="button" variant="secondary" onPress={() => setCreating(false)}>{labels.cancel}</Button><Button type="submit" isDisabled={!draft.key.trim() || !draft.name.trim() || (parentRequired && !draft.parentId)}>{labels.create}</Button></div>
    </form> : null}
    {error ? <div className="error-notice" role="alert"><span>{labels.loadError}</span><Button size="sm" variant="outline" onPress={() => void load()}>{labels.retry}</Button></div> : null}
    <DataTableFrame className="cms-list-frame" footer={<div className="table-static-footer">{units.length} {labels.count}</div>}>
      <table className="data-table organization-units-table" aria-busy={isLoading}>
        <thead><tr><th data-column-kind="primary">{labels.name}</th><th>{labels.kind}</th><th>{labels.parent}</th><th>{labels.responsibilities}</th><th>{labels.status}</th></tr></thead>
        <tbody>
          {!isLoading && !error && !rows.length ? <tr><td className="empty-table-cell" colSpan={5}>{labels.empty}</td></tr> : null}
          {rows.map(({ unit, depth }) => {
            const assigned = responsibilitiesByUnit.get(unit.id) ?? []
            return <tr key={unit.id}>
              <td data-column-kind="primary"><span className="organization-unit-name" style={{ paddingInlineStart: `${depth * 22}px` }}><strong>{unit.name}</strong><code>{unit.key}</code></span></td>
              <td>{labels[unit.kind]}</td>
              <td>{unit.parentId ? names.get(unit.parentId) ?? unit.parentId : labels.none}</td>
              <td>{assigned.length ? <div className="responsibility-chips">{assigned.map((item) => <Link key={item.id} to={`/memberships/${encodeURIComponent(item.userId)}`}><span>{labels.roleLabels[item.role]}</span>{users[item.userId] ?? item.userId}</Link>)}</div> : <span className="muted-copy">{labels.noResponsibilities}</span>}</td>
              <td><StatusBadge tone={unit.status === 'active' ? 'success' : 'neutral'}>{unit.status === 'active' ? labels.active : labels.archived}</StatusBadge></td>
            </tr>
          })}
        </tbody>
      </table>
    </DataTableFrame>
  </section>
}

function flattenUnits(units: ChurchUnit[]): UnitRow[] {
  const byParent = new Map<string, ChurchUnit[]>()
  const ids = new Set(units.map((unit) => unit.id))
  for (const unit of units) {
    const parent = unit.parentId && ids.has(unit.parentId) ? unit.parentId : ''
    byParent.set(parent, [...(byParent.get(parent) ?? []), unit])
  }
  byParent.forEach((items) => items.sort((left, right) => left.name.localeCompare(right.name)))
  const rows: UnitRow[] = []
  const visited = new Set<string>()
  const visit = (parentId: string, depth: number) => {
    for (const unit of byParent.get(parentId) ?? []) {
      if (visited.has(unit.id)) continue
      visited.add(unit.id)
      rows.push({ unit, depth })
      visit(unit.id, depth + 1)
    }
  }
  visit('', 0)
  for (const unit of units) {
    if (!visited.has(unit.id)) rows.push({ unit, depth: 0 })
  }
  return rows
}
