import { AlertDialog, Button, StatusBadge } from '@hallelujahhomechurch/ui'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { EntitlementAssignment, Membership, MembershipQualification } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

const entitlementCodes = ['bulletin.general.zh-Hant.access', 'bulletin.general.zh-Hans.access', 'bulletin.general.en.access'] as const
type EntitlementCode = typeof entitlementCodes[number]

const copy = {
  'zh-Hant': { back: '返回會員管理', memberships: '家園歸屬', qualification: '會員認證', entitlements: '週報下載授權', grant: '授予', revoke: '撤銷', createQualification: '建立待審認證', approve: '核准', active: '有效', absent: '未授權', cancel: '取消', recorded: '變更已儲存並記錄於稽核紀錄。', entitlementLabels: { 'bulletin.general.zh-Hant.access': '繁體週報', 'bulletin.general.zh-Hans.access': '簡體週報', 'bulletin.general.en.access': '英語週報' } },
  'zh-Hans': { back: '返回会员管理', memberships: '家园归属', qualification: '会员认证', entitlements: '周报下载授权', grant: '授予', revoke: '撤销', createQualification: '建立待审认证', approve: '核准', active: '有效', absent: '未授权', cancel: '取消', recorded: '变更已保存并记录于审核记录。', entitlementLabels: { 'bulletin.general.zh-Hant.access': '繁体周报', 'bulletin.general.zh-Hans.access': '简体周报', 'bulletin.general.en.access': '英语周报' } },
  en: { back: 'Back to memberships', memberships: 'Organization memberships', qualification: 'Membership qualification', entitlements: 'Bulletin download entitlements', grant: 'Grant', revoke: 'Revoke', createQualification: 'Create pending qualification', approve: 'Approve', active: 'Active', absent: 'Not granted', cancel: 'Cancel', recorded: 'The change was saved and recorded in the audit log.', entitlementLabels: { 'bulletin.general.zh-Hant.access': 'Traditional Chinese bulletin', 'bulletin.general.zh-Hans.access': 'Simplified Chinese bulletin', 'bulletin.general.en.access': 'English bulletin' } },
  ja: { back: '会員管理へ戻る', memberships: '所属', qualification: '会員認証', entitlements: '週報ダウンロード権限', grant: '付与', revoke: '取り消す', createQualification: '審査待ち認証を作成', approve: '承認', active: '有効', absent: '未付与', cancel: 'キャンセル', recorded: '変更は保存され、監査ログに記録されました。', entitlementLabels: { 'bulletin.general.zh-Hant.access': '繁体字週報', 'bulletin.general.zh-Hans.access': '簡体字週報', 'bulletin.general.en.access': '英語週報' } },
  ko: { back: '회원 관리로 돌아가기', memberships: '조직 소속', qualification: '회원 인증', entitlements: '주보 다운로드 권한', grant: '부여', revoke: '철회', createQualification: '대기 인증 만들기', approve: '승인', active: '유효', absent: '미부여', cancel: '취소', recorded: '변경 사항이 저장되고 감사 로그에 기록되었습니다.', entitlementLabels: { 'bulletin.general.zh-Hant.access': '번체 중국어 주보', 'bulletin.general.zh-Hans.access': '간체 중국어 주보', 'bulletin.general.en.access': '영어 주보' } },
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
  const [result, setResult] = useState('')
  const canManage = hasPermission(profile, 'memberships:manage')

  const load = useCallback(async () => {
    const [user, nextMemberships, nextQualifications, nextEntitlements] = await Promise.all([
      api.getMembershipDirectoryUser(userId), operationsApi.listMemberships({ userId }), operationsApi.listMembershipQualifications({ userId }), operationsApi.listEntitlementAssignments({ subjectId: userId }),
    ])
    setEmail(user.email); setMemberships(nextMemberships); setQualifications(nextQualifications); setEntitlements(nextEntitlements)
  }, [api, operationsApi, userId])
  useEffect(() => { void load() }, [load])

  async function mutate(action: () => Promise<unknown>) { await action(); await load(); setResult(labels.recorded) }
  const grant = (code: EntitlementCode) => mutate(() => operationsApi.createEntitlementAssignment({ subjectType: 'user', subjectId: userId, entitlementCode: code, source: 'manual_assignment', validFrom: new Date().toISOString() }, crypto.randomUUID()))
  const revoke = (item: EntitlementAssignment) => mutate(() => operationsApi.revokeEntitlementAssignment(item.id, item.version))
  const createQualification = () => mutate(() => operationsApi.createMembershipQualification({ userId, status: 'pending', validFrom: new Date().toISOString() }, crypto.randomUUID()))
  const approve = (item: MembershipQualification) => mutate(() => operationsApi.transitionMembershipQualification(item.id, item.version, 'approve'))

  return <section className="page-stack"><Link to="/memberships">{labels.back}</Link><h1>{email}</h1>
    <section><h2>{labels.memberships}</h2>{memberships.map((item) => <p key={item.id}><StatusBadge tone={item.status === 'active' ? 'success' : 'neutral'}>{item.status}</StatusBadge> {item.orgUnitId}</p>)}</section>
    {result ? <p role="status">{result}</p> : null}
    <section><div className="list-toolbar"><h2>{labels.qualification}</h2>{canManage && !qualifications.some((item) => item.status === 'pending' || item.status === 'active') ? <AlertDialog trigger={<Button>{labels.createQualification}</Button>} title={`${labels.createQualification}?`} description={email} confirmLabel={labels.createQualification} cancelLabel={labels.cancel} onConfirm={createQualification} /> : null}</div>{qualifications.map((item) => <p key={item.id}><StatusBadge tone={item.status === 'active' ? 'success' : 'warning'}>{item.status}</StatusBadge>{canManage && item.status === 'pending' ? <AlertDialog trigger={<Button size="sm">{labels.approve}</Button>} title={`${labels.approve} ${labels.qualification}?`} description={email} confirmLabel={labels.approve} cancelLabel={labels.cancel} onConfirm={() => approve(item)} /> : null}</p>)}</section>
    <section><h2>{labels.entitlements}</h2><div className="permission-list">{entitlementCodes.map((code) => { const active = entitlements.find((item) => item.entitlementCode === code && item.status === 'active'); const name = labels.entitlementLabels[code]; return <div key={code}><strong>{name}</strong> <StatusBadge tone={active ? 'success' : 'neutral'}>{active ? labels.active : labels.absent}</StatusBadge> {canManage ? active ? <AlertDialog trigger={<Button size="sm" variant="danger" aria-label={`${labels.revoke} ${name}`}>{labels.revoke}</Button>} title={`${labels.revoke} ${name}?`} description={email} confirmLabel={labels.revoke} cancelLabel={labels.cancel} confirmVariant="danger" onConfirm={() => revoke(active)} /> : <AlertDialog trigger={<Button size="sm" aria-label={`${labels.grant} ${name}`}>{labels.grant}</Button>} title={`${labels.grant} ${name}?`} description={email} confirmLabel={labels.grant} cancelLabel={labels.cancel} onConfirm={() => grant(code)} /> : null}</div> })}</div></section>
  </section>
}
