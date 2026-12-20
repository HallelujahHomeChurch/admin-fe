import { NoFilterMatches } from '../../components/patterns/NoFilterMatches'
import { MemberFeatureGrantAction } from './MemberFeatureGrantAction'
import { AlertDialog, Button, DataTableFrame, PaginationBar, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { Check, Pencil, Plus, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { listCopy } from '../../components/patterns/list-copy'
import { NarrowTableSort } from '../../components/patterns/NarrowTableSort'
import { useAuth } from '../../auth/auth-context'
import { AdminListPageLayout } from '../../components/patterns'
import { hasPermission } from '../../lib/access-control'
import { canManageRoster } from '../../lib/membership-access'
import type { ChurchMembership, ChurchUnit, MemberView } from '../../lib/operations-api'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { useLocale } from '../../preferences/locale-context'

const copy = {
  'zh-Hant': { previous: '上一頁', next: '下一頁', title: '會員管理', create: '建立', member: '會員', church: '教會', status: '狀態', latestUpdate: '最近更新', active: '正式會員', pending: '待確認', ended: '已結束', rejected: '已拒絕', noChurch: '尚未有教會歸屬', unknownMember: '會員資料無法顯示', unknownChurch: '教會資料無法顯示', empty: '目前沒有符合條件的會員。', pendingTitle: '待確認會員', approve: '核准', reject: '拒絕', cancel: '取消申請', actions: '操作', edit: '編輯', loadError: '無法載入會員資料。', retry: '重試', count: '位會員' },
  'zh-Hans': { previous: '上一页', next: '下一页', title: '会员管理', create: '建立', member: '会员', church: '教会', status: '状态', latestUpdate: '最近更新', active: '正式会员', pending: '待确认', ended: '已结束', rejected: '已拒绝', noChurch: '尚无教会归属', unknownMember: '会员资料无法显示', unknownChurch: '教会资料无法显示', empty: '目前没有符合条件的会员。', pendingTitle: '待确认会员', approve: '核准', reject: '拒绝', cancel: '取消申请', actions: '操作', edit: '编辑', loadError: '无法加载会员资料。', retry: '重试', count: '位会员' },
  en: { previous: 'Previous', next: 'Next', title: 'Memberships', create: 'Create', member: 'Member', church: 'Church', status: 'Status', latestUpdate: 'Latest update', active: 'Member', pending: 'Pending', ended: 'Ended', rejected: 'Rejected', noChurch: 'No church affiliation', unknownMember: 'Member unavailable', unknownChurch: 'Church unavailable', empty: 'No members match this view.', pendingTitle: 'Pending members', approve: 'Approve', reject: 'Reject', cancel: 'Cancel request', actions: 'Actions', edit: 'Edit', loadError: 'Unable to load members.', retry: 'Retry', count: 'members' },
  ja: { previous: '前へ', next: '次へ', title: '会員管理', create: '作成', member: '会員', church: '教会', status: '状態', latestUpdate: '最終更新', active: '正式会員', pending: '確認待ち', ended: '終了', rejected: '却下', noChurch: '教会に未所属', unknownMember: '会員情報を表示できません', unknownChurch: '教会情報を表示できません', empty: '該当する会員はいません。', pendingTitle: '確認待ち会員', approve: '承認', reject: '却下', cancel: '申請を取消', actions: '操作', edit: '編集', loadError: '会員情報を読み込めません。', retry: '再試行', count: '名' },
  ko: { previous: '이전', next: '다음', title: '회원 관리', create: '만들기', member: '회원', church: '교회', status: '상태', latestUpdate: '최근 업데이트', active: '정회원', pending: '확인 대기', ended: '종료', rejected: '거절', noChurch: '소속 교회 없음', unknownMember: '회원 정보를 표시할 수 없음', unknownChurch: '교회 정보를 표시할 수 없음', empty: '조건에 맞는 회원이 없습니다.', pendingTitle: '확인 대기 회원', approve: '승인', reject: '거절', cancel: '신청 취소', actions: '작업', edit: '편집', loadError: '회원 정보를 불러올 수 없습니다.', retry: '다시 시도', count: '명' },
} as const

export function MembershipListPage() {
  const { operationsAccess, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const strings = listCopy[locale]
  const sequence = useRef(0)
  const submitting = useRef(false)
  const [deciding, setDeciding] = useState(false)
  const [decisionError, setDecisionError] = useState(false)
  const feedback = useRef<HTMLDivElement>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const [members, setMembers] = useState<MemberView[]>([])
  const [pendingMembers, setPendingMembers] = useState<MemberView[]>([])
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [churches, setChurches] = useState<ChurchUnit[]>([])
  const [churchMemberships, setChurchMemberships] = useState<ChurchMembership[]>([])
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [hasNext, setHasNext] = useState(false)
  const [pendingSort, setPendingSort] = useState<{ key: 'member' | 'email' | 'church' | 'status'; direction: SortDirection } | null>(null)
  const searchQuery = searchParams.get('q')
  const memberSortKey = (['displayName', 'email', 'church', 'status'] as const).find((key) => key === searchParams.get('sort'))
  const memberSortDirection = searchParams.get('direction') === 'desc' ? 'desc' : 'asc'
  useEffect(() => { setPage(1) }, [searchQuery])

  const scoped = useMemo(() => operationsAccess.status === 'available' ? { responsibilities: operationsAccess.snapshot.responsibilities, grants: operationsAccess.snapshot.orgRoles } : { responsibilities: [], grants: [] }, [operationsAccess])
  const globalRead = hasPermission(profile, 'memberships:read')
  const globalManage = hasPermission(profile, 'memberships:manage')
  const canCreate = globalManage || scoped.responsibilities.length > 0 || scoped.grants.some((item) => item.role === 'church_membership_manager')
  const approvalChurches = useMemo(() => new Set(scoped.grants.filter((item) => item.role === 'church_membership_manager').map((item) => item.orgUnit.id)), [scoped])

  const load = useCallback(async () => {
    const request = ++sequence.current
    setDecisionError(false)
    setLoading(true)
    setError(false)
    try {
      const nextUnits = await operationsApi.listChurchUnits()
      const query = searchParams.get('q')?.trim() || undefined
      const memberPage = query ? 1 : page
      const responsibleUnitIds = nextUnits.filter((unit) => canManageRoster({ responsibilities: scoped.responsibilities, grants: [] }, unit.id, nextUnits)).map((unit) => unit.id)
      const memberLists = globalRead
        ? [await operationsApi.listMembers({ q: query, page: memberPage, limit: 50, sort: memberSortKey, direction: memberSortKey ? memberSortDirection : undefined })]
        : await Promise.all([...responsibleUnitIds.map((orgUnitId) => operationsApi.listMembers({ orgUnitId, q: query, page: memberPage, limit: 50, sort: memberSortKey, direction: memberSortKey ? memberSortDirection : undefined })), ...scoped.grants.filter((item) => item.role === 'church_membership_manager').map((item) => operationsApi.listMembers({ churchId: item.orgUnit.id, q: query, page: memberPage, limit: 50, sort: memberSortKey, direction: memberSortKey ? memberSortDirection : undefined }))])
      const requestTargets = globalRead ? [] : nextUnits.filter((unit) => canManageRoster(scoped, unit.id, nextUnits)).map((unit) => unit.id)
      const [nextMemberships, scopedRequests] = await Promise.all([
        globalRead ? operationsApi.listChurchMemberships({ limit: 100 }) : Promise.all([...approvalChurches].map((churchId) => operationsApi.listChurchMemberships({ churchId, limit: 100 }))).then((items) => items.flat()),
        requestTargets.length ? Promise.all(requestTargets.map((orgUnitId) => operationsApi.listMembershipRequests({ orgUnitId, limit: 100 }))).then((items) => items.flat()) : Promise.resolve([]),
      ])
      const mergedMembers = uniqueBy(memberLists.flat(), (item) => item.id)
      const requests = globalRead ? nextMemberships.filter((item) => item.status === 'pending') : uniqueBy(scopedRequests, (item) => item.id)
      const missing = requests.filter((item) => !mergedMembers.some((member) => member.id === item.memberId))
      const hydratedPendingMembers = await Promise.all(missing.map((item) => operationsApi.getMember(item.memberId)))
      if (request !== sequence.current) return
      setHasNext(!query && memberLists.some((items) => items.length === 50))
      setMembers(mergedMembers)
      setPendingMembers(hydratedPendingMembers)
      setUnits(nextUnits)
      setChurches(nextUnits.filter((unit) => unit.kind === 'church'))
      setChurchMemberships(uniqueBy([...nextMemberships, ...requests], (item) => item.id))
    } catch {
      if (request === sequence.current) setError(true)
    } finally {
      if (request === sequence.current) setLoading(false)
    }
  }, [approvalChurches, globalRead, memberSortDirection, memberSortKey, operationsApi, scoped, searchParams, page])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!error && !decisionError) return
    const frame = requestAnimationFrame(() => feedback.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [error, decisionError])

  const churchNames = useMemo(() => new Map(churches.map((unit) => [unit.id, unit.name])), [churches])
  const currentByMember = useMemo(() => new Map(churchMemberships.filter((item) => item.status === 'active' || item.status === 'pending').map((item) => [item.memberId, item])), [churchMemberships])
  const pending = churchMemberships.filter((item) => item.status === 'pending')
  const memberDirectory = useMemo(() => uniqueBy([...members, ...pendingMembers], (item) => item.id), [members, pendingMembers])
  const memberNames = useMemo(() => new Map(memberDirectory.map((item) => [item.id, item.account?.displayName || item.account?.email || labels.unknownMember])), [labels.unknownMember, memberDirectory])
  const memberEmails = useMemo(() => new Map(memberDirectory.map((item) => [item.id, item.account?.email ?? ''])), [memberDirectory])
  const sortedPending = pendingSort ? sortTableRows(pending, (item) => pendingSort.key === 'member' ? memberNames.get(item.memberId) : pendingSort.key === 'email' ? memberEmails.get(item.memberId) : pendingSort.key === 'church' ? churchNames.get(item.churchOrgUnitId) : item.status, pendingSort.direction, locale) : pending
  const columns = (['displayName', 'email', 'church', 'status'] as const).map(key => ({
    key, label: key === 'displayName' ? labels.member : key === 'email' ? 'Email' : labels[key],
  }))
  function changeMemberSort(key: 'displayName' | 'email' | 'church' | 'status') {
    const next = nextSort(memberSortKey ? { key: memberSortKey, direction: memberSortDirection } : null, key)
    applySort(next)
  }

  function applySort(next: {key: typeof columns[number]['key']; direction: SortDirection}) {
    const params = new URLSearchParams(searchParams)
    params.set('sort', next.key); params.set('direction', next.direction)
    setSearchParams(params, { replace: true }); setPage(1)
  }

  async function decide(item: ChurchMembership, action: 'approve' | 'reject' | 'cancel') {
    if (submitting.current || loading || error || decisionError) return
    const request = sequence.current
    submitting.current = true
    setDeciding(true)
    try {
      await operationsApi.transitionChurchMembership(item.id, item.version, action)
      if (request === sequence.current) await load()
    } catch {
      if (request === sequence.current) setDecisionError(true)
    } finally {
      submitting.current = false
      setDeciding(false)
    }
  }

  const canApprove = (item: ChurchMembership) => globalManage || approvalChurches.has(item.churchOrgUnitId)
  const canCancel = (item: ChurchMembership) => item.requestedBy === profile?.id && Boolean(item.requestedOrgUnitId) && canManageRoster(scoped, item.requestedOrgUnitId ?? '', units)

  const blocked = deciding || loading || error || decisionError
  function actionDialog(item: ChurchMembership, action: 'approve' | 'reject') {
    const variant = action === 'approve' ? 'primary' : 'danger'
    const Icon = action === 'approve' ? Check : X
    return <AlertDialog
      key={item.version + action}
      trigger={<Button size="sm" variant={variant} isDisabled={blocked}><Icon size={15} aria-hidden="true" />{labels[action]}</Button>}
      title={labels[action]}
      description={`${memberNames.get(item.memberId) ?? labels.unknownMember} · ${churchNames.get(item.churchOrgUnitId) ?? labels.unknownChurch}`}
      confirmLabel={labels[action]} cancelLabel={strings.back} confirmVariant={variant}
      onConfirm={() => decide(item, action)}
    />
  }

  return (
    <AdminListPageLayout
      className={pending.length ? 'membership-list-page has-requests' : 'membership-list-page'}
      title={labels.title}
      headerActions={(
        <>
          <MemberFeatureGrantAction />
          {canCreate ? <Link aria-label={labels.create} className="hhc-button hhc-button--primary hhc-button--md mobile-icon-action" to="/memberships/new"><Plus size={17} aria-hidden="true" /><span className="mobile-action-label">{labels.create}</span></Link> : null}
        </>
      )}
      notices={(
        <>
          {error || decisionError ? <div ref={feedback} tabIndex={-1} className="error-notice" role="alert"><span>{decisionError ? strings.decisionError : labels.loadError}</span><Button size="sm" variant="outline" onPress={() => void load()}>{labels.retry}</Button></div> : null}
          {pending.length ? <details open className="operations-editor-card"><summary>{labels.pendingTitle} · {strings.page} {pending.length}{searchQuery ? ` · ${strings.unfiltered}` : null}</summary><DataTableFrame><table className="data-table"><thead><tr>{(['member', 'email', 'church', 'status'] as const).map((key) => <SortableColumnHeader key={key} direction={pendingSort?.key === key ? pendingSort.direction : undefined} onSort={() => setPendingSort((current) => nextSort(current, key))}>{key === 'email' ? 'Email' : labels[key]}</SortableColumnHeader>)}<th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{labels.actions}</span></th></tr></thead><tbody>{sortedPending.map((item) => <tr key={item.id}><td>{memberNames.get(item.memberId) ?? labels.unknownMember}</td><td>{memberEmails.get(item.memberId) ?? ''}</td><td>{churchNames.get(item.churchOrgUnitId) ?? labels.unknownChurch}</td><td><StatusBadge tone="warning">{labels.pending}</StatusBadge></td><td className="data-table-actions">{canApprove(item) ? <>
            {actionDialog(item, 'approve')}
            {actionDialog(item, 'reject')}
          </> : canCancel(item) ? <Button size="sm" variant="danger" isDisabled={blocked} onPress={() => void decide(item, 'cancel')}>{labels.cancel}</Button> : null}</td></tr>)}</tbody></table></DataTableFrame></details> : null}
          <NarrowTableSort columns={columns} current={memberSortKey ? { key: memberSortKey, direction: memberSortDirection } : null} onChange={applySort} />
        </>
      )}
    >
      <DataTableFrame className="cms-list-frame" footer={searchQuery ? <div className="table-static-footer">{strings.page} · {members.length} {labels.count}</div> : <PaginationBar countLabel={`${members.length} ${labels.count}`} page={page} totalPages={page + Number(hasNext)} onPageChange={setPage} labels={{ previous: labels.previous, next: labels.next }} />}>
        <table className="data-table membership-table" aria-busy={loading}><thead><tr>{columns.map(({key, label}) => <SortableColumnHeader key={key} direction={memberSortKey === key ? memberSortDirection : undefined} onSort={() => changeMemberSort(key)}>{label}</SortableColumnHeader>)}<th data-sort-excluded="detail">{labels.latestUpdate}</th><th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{labels.actions}</span></th></tr></thead><tbody>
          {!loading && !error && members.length === 0 ? <tr><td className="empty-table-cell" colSpan={6}>{searchQuery ? <NoFilterMatches filters={['q']} /> : labels.empty}</td></tr> : null}
          {members.map((member) => { const membership = currentByMember.get(member.id); const churchStatus = member.churchStatus ?? membership?.status; const churchName = member.churchName ?? (membership ? churchNames.get(membership.churchOrgUnitId) ?? labels.unknownChurch : labels.noChurch); const memberName = member.account?.displayName || member.account?.email || labels.unknownMember; return <tr key={member.id}><td data-column-kind="primary"><strong>{memberName}</strong></td><td>{member.account?.email ?? ''}</td><td>{churchName}</td><td><StatusBadge tone={churchStatus === 'active' ? 'success' : churchStatus === 'pending' ? 'warning' : 'neutral'}>{churchStatus ? labels[churchStatus] : labels.noChurch}</StatusBadge></td><td>{member.updatedAt ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(member.updatedAt)) : '—'}</td><td className="data-table-actions"><Link aria-label={`${labels.edit} ${member.account?.email ?? memberName}`} className="table-icon-action" to={`/memberships/${member.id}`}><Pencil size={16} aria-hidden="true" /></Link></td></tr> })}
        </tbody></table>
      </DataTableFrame>
    </AdminListPageLayout>
  )
}

function uniqueBy<T>(items: T[], key: (item: T) => string) { return [...new Map(items.map((item) => [key(item), item])).values()] }
