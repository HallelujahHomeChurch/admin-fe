import { AlertDialog, Button, DataTableFrame, Dialog, Field, PaginationBar, Select } from '@hallelujahhomechurch/ui'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission, membershipScopedRoles } from '../../lib/access-control'
import { canAssignResponsibility, canManageRoster, canManageStructure, isDescendant } from '../../lib/membership-access'
import type { ChurchUnit, JoinCandidatePage, MemberView, OrgRoleAssignment, OrgRoleAssignmentInput, OrgUnitDependencies } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

type FolderType = 'all' | 'unit' | 'member'
const tableCopy = {
  'zh-Hant': { email: 'Email', kind: '單位種類', unit: '單位', searchHint: '請至少輸入兩個字搜尋會員。', searchBroad: '符合的帳號太多，請縮小搜尋範圍。', memberPage: '會員第 {page} 頁' },
  'zh-Hans': { email: 'Email', kind: '单位种类', unit: '单位', searchHint: '请至少输入两个字搜索会员。', searchBroad: '符合的账号太多，请缩小搜索范围。', memberPage: '会员第 {page} 页' },
  en: { email: 'Email', kind: 'Unit kind', unit: 'Unit', searchHint: 'Enter at least two characters to search members.', searchBroad: 'Too many accounts match. Narrow the search.', memberPage: 'Member page {page}' },
  ja: { email: 'Email', kind: '組織の種類', unit: '組織', searchHint: '会員の検索には２文字以上入力してください。', searchBroad: '該当するアカウントが多すぎます。検索を絞ってください。', memberPage: '会員 {page} ページ' },
  ko: { email: 'Email', kind: '조직 종류', unit: '조직', searchHint: '회원을 검색하려면 두 글자 이상 입력하세요.', searchBroad: '일치하는 계정이 너무 많습니다. 검색 범위를 좁히세요.', memberPage: '회원 {page}페이지' },
} as const
const roleLabels = {
  'zh-Hant': { pastor: '牧師', church_membership_manager: '教會會員管理者', family_leader: '家族長', small_group_leader: '小組長', fellowship_leader: '團契負責人', meeting_manager: '聚會管理者', resource_manager: '資源管理者', reservation_approver: '預約審核者' },
  'zh-Hans': { pastor: '牧师', church_membership_manager: '教会会员管理者', family_leader: '家族长', small_group_leader: '小组长', fellowship_leader: '团契负责人', meeting_manager: '聚会管理者', resource_manager: '资源管理者', reservation_approver: '预约审核者' },
  en: { pastor: 'Pastor', church_membership_manager: 'Church membership manager', family_leader: 'Family leader', small_group_leader: 'Small-group leader', fellowship_leader: 'Fellowship leader', meeting_manager: 'Meeting manager', resource_manager: 'Resource manager', reservation_approver: 'Reservation approver' },
  ja: { pastor: '牧師', church_membership_manager: '教会会員管理者', family_leader: '家族リーダー', small_group_leader: '小グループリーダー', fellowship_leader: '団契リーダー', meeting_manager: '集会管理者', resource_manager: 'リソース管理者', reservation_approver: '予約承認者' },
  ko: { pastor: '목사', church_membership_manager: '교회 회원 관리자', family_leader: '가족 리더', small_group_leader: '소그룹 리더', fellowship_leader: '교제 모임 리더', meeting_manager: '모임 관리자', resource_manager: '자원 관리자', reservation_approver: '예약 승인자' },
} satisfies Record<string, Record<OrgRoleAssignmentInput['role'], string>>
const copy = {
  'zh-Hant': { invalidEmail: '請輸入有效的 Email。', nameSaveFailed: '名稱儲存失敗，已重新載入目前資料。', responsibilitySaveFailed: '負責人儲存失敗，已重新載入已確認的資料。', church: '教會', scope: '管理範圍', type: '類型', all: '全部', addMember: '會員', addUnit: '單位', edit: '編輯', searchAccount: '搜尋 HHC 帳號', join: '加入會員', completed: '已加入', failed: '加入失敗', searchFailed: '搜尋帳號失敗', previous: '上一頁', next: '下一頁', already: '已在此單位', transfer: '需轉移教會', back: '返回', family: '家族', small_group: '小家', fellowship: '團契', member: '會員', responsibility: '負責人', name: '名稱', parent: '上層單位', people: '負責人', status: '狀態', active: '使用中', archived: '已封存', empty: '目前沒有資料。', assign: '指派負責人', target: '組織單位', manage: '單位設定', save: '儲存', archive: '封存', restore: '還原', delete: '永久刪除', deleteHelp: '只有從未使用、沒有歷史關聯的單位可以永久刪除。', revoke: '撤銷', cancel: '取消', actions: '操作', loadError: '無法載入組織單位。', retry: '重試' },
  'zh-Hans': { invalidEmail: '请输入有效的 Email。', nameSaveFailed: '名称保存失败，已重新加载当前资料。', responsibilitySaveFailed: '负责人保存失败，已重新加载已确认的资料。', church: '教会', scope: '管理范围', type: '类型', all: '全部', addMember: '会员', addUnit: '单位', edit: '编辑', searchAccount: '搜索 HHC 账号', join: '加入会员', completed: '已加入', failed: '加入失败', searchFailed: '搜索账号失败', previous: '上一页', next: '下一页', already: '已在此单位', transfer: '需要转移教会', back: '返回', family: '家族', small_group: '小家', fellowship: '团契', member: '会员', responsibility: '负责人', name: '名称', parent: '上层单位', people: '负责人', status: '状态', active: '使用中', archived: '已封存', empty: '目前没有资料。', assign: '指派负责人', target: '组织单位', manage: '单位设置', save: '保存', archive: '封存', restore: '还原', delete: '永久删除', deleteHelp: '只有从未使用、没有历史关联的单位可以永久删除。', revoke: '撤销', cancel: '取消', actions: '操作', loadError: '无法加载组织单位。', retry: '重试' },
  en: { invalidEmail: 'Enter a valid Email address.', nameSaveFailed: 'Could not save the name. Current data has been reloaded.', responsibilitySaveFailed: 'Could not save responsible people. Confirmed data has been reloaded.', church: 'Church', scope: 'Managed units', type: 'Type', all: 'All', addMember: 'Member', addUnit: 'Unit', edit: 'Edit', searchAccount: 'Search HHC accounts', join: 'Add members', completed: 'Added', failed: 'Failed', searchFailed: 'Could not search accounts', previous: 'Previous', next: 'Next', already: 'Already in unit', transfer: 'Church transfer required', back: 'Back', family: 'Families', small_group: 'Small groups', fellowship: 'Fellowships', member: 'Members', responsibility: 'Responsible people', name: 'Name', parent: 'Parent', people: 'Responsible people', status: 'Status', active: 'Active', archived: 'Archived', empty: 'No items in this view.', assign: 'Assign responsible person', target: 'Organization unit', manage: 'Unit settings', save: 'Save', archive: 'Archive', restore: 'Restore', delete: 'Permanently delete', deleteHelp: 'Only a never-used unit with no historical dependencies can be permanently deleted.', revoke: 'Revoke', cancel: 'Cancel', actions: 'Actions', loadError: 'Unable to load organization unit.', retry: 'Retry' },
  ja: { invalidEmail: '有効な Email を入力してください。', nameSaveFailed: '名前を保存できませんでした。現在のデータを再読み込みしました。', responsibilitySaveFailed: '担当者を保存できませんでした。確認済みのデータを再読み込みしました。', church: '教会', scope: '管理範囲', type: '種類', all: 'すべて', addMember: '会員', addUnit: '組織', edit: '編集', searchAccount: 'HHC アカウントを検索', join: '会員を追加', completed: '追加済み', failed: '失敗', searchFailed: 'アカウントを検索できませんでした', previous: '前へ', next: '次へ', already: '所属済み', transfer: '教会の移籍が必要', back: '戻る', family: '家族', small_group: '小グループ', fellowship: '団契', member: '会員', responsibility: '担当者', name: '名前', parent: '上位組織', people: '担当者', status: '状態', active: '使用中', archived: 'アーカイブ済み', empty: 'データはありません。', assign: '担当者を割り当て', target: '組織単位', manage: '組織設定', save: '保存', archive: 'アーカイブ', restore: '復元', delete: '完全に削除', deleteHelp: '使用履歴や関連データがない組織だけ完全に削除できます。', revoke: '解除', cancel: '取消', actions: '操作', loadError: '組織単位を読み込めません。', retry: '再試行' },
  ko: { invalidEmail: '올바른 Email 주소를 입력하세요.', nameSaveFailed: '이름을 저장하지 못했습니다. 현재 데이터를 다시 불러왔습니다.', responsibilitySaveFailed: '담당자를 저장하지 못했습니다. 확인된 데이터를 다시 불러왔습니다.', church: '교회', scope: '관리 범위', type: '유형', all: '전체', addMember: '회원', addUnit: '조직', edit: '편집', searchAccount: 'HHC 계정 검색', join: '회원 추가', completed: '추가됨', failed: '실패', searchFailed: '계정을 검색하지 못했습니다', previous: '이전', next: '다음', already: '이미 소속됨', transfer: '교회 이전 필요', back: '뒤로', family: '가족', small_group: '소그룹', fellowship: '교제 모임', member: '회원', responsibility: '담당자', name: '이름', parent: '상위 조직', people: '담당자', status: '상태', active: '사용 중', archived: '보관됨', empty: '데이터가 없습니다.', assign: '담당자 지정', target: '조직 단위', manage: '조직 설정', save: '저장', archive: '보관', restore: '복원', delete: '영구 삭제', deleteHelp: '사용 기록이나 관련 데이터가 없는 조직만 영구 삭제할 수 있습니다.', revoke: '해제', cancel: '취소', actions: '작업', loadError: '조직 단위를 불러올 수 없습니다.', retry: '다시 시도' },
} as const

