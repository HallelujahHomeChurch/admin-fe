import { Button, DataTableFrame, PaginationBar } from '@hallelujahhomechurch/ui'
import { Pencil, Plus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { AdminListPageLayout } from '../../components/patterns'
import { hasPermission } from '../../lib/access-control'
import type { ChurchUnit } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { OrgUnitDeleteAction } from './OrgUnitDeleteAction'

const copy = {
  'zh-Hant': { title: '組織單位', church: '教會', scope: '管理範圍', create: '單位', name: '名稱', email: 'Email', type: '類型', unit: '單位', kind: '單位種類', latestUpdate: '最新更新', actions: '操作', edit: '編輯', family: '家族', small_group: '小家', fellowship: '團契', empty: '目前沒有可管理的組織單位。', loadError: '無法載入組織單位。', retry: '重試', count: '個組織單位', previous: '上一頁', next: '下一頁' },
  'zh-Hans': { title: '组织单位', church: '教会', scope: '管理范围', create: '单位', name: '名称', email: 'Email', type: '类型', unit: '单位', kind: '单位种类', latestUpdate: '最新更新', actions: '操作', edit: '编辑', family: '家族', small_group: '小家', fellowship: '团契', empty: '目前没有可管理的组织单位。', loadError: '无法加载组织单位。', retry: '重试', count: '个组织单位', previous: '上一页', next: '下一页' },
  en: { title: 'Organization units', church: 'Church', scope: 'Managed units', create: 'Unit', name: 'Name', email: 'Email', type: 'Type', unit: 'Unit', kind: 'Unit kind', latestUpdate: 'Latest update', actions: 'Actions', edit: 'Edit', family: 'Family', small_group: 'Small group', fellowship: 'Fellowship', empty: 'No manageable organization units.', loadError: 'Unable to load organization units.', retry: 'Retry', count: 'organization units', previous: 'Previous', next: 'Next' },
  ja: { title: '組織単位', church: '教会', scope: '管理範囲', create: '組織', name: '名前', email: 'Email', type: '種類', unit: '組織', kind: '組織の種類', latestUpdate: '最終更新', actions: '操作', edit: '編集', family: '家族', small_group: '小グループ', fellowship: '団契', empty: '管理できる組織単位はありません。', loadError: '組織単位を読み込めません。', retry: '再試行', count: '組織単位', previous: '前へ', next: '次へ' },
  ko: { title: '조직 단위', church: '교회', scope: '관리 범위', create: '조직', name: '이름', email: 'Email', type: '유형', unit: '조직', kind: '조직 종류', latestUpdate: '최근 업데이트', actions: '작업', edit: '편집', family: '가족', small_group: '소그룹', fellowship: '교제 모임', empty: '관리할 수 있는 조직 단위가 없습니다.', loadError: '조직 단위를 불러올 수 없습니다.', retry: '다시 시도', count: '개 조직 단위', previous: '이전', next: '다음' },
} as const

export function OrgUnitPage() {
  const { operationsAccess, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const [searchParams] = useSearchParams()
  const [units, setUnits] = useState<ChurchUnit[]>([])
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const canCreate = hasPermission(profile, 'memberships:manage') || (operationsAccess.status === 'available' && operationsAccess.snapshot.orgRoles.some((item) => item.role === 'church_membership_manager'))
  const scopedOnly = !hasPermission(profile, 'memberships:read')
  const query = searchParams.get('q')?.trim().toLocaleLowerCase(locale) ?? ''
  useEffect(() => { setPage(1) }, [query])

  const load = useCallback(async () => {
    setLoading(true); setError(false)
    try { setUnits(await operationsApi.listChurchUnits({ includeArchived: true })) }
    catch { setError(true) } finally { setLoading(false) }
  }, [operationsApi])
  useEffect(() => { void load() }, [load])

  const managedIds = new Set(operationsAccess.status === 'available' ? [...operationsAccess.snapshot.responsibilities, ...operationsAccess.snapshot.orgRoles.filter((item) => item.role === 'church_membership_manager')].map((item) => item.orgUnit.id) : [])
  const roots = units.filter((unit) => (scopedOnly ? managedIds.has(unit.id) : unit.kind === 'church') && (!query || unit.name.toLocaleLowerCase(locale).includes(query)))
  const visible = roots.slice((page - 1) * 50, page * 50)

  return (
    <AdminListPageLayout
      className="organization-units-page"
      title={labels.title}
      countLabel={`${roots.length} ${labels.count}`}
      headerActions={canCreate ? <Link aria-label={`+ ${labels.create}`} className="hhc-button hhc-button--primary hhc-button--md" to="/memberships/organization-units/new"><Plus size={17} aria-hidden="true" />{labels.create}</Link> : null}
      toolbarLeft={<nav aria-label={labels.title} className="organization-breadcrumb"><span aria-current="page">{scopedOnly ? labels.scope : labels.church}</span></nav>}
      notices={error ? <div className="error-notice" role="alert"><span>{labels.loadError}</span><Button size="sm" variant="outline" onPress={() => void load()}>{labels.retry}</Button></div> : null}
    >
      <DataTableFrame className="cms-list-frame" footer={<PaginationBar countLabel={`${roots.length} ${labels.count}`} page={page} totalPages={Math.max(1, Math.ceil(roots.length / 50))} onPageChange={setPage} labels={{ previous: labels.previous, next: labels.next }} />}>
        <table className="data-table organization-units-table" aria-busy={loading}><thead><tr><th data-sort-excluded="organization-order">{labels.name}</th><th data-sort-excluded="organization-order">{labels.email}</th><th data-sort-excluded="organization-order">{labels.type}</th><th data-sort-excluded="organization-order">{labels.kind}</th><th data-sort-excluded="organization-order">{labels.latestUpdate}</th><th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{labels.actions}</span></th></tr></thead><tbody>
          {visible.map((unit) => <tr key={unit.id}><td data-column-kind="primary"><Link to={`/memberships/organization-units/${unit.id}`}><strong>{unit.name}</strong></Link></td><td>{unit.email ?? ''}</td><td>{labels.unit}</td><td>{labels[unit.kind]}</td><td>{formatUpdatedAt(unit.updatedAt, locale)}</td><td className="data-table-actions"><div className="table-row-actions"><Link aria-label={`${labels.edit} ${unit.name}`} className="table-icon-action" to={`/memberships/organization-units/${unit.id}`}><Pencil size={16} aria-hidden="true" /></Link><OrgUnitDeleteAction unit={unit} allowed={hasPermission(profile, '*')} onDeleted={load} /></div></td></tr>)}
          {!loading && !error && !roots.length ? <tr><td className="empty-table-cell" colSpan={6}>{labels.empty}</td></tr> : null}
        </tbody></table>
      </DataTableFrame>
    </AdminListPageLayout>
  )
}

function formatUpdatedAt(value: string | undefined, locale: string) { return value ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—' }
