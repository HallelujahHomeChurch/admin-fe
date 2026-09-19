import { Button, DataTableFrame, StatusBadge } from '@hallelujahhomechurch/ui'
import { ArrowRight, Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { hasPermission, membershipScopedRoles } from '../../lib/access-control'
import type { ChurchUnit } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'

const copy = {
  'zh-Hant': { title: '組織單位', create: '建立', name: '教會／管理範圍', children: '下層單位', status: '狀態', active: '使用中', archived: '已封存', empty: '目前沒有可管理的組織單位。', loadError: '無法載入組織單位。', retry: '重試', count: '個組織單位' },
  'zh-Hans': { title: '组织单位', create: '建立', name: '教会／管理范围', children: '下层单位', status: '状态', active: '使用中', archived: '已封存', empty: '目前没有可管理的组织单位。', loadError: '无法加载组织单位。', retry: '重试', count: '个组织单位' },
  en: { title: 'Organization units', create: 'Create', name: 'Church / managed scope', children: 'Child units', status: 'Status', active: 'Active', archived: 'Archived', empty: 'No manageable organization units.', loadError: 'Unable to load organization units.', retry: 'Retry', count: 'organization units' },
  ja: { title: '組織単位', create: '作成', name: '教会／管理範囲', children: '下位組織', status: '状態', active: '使用中', archived: 'アーカイブ', empty: '管理できる組織単位はありません。', loadError: '組織単位を読み込めません。', retry: '再試行', count: '組織単位' },
  ko: { title: '조직 단위', create: '만들기', name: '교회 / 관리 범위', children: '하위 조직', status: '상태', active: '사용 중', archived: '보관됨', empty: '관리할 수 있는 조직 단위가 없습니다.', loadError: '조직 단위를 불러올 수 없습니다.', retry: '다시 시도', count: '개 조직 단위' },
} as const

export function OrgUnitPage() {
  const { operationsAccess, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const [searchParams] = useSearchParams()
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const canCreate = hasPermission(profile, 'memberships:manage') || (operationsAccess.status === 'available' && operationsAccess.snapshot.orgRoles.some((item) => item.role === 'church_membership_manager'))
  const scopedOnly = !hasPermission(profile, 'memberships:read')

  const load = useCallback(async () => {
    setLoading(true); setError(false)
    try { setUnits(await operationsApi.listChurchUnits({ includeArchived: true })) }
    catch { setError(true) } finally { setLoading(false) }
  }, [operationsApi])
  useEffect(() => { void load() }, [load])

  const q = searchParams.get('q')?.trim().toLocaleLowerCase(locale) ?? ''
  const managedIds = new Set(operationsAccess.status === 'available' ? operationsAccess.snapshot.orgRoles.filter((item) => membershipScopedRoles.includes(item.role as (typeof membershipScopedRoles)[number])).map((item) => item.orgUnit.id) : [])
  const roots = units.filter((unit) => (scopedOnly ? managedIds.has(unit.id) : unit.kind === 'church') && (!q || unit.name.toLocaleLowerCase(locale).includes(q)))

  return <section className="page-stack cms-list-page organization-units-page">
    <h1 className="sr-only">{labels.title}</h1>
    <div className="list-toolbar"><span />{canCreate ? <Link aria-label={labels.create} className="hhc-button hhc-button--primary hhc-button--md mobile-icon-action" to="/memberships/organization-units/new"><Plus size={17} aria-hidden="true" /><span className="mobile-action-label">{labels.create}</span></Link> : null}</div>
    {error ? <div className="error-notice" role="alert"><span>{labels.loadError}</span><Button size="sm" variant="outline" onPress={() => void load()}>{labels.retry}</Button></div> : null}
    <DataTableFrame className="cms-list-frame" footer={<div className="table-static-footer">{roots.length} {labels.count}</div>}><table className="data-table organization-units-table" aria-busy={loading}><thead><tr><th data-column-kind="primary">{labels.name}</th><th>{labels.children}</th><th>{labels.status}</th><th className="data-table-actions" /></tr></thead><tbody>
      {!loading && !error && !roots.length ? <tr><td className="empty-table-cell" colSpan={4}>{labels.empty}</td></tr> : null}
      {roots.map((root) => <tr key={root.id}><td data-column-kind="primary"><strong>{root.name}</strong></td><td>{units.filter((unit) => belongsToChurch(unit, root.id, units)).length}</td><td><StatusBadge tone={root.status === 'active' ? 'success' : 'neutral'}>{root.status === 'active' ? labels.active : labels.archived}</StatusBadge></td><td className="data-table-actions"><Link aria-label={root.name} className="table-row-action" to={`/memberships/organization-units/${root.id}`}><ArrowRight size={17} aria-hidden="true" /></Link></td></tr>)}
    </tbody></table></DataTableFrame>
  </section>
}

function belongsToChurch(unit: ChurchUnit, churchId: string, units: ChurchUnit[]) {
  const byId = new Map(units.map((item) => [item.id, item]))
  let current: ChurchUnit | undefined = unit
  while (current?.parentId) { if (current.parentId === churchId) return true; current = byId.get(current.parentId) }
  return false
}