export function OrgUnitDetailPage() {
  const { orgUnitId = '' } = useParams()
  const { operationsAccess, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const tableLabels = tableCopy[locale]
  const roleNames = roleLabels[locale]
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [root, setRoot] = useState<ChurchUnit | null>(null)
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [members, setMembers] = useState<MemberView[]>([])
  const [roles, setRoles] = useState<OrgRoleAssignment[]>([])
  const [roleMemberNames, setRoleMemberNames] = useState<Map<string, string>>(new Map())
  const [page, setPage] = useState(1)
  const [nextPage, setNextPage] = useState(0)
  const loadSequence = useRef(0)
  const [editing, setEditing] = useState(false)
  const [joinOpen, setJoinOpen] = useState(false)
  const [joinQuery, setJoinQuery] = useState('')
  const [joinPage, setJoinPage] = useState(1)
  const [joinCandidates, setJoinCandidates] = useState<JoinCandidatePage | null>(null)
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([])
  const [joinResults, setJoinResults] = useState<string[]>([])
  const [joining, setJoining] = useState(false)
  const [candidateId, setCandidateId] = useState('')
  const [role, setRole] = useState<OrgRoleAssignmentInput['role']>('family_leader')
  const [candidates, setCandidates] = useState<MemberView[]>([])
  const [removedRoleIds, setRemovedRoleIds] = useState<string[]>([])
  const [dependencies, setDependencies] = useState<OrgUnitDependencies | null>(null)
  const [draftName, setDraftName] = useState('')
  const [draftEmail, setDraftEmail] = useState('')
  const [draftParentId, setDraftParentId] = useState('')
  const [error, setError] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [searchError, setSearchError] = useState('')
  const [loading, setLoading] = useState(true)
  const q = searchParams.get('q')?.trim() ?? ''
  const typeFilter = (searchParams.get('type') ?? 'all') as FolderType
  useEffect(() => { setPage(1); setSelectedAccounts([]); setJoinOpen(false); setEditing(false) }, [orgUnitId, q, typeFilter])
  useEffect(() => { setRoot(null); setMembers([]); setRoles([]) }, [orgUnitId])
  const globalManage = hasPermission(profile, 'memberships:manage')
  const administrator = hasPermission(profile, '*')
  const scopedOnly = !hasPermission(profile, 'memberships:read')
  const scopedAssignments = useMemo(() => operationsAccess.status === 'available' ? operationsAccess.snapshot.orgRoles.filter((item) => membershipScopedRoles.includes(item.role as (typeof membershipScopedRoles)[number])) : [], [operationsAccess])

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current
    setError(false); setLoading(true)
    try {
      const [nextRoot, allUnits] = await Promise.all([operationsApi.getChurchUnit(orgUnitId), operationsApi.listChurchUnits()])
      const nextUnits = uniqueBy([nextRoot, ...allUnits], (unit) => unit.id)
      let nextSearchError = ''
      const [memberPage, nextRoles, nextDependencies] = await Promise.all([
        Array.from(q).length === 1 || typeFilter === 'unit' ? Promise.resolve({ items: [] as MemberView[], nextPage: 0 }) : operationsApi.listCurrentUnitMembers(nextRoot.id, page, q || undefined).catch((error: unknown) => {
          if (error instanceof OperationsApiError && error.code === 'search_too_broad') { nextSearchError = tableLabels.searchBroad; return { items: [] as MemberView[], nextPage: 0 } }
          throw error
        }),
        operationsApi.listOrgRoleAssignments({ orgUnitId: nextRoot.id, limit: 100 }),
        canManageStructure(administrator, globalManage, scopedAssignments, nextRoot, nextUnits) ? operationsApi.getChurchUnitDependencies(nextRoot.id) : Promise.resolve(null),
      ])
      const visibleMembers = new Set(memberPage.items.map((item) => item.id))
      const extraRoleMembers = [...new Set(nextRoles.filter((item) => item.status === 'active' && rolesForUnit(nextRoot.kind).includes(item.role) && !visibleMembers.has(item.memberId)).map((item) => item.memberId))]
      const extraNames = await Promise.allSettled(extraRoleMembers.map((id) => operationsApi.getMember(id)))
      if (sequence !== loadSequence.current) return
      setRoleMemberNames(new Map(extraNames.flatMap((result, index) => result.status === 'fulfilled' ? [[extraRoleMembers[index], result.value.account?.displayName || result.value.account?.email || extraRoleMembers[index]] as const] : [])))
      setRoot(nextRoot); setUnits(nextUnits); setMembers(memberPage.items); setNextPage(memberPage.nextPage ?? 0); setRoles(nextRoles); setDraftName(nextRoot.name); setDraftEmail(nextRoot.email ?? ''); setDraftParentId(nextRoot.parentId ?? ''); setSearchError(nextSearchError); setDependencies(nextDependencies)
    } catch { if (sequence === loadSequence.current) setError(true) } finally { if (sequence === loadSequence.current) setLoading(false) }
  }, [administrator, globalManage, operationsApi, orgUnitId, page, q, scopedAssignments, tableLabels.searchBroad, typeFilter])
  useEffect(() => { void load() }, [load])

  const directUnits = root ? units.filter((unit) => unit.parentId === root.id) : []
  const responsibilityTargets = root && rolesForUnit(root.kind).some((value) => canAssignResponsibility(administrator, globalManage, scopedAssignments, root.id, value, units)) ? [root] : []
  const canLoadCandidates = responsibilityTargets.length > 0
  useEffect(() => {
    if (!canLoadCandidates || !editing) { setCandidates([]); return }
    operationsApi.listChurchUnitMemberCandidates(orgUnitId).then(setCandidates).catch(() => setCandidates([]))
  }, [canLoadCandidates, editing, operationsApi, orgUnitId])
  useEffect(() => {
    if (!joinOpen || joinQuery.trim().length < 2) { setJoinCandidates(null); return }
    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      operationsApi.listChurchUnitAccountCandidates(orgUnitId, joinQuery.trim(), joinPage, controller.signal).then(setJoinCandidates).catch(() => { if (!controller.signal.aborted) setJoinResults([labels.searchFailed]) })
    }, 250)
    return () => { window.clearTimeout(timeout); controller.abort() }
  }, [joinOpen, joinQuery, joinPage, labels.searchFailed, operationsApi, orgUnitId])

  const memberNames = useMemo(() => new Map([...roleMemberNames, ...members.map((member) => [member.id, member.account?.displayName || member.account?.email || member.id] as const)]), [members, roleMemberNames])
  const activeRoles = roles.filter((item) => item.status === 'active' && rolesForUnit(root?.kind).includes(item.role))
  const roleOptions = rolesForUnit(root?.kind).filter((value) => canAssignResponsibility(administrator, globalManage, scopedAssignments, orgUnitId, value, units))
  const unitRows = directUnits.filter((unit) => typeFilter !== 'member' && matches(unit.name, q, locale))
  const memberRows = members
  const canEdit = root ? canManageStructure(administrator, globalManage, scopedAssignments, root, units) : false
  const canAddMember = root?.status === 'active' && (globalManage || administrator || canManageRoster(scopedAssignments, root.id, units))
  const canAddUnit = root?.status === 'active' && (root.kind === 'church' || root.kind === 'family') && (administrator || globalManage || scopedAssignments.some((item) => item.role === 'church_membership_manager' && (item.orgUnit.id === root.id || isDescendant(root.id, item.orgUnit.id, units))))
  const churchId = root ? churchFor(root.id, units) : ''
  const parentOptions = root?.kind === 'small_group' ? units.filter((unit) => unit.id !== root.id && unit.status === 'active' && (unit.kind === 'church' || unit.kind === 'family') && churchFor(unit.id, units) === churchId) : []

  async function saveUnit() {
    if (!root || !draftName.trim()) return
    if (draftEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draftEmail.trim())) { setSaveError(labels.invalidEmail); return }
    setSaveError('')
    let stage: 'name' | 'responsibility' = 'name'
    try {
      if (draftName.trim() !== root.name || draftEmail.trim() !== (root.email ?? '') || draftParentId !== (root.parentId ?? '')) await operationsApi.updateChurchUnit(root.id, root.version, { kind: root.kind, name: draftName.trim(), ...(draftEmail.trim() ? { email: draftEmail.trim() } : {}), ...(root.description ? { description: root.description } : {}), ...(draftParentId ? { parentId: draftParentId } : {}) })
      stage = 'responsibility'
      for (const item of activeRoles.filter((item) => removedRoleIds.includes(item.id))) await operationsApi.revokeOrgRoleAssignment(item.id, item.version)
      if (candidateId && roleOptions.includes(role)) await operationsApi.createOrgRoleAssignment({ memberId: candidateId, orgUnitId: root.id, role }, crypto.randomUUID())
      await load(); setEditing(false); setRemovedRoleIds([]); setCandidateId('')
    } catch { setSaveError(stage === 'name' ? labels.nameSaveFailed : labels.responsibilitySaveFailed); await load() }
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
  async function joinMembers() {
    if (!selectedAccounts.length) return
    setJoining(true); setJoinResults([])
    try {
      const results = await operationsApi.admitChurchUnitMembers(orgUnitId, selectedAccounts, crypto.randomUUID())
      setJoinResults(results.map((result) => `${joinCandidates?.items.find((item) => item.account.accountUserId === selectedAccounts[result.index])?.account.displayName || selectedAccounts[result.index]}: ${result.status === 'completed' ? labels.completed : result.error || labels.failed}`))
      setSelectedAccounts(results.filter((item) => item.status !== 'completed').map((item) => selectedAccounts[item.index]))
      await load()
    } catch { setJoinResults([labels.failed]) } finally { setJoining(false) }
  }
  function selectType(value: FolderType) {
    const next = new URLSearchParams(searchParams)
    if (value === 'all') next.delete('type'); else next.set('type', value)
    setSearchParams(next, { replace: true })
  }

  const memberVisible = typeFilter === 'all' || typeFilter === 'member'
  const folderTypes: FolderType[] = ['all', 'unit', 'member']
  const breadcrumbs: { id: string; name: string }[] = [{ id: '', name: scopedOnly ? labels.scope : labels.church }]
  let ancestor = root
  const ancestors: ChurchUnit[] = []
  while (ancestor) { ancestors.unshift(ancestor); ancestor = units.find((unit) => unit.id === ancestor?.parentId) ?? null }
  const firstManaged = scopedOnly ? ancestors.findIndex((unit) => scopedAssignments.some((assignment) => assignment.orgUnit.id === unit.id)) : 0
  breadcrumbs.push(...ancestors.slice(firstManaged < 0 && scopedOnly ? -1 : firstManaged).map((unit) => ({ id: unit.id, name: unit.name })))
  const visibleBreadcrumbs = breadcrumbs.slice(-3)
  const memberReturnTo = `/memberships/organization-units/${orgUnitId}`
  const memberPageLabel = tableLabels.memberPage.replace('{page}', String(page))
  return <section className="page-stack cms-list-page organization-unit-detail-page">
    <header className="organization-folder-header">
      <div className="organization-folder-title"><nav aria-label={labels.parent} className="organization-breadcrumb">{visibleBreadcrumbs.map((crumb, index) => <span className={visibleBreadcrumbs.length === 3 && index === 0 ? 'breadcrumb-desktop-only' : undefined} key={crumb.id || 'root'}>{index ? <span aria-hidden="true" className="breadcrumb-separator">›</span> : null}{index === visibleBreadcrumbs.length - 1 ? <span aria-current="page">{crumb.name}</span> : <Link to={crumb.id ? `/memberships/organization-units/${crumb.id}` : '/memberships/organization-units'}>{crumb.name}</Link>}</span>)}</nav>{activeRoles.length ? <p className="organization-leaders">{labels.people}：{activeRoles.map((item) => memberNames.get(item.memberId) ?? item.memberId).join('、')}</p> : null}</div>
      <div className="organization-folder-actions">
        <Select hideLabel label={labels.type} items={folderTypes.map((value) => ({ id: value, label: value === 'unit' ? tableLabels.unit : labels[value] }))} selectedKey={folderTypes.includes(typeFilter) ? typeFilter : 'all'} onSelectionChange={(key) => selectType(String(key) as FolderType)} />
        {canEdit || responsibilityTargets.length ? <Button aria-label={labels.manage} size="sm" variant="outline" onPress={() => { setDraftName(root?.name ?? ''); setDraftEmail(root?.email ?? ''); setDraftParentId(root?.parentId ?? ''); setRole(roleOptions[0] ?? 'pastor'); setSaveError(''); setEditing(true) }}><Pencil size={16} aria-hidden="true" /></Button> : null}
        {canAddMember ? <Button onPress={() => { setJoinOpen((value) => !value); setJoinResults([]) }}><Plus size={16} aria-hidden="true" />{labels.addMember}</Button> : null}
        {canAddUnit ? <Link className="hhc-button hhc-button--primary hhc-button--md" to={`/memberships/organization-units/new?parentId=${root?.id}`}><Plus size={16} aria-hidden="true" />{labels.addUnit}</Link> : null}
      </div>
    </header>
    {error ? <div className="error-notice" role="alert"><span>{labels.loadError}</span><Button size="sm" variant="outline" onPress={() => void load()}>{labels.retry}</Button></div> : null}
    {searchError ? <p className="error-notice" role="alert">{searchError}</p> : null}
    {q && Array.from(q).length === 1 && memberVisible ? <p className="notice" role="status">{tableLabels.searchHint}</p> : null}
    {joinOpen ? <section className="operations-editor-card organization-join-card"><h2>{labels.join}</h2><label className="operations-field"><span>{labels.searchAccount}</span><input type="search" value={joinQuery} onChange={(event) => { setJoinQuery(event.currentTarget.value); setJoinPage(1); setJoinCandidates(null); setJoinResults([]) }} /></label>{joinCandidates ? <><div className="organization-candidates">{joinCandidates.items.map((item) => <label key={item.account.accountUserId}><input type="checkbox" disabled={item.state !== 'available'} checked={selectedAccounts.includes(item.account.accountUserId)} onChange={() => setSelectedAccounts((current) => current.includes(item.account.accountUserId) ? current.filter((id) => id !== item.account.accountUserId) : [...current, item.account.accountUserId])} /><span>{item.account.displayName}<small>{item.account.email}</small></span>{item.state === 'already_joined' ? labels.already : item.state === 'transfer_required' ? labels.transfer : null}</label>)}</div><div className="organization-folder-actions"><Button isDisabled={joinPage === 1} size="sm" variant="outline" onPress={() => setJoinPage((value) => value - 1)}>{labels.previous}</Button><Button isDisabled={!joinCandidates.nextPage} size="sm" variant="outline" onPress={() => setJoinPage(joinCandidates.nextPage ?? joinPage)}>{labels.next}</Button><Button isDisabled={!selectedAccounts.length || joining} onPress={() => void joinMembers()}>{labels.join} ({selectedAccounts.length})</Button></div></> : null}{joinResults.length ? <ul role="status">{joinResults.map((result) => <li key={result}>{result}</li>)}</ul> : null}</section> : null}
    <DataTableFrame className="cms-list-frame" footer={memberVisible ? <PaginationBar countLabel={memberPageLabel} page={page} totalPages={page + Number(Boolean(nextPage))} onPageChange={setPage} labels={{ previous: labels.previous, next: labels.next }} /> : <div className="table-static-footer">{unitRows.length} {tableLabels.unit}</div>}><table className="data-table organization-units-table" aria-busy={loading}><thead><tr><th data-column-kind="primary">{labels.name}</th><th>{tableLabels.email}</th><th>{labels.type}</th><th>{tableLabels.kind}</th><th className="data-table-actions"><span className="sr-only">{labels.actions}</span></th></tr></thead><tbody>
      {unitRows.map((unit) => <tr key={unit.id}><td data-column-kind="primary"><Link to={`/memberships/organization-units/${unit.id}`}><strong>{unit.name}</strong></Link></td><td>{unit.email ?? ''}</td><td>{tableLabels.unit}</td><td>{labels[unit.kind]}</td><td className="data-table-actions"><Link aria-label={`${labels.edit} ${unit.name}`} className="table-icon-action" to={`/memberships/organization-units/${unit.id}`}><Pencil size={16} aria-hidden="true" /></Link></td></tr>)}
      {memberVisible ? memberRows.map((member) => <tr key={member.id}><td data-column-kind="primary"><strong>{member.account?.displayName || member.account?.email || member.id}</strong></td><td>{member.account?.email ?? ''}</td><td>{labels.member}</td><td></td><td className="data-table-actions"><Link aria-label={`${labels.edit} ${member.account?.displayName || member.account?.email || member.id}`} className="table-icon-action" to={`/memberships/${member.id}?returnTo=${encodeURIComponent(memberReturnTo)}`}><Pencil size={16} aria-hidden="true" /></Link></td></tr>) : null}
      {!loading && !unitRows.length && (!memberVisible || !memberRows.length) ? <tr><td className="empty-table-cell" colSpan={5}>{labels.empty}</td></tr> : null}
    </tbody></table></DataTableFrame>
    <Dialog isOpen={editing} onOpenChange={setEditing} title={labels.manage} closeLabel={labels.cancel}><div className="organization-settings-dialog">
      {canEdit ? <><Field isRequired label={labels.name} value={draftName} onChange={setDraftName} /><Field label={tableLabels.email} type="email" value={draftEmail} onChange={setDraftEmail} />{root?.kind === 'small_group' ? <Select label={labels.parent} items={parentOptions.map((unit) => ({ id: unit.id, label: unit.name }))} selectedKey={draftParentId} onSelectionChange={(key) => setDraftParentId(String(key))} /> : null}</> : null}
      {responsibilityTargets.length ? <div className="organization-responsibility-editor"><Select isDisabled={!candidates.length} label={labels.member} items={candidates.map((member) => ({ id: member.id, label: member.account?.displayName || member.account?.email || member.id }))} selectedKey={candidateId} onSelectionChange={(key) => setCandidateId(String(key))} /><Select label={labels.responsibility} items={roleOptions.map((value) => ({ id: value, label: roleNames[value] }))} selectedKey={role} onSelectionChange={(key) => setRole(key as OrgRoleAssignmentInput['role'])} /></div> : null}
      <div className="responsibility-chips">{activeRoles.map((item) => <label key={item.id}><input type="checkbox" checked={!removedRoleIds.includes(item.id)} onChange={() => setRemovedRoleIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])} />{roleNames[item.role]} {memberNames.get(item.memberId) ?? item.memberId}</label>)}</div>
      {saveError ? <p className="error-notice" role="alert">{saveError}</p> : null}
      <div className="modal-actions"><Button variant="outline" onPress={() => setEditing(false)}>{labels.cancel}</Button><Button isDisabled={!draftName.trim()} onPress={() => void saveUnit()}>{labels.save}</Button></div>
      {canEdit && root ? <div className="organization-dialog-danger">{dependencies?.canArchive ? <AlertDialog trigger={<Button variant="secondary"><Archive size={16} aria-hidden="true" />{labels.archive}</Button>} title={labels.archive} description={root.name} confirmLabel={labels.archive} cancelLabel={labels.cancel} onConfirm={() => changeStatus('archive')} /> : null}{root.status === 'archived' ? <Button variant="secondary" onPress={() => void changeStatus('restore')}><ArchiveRestore size={16} aria-hidden="true" />{labels.restore}</Button> : null}{dependencies?.canDelete ? <><p>{labels.deleteHelp}</p><AlertDialog trigger={<Button variant="danger"><Trash2 size={16} aria-hidden="true" />{labels.delete}</Button>} title={labels.delete} description={root.name} confirmLabel={labels.delete} cancelLabel={labels.cancel} confirmVariant="danger" onConfirm={deleteUnit} /></> : null}</div> : null}
    </div></Dialog>
  </section>
}

function rolesForUnit(kind?: ChurchUnit['kind']): OrgRoleAssignmentInput['role'][] {
  if (kind === 'family') return ['family_leader']
  if (kind === 'small_group') return ['small_group_leader']
  if (kind === 'fellowship') return ['fellowship_leader']
  return kind === 'church' ? ['pastor'] : []
}
function matches(value: string, query: string, locale: string) { return !query || value.toLocaleLowerCase(locale).includes(query) }
function uniqueBy<T>(items: T[], key: (item: T) => string) { return [...new Map(items.map((item) => [key(item), item])).values()] }
function churchFor(unitId: string, units: ChurchUnit[]) { const byId = new Map(units.map((unit) => [unit.id, unit])); let current = byId.get(unitId); while (current?.parentId) current = byId.get(current.parentId); return current?.kind === 'church' ? current.id : '' }
