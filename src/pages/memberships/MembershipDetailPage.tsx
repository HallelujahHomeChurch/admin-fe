import { DecisionButtons, DecisionNotice } from './MembershipDecision'
import { useMembershipReview } from './use-membership-review'
import { useMembershipPage } from './use-membership-page'
import { reviewLabels } from './membership-copy'
import { AlertDialog, Button, DataTableFrame, Dialog, SearchableSelect, Select, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { ArrowLeft, ArrowRightLeft, Check, Pencil, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { listCopy } from '../../components/patterns/list-copy'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import { adminReturnPath } from '../../lib/admin-return-path'
import { canManageRoster, isDescendant } from '../../lib/membership-access'
import type { ChurchMembership, ChurchUnit, EntitlementAssignment, MemberView, MembershipTransfer, OrgMembership, OrgMembershipInput, OrgRoleAssignment, OrgRoleAssignmentInput } from '../../lib/operations-api'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { useUnsavedChanges } from '../../lib/use-unsaved-changes'
import { useLocale } from '../../preferences/locale-context'
import { visibleAffiliations } from './visible-affiliations'

const entitlementCodes = ['bulletin.general.zh-Hant.access', 'bulletin.general.zh-Hans.access', 'bulletin.general.en.access', 'video.meeting-recordings.access'] as const
const extraRoleLabels = { 'zh-Hant': '額外權限', 'zh-Hans': '额外权限', en: 'Extra permissions', ja: '追加権限', ko: '추가 권한' } as const
const extraRoles: OrgRoleAssignmentInput['role'][] = ['church_membership_manager', 'meeting_manager', 'resource_manager', 'reservation_approver']
const roleLabels = {
  'zh-Hant': { church_membership_manager: '教會會員管理者', meeting_manager: '聚會管理者', resource_manager: '場地與車輛管理者', reservation_approver: '預約審核者' },
  'zh-Hans': { church_membership_manager: '教会会员管理者', meeting_manager: '聚会管理者', resource_manager: '场地与车辆管理者', reservation_approver: '预约审核者' },
  en: { church_membership_manager: 'Church membership manager', meeting_manager: 'Meeting manager', resource_manager: 'Venue and vehicle manager', reservation_approver: 'Reservation approver' },
  ja: { church_membership_manager: '教会会員管理者', meeting_manager: '集会管理者', resource_manager: '会場・車両管理者', reservation_approver: '予約承認者' },
  ko: { church_membership_manager: '교회 회원 관리자', meeting_manager: '모임 관리자', resource_manager: '장소 및 차량 관리자', reservation_approver: '예약 승인자' },
} satisfies Record<string, Record<OrgRoleAssignmentInput['role'], string>>
const entitlementLabels = {
  'zh-Hant': { 'bulletin.general.zh-Hant.access': '繁體週報下載', 'bulletin.general.zh-Hans.access': '簡體週報下載', 'bulletin.general.en.access': '英文週報下載', 'video.meeting-recordings.access': '影音專區觀看' },
  'zh-Hans': { 'bulletin.general.zh-Hant.access': '繁体周报下载', 'bulletin.general.zh-Hans.access': '简体周报下载', 'bulletin.general.en.access': '英文周报下载', 'video.meeting-recordings.access': '影音专区观看' },
  en: { 'bulletin.general.zh-Hant.access': 'Traditional Chinese bulletin', 'bulletin.general.zh-Hans.access': 'Simplified Chinese bulletin', 'bulletin.general.en.access': 'English bulletin', 'video.meeting-recordings.access': 'Member videos' },
  ja: { 'bulletin.general.zh-Hant.access': '繁体字週報', 'bulletin.general.zh-Hans.access': '簡体字週報', 'bulletin.general.en.access': '英語週報', 'video.meeting-recordings.access': '会員向け動画' },
  ko: { 'bulletin.general.zh-Hant.access': '번체 중국어 주보', 'bulletin.general.zh-Hans.access': '간체 중국어 주보', 'bulletin.general.en.access': '영어 주보', 'video.meeting-recordings.access': '회원 영상' },
} satisfies Record<string, Record<(typeof entitlementCodes)[number], string>>
const copy = {
  'zh-Hant': { removeError: '無法取消此人的組織歸屬，請重新載入確認。', endMembership: '確定結束此人的 {church} 會員資格', back: '返回', affiliations: '組織單位', addAffiliation: '加入', unit: '組織單位', noAffiliations: '尚未加入家族、小家或團契。', entitlements: '會員權益', granted: '已授予', grant: '授予', revoke: '撤銷', responsibilities: '組織責任', assign: '指派責任', responsibility: '責任', noResponsibilities: '尚未指派責任。', church: '所屬教會', transfer: '轉移教會', targetChurch: '目標教會', reason: '原因', startTransfer: '建立轉移', pending_source_approval: '待原教會核准', pending_target_approval: '待新教會核准', completed: '已完成', cancelled: '已取消', pending: '待確認', active: '正式會員', ended: '已結束', rejected: '已拒絕', approve: '核准', end: '取消教會歸屬', remove: '取消歸屬', cancel: '取消', loadError: '無法載入會員資料。', retry: '重試', recorded: '已儲存。', status: '狀態', actions: '操作' },
  'zh-Hans': { removeError: '无法取消此人的组织归属，请重新加载确认。', endMembership: '确定结束此人的 {church} 会员资格', back: '返回', affiliations: '组织单位', addAffiliation: '加入', unit: '组织单位', noAffiliations: '尚未加入家族、小家或团契。', entitlements: '会员权益', granted: '已授予', grant: '授予', revoke: '撤销', responsibilities: '组织责任', assign: '指派责任', responsibility: '责任', noResponsibilities: '尚未指派责任。', church: '所属教会', transfer: '转移教会', targetChurch: '目标教会', reason: '原因', startTransfer: '建立转移', pending_source_approval: '待原教会核准', pending_target_approval: '待新教会核准', completed: '已完成', cancelled: '已取消', pending: '待确认', active: '正式会员', ended: '已结束', rejected: '已拒绝', approve: '核准', end: '取消教会归属', remove: '取消归属', cancel: '取消', loadError: '无法加载会员资料。', retry: '重试', recorded: '已保存。', status: '状态', actions: '操作' },
  en: { removeError: 'Could not remove this affiliation. Reload to check.', endMembership: 'End this person’s {church} membership?', back: 'Back', affiliations: 'Organization units', addAffiliation: 'Add', unit: 'Organization unit', noAffiliations: 'No family, small-group, or fellowship affiliations.', entitlements: 'Member access', granted: 'Granted', grant: 'Grant', revoke: 'Revoke', responsibilities: 'Organization responsibilities', assign: 'Assign responsibility', responsibility: 'Responsibility', noResponsibilities: 'No responsibilities assigned.', church: 'Church', transfer: 'Church transfer', targetChurch: 'Target church', reason: 'Reason', startTransfer: 'Start transfer', pending_source_approval: 'Awaiting source approval', pending_target_approval: 'Awaiting target approval', completed: 'Completed', cancelled: 'Cancelled', pending: 'Pending', active: 'Member', ended: 'Ended', rejected: 'Rejected', approve: 'Approve', end: 'End church membership', remove: 'Remove affiliation', cancel: 'Cancel', loadError: 'Unable to load member.', retry: 'Retry', recorded: 'Saved.', status: 'Status', actions: 'Actions' },
  ja: { removeError: 'この所属を解除できませんでした。もう一度お試しください。', endMembership: 'この人の {church} 会員資格を終了しますか？', back: '戻る', affiliations: '組織単位', addAffiliation: '追加', unit: '組織単位', noAffiliations: '家族、小グループ、団契への所属はありません。', entitlements: '会員権限', granted: '付与済み', grant: '付与', revoke: '取消', responsibilities: '組織責任', assign: '責任を割り当て', responsibility: '責任', noResponsibilities: '責任はありません。', church: '所属教会', transfer: '教会を移籍', targetChurch: '移籍先教会', reason: '理由', startTransfer: '移籍を開始', pending_source_approval: '元教会の承認待ち', pending_target_approval: '移籍先の承認待ち', completed: '完了', cancelled: '取消済み', pending: '確認待ち', active: '正式会員', ended: '終了', rejected: '却下', approve: '承認', end: '教会所属を終了', remove: '所属を解除', cancel: 'キャンセル', loadError: '会員情報を読み込めません。', retry: '再試行', recorded: '保存しました。', status: '状態', actions: '操作' },
  ko: { removeError: '이 소속을 해제하지 못했습니다. 다시 시도하세요.', endMembership: '이 사람의 {church} 회원 자격을 종료할까요?', back: '뒤로', affiliations: '조직 단위', addAffiliation: '추가', unit: '조직 단위', noAffiliations: '가족, 소그룹 또는 교제 모임 소속이 없습니다.', entitlements: '회원 권한', granted: '부여됨', grant: '부여', revoke: '회수', responsibilities: '조직 책임', assign: '책임 지정', responsibility: '책임', noResponsibilities: '지정된 책임이 없습니다.', church: '소속 교회', transfer: '교회 이동', targetChurch: '대상 교회', reason: '사유', startTransfer: '이동 시작', pending_source_approval: '기존 교회 승인 대기', pending_target_approval: '새 교회 승인 대기', completed: '완료', cancelled: '취소됨', pending: '확인 대기', active: '정회원', ended: '종료', rejected: '거절', approve: '승인', end: '교회 소속 종료', remove: '소속 해제', cancel: '취소', loadError: '회원 정보를 불러올 수 없습니다.', retry: '다시 시도', recorded: '저장했습니다.', status: '상태', actions: '작업' },
} as const

const mutationCopy = {
  'zh-Hant': { moveTitle: '移至上層單位', move: '移動', moveDescription: '移至「{unit}」，並移除以下下層歸屬。教會會員資格與其他分支歸屬會保留。', changed: '歸屬資料已變更，請重新載入後再操作。', conflict: '無法變更歸屬。請確認目前歸屬及負責人資格，必要時先調整負責人。', failed: '操作失敗，請重試。' },
  'zh-Hans': { moveTitle: '移至上层单位', move: '移动', moveDescription: '移至「{unit}」，并移除以下下层归属。教会会员资格与其他分支归属会保留。', changed: '归属资料已变更，请重新加载后再操作。', conflict: '无法变更归属。请确认当前归属及负责人资格，必要时先调整负责人。', failed: '操作失败，请重试。' },
  en: { moveTitle: 'Move to parent unit', move: 'Move', moveDescription: 'Move to {unit} and remove the following descendant affiliations. Church membership and affiliations in other branches are preserved.', changed: 'Affiliations changed. Reload before trying again.', conflict: 'Could not change affiliations. Check current affiliations and responsible-person eligibility; reassign responsibilities if needed.', failed: 'The operation failed. Try again.' },
  ja: { moveTitle: '上位組織へ移動', move: '移動', moveDescription: '{unit}へ移動し、以下の下位組織の所属を解除します。教会の会員資格と他の分岐の所属は保持されます。', changed: '所属情報が変更されました。再読み込みしてください。', conflict: '所属を変更できません。現在の所属と担当者の資格を確認し、必要に応じて担当者を変更してください。', failed: '操作に失敗しました。もう一度お試しください。' },
  ko: { moveTitle: '상위 조직으로 이동', move: '이동', moveDescription: '{unit}으로 이동하고 다음 하위 조직 소속을 해제합니다. 교회 회원 자격과 다른 분기의 소속은 유지됩니다.', changed: '소속 정보가 변경되었습니다. 다시 불러온 후 시도하세요.', conflict: '소속을 변경할 수 없습니다. 현재 소속과 담당자 자격을 확인하고 필요한 경우 담당자를 변경하세요.', failed: '작업에 실패했습니다. 다시 시도하세요.' },
} as const

export function MembershipDetailPage() {
  const { memberId = '' } = useParams()
  return <MembershipDetail key={memberId} memberId={memberId} />
}

function MembershipDetail({ memberId }: { memberId: string }) {
  const [searchParams] = useSearchParams()
  const { origin, revision, outcome, reviewed } = useMembershipReview()
  const navigate = useNavigate()
  const backTo = adminReturnPath(searchParams.get('returnTo'), origin?.id === memberId ? origin.path : '/memberships')
  const { operationsAccess, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const mutationLabels = mutationCopy[locale]
  const roleNames = roleLabels[locale]
  const entitlementNames = entitlementLabels[locale]
  const [member, setMember] = useState<MemberView | null>(null)
  const [churchMemberships, setChurchMemberships] = useState<ChurchMembership[]>([])
  const [affiliations, setAffiliations] = useState<OrgMembership[]>([])
  const [entitlements, setEntitlements] = useState<EntitlementAssignment[]>([])
  const [roles, setRoles] = useState<OrgRoleAssignment[]>([])
  const [transfers, setTransfers] = useState<MembershipTransfer[]>([])
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [affiliationUnitId, setAffiliationUnitId] = useState('')
  const [affiliationQuery, setAffiliationQuery] = useState('')
  const [roleUnitId, setRoleUnitId] = useState('')
  const [role, setRole] = useState<OrgRoleAssignmentInput['role']>('meeting_manager')
  const [targetChurchId, setTargetChurchId] = useState('')
  const [churchDialogOpen, setChurchDialogOpen] = useState(false)
  const [transferSubmitting, setTransferSubmitting] = useState(false)
  const unsaved = useUnsavedChanges(Boolean(affiliationUnitId || roleUnitId || role !== 'meeting_manager' || churchDialogOpen && targetChurchId))
  function closeChurchDialog() { unsaved.confirmDiscard(() => { setChurchDialogOpen(false); setTargetChurchId('') }, Boolean(targetChurchId)) }
  const [finalBinding, setFinalBinding] = useState<OrgMembership | null>(null)
  const [removing, setRemoving] = useState(false)
  const [finalBindingError, setFinalBindingError] = useState(false)
  const [error, setError] = useState(false)
  const [mutationError, setMutationError] = useState('')
  const [affiliationSubmitting, setAffiliationSubmitting] = useState(false)
  const [moveConfirmation, setMoveConfirmation] = useState<{ unitId: string; sources: OrgMembership[]; key: string } | null>(null)
  const [moveError, setMoveError] = useState<'changed' | 'conflict' | 'failed' | null>(null)
  const [result, setResult] = useState('')
  const [loading, setLoading] = useState(true)
  const [affiliationSort, setAffiliationSort] = useState<{ key: 'unit'; direction: SortDirection } | null>(null)
  const [roleSort, setRoleSort] = useState<{ key: 'responsibility' | 'unit' | 'status'; direction: SortDirection } | null>(null)
  const globalRead = hasPermission(profile, 'memberships:read')
  const globalManage = hasPermission(profile, 'memberships:manage')
  const administrator = hasPermission(profile, '*')
  const scoped = useMemo(() => operationsAccess.status === 'available' ? { responsibilities: operationsAccess.snapshot.responsibilities, grants: operationsAccess.snapshot.orgRoles } : { responsibilities: [], grants: [] }, [operationsAccess])

  const readPending = useCallback((page: number, signal: AbortSignal) =>
    operationsApi.listMembershipRequestQueue({memberId, page, limit: 1}, signal), [operationsApi, memberId])
  const pending = useMembershipPage(readPending, 1, undefined, reviewed)
  const readSequence = useRef(0)
  const load = useCallback(async () => {
    const sequence = ++readSequence.current
    setError(false)
    setResult('')
    try {
      const [nextMember, nextUnits] = await Promise.all([operationsApi.getMember(memberId), operationsApi.listChurchUnits()])
      const visibleUnitIds = nextUnits.map((unit) => unit.id)
      const managedChurchIds = scoped.grants.filter((item) => item.role === 'church_membership_manager').map((item) => item.orgUnit.id)
      const [nextChurches, nextAffiliations, nextEntitlements, nextRoles, nextTransfers] = await Promise.all([
        globalRead ? operationsApi.listChurchMemberships({ memberId }) : Promise.all(managedChurchIds.map((churchId) => operationsApi.listChurchMemberships({ memberId, churchId }))).then((items) => items.flat()),
        globalRead ? operationsApi.listOrgMemberships({ memberId, limit: 200 }) : Promise.all(visibleUnitIds.map((orgUnitId) => operationsApi.listOrgMemberships({ memberId, orgUnitId, limit: 200 }))).then((items) => items.flat()),
        globalRead ? operationsApi.listEntitlementAssignments({ memberId }) : Promise.resolve([]),
        globalRead ? operationsApi.listOrgRoleAssignments({ memberId }) : Promise.all(visibleUnitIds.map((orgUnitId) => operationsApi.listOrgRoleAssignments({ memberId, orgUnitId }))).then((items) => items.flat()),
        globalRead ? operationsApi.listMembershipTransfers({ memberId }) : Promise.all(managedChurchIds.map((churchId) => operationsApi.listMembershipTransfers({ memberId, churchId }))).then((items) => items.flat()),
      ])
      if (sequence !== readSequence.current) return false
      setMember(nextMember); setChurchMemberships(nextChurches); setAffiliations(nextAffiliations); setEntitlements(nextEntitlements); setRoles(nextRoles); setTransfers(uniqueBy(nextTransfers, (item) => item.id)); setUnits(nextUnits)
      return true
    } catch {
      if (sequence !== readSequence.current) return false
      // A successful write may have invalidated the visible rows. Keep only
      // the read retry available until we have a new member snapshot.
      setMember(null)
      setChurchDialogOpen(false)
      setFinalBinding(null)
      setMoveConfirmation(null)
      setError(true)
      return false
    } finally {
      if (sequence === readSequence.current) setLoading(false)
    }
  }, [globalRead, memberId, operationsApi, scoped])

  useEffect(() => {
    const reads = readSequence
    void load()
    return () => { ++reads.current }
  }, [load, revision])
  const unitNames = useMemo(() => new Map(units.map((unit) => [unit.id, unit.name])), [units])
  const activeChurch = churchMemberships.find((item) => item.status === 'active' || item.status === 'pending')
  const request = pending.items[0]
  const matchedRequest = request && request.memberId === memberId && member?.id === memberId &&
    (!activeChurch || (activeChurch.status === 'pending' && activeChurch.id === request.id &&
      activeChurch.churchOrgUnitId === request.churchOrgUnitId && activeChurch.version === request.version))
  const pendingFailure = pending.error || (request && !matchedRequest) || (activeChurch?.status === 'pending' && !request && !pending.loading)
  const pendingNotice = pendingFailure && member && <div className="error-notice" role="alert">{reviewLabels[locale].queueError}
    <Button size="sm" variant="outline" onPress={() => { pending.retry(); void load() }}>{labels.retry}</Button>
  </div>
  const pendingTransfer = transfers.find((item) => item.status === 'pending_source_approval' || item.status === 'pending_target_approval')
  const shownAffiliations = visibleAffiliations(affiliations, units)
  const canManageUnit = (unitId: string) => globalManage || canManageRoster(scoped, unitId, units)
  const canManageChurch = (churchId: string) => globalManage || scoped.grants.some((assignment) => assignment.role === 'church_membership_manager' && assignment.orgUnit.id === churchId)
  const canAssignRole = (_unitId: string, _value: OrgRoleAssignmentInput['role']) => administrator || globalManage
  const availableUnits = units.filter((unit) => unit.kind !== 'church' && unit.status === 'active' && canManageUnit(unit.id) && !affiliations.some((item) => item.orgUnitId === unit.id && !item.removedAt))
  const responsibilityUnits = units.filter((unit) => unit.status === 'active' && rolesForUnit(unit.kind).some((value) => canAssignRole(unit.id, value)))
  const roleOptions = rolesForUnit(units.find((unit) => unit.id === roleUnitId)?.kind).filter((value) => canAssignRole(roleUnitId, value))
  const targetChurches = units.filter((unit) => unit.kind === 'church' && unit.status === 'active' && unit.id !== activeChurch?.churchOrgUnitId)
  const extraAssignments = roles.filter((item) => extraRoles.includes(item.role))
  const sortedAffiliations = affiliationSort ? sortTableRows(shownAffiliations, (item) => unitNames.get(item.orgUnitId) ?? item.orgUnitId, affiliationSort.direction, locale) : shownAffiliations
  const sortedAssignments = roleSort ? sortTableRows(extraAssignments, (item) => ({ responsibility: roleNames[item.role], unit: unitNames.get(item.orgUnitId) ?? item.orgUnitId, status: item.status })[roleSort.key], roleSort.direction, locale) : extraAssignments

  async function mutate(action: () => Promise<unknown>, onSuccess?: () => void) {
    setMutationError('')
    setResult('')
    try { await action(); if (await load()) setResult(labels.recorded); onSuccess?.() }
    catch { setMutationError(mutationLabels.failed) }
  }
  async function createTransfer(event: React.FormEvent) {
    event.preventDefault()
    if (!targetChurchId || pendingTransfer || transferSubmitting) return
    setTransferSubmitting(true)
    setMutationError('')
    setResult('')
    try {
      await operationsApi.createMembershipTransfer({ memberId, targetChurchOrgUnitId: targetChurchId }, crypto.randomUUID())
      setTargetChurchId('')
      if (await load()) setResult(labels.recorded)
    } catch { setMutationError(mutationLabels.failed) }
    setTransferSubmitting(false)
  }
  async function removeAffiliation(item: OrgMembership, endChurchMembership = false) {
    if (!member || removing || (endChurchMembership && finalBindingError)) return
    setMutationError('')
    setResult('')
    setRemoving(true)
    setFinalBindingError(false)
    try {
      await operationsApi.removeOrgMembership(item.id, item.version, endChurchMembership)
      setFinalBinding(null)
      if (await load()) setResult(labels.recorded)
    } catch (error) {
      if (!endChurchMembership && error instanceof OperationsApiError && error.status === 409 && error.code === 'last_binding_requires_membership_end') { setFinalBinding(item); return }
      if (endChurchMembership) setFinalBindingError(true); else setMutationError(labels.removeError)
    } finally { setRemoving(false) }
  }
  function submitAffiliation(event: React.FormEvent) {
    event.preventDefault()
    if (!affiliationUnitId || affiliationSubmitting) return
    const sources = affiliations.filter(item => !item.removedAt && isDescendant(item.orgUnitId, affiliationUnitId, units))
    setMutationError(''); setMoveError(null)
    if (sources.length) setMoveConfirmation({ unitId: affiliationUnitId, sources, key: crypto.randomUUID() })
    else void addAffiliation({ memberId, orgUnitId: affiliationUnitId }, crypto.randomUUID())
  }
  async function addAffiliation(input: OrgMembershipInput, key: string) {
    if (affiliationSubmitting) return
    setAffiliationSubmitting(true); setMutationError(''); setMoveError(null); setResult('')
    try {
      await operationsApi.createOrgMembership(input, key)
      setMoveConfirmation(null); setAffiliationUnitId(''); setAffiliationQuery('')
      if (await load()) setResult(labels.recorded)
    } catch (reason) {
      const kind = reason instanceof OperationsApiError && reason.status === 412 ? 'changed' : reason instanceof OperationsApiError && reason.status === 409 ? 'conflict' : 'failed'
      if (moveConfirmation) setMoveError(kind)
      else setMutationError(mutationLabels[kind])
    } finally { setAffiliationSubmitting(false) }
  }
  function transferAction(item: MembershipTransfer) {
    if (item.status === 'pending_source_approval' && canManageChurch(item.sourceChurchOrgUnitId)) return 'approve-source' as const
    if (item.status === 'pending_target_approval' && canManageChurch(item.targetChurchOrgUnitId)) return 'approve-target' as const
    return null
  }

  const displayName = member?.account?.displayName || member?.account?.email || '…'
  const email = member?.account?.displayName ? member.account.email : undefined
  return <section className="page-stack user-settings-page member-detail-page">
    <header className="editor-page-header user-settings-header"><Link aria-label={labels.back} className="hhc-button hhc-button--ghost hhc-button--md mobile-icon-action" to={backTo}
      onClick={event => {
        if (origin?.id === memberId && backTo === origin.path && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
          event.preventDefault()
          void navigate(-1)
        }
      }}><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{labels.back}</span></Link><div className="editor-title-group"><h1>{displayName}{email ? <span className="member-title-email"> ({email})</span> : null}</h1></div>{member && (globalRead || activeChurch || matchedRequest || transfers.length) ? <Button aria-label={labels.church} className="member-church-edit" size="sm" variant="outline" onPress={() => setChurchDialogOpen(true)}><Pencil size={16} aria-hidden="true" /></Button> : null}</header>
    {!churchDialogOpen && <><DecisionNotice memberId={memberId} />{pendingNotice}</>}
    {result ? <p className="notice" role="status">{result}</p> : null}
    {error ? <div className="error-notice" role="alert"><span>{labels.loadError}</span><Button size="sm" variant="outline" onPress={() => { setLoading(true); void load() }}>{labels.retry}</Button></div> : null}
    {mutationError ? <p className="error-notice" role="alert">{mutationError}</p> : null}
    {loading ? <p className="muted-copy">…</p> : null}
    {!loading && member ? <div className="user-settings member-settings">
      {globalRead ? <section className="user-settings-section"><header><div><h2>{labels.entitlements}</h2></div></header><div className="member-benefit-list">{entitlementCodes.filter((code) => code !== 'video.meeting-recordings.access' || activeChurch?.status === 'active').map((code) => { const active = entitlements.find((item) => item.entitlementCode === code && item.status === 'active'); return <div key={code}><span><strong>{entitlementNames[code]}</strong><StatusBadge tone={active ? 'success' : 'neutral'}>{active ? labels.granted : '—'}</StatusBadge></span>{globalManage ? active ? <AlertDialog trigger={<Button size="sm" variant="danger"><Trash2 size={15} aria-hidden="true" />{labels.revoke}</Button>} title={labels.revoke} description={entitlementNames[code]} confirmLabel={labels.revoke} cancelLabel={labels.cancel} confirmVariant="danger" onConfirm={() => mutate(() => operationsApi.revokeEntitlementAssignment(active.id, active.version))} /> : <Button aria-label={`${labels.grant} ${entitlementNames[code]}`} size="sm" onPress={() => void mutate(() => operationsApi.createEntitlementAssignment({ memberId, entitlementCode: code, source: 'manual_assignment' }, crypto.randomUUID()))}>{labels.grant}</Button> : null}</div> })}</div></section> : null}
      <section className="user-settings-section"><header><div><h2>{labels.affiliations}</h2></div></header>{availableUnits.length ? <form className="member-inline-form member-inline-form--affiliation" onSubmit={submitAffiliation}><SearchableSelect label={labels.unit} placeholder={labels.unit} selectedKey={affiliationUnitId || null} selectedLabel={unitNames.get(affiliationUnitId)} inputValue={affiliationQuery} onInputChange={setAffiliationQuery} emptyText="—" loadingText="…" items={availableUnits.filter((unit) => unit.name.toLocaleLowerCase(locale).includes(affiliationQuery.toLocaleLowerCase(locale))).map((unit) => ({ id: unit.id, label: unit.name }))} onSelectionChange={setAffiliationUnitId} /><Button isDisabled={!affiliationUnitId || affiliationSubmitting} isPending={affiliationSubmitting} type="submit">{labels.addAffiliation}</Button></form> : null}<DataTableFrame><table className="data-table"><thead><tr><SortableColumnHeader direction={affiliationSort?.direction} onSort={() => setAffiliationSort((current) => nextSort(current, 'unit'))}>{labels.unit}</SortableColumnHeader><th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{labels.actions}</span></th></tr></thead><tbody>{sortedAffiliations.map((item) => <tr key={item.id}><td><strong>{unitNames.get(item.orgUnitId) ?? item.orgUnitId}</strong></td><td className="data-table-actions">{canManageUnit(item.orgUnitId) ? <Button aria-label={`${labels.remove} ${unitNames.get(item.orgUnitId) ?? item.orgUnitId}`} className="table-icon-action table-icon-action--danger" size="sm" variant="ghost" isDisabled={removing} onPress={() => void removeAffiliation(item)}><Trash2 size={16} aria-hidden="true" /></Button> : null}</td></tr>)}{!shownAffiliations.length ? <tr><td className="empty-table-cell" colSpan={2}>{labels.noAffiliations}</td></tr> : null}</tbody></table></DataTableFrame></section>
      <section className="user-settings-section user-settings-section--wide"><header><div><h2>{extraRoleLabels[locale]}</h2></div></header>{responsibilityUnits.length ? <form className="member-inline-form" onSubmit={(event) => { event.preventDefault(); if (roleUnitId && roleOptions.includes(role)) void mutate(() => operationsApi.createOrgRoleAssignment({ memberId, orgUnitId: roleUnitId, role }, crypto.randomUUID()), () => { setRoleUnitId(''); setRole('meeting_manager') }) }}><Select label={labels.unit} placeholder={labels.unit} items={responsibilityUnits.map((unit) => ({ id: unit.id, label: unit.name }))} selectedKey={roleUnitId} onSelectionChange={(key) => { const id = String(key); setRoleUnitId(id); setRole(rolesForUnit(units.find((unit) => unit.id === id)?.kind).find((value) => canAssignRole(id, value)) ?? 'meeting_manager') }} /><Select label={labels.responsibility} items={roleOptions.map((value) => ({ id: value, label: roleNames[value] }))} selectedKey={role} onSelectionChange={(key) => setRole(key as OrgRoleAssignmentInput['role'])} /><Button isDisabled={!roleUnitId || !roleOptions.includes(role)} type="submit">{labels.addAffiliation}</Button></form> : null}<DataTableFrame><table className="data-table"><thead><tr><SortableColumnHeader direction={roleSort?.key === 'responsibility' ? roleSort.direction : undefined} onSort={() => setRoleSort((current) => nextSort(current, 'responsibility'))}>{labels.responsibility}</SortableColumnHeader><SortableColumnHeader direction={roleSort?.key === 'unit' ? roleSort.direction : undefined} onSort={() => setRoleSort((current) => nextSort(current, 'unit'))}>{labels.unit}</SortableColumnHeader><SortableColumnHeader direction={roleSort?.key === 'status' ? roleSort.direction : undefined} onSort={() => setRoleSort((current) => nextSort(current, 'status'))}>{labels.status}</SortableColumnHeader><th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{labels.actions}</span></th></tr></thead><tbody>{sortedAssignments.map((item) => <tr key={item.id}><td><strong>{roleNames[item.role]}</strong></td><td>{unitNames.get(item.orgUnitId) ?? item.orgUnitId}</td><td><StatusBadge tone={item.status === 'active' ? 'success' : 'neutral'}>{item.status === 'active' ? labels.active : labels.revoke}</StatusBadge></td><td className="data-table-actions">{canAssignRole(item.orgUnitId, item.role) && item.status === 'active' ? <AlertDialog trigger={<Button size="sm" variant="danger"><Trash2 size={15} aria-hidden="true" />{labels.revoke}</Button>} title={labels.revoke} description={roleNames[item.role]} confirmLabel={labels.revoke} cancelLabel={labels.cancel} confirmVariant="danger" onConfirm={() => mutate(() => operationsApi.revokeOrgRoleAssignment(item.id, item.version))} /> : null}</td></tr>)}{!extraAssignments.length ? <tr><td className="empty-table-cell" colSpan={4}>{labels.noResponsibilities}</td></tr> : null}</tbody></table></DataTableFrame></section>
    </div> : null}
    <Dialog isOpen={churchDialogOpen} onOpenChange={open => { if (open) setChurchDialogOpen(true); else if (!transferSubmitting && outcome?.state !== 'busy') closeChurchDialog() }} title={labels.church} closeLabel={labels.cancel}><div className="member-church-dialog">
      <DecisionNotice memberId={memberId} />
      {pendingNotice}
      <div className="member-status-list"><div>
        <strong>{matchedRequest ? request.churchName || '—' : activeChurch ? unitNames.get(activeChurch.churchOrgUnitId) ?? '—' : '—'}</strong>
        {matchedRequest || activeChurch?.status === 'pending' ? <StatusBadge tone="warning">{labels.pending}</StatusBadge>
          : activeChurch && <StatusBadge tone="success">{labels[activeChurch.status]}</StatusBadge>}
        {matchedRequest && <DecisionButtons row={request} approveOnly />}
      </div></div>
      {pendingTransfer ? <div className="member-transfer-pending"><h3>{labels.transfer}</h3><p>{unitNames.get(pendingTransfer.sourceChurchOrgUnitId) ?? pendingTransfer.sourceChurchOrgUnitId} → {unitNames.get(pendingTransfer.targetChurchOrgUnitId) ?? pendingTransfer.targetChurchOrgUnitId}</p><StatusBadge tone="warning">{labels[pendingTransfer.status]}</StatusBadge><div className="table-row-actions">{transferAction(pendingTransfer) ? <Button size="sm" onPress={() => void mutate(() => operationsApi.transitionMembershipTransfer(pendingTransfer.id, pendingTransfer.version, transferAction(pendingTransfer)!))}><Check size={15} aria-hidden="true" />{labels.approve}</Button> : null}{canManageChurch(pendingTransfer.sourceChurchOrgUnitId) || canManageChurch(pendingTransfer.targetChurchOrgUnitId) ? <><AlertDialog trigger={<Button size="sm" variant="danger"><X size={15} aria-hidden="true" />{labels.rejected}</Button>} title={labels.rejected} description={member?.account?.email ?? memberId} confirmLabel={labels.rejected} cancelLabel={labels.cancel} confirmVariant="danger" onConfirm={() => mutate(() => operationsApi.transitionMembershipTransfer(pendingTransfer.id, pendingTransfer.version, 'reject'))} /><Button size="sm" variant="outline" onPress={() => void mutate(() => operationsApi.transitionMembershipTransfer(pendingTransfer.id, pendingTransfer.version, 'cancel'))}>{labels.cancel}</Button></> : null}</div></div> : globalManage && activeChurch?.status === 'active' && targetChurches.length ? <form className="member-transfer-form" onSubmit={(event) => void createTransfer(event)}><h3>{labels.transfer}</h3><Select label={labels.targetChurch} items={targetChurches.map((unit) => ({ id: unit.id, label: unit.name }))} selectedKey={targetChurchId} onSelectionChange={(key) => setTargetChurchId(String(key))} /><Button isDisabled={!targetChurchId || transferSubmitting} type="submit"><ArrowRightLeft size={16} aria-hidden="true" />{labels.startTransfer}</Button></form> : null}
    </div></Dialog>
    <Dialog isOpen={Boolean(finalBinding)} onOpenChange={(open) => { if (!open && !removing) setFinalBinding(null) }} title={labels.remove} closeLabel={labels.cancel}><div className="organization-delete-dialog"><strong>{displayName} · {unitNames.get(finalBinding?.orgUnitId ?? '')}</strong><p>{labels.endMembership.replace('{church}', unitNames.get(activeChurch?.churchOrgUnitId ?? churchFor(finalBinding?.orgUnitId ?? '', units)) ?? labels.church)}</p>{finalBindingError ? <p className="error-notice" role="alert">{labels.removeError}</p> : null}<div className="modal-actions"><Button variant="outline" isDisabled={removing} onPress={() => setFinalBinding(null)}>{labels.cancel}</Button><Button variant="danger" isDisabled={removing || finalBindingError} onPress={() => finalBinding && void removeAffiliation(finalBinding, true)}>{listCopy[locale].end}</Button></div></div></Dialog>
    <Dialog isOpen={Boolean(moveConfirmation)} onOpenChange={open => { if (!open && !affiliationSubmitting) setMoveConfirmation(null) }} title={mutationLabels.moveTitle} closeLabel={labels.cancel}><div className="organization-delete-dialog">
      <p>{mutationLabels.moveDescription.replace('{unit}', unitNames.get(moveConfirmation?.unitId ?? '') ?? labels.unit)}</p>
      <ul>{moveConfirmation?.sources.map(item => <li key={item.id}>{unitNames.get(item.orgUnitId) ?? item.orgUnitId}</li>)}</ul>
      {moveError ? <p className="error-notice" role="alert">{mutationLabels[moveError]}</p> : null}
      <div className="modal-actions"><Button variant="outline" isDisabled={affiliationSubmitting} onPress={() => setMoveConfirmation(null)}>{labels.cancel}</Button>{moveError === 'changed' ? <Button onPress={() => { setMoveConfirmation(null); void load() }}>{labels.retry}</Button> : <Button isPending={affiliationSubmitting} isDisabled={affiliationSubmitting} onPress={() => moveConfirmation && void addAffiliation({ memberId, orgUnitId: moveConfirmation.unitId, replaceAffiliations: moveConfirmation.sources.map(({ id, version }) => ({ id, version })) }, moveConfirmation.key)}>{mutationLabels.move}</Button>}</div>
    </div></Dialog>
    {unsaved.dialog}
  </section>
}

function rolesForUnit(kind?: ChurchUnit['kind']): OrgRoleAssignmentInput['role'][] {
  return kind === 'church' ? ['church_membership_manager', 'meeting_manager'] : ['meeting_manager']
}
function uniqueBy<T>(items: T[], key: (item: T) => string) { return [...new Map(items.map((item) => [key(item), item])).values()] }
function churchFor(unitId: string, units: ChurchUnit[]) { const byId = new Map(units.map((unit) => [unit.id, unit])); let current = byId.get(unitId); while (current?.parentId) current = byId.get(current.parentId); return current?.kind === 'church' ? current.id : '' }
