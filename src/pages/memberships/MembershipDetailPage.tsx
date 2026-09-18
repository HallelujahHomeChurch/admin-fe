import { AlertDialog, Button, DataTableFrame, StatusBadge } from '@hallelujahhomechurch/ui'
import { ArrowLeft, Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { ChurchUnit, EntitlementAssignment, Membership, MembershipQualification, OrgRoleAssignment, OrgRoleAssignmentInput } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

const entitlementCodes = ['bulletin.general.zh-Hant.access', 'bulletin.general.zh-Hans.access', 'bulletin.general.en.access'] as const
type EntitlementCode = typeof entitlementCodes[number]
const roles = ['pastor', 'family_leader', 'small_group_leader', 'meeting_manager', 'resource_manager', 'reservation_approver'] as const
const pastoralRoles = new Set<OrgRoleAssignmentInput['role']>(['pastor', 'family_leader', 'small_group_leader'])
const statusCopy = {
  'zh-Hant': { active: '有效', pending: '待審核', rejected: '未通過', revoked: '已撤銷', expired: '已到期', left: '已離開' },
  'zh-Hans': { active: '有效', pending: '待审核', rejected: '未通过', revoked: '已撤销', expired: '已到期', left: '已离开' },
  en: { active: 'Active', pending: 'Pending', rejected: 'Rejected', revoked: 'Revoked', expired: 'Expired', left: 'Left' },
  ja: { active: '有効', pending: '審査待ち', rejected: '却下', revoked: '取り消し済み', expired: '期限切れ', left: '退会済み' },
  ko: { active: '유효', pending: '검토 대기', rejected: '거절됨', revoked: '철회됨', expired: '만료됨', left: '탈퇴함' },
} as const

const copy = {
  'zh-Hant': {
    back: '返回會員管理', title: '會員資料', description: '會員資格、家園歸屬、會員權益與組織責任彼此獨立管理。', memberships: '家園歸屬', membershipsHelp: '會員可以尚未歸屬任何家園；歸屬只代表組織關係。', addMembership: '新增歸屬', saveMembership: '儲存歸屬', unit: '家園／組織單位', primary: '主要歸屬', from: '生效日', to: '到期日（選填）', qualification: '會員資格', qualificationHelp: '有效會員資格是使用會員專屬權益的必要條件。', entitlements: '會員權益', entitlementsHelp: '只授予實際需要的週報語系；管理員角色不會自動取得會員權益。', responsibilities: '組織責任', responsibilitiesHelp: '牧養職責與會務委派都是限定組織範圍的責任，不是全域後台角色。', assignResponsibility: '指派責任', saveResponsibility: '儲存責任', responsibility: '責任', pastoral: '牧養職責', operational: '會務委派', qualificationRequired: '牧養職責需要有效會員資格。', grant: '授予', revoke: '撤銷', createQualification: '建立待審資格', approve: '核准', active: '有效', absent: '未授權', cancel: '取消', recorded: '變更已儲存並記錄於稽核紀錄。', loadError: '無法載入會員資料。', retry: '重試', emptyMemberships: '尚未加入任何家園。', emptyResponsibilities: '尚未指派任何組織責任。', status: '狀態', actions: '操作', confirmResponsibility: '確認指派組織責任？',
    entitlementLabels: { 'bulletin.general.zh-Hant.access': '繁體週報', 'bulletin.general.zh-Hans.access': '簡體週報', 'bulletin.general.en.access': '英語週報' },
    roleLabels: { pastor: '牧師', family_leader: '家族長', small_group_leader: '小組長', meeting_manager: '聚會管理', resource_manager: '資源管理', reservation_approver: '預約審核' },
  },
  'zh-Hans': {
    back: '返回会员管理', title: '会员资料', description: '会员资格、家园归属、会员权益与组织责任彼此独立管理。', memberships: '家园归属', membershipsHelp: '会员可以尚未归属任何家园；归属只代表组织关系。', addMembership: '新增归属', saveMembership: '保存归属', unit: '家园／组织单位', primary: '主要归属', from: '生效日', to: '到期日（选填）', qualification: '会员资格', qualificationHelp: '有效会员资格是使用会员专属权益的必要条件。', entitlements: '会员权益', entitlementsHelp: '只授予实际需要的周报语言；管理员角色不会自动取得会员权益。', responsibilities: '组织责任', responsibilitiesHelp: '牧养职责与会务委派都是限定组织范围的责任，不是全局后台角色。', assignResponsibility: '指派责任', saveResponsibility: '保存责任', responsibility: '责任', pastoral: '牧养职责', operational: '会务委派', qualificationRequired: '牧养职责需要有效会员资格。', grant: '授予', revoke: '撤销', createQualification: '建立待审资格', approve: '核准', active: '有效', absent: '未授权', cancel: '取消', recorded: '变更已保存并记录于审核记录。', loadError: '无法加载会员资料。', retry: '重试', emptyMemberships: '尚未加入任何家园。', emptyResponsibilities: '尚未指派任何组织责任。', status: '状态', actions: '操作', confirmResponsibility: '确认指派组织责任？',
    entitlementLabels: { 'bulletin.general.zh-Hant.access': '繁体周报', 'bulletin.general.zh-Hans.access': '简体周报', 'bulletin.general.en.access': '英语周报' },
    roleLabels: { pastor: '牧师', family_leader: '家族长', small_group_leader: '小组长', meeting_manager: '聚会管理', resource_manager: '资源管理', reservation_approver: '预约审核' },
  },
  en: {
    back: 'Back to memberships', title: 'Member profile', description: 'Qualification, organization memberships, member benefits, and scoped responsibilities are managed independently.', memberships: 'Organization memberships', membershipsHelp: 'A member can have no home assignment; organization membership only describes where they belong.', addMembership: 'Add membership', saveMembership: 'Save membership', unit: 'Home / organization unit', primary: 'Primary membership', from: 'Effective date', to: 'Expiry date (optional)', qualification: 'Membership qualification', qualificationHelp: 'An active qualification is required for member-only benefits.', entitlements: 'Member benefits', entitlementsHelp: 'Grant only the bulletin editions this member needs. Staff roles do not imply member benefits.', responsibilities: 'Organization responsibilities', responsibilitiesHelp: 'Pastoral and operational responsibilities are scoped to an organization unit, not global Admin roles.', assignResponsibility: 'Assign responsibility', saveResponsibility: 'Save responsibility', responsibility: 'Responsibility', pastoral: 'Pastoral', operational: 'Operations', qualificationRequired: 'Pastoral responsibilities require an active membership qualification.', grant: 'Grant', revoke: 'Revoke', createQualification: 'Create pending qualification', approve: 'Approve', active: 'Active', absent: 'Not granted', cancel: 'Cancel', recorded: 'The change was saved and recorded in the audit log.', loadError: 'Unable to load this member profile.', retry: 'Retry', emptyMemberships: 'No organization memberships.', emptyResponsibilities: 'No organization responsibilities.', status: 'Status', actions: 'Actions', confirmResponsibility: 'Assign this organization responsibility?',
    entitlementLabels: { 'bulletin.general.zh-Hant.access': 'Traditional Chinese bulletin', 'bulletin.general.zh-Hans.access': 'Simplified Chinese bulletin', 'bulletin.general.en.access': 'English bulletin' },
    roleLabels: { pastor: 'Pastor', family_leader: 'Family leader', small_group_leader: 'Small-group leader', meeting_manager: 'Meeting manager', resource_manager: 'Resource manager', reservation_approver: 'Reservation approver' },
  },
  ja: {
    back: '会員管理へ戻る', title: '会員情報', description: '会員資格、所属、会員特典、組織上の責任を個別に管理します。', memberships: '所属', membershipsHelp: '所属がなくても会員資格を持てます。', addMembership: '所属を追加', saveMembership: '所属を保存', unit: '所属組織', primary: '主所属', from: '開始日', to: '終了日（任意）', qualification: '会員資格', qualificationHelp: '会員特典には有効な会員資格が必要です。', entitlements: '会員特典', entitlementsHelp: '必要な週報だけを付与します。管理者ロールは会員特典を含みません。', responsibilities: '組織上の責任', responsibilitiesHelp: '牧会と運営の責任は組織単位の範囲に限定されます。', assignResponsibility: '責任を割り当てる', saveResponsibility: '責任を保存', responsibility: '責任', pastoral: '牧会', operational: '運営', qualificationRequired: '牧会責任には有効な会員資格が必要です。', grant: '付与', revoke: '取り消す', createQualification: '審査待ち資格を作成', approve: '承認', active: '有効', absent: '未付与', cancel: 'キャンセル', recorded: '変更は保存され、監査ログに記録されました。', loadError: '会員情報を読み込めません。', retry: '再試行', emptyMemberships: '所属はありません。', emptyResponsibilities: '組織上の責任はありません。', status: '状態', actions: '操作', confirmResponsibility: 'この責任を割り当てますか？',
    entitlementLabels: { 'bulletin.general.zh-Hant.access': '繁体字週報', 'bulletin.general.zh-Hans.access': '簡体字週報', 'bulletin.general.en.access': '英語週報' },
    roleLabels: { pastor: '牧師', family_leader: '家族リーダー', small_group_leader: '小グループリーダー', meeting_manager: '集会管理', resource_manager: 'リソース管理', reservation_approver: '予約承認' },
  },
  ko: {
    back: '회원 관리로 돌아가기', title: '회원 정보', description: '회원 자격, 소속, 회원 혜택 및 조직 책임을 개별적으로 관리합니다.', memberships: '조직 소속', membershipsHelp: '소속이 없어도 회원 자격을 가질 수 있습니다.', addMembership: '소속 추가', saveMembership: '소속 저장', unit: '조직 단위', primary: '주 소속', from: '시작일', to: '종료일(선택)', qualification: '회원 자격', qualificationHelp: '회원 혜택에는 유효한 회원 자격이 필요합니다.', entitlements: '회원 혜택', entitlementsHelp: '필요한 주보만 부여합니다. 관리자 역할은 회원 혜택을 포함하지 않습니다.', responsibilities: '조직 책임', responsibilitiesHelp: '목회 및 운영 책임은 조직 단위 범위에 한정됩니다.', assignResponsibility: '책임 할당', saveResponsibility: '책임 저장', responsibility: '책임', pastoral: '목회', operational: '운영', qualificationRequired: '목회 책임에는 유효한 회원 자격이 필요합니다.', grant: '부여', revoke: '철회', createQualification: '대기 자격 만들기', approve: '승인', active: '유효', absent: '미부여', cancel: '취소', recorded: '변경 사항이 저장되고 감사 로그에 기록되었습니다.', loadError: '회원 정보를 불러올 수 없습니다.', retry: '다시 시도', emptyMemberships: '조직 소속이 없습니다.', emptyResponsibilities: '조직 책임이 없습니다.', status: '상태', actions: '작업', confirmResponsibility: '이 책임을 할당할까요?',
    entitlementLabels: { 'bulletin.general.zh-Hant.access': '번체 중국어 주보', 'bulletin.general.zh-Hans.access': '간체 중국어 주보', 'bulletin.general.en.access': '영어 주보' },
    roleLabels: { pastor: '목사', family_leader: '가족 리더', small_group_leader: '소그룹 리더', meeting_manager: '모임 관리', resource_manager: '리소스 관리', reservation_approver: '예약 승인' },
  },
} as const

export function MembershipDetailPage() {
  const { userId = '' } = useParams()
  const { api, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const [email, setEmail] = useState(userId)
  const [memberships, setMemberships] = useState<Membership[]>([])
  const [qualifications, setQualifications] = useState<MembershipQualification[]>([])
  const [entitlements, setEntitlements] = useState<EntitlementAssignment[]>([])
  const [responsibilities, setResponsibilities] = useState<OrgRoleAssignment[]>([])
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [result, setResult] = useState('')
  const [error, setError] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [creatingMembership, setCreatingMembership] = useState(false)
  const [creatingResponsibility, setCreatingResponsibility] = useState(false)
  const [membershipDraft, setMembershipDraft] = useState({ orgUnitId: '', isPrimary: false, validFrom: new Date().toISOString().slice(0, 10), validTo: '' })
  const [responsibilityDraft, setResponsibilityDraft] = useState({ orgUnitId: '', role: 'family_leader' as OrgRoleAssignmentInput['role'], validFrom: new Date().toISOString().slice(0, 10), validTo: '' })
  const canManage = hasPermission(profile, 'memberships:manage')

  const load = useCallback(async () => {
    setError(false)
    try {
      const [user, nextMemberships, nextQualifications, nextEntitlements, nextResponsibilities, nextUnits] = await Promise.all([
        api.getMembershipDirectoryUser(userId),
        operationsApi.listMemberships({ userId }),
        operationsApi.listMembershipQualifications({ userId }),
        operationsApi.listEntitlementAssignments({ subjectId: userId }),
        operationsApi.listOrgRoleAssignments({ userId }),
        operationsApi.listChurchUnits(),
      ])
      setEmail(user.email)
      setMemberships(nextMemberships)
      setQualifications(nextQualifications)
      setEntitlements(nextEntitlements)
      setResponsibilities(nextResponsibilities)
      setUnits(nextUnits)
    } catch {
      setError(true)
    } finally {
      setIsLoading(false)
    }
  }, [api, operationsApi, userId])

  useEffect(() => { void load() }, [load])

  async function mutate(action: () => Promise<unknown>) {
    setError(false)
    try {
      await action()
      await load()
      setResult(labels.recorded)
    } catch {
      setError(true)
    }
  }

  const grant = (code: EntitlementCode) => mutate(() => operationsApi.createEntitlementAssignment({ subjectType: 'user', subjectId: userId, entitlementCode: code, source: 'manual_assignment', validFrom: new Date().toISOString() }, crypto.randomUUID()))
  const revoke = (item: EntitlementAssignment) => mutate(() => operationsApi.revokeEntitlementAssignment(item.id, item.version))
  const createQualification = () => mutate(() => operationsApi.createMembershipQualification({ userId, status: 'pending', validFrom: new Date().toISOString() }, crypto.randomUUID()))
  const approve = (item: MembershipQualification) => mutate(() => operationsApi.transitionMembershipQualification(item.id, item.version, 'approve'))
  const activeQualification = qualifications.some((item) => item.status === 'active')
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]))
  const pastoralResponsibilityBlocked = pastoralRoles.has(responsibilityDraft.role) && !activeQualification
  const statusLabel = (status: string) => (statusCopy[locale] as Record<string, string>)[status] ?? status

  async function createMembership() {
    if (!membershipDraft.orgUnitId || !membershipDraft.validFrom) return
    await mutate(() => operationsApi.createMembership({
      userId,
      orgUnitId: membershipDraft.orgUnitId,
      status: 'active',
      isPrimary: membershipDraft.isPrimary,
      validFrom: `${membershipDraft.validFrom}T00:00:00.000Z`,
      ...(membershipDraft.validTo ? { validTo: `${membershipDraft.validTo}T23:59:59.999Z` } : {}),
    }, crypto.randomUUID()))
    setCreatingMembership(false)
  }

  async function createResponsibility() {
    if (!responsibilityDraft.orgUnitId || !responsibilityDraft.validFrom || pastoralResponsibilityBlocked) return
    await mutate(() => operationsApi.createOrgRoleAssignment({
      userId,
      orgUnitId: responsibilityDraft.orgUnitId,
      role: responsibilityDraft.role,
      validFrom: `${responsibilityDraft.validFrom}T00:00:00.000Z`,
      ...(responsibilityDraft.validTo ? { validTo: `${responsibilityDraft.validTo}T23:59:59.999Z` } : {}),
    }, crypto.randomUUID()))
    setCreatingResponsibility(false)
  }

  return <section className="page-stack user-settings-page member-detail-page">
    <header className="editor-page-header user-settings-header">
      <Link aria-label={labels.back} className="hhc-button hhc-button--ghost hhc-button--md mobile-icon-action" to="/memberships"><ArrowLeft size={17} aria-hidden="true" /><span className="mobile-action-label">{labels.back}</span></Link>
      <div className="editor-title-group"><p className="eyebrow">{labels.title}</p><h1>{email}</h1><p>{labels.description}</p></div>
    </header>

    {result ? <p className="notice" role="status">{result}</p> : null}
    {error ? <div className="error-notice" role="alert"><span>{labels.loadError}</span><Button size="sm" variant="outline" onPress={() => void load()}>{labels.retry}</Button></div> : null}
    {isLoading ? <p className="muted-copy">…</p> : null}

    {!isLoading && !error ? <div className="user-settings">
      <section className="user-settings-section" aria-labelledby="qualification-title">
        <header><div><h2 id="qualification-title">{labels.qualification}</h2><p>{labels.qualificationHelp}</p></div>
          {canManage && !qualifications.some((item) => item.status === 'pending' || item.status === 'active') ? <AlertDialog trigger={<Button size="sm"><Plus size={15} aria-hidden="true" />{labels.createQualification}</Button>} title={`${labels.createQualification}?`} description={email} confirmLabel={labels.createQualification} cancelLabel={labels.cancel} onConfirm={createQualification} /> : null}
        </header>
        <div className="member-status-list">{qualifications.length ? qualifications.map((item) => <div key={item.id}><StatusBadge tone={item.status === 'active' ? 'success' : 'warning'}>{statusLabel(item.status)}</StatusBadge>{canManage && item.status === 'pending' ? <AlertDialog trigger={<Button size="sm">{labels.approve}</Button>} title={`${labels.approve} ${labels.qualification}?`} description={email} confirmLabel={labels.approve} cancelLabel={labels.cancel} onConfirm={() => approve(item)} /> : null}</div>) : <p className="muted-copy">{labels.absent}</p>}</div>
      </section>

      <section className="user-settings-section" aria-labelledby="entitlements-title">
        <header><div><h2 id="entitlements-title">{labels.entitlements}</h2><p>{labels.entitlementsHelp}</p></div></header>
        <div className="member-benefit-list">{entitlementCodes.map((code) => {
          const active = entitlements.find((item) => item.entitlementCode === code && item.status === 'active')
          const name = labels.entitlementLabels[code]
          return <div key={code}><span><strong>{name}</strong><StatusBadge tone={active ? 'success' : 'neutral'}>{active ? labels.active : labels.absent}</StatusBadge></span>{canManage ? active ? <AlertDialog trigger={<Button size="sm" variant="danger" aria-label={`${labels.revoke} ${name}`}>{labels.revoke}</Button>} title={`${labels.revoke} ${name}?`} description={email} confirmLabel={labels.revoke} cancelLabel={labels.cancel} confirmVariant="danger" onConfirm={() => revoke(active)} /> : <AlertDialog trigger={<Button size="sm" isDisabled={!activeQualification} aria-label={`${labels.grant} ${name}`}>{labels.grant}</Button>} title={`${labels.grant} ${name}?`} description={email} confirmLabel={labels.grant} cancelLabel={labels.cancel} onConfirm={() => grant(code)} /> : null}</div>
        })}</div>
      </section>

      <section className="user-settings-section user-settings-section--wide" aria-labelledby="memberships-title">
        <header><div><h2 id="memberships-title">{labels.memberships}</h2><p>{labels.membershipsHelp}</p></div>{canManage ? <Button size="sm" variant="outline" onPress={() => setCreatingMembership((value) => !value)}><Plus size={15} aria-hidden="true" />{labels.addMembership}</Button> : null}</header>
        {creatingMembership ? <form className="operations-form-grid member-inline-form" onSubmit={(event) => { event.preventDefault(); void createMembership() }}>
          <label className="operations-field">{labels.unit}<select aria-label={labels.unit} value={membershipDraft.orgUnitId} onChange={(event) => setMembershipDraft({ ...membershipDraft, orgUnitId: event.target.value })}><option value="" />{units.filter((unit) => unit.status === 'active').map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label>
          <label className="operations-field">{labels.from}<input aria-label={labels.from} type="date" value={membershipDraft.validFrom} onChange={(event) => setMembershipDraft({ ...membershipDraft, validFrom: event.target.value })} /></label>
          <label className="operations-field">{labels.to}<input aria-label={labels.to} type="date" value={membershipDraft.validTo} onChange={(event) => setMembershipDraft({ ...membershipDraft, validTo: event.target.value })} /></label>
          <label className="member-checkbox"><input checked={membershipDraft.isPrimary} type="checkbox" onChange={(event) => setMembershipDraft({ ...membershipDraft, isPrimary: event.target.checked })} /> {labels.primary}</label>
          <div className="modal-actions"><Button type="button" variant="secondary" onPress={() => setCreatingMembership(false)}>{labels.cancel}</Button><Button type="submit" isDisabled={!membershipDraft.orgUnitId || !membershipDraft.validFrom}>{labels.saveMembership}</Button></div>
        </form> : null}
        <DataTableFrame><table className="data-table member-detail-table"><thead><tr><th>{labels.unit}</th><th>{labels.primary}</th><th>{labels.from}</th><th>{labels.to}</th><th>{labels.status}</th></tr></thead><tbody>{memberships.map((item) => <tr key={item.id}><td><strong>{unitNames.get(item.orgUnitId) ?? item.orgUnitId}</strong></td><td>{item.isPrimary ? '✓' : '—'}</td><td>{new Date(item.validFrom).toLocaleDateString(locale)}</td><td>{item.validTo ? new Date(item.validTo).toLocaleDateString(locale) : '—'}</td><td><StatusBadge tone={item.status === 'active' ? 'success' : 'neutral'}>{statusLabel(item.status)}</StatusBadge></td></tr>)}{!memberships.length ? <tr><td className="empty-table-cell" colSpan={5}>{labels.emptyMemberships}</td></tr> : null}</tbody></table></DataTableFrame>
      </section>

      <section className="user-settings-section user-settings-section--wide" aria-labelledby="responsibilities-title">
        <header><div><h2 id="responsibilities-title">{labels.responsibilities}</h2><p>{labels.responsibilitiesHelp}</p></div>{canManage ? <Button size="sm" variant="outline" onPress={() => setCreatingResponsibility((value) => !value)}><Plus size={15} aria-hidden="true" />{labels.assignResponsibility}</Button> : null}</header>
        {creatingResponsibility ? <form className="operations-form-grid member-inline-form" onSubmit={(event) => event.preventDefault()}>
          <label className="operations-field">{labels.unit}<select aria-label={`${labels.responsibilities} ${labels.unit}`} value={responsibilityDraft.orgUnitId} onChange={(event) => setResponsibilityDraft({ ...responsibilityDraft, orgUnitId: event.target.value })}><option value="" />{units.filter((unit) => unit.status === 'active').map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label>
          <label className="operations-field">{labels.responsibility}<select aria-label={labels.responsibility} value={responsibilityDraft.role} onChange={(event) => setResponsibilityDraft({ ...responsibilityDraft, role: event.target.value as OrgRoleAssignmentInput['role'] })}><optgroup label={labels.pastoral}>{roles.slice(0, 3).map((role) => <option key={role} value={role}>{labels.roleLabels[role]}</option>)}</optgroup><optgroup label={labels.operational}>{roles.slice(3).map((role) => <option key={role} value={role}>{labels.roleLabels[role]}</option>)}</optgroup></select></label>
          <label className="operations-field">{labels.from}<input aria-label={`${labels.responsibilities} ${labels.from}`} type="date" value={responsibilityDraft.validFrom} onChange={(event) => setResponsibilityDraft({ ...responsibilityDraft, validFrom: event.target.value })} /></label>
          <label className="operations-field">{labels.to}<input aria-label={`${labels.responsibilities} ${labels.to}`} type="date" value={responsibilityDraft.validTo} onChange={(event) => setResponsibilityDraft({ ...responsibilityDraft, validTo: event.target.value })} /></label>
          {pastoralResponsibilityBlocked ? <p className="member-form-hint" role="note">{labels.qualificationRequired}</p> : null}
          <div className="modal-actions"><Button type="button" variant="secondary" onPress={() => setCreatingResponsibility(false)}>{labels.cancel}</Button><AlertDialog trigger={<Button type="button" isDisabled={!responsibilityDraft.orgUnitId || !responsibilityDraft.validFrom || pastoralResponsibilityBlocked}>{labels.saveResponsibility}</Button>} title={labels.confirmResponsibility} description={`${email} · ${unitNames.get(responsibilityDraft.orgUnitId) ?? responsibilityDraft.orgUnitId} · ${labels.roleLabels[responsibilityDraft.role]}`} confirmLabel={labels.saveResponsibility} cancelLabel={labels.cancel} onConfirm={createResponsibility} /></div>
        </form> : null}
        <DataTableFrame><table className="data-table member-detail-table"><thead><tr><th>{labels.responsibility}</th><th>{labels.unit}</th><th>{labels.from}</th><th>{labels.to}</th><th>{labels.status}</th><th className="data-table-actions"><span className="sr-only">{labels.actions}</span></th></tr></thead><tbody>{responsibilities.map((item) => <tr key={item.id}><td><strong>{labels.roleLabels[item.role]}</strong></td><td>{unitNames.get(item.orgUnitId) ?? item.orgUnitId}</td><td>{new Date(item.validFrom).toLocaleDateString(locale)}</td><td>{item.validTo ? new Date(item.validTo).toLocaleDateString(locale) : '—'}</td><td><StatusBadge tone={item.status === 'active' ? 'success' : 'neutral'}>{statusLabel(item.status)}</StatusBadge></td><td className="data-table-actions">{canManage && item.status === 'active' ? <AlertDialog trigger={<Button size="sm" variant="danger">{labels.revoke}</Button>} title={`${labels.revoke} ${labels.responsibility}?`} description={`${labels.roleLabels[item.role]} · ${unitNames.get(item.orgUnitId) ?? item.orgUnitId}`} confirmLabel={labels.revoke} cancelLabel={labels.cancel} confirmVariant="danger" onConfirm={() => mutate(() => operationsApi.revokeOrgRoleAssignment(item.id, item.version))} /> : null}</td></tr>)}{!responsibilities.length ? <tr><td className="empty-table-cell" colSpan={6}>{labels.emptyResponsibilities}</td></tr> : null}</tbody></table></DataTableFrame>
      </section>
    </div> : null}
  </section>
}
