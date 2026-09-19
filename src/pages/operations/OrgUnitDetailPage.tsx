import { AlertDialog, Button, DataTableFrame, Field, Select, StatusBadge } from '@hallelujahhomechurch/ui'
import { Archive, ArchiveRestore, ArrowLeft, Plus, Save, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission, membershipScopedRoles } from '../../lib/access-control'
import { canAssignResponsibility, canManageStructure, isDescendant } from '../../lib/membership-access'
import type { ChurchUnit, MemberView, OrgRoleAssignment, OrgRoleAssignmentInput, OrgUnitDependencies } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

type Tab = 'family' | 'small_group' | 'fellowship' | 'member' | 'responsibility'
const roleLabels = {
  'zh-Hant': { pastor: '牧師', church_membership_manager: '教會會員管理者', family_leader: '家族長', small_group_leader: '小組長', fellowship_leader: '團契負責人', meeting_manager: '聚會管理者', resource_manager: '資源管理者', reservation_approver: '預約審核者' },
  'zh-Hans': { pastor: '牧师', church_membership_manager: '教会会员管理者', family_leader: '家族长', small_group_leader: '小组长', fellowship_leader: '团契负责人', meeting_manager: '聚会管理者', resource_manager: '资源管理者', reservation_approver: '预约审核者' },
  en: { pastor: 'Pastor', church_membership_manager: 'Church membership manager', family_leader: 'Family leader', small_group_leader: 'Small-group leader', fellowship_leader: 'Fellowship leader', meeting_manager: 'Meeting manager', resource_manager: 'Resource manager', reservation_approver: 'Reservation approver' },
  ja: { pastor: '牧師', church_membership_manager: '教会会員管理者', family_leader: '家族リーダー', small_group_leader: '小グループリーダー', fellowship_leader: '団契リーダー', meeting_manager: '集会管理者', resource_manager: 'リソース管理者', reservation_approver: '予約承認者' },
  ko: { pastor: '목사', church_membership_manager: '교회 회원 관리자', family_leader: '가족 리더', small_group_leader: '소그룹 리더', fellowship_leader: '교제 모임 리더', meeting_manager: '모임 관리자', resource_manager: '자원 관리자', reservation_approver: '예약 승인자' },
} satisfies Record<string, Record<OrgRoleAssignmentInput['role'], string>>
const copy = {
  'zh-Hant': { back: '返回', family: '家族', small_group: '小家', fellowship: '團契', member: '會員', responsibility: '負責人', name: '名稱', parent: '上層單位', people: '負責人', status: '狀態', active: '使用中', archived: '已封存', empty: '目前沒有資料。', assign: '指派負責人', target: '組織單位', manage: '單位設定', save: '儲存', archive: '封存', restore: '還原', delete: '永久刪除', deleteHelp: '只有從未使用、沒有歷史關聯的單位可以永久刪除。', revoke: '撤銷', cancel: '取消', actions: '操作', loadError: '無法載入組織單位。', retry: '重試' },
  'zh-Hans': { back: '返回', family: '家族', small_group: '小家', fellowship: '团契', member: '会员', responsibility: '负责人', name: '名称', parent: '上层单位', people: '负责人', status: '状态', active: '使用中', archived: '已封存', empty: '目前没有资料。', assign: '指派负责人', target: '组织单位', manage: '单位设置', save: '保存', archive: '封存', restore: '还原', delete: '永久删除', deleteHelp: '只有从未使用、没有历史关联的单位可以永久删除。', revoke: '撤销', cancel: '取消', actions: '操作', loadError: '无法加载组织单位。', retry: '重试' },
  en: { back: 'Back', family: 'Families', small_group: 'Small groups', fellowship: 'Fellowships', member: 'Members', responsibility: 'Responsible people', name: 'Name', parent: 'Parent', people: 'Responsible people', status: 'Status', active: 'Active', archived: 'Archived', empty: 'No items in this view.', assign: 'Assign responsible person', target: 'Organization unit', manage: 'Unit settings', save: 'Save', archive: 'Archive', restore: 'Restore', delete: 'Permanently delete', deleteHelp: 'Only a never-used unit with no historical dependencies can be permanently deleted.', revoke: 'Revoke', cancel: 'Cancel', actions: 'Actions', loadError: 'Unable to load organization unit.', retry: 'Retry' },
  ja: { back: '戻る', family: '家族', small_group: '小グループ', fellowship: '団契', member: '会員', responsibility: '担当者', name: '名前', parent: '上位組織', people: '担当者', status: '状態', active: '使用中', archived: 'アーカイブ済み', empty: 'データはありません。', assign: '担当者を割り当て', target: '組織単位', manage: '組織設定', save: '保存', archive: 'アーカイブ', restore: '復元', delete: '完全に削除', deleteHelp: '使用履歴や関連データがない組織だけ完全に削除できます。', revoke: '解除', cancel: '取消', actions: '操作', loadError: '組織単位を読み込めません。', retry: '再試行' },
  ko: { back: '뒤로', family: '가족', small_group: '소그룹', fellowship: '교제 모임', member: '회원', responsibility: '담당자', name: '이름', parent: '상위 조직', people: '담당자', status: '상태', active: '사용 중', archived: '보관됨', empty: '데이터가 없습니다.', assign: '담당자 지정', target: '조직 단위', manage: '조직 설정', save: '저장', archive: '보관', restore: '복원', delete: '영구 삭제', deleteHelp: '사용 기록이나 관련 데이터가 없는 조직만 영구 삭제할 수 있습니다.', revoke: '해제', cancel: '취소', actions: '작업', loadError: '조직 단위를 불러올 수 없습니다.', retry: '다시 시도' },
} as const

