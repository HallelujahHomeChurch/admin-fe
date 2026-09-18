import { Button, DataTableFrame, StatusBadge } from '@hallelujahhomechurch/ui'
import { ArrowRight } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { AdminUserPicker } from '../../components/AdminUserPicker'
import type { ChurchUnit, Membership } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

const copy = {
  'zh-Hant': { title: '會員管理', description: '管理會員資格、家園歸屬、週報權益與組織責任。使用者不需要先加入家園，也可以建立會員資料。', select: '選擇使用者', selectPlaceholder: '以姓名或電子郵件搜尋', open: '管理會員', assignments: '現有家園歸屬', person: '會員', unit: '主要歸屬', additional: '其他歸屬', status: '狀態', active: '有效', inactive: '非有效', none: '尚無家園歸屬', empty: '目前沒有家園歸屬。請先選擇使用者來建立會員資料。', count: '筆會員歸屬', loadError: '無法載入會員資料。', retry: '重試' },
  'zh-Hans': { title: '会员管理', description: '管理会员资格、家园归属、周报权益与组织责任。用户不需要先加入家园，也可以建立会员资料。', select: '选择用户', selectPlaceholder: '以姓名或电子邮件搜索', open: '管理会员', assignments: '现有家园归属', person: '会员', unit: '主要归属', additional: '其他归属', status: '状态', active: '有效', inactive: '非有效', none: '尚无家园归属', empty: '目前没有家园归属。请先选择用户来建立会员资料。', count: '笔会员归属', loadError: '无法加载会员资料。', retry: '重试' },
  en: { title: 'Memberships', description: 'Manage membership qualification, organization memberships, bulletin benefits, and scoped responsibilities. A user can have a member profile before joining a home.', select: 'Select user', selectPlaceholder: 'Search by name or email', open: 'Manage member', assignments: 'Current organization memberships', person: 'Member', unit: 'Primary membership', additional: 'Other memberships', status: 'Status', active: 'Active', inactive: 'Inactive', none: 'No organization membership', empty: 'No organization memberships yet. Select a user to start managing their member profile.', count: 'membership records', loadError: 'Unable to load memberships.', retry: 'Retry' },
  ja: { title: '会員管理', description: '会員資格、所属、週報の権利、組織上の責任を管理します。所属がなくても会員情報を作成できます。', select: 'ユーザーを選択', selectPlaceholder: '名前またはメールで検索', open: '会員を管理', assignments: '現在の所属', person: '会員', unit: '主所属', additional: 'その他の所属', status: '状態', active: '有効', inactive: '無効', none: '所属なし', empty: '所属はありません。ユーザーを選択して会員情報を管理してください。', count: '件の所属', loadError: '会員情報を読み込めません。', retry: '再試行' },
  ko: { title: '회원 관리', description: '회원 자격, 소속, 주보 혜택 및 조직 책임을 관리합니다. 소속이 없어도 회원 정보를 만들 수 있습니다.', select: '사용자 선택', selectPlaceholder: '이름 또는 이메일 검색', open: '회원 관리', assignments: '현재 소속', person: '회원', unit: '주 소속', additional: '기타 소속', status: '상태', active: '유효', inactive: '비활성', none: '소속 없음', empty: '소속이 없습니다. 사용자를 선택하여 회원 정보를 관리하세요.', count: '건의 소속', loadError: '회원 정보를 불러올 수 없습니다.', retry: '다시 시도' },
} as const

type MemberRow = { userId: string; memberships: Membership[] }

export function MembershipListPage() {
  const { api, operationsApi } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const navigate = useNavigate()
  const [memberships, setMemberships] = useState<Membership[]>([])
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [users, setUsers] = useState<Record<string, string>>({})
  const [selectedUserId, setSelectedUserId] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(false)

  const load = useCallback(async () => {
    setIsLoading(true)
    setError(false)
    try {
      const [nextMemberships, nextUnits] = await Promise.all([
        operationsApi.listMemberships({ limit: 50 }),
        operationsApi.listChurchUnits(),
      ])
      setMemberships(nextMemberships)
      setUnits(nextUnits)
      const identities = await Promise.all(
        [...new Set(nextMemberships.map((item) => item.userId))]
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

  const rows = useMemo(() => {
    const grouped = new Map<string, Membership[]>()
    memberships.forEach((membership) => grouped.set(membership.userId, [...(grouped.get(membership.userId) ?? []), membership]))
    return [...grouped].map(([userId, items]): MemberRow => ({ userId, memberships: items }))
  }, [memberships])
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]))

  return <section className="page-stack cms-list-page membership-list-page">
    <header className="page-header"><div><h1>{labels.title}</h1><p>{labels.description}</p></div></header>

    <section className="member-lookup" aria-labelledby="member-lookup-title">
      <div><h2 id="member-lookup-title">{labels.select}</h2><p>{labels.selectPlaceholder}</p></div>
      <div className="member-lookup-controls">
        <AdminUserPicker label={labels.select} placeholder={labels.selectPlaceholder} value={selectedUserId} onChange={setSelectedUserId} />
        <Button isDisabled={!selectedUserId} onPress={() => navigate(`/memberships/${encodeURIComponent(selectedUserId)}`)}>{labels.open}<ArrowRight size={16} aria-hidden="true" /></Button>
      </div>
    </section>

    <div className="list-toolbar"><h2>{labels.assignments}</h2></div>
    {error ? <div className="error-notice" role="alert"><span>{labels.loadError}</span><Button size="sm" variant="outline" onPress={() => void load()}>{labels.retry}</Button></div> : null}
    <DataTableFrame className="cms-list-frame" footer={<div className="table-static-footer">{memberships.length} {labels.count}</div>}>
      <table className="data-table membership-table" aria-busy={isLoading}>
        <thead><tr><th data-column-kind="primary">{labels.person}</th><th>{labels.unit}</th><th>{labels.additional}</th><th>{labels.status}</th><th className="data-table-actions"><span className="sr-only">{labels.open}</span></th></tr></thead>
        <tbody>
          {!isLoading && !error && rows.length === 0 ? <tr><td className="empty-table-cell" colSpan={5}>{labels.empty}</td></tr> : null}
          {rows.map(({ userId, memberships: memberAssignments }) => {
            const primary = memberAssignments.find((item) => item.isPrimary && item.status === 'active') ?? memberAssignments.find((item) => item.status === 'active') ?? memberAssignments[0]
            const activeCount = memberAssignments.filter((item) => item.status === 'active').length
            return <tr key={userId}>
              <td data-column-kind="primary"><Link to={`/memberships/${encodeURIComponent(userId)}`}><strong>{users[userId] ?? userId}</strong></Link></td>
              <td>{primary ? unitNames.get(primary.orgUnitId) ?? primary.orgUnitId : labels.none}</td>
              <td>{Math.max(0, memberAssignments.length - 1)}</td>
              <td><StatusBadge tone={activeCount ? 'success' : 'neutral'}>{activeCount ? labels.active : labels.inactive}</StatusBadge></td>
              <td className="data-table-actions"><Link className="table-edit-action" to={`/memberships/${encodeURIComponent(userId)}`}>{labels.open}</Link></td>
            </tr>
          })}
        </tbody>
      </table>
    </DataTableFrame>
  </section>
}