export function OrgUnitDetailPage() {
  const { orgUnitId = '' } = useParams()
  const { operationsAccess, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const roleNames = roleLabels[locale]
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [root, setRoot] = useState<ChurchUnit | null>(null)
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [members, setMembers] = useState<MemberView[]>([])
  const [roles, setRoles] = useState<OrgRoleAssignment[]>([])
  const [targetId, setTargetId] = useState(orgUnitId)
  const [candidateId, setCandidateId] = useState('')
  const [role, setRole] = useState<OrgRoleAssignmentInput['role']>('family_leader')
  const [candidates, setCandidates] = useState<MemberView[]>([])
  const [dependencies, setDependencies] = useState<OrgUnitDependencies | null>(null)
  const [draftName, setDraftName] = useState('')
  const [draftParentId, setDraftParentId] = useState('')
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const globalManage = hasPermission(profile, 'memberships:manage')
  const administrator = hasPermission(profile, '*')
  const scopedAssignments = useMemo(() => operationsAccess.status === 'available' ? operationsAccess.snapshot.orgRoles.filter((item) => membershipScopedRoles.includes(item.role as (typeof membershipScopedRoles)[number])) : [], [operationsAccess])

  const load = useCallback(async () => {
    setError(false); setLoading(true)
    try {
      const [nextRoot, allUnits] = await Promise.all([operationsApi.getChurchUnit(orgUnitId), operationsApi.listChurchUnits()])
      const nextUnits = uniqueBy([nextRoot, ...allUnits], (unit) => unit.id)
      const scopeUnits = nextUnits.filter((unit) => unit.id === nextRoot.id || isDescendant(unit.id, nextRoot.id, nextUnits))
      const [nextMembers, roleLists] = await Promise.all([
        operationsApi.listMembers(nextRoot.kind === 'church' ? { churchId: nextRoot.id, limit: 100 } : { orgUnitId: nextRoot.id, limit: 100 }),
        Promise.all(scopeUnits.map((unit) => operationsApi.listOrgRoleAssignments({ orgUnitId: unit.id, limit: 100 }))),
      ])
      setRoot(nextRoot); setUnits(nextUnits); setMembers(nextMembers); setRoles(uniqueBy(roleLists.flat(), (item) => item.id)); setDraftName(nextRoot.name); setDraftParentId(nextRoot.parentId ?? '')
      setDependencies(canManageStructure(administrator, globalManage, scopedAssignments, nextRoot, nextUnits) ? await operationsApi.getChurchUnitDependencies(nextRoot.id) : null)
    } catch { setError(true) } finally { setLoading(false) }
  }, [administrator, globalManage, operationsApi, orgUnitId, scopedAssignments])
  useEffect(() => { void load() }, [load])

  const availableTabs = root ? tabsFor(root.kind) : ['member'] as Tab[]
  const requestedTab = searchParams.get('tab') as Tab | null
  const tab = requestedTab && availableTabs.includes(requestedTab) ? requestedTab : availableTabs[0]
  const scopeUnits = root ? units.filter((unit) => unit.id === root.id || isDescendant(unit.id, root.id, units)) : []
  const responsibilityTargets = scopeUnits.filter((unit) => rolesForUnit(unit.kind).some((value) => canAssignResponsibility(administrator, globalManage, scopedAssignments, unit.id, value, units)))
  useEffect(() => {
    if (responsibilityTargets.length && !responsibilityTargets.some((unit) => unit.id === targetId)) setTargetId(responsibilityTargets[0].id)
  }, [responsibilityTargets, targetId])
  const canLoadCandidates = responsibilityTargets.some((unit) => unit.id === targetId)
  useEffect(() => {
    if (!canLoadCandidates) { setCandidates([]); return }
    operationsApi.listChurchUnitMemberCandidates(targetId).then(setCandidates).catch(() => setCandidates([]))
  }, [canLoadCandidates, operationsApi, targetId])

  const names = useMemo(() => new Map(units.map((unit) => [unit.id, unit.name])), [units])
  const memberNames = useMemo(() => new Map(members.map((member) => [member.id, member.account?.displayName || member.account?.email || member.id])), [members])
  const q = searchParams.get('q')?.trim().toLocaleLowerCase(locale) ?? ''
  const activeRoles = roles.filter((item) => item.status === 'active')
  const target = units.find((unit) => unit.id === targetId)
  const roleOptions = rolesForUnit(target?.kind).filter((value) => canAssignResponsibility(administrator, globalManage, scopedAssignments, targetId, value, units))
  const unitRows = scopeUnits.filter((unit) => unit.id !== root?.id && unit.kind === tab && matches(unit.name, q, locale))
  const memberRows = members.filter((member) => matches(`${member.account?.displayName ?? ''} ${member.account?.email ?? ''}`, q, locale))
  const roleRows = activeRoles.filter((item) => matches(`${roleNames[item.role]} ${memberNames.get(item.memberId) ?? ''} ${names.get(item.orgUnitId) ?? ''}`, q, locale))
  const canEdit = root ? canManageStructure(administrator, globalManage, scopedAssignments, root, units) : false
  const churchId = root ? churchFor(root.id, units) : ''
  const parentOptions = root?.kind === 'small_group' ? units.filter((unit) => unit.id !== root.id && unit.status === 'active' && (unit.kind === 'church' || unit.kind === 'family') && churchFor(unit.id, units) === churchId) : []

  async function assign(event: React.FormEvent) {
    event.preventDefault()
    if (!candidateId || !targetId || !roleOptions.includes(role)) return
    try { await operationsApi.createOrgRoleAssignment({ memberId: candidateId, orgUnitId: targetId, role }, crypto.randomUUID()); setCandidateId(''); await load() }
    catch { setError(true) }
  }
  async function revoke(item: OrgRoleAssignment) {
    try { await operationsApi.revokeOrgRoleAssignment(item.id, item.version); await load() }
    catch { setError(true) }
  }
  async function saveUnit() {
    if (!root || !draftName.trim()) return
    try { await operationsApi.updateChurchUnit(root.id, root.version, { kind: root.kind, name: draftName.trim(), ...(root.description ? { description: root.description } : {}), ...(draftParentId ? { parentId: draftParentId } : {}) }); await load() }
    catch { setError(true) }
  }
  async function changeStatus(action: 'archive' | 'restore') {
    if (!root) return
    try { await operationsApi.setChurchUnitStatus(root.id, root.version, action); await load() }
    catch { setError(true) }
  }
  async function deleteUnit() {
    if (!root) return
    try { await operationsApi.deleteChurchUnit(root.id, root.version); navigate('/memberships/organization-units', { replace: true }) }
    catch { setError(true) }
  }
  function selectTab(value: Tab) {
    const next = new URLSearchParams(searchParams)
    next.set('tab', value); next.delete('q')
    setSearchParams(next, { replace: true })
  }

  return <section className="page-stack organization-unit-detail-page">
    <header className="editor-page-header"><Link aria-label={labels.back} className="hhc-button hhc-button--ghost hhc-button--md mobile-icon-action" to="/memberships/organization-units"><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{labels.back}</span></Link><div className="editor-title-group"><h1>{root?.name ?? '…'}</h1></div></header>
    {error ? <div className="error-notice" role="alert"><span>{labels.loadError}</span><Button size="sm" variant="outline" onPress={() => void load()}>{labels.retry}</Button></div> : null}
    <div className="organization-tabs" role="tablist">{availableTabs.map((value) => <Button aria-selected={tab === value} key={value} variant={tab === value ? 'primary' : 'secondary'} onPress={() => selectTab(value)}>{labels[value]}</Button>)}</div>
    {tab === 'member' ? <DataTableFrame><table className="data-table" aria-busy={loading}><thead><tr><th data-column-kind="primary">{labels.member}</th><th className="data-table-actions"><span className="sr-only">{labels.actions}</span></th></tr></thead><tbody>{memberRows.map((member) => <tr key={member.id}><td><strong>{member.account?.displayName || member.account?.email || member.id}</strong>{member.account?.displayName && member.account.email ? <span className="muted-copy">{member.account.email}</span> : null}</td><td className="data-table-actions"><Link className="table-row-action" to={`/memberships/${member.id}`}>{labels.member}</Link></td></tr>)}{!loading && !memberRows.length ? <tr><td className="empty-table-cell" colSpan={2}>{labels.empty}</td></tr> : null}</tbody></table></DataTableFrame>
      : tab === 'responsibility' ? <DataTableFrame><table className="data-table" aria-busy={loading}><thead><tr><th>{labels.responsibility}</th><th>{labels.member}</th><th>{labels.target}</th><th className="data-table-actions"><span className="sr-only">{labels.actions}</span></th></tr></thead><tbody>{roleRows.map((item) => <tr key={item.id}><td><strong>{roleNames[item.role]}</strong></td><td><Link to={`/memberships/${item.memberId}`}>{memberNames.get(item.memberId) ?? item.memberId}</Link></td><td>{names.get(item.orgUnitId) ?? item.orgUnitId}</td><td className="data-table-actions">{canAssignResponsibility(administrator, globalManage, scopedAssignments, item.orgUnitId, item.role, units) ? <AlertDialog trigger={<Button size="sm" variant="danger"><Trash2 size={15} aria-hidden="true" />{labels.revoke}</Button>} title={labels.revoke} description={roleNames[item.role]} confirmLabel={labels.revoke} cancelLabel={labels.cancel} confirmVariant="danger" onConfirm={() => revoke(item)} /> : null}</td></tr>)}{!loading && !roleRows.length ? <tr><td className="empty-table-cell" colSpan={4}>{labels.empty}</td></tr> : null}</tbody></table></DataTableFrame>
        : <DataTableFrame><table className="data-table" aria-busy={loading}><thead><tr><th data-column-kind="primary">{labels.name}</th><th>{labels.parent}</th><th>{labels.people}</th><th>{labels.status}</th></tr></thead><tbody>{unitRows.map((unit) => { const assigned = activeRoles.filter((item) => item.orgUnitId === unit.id); return <tr key={unit.id}><td><Link className="table-row-action" to={`/memberships/organization-units/${unit.id}`}><strong>{unit.name}</strong></Link></td><td>{unit.parentId ? names.get(unit.parentId) ?? root?.name : root?.name}</td><td>{assigned.length ? <div className="responsibility-chips">{assigned.map((item) => <Link key={item.id} to={`/memberships/${item.memberId}`}><span>{roleNames[item.role]}</span>{memberNames.get(item.memberId) ?? item.memberId}</Link>)}</div> : '—'}</td><td><StatusBadge tone={unit.status === 'active' ? 'success' : 'neutral'}>{unit.status === 'active' ? labels.active : labels.archived}</StatusBadge></td></tr> })}{!loading && !unitRows.length ? <tr><td className="empty-table-cell" colSpan={4}>{labels.empty}</td></tr> : null}</tbody></table></DataTableFrame>}
    {responsibilityTargets.length ? <form className="operations-editor-card member-inline-form" onSubmit={(event) => void assign(event)}><h2>{labels.assign}</h2><Select label={labels.target} items={responsibilityTargets.map((unit) => ({ id: unit.id, label: unit.name }))} selectedKey={targetId} onSelectionChange={(key) => { const id = String(key); setTargetId(id); setRole(rolesForUnit(units.find((unit) => unit.id === id)?.kind).find((value) => canAssignResponsibility(administrator, globalManage, scopedAssignments, id, value, units)) ?? 'family_leader'); setCandidateId('') }} /><Select label={labels.member} items={candidates.map((member) => ({ id: member.id, label: member.account?.displayName || member.account?.email || member.id }))} selectedKey={candidateId} onSelectionChange={(key) => setCandidateId(String(key))} /><Select label={labels.responsibility} items={roleOptions.map((value) => ({ id: value, label: roleNames[value] }))} selectedKey={role} onSelectionChange={(key) => setRole(key as OrgRoleAssignmentInput['role'])} /><Button isDisabled={!candidateId || !targetId || !roleOptions.includes(role)} type="submit"><Plus size={16} aria-hidden="true" />{labels.save}</Button></form> : null}
    {canEdit && root ? <section className="operations-editor-card"><h2>{labels.manage}</h2><Field label={labels.name} value={draftName} onChange={setDraftName} />{root.kind === 'small_group' ? <Select label={labels.parent} items={parentOptions.map((unit) => ({ id: unit.id, label: unit.name }))} selectedKey={draftParentId} onSelectionChange={(key) => setDraftParentId(String(key))} /> : null}<div className="modal-actions"><Button isDisabled={!draftName.trim() || (root.kind === 'small_group' && !draftParentId)} onPress={() => void saveUnit()}><Save size={16} aria-hidden="true" />{labels.save}</Button>{root.status === 'archived' ? <Button variant="secondary" onPress={() => void changeStatus('restore')}><ArchiveRestore size={16} aria-hidden="true" />{labels.restore}</Button> : dependencies?.canArchive ? <AlertDialog trigger={<Button variant="secondary"><Archive size={16} aria-hidden="true" />{labels.archive}</Button>} title={labels.archive} description={root.name} confirmLabel={labels.archive} cancelLabel={labels.cancel} onConfirm={() => changeStatus('archive')} /> : null}</div></section> : null}
    {canEdit && root && dependencies?.canDelete ? <section className="user-settings-danger"><div><h2>{labels.delete}</h2><p>{labels.deleteHelp}</p></div><AlertDialog trigger={<Button variant="danger"><Trash2 size={16} aria-hidden="true" />{labels.delete}</Button>} title={labels.delete} description={root.name} confirmLabel={labels.delete} cancelLabel={labels.cancel} confirmVariant="danger" onConfirm={deleteUnit} /></section> : null}
  </section>
}

function tabsFor(kind: ChurchUnit['kind']): Tab[] {
  if (kind === 'church') return ['family', 'small_group', 'fellowship', 'member', 'responsibility']
  if (kind === 'family') return ['small_group', 'member', 'responsibility']
  return ['member', 'responsibility']
}
function rolesForUnit(kind?: ChurchUnit['kind']): OrgRoleAssignmentInput['role'][] {
  if (kind === 'family') return ['family_leader']
  if (kind === 'small_group') return ['small_group_leader']
  if (kind === 'fellowship') return ['fellowship_leader']
  return ['pastor', 'church_membership_manager', 'meeting_manager', 'resource_manager', 'reservation_approver']
}
function matches(value: string, query: string, locale: string) { return !query || value.toLocaleLowerCase(locale).includes(query) }
function uniqueBy<T>(items: T[], key: (item: T) => string) { return [...new Map(items.map((item) => [key(item), item])).values()] }
function churchFor(unitId: string, units: ChurchUnit[]) { const byId = new Map(units.map((unit) => [unit.id, unit])); let current = byId.get(unitId); while (current?.parentId) current = byId.get(current.parentId); return current?.kind === 'church' ? current.id : '' }
