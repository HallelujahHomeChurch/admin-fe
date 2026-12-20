import { Button, DataTableFrame, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { ChevronLeft, ChevronRight, Pencil, Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'

import { useAuth } from '../../auth/auth-context'
import { AdminListPageLayout } from '../../components/patterns'
import { NoFilterMatches } from '../../components/patterns/NoFilterMatches'
import { listCopy } from '../../components/patterns/list-copy'
import { NarrowTableSort } from '../../components/patterns/NarrowTableSort'
import { hasPermission } from '../../lib/access-control'
import { nextSort, type SortDirection } from '../../lib/table-sort'
import { useLocale } from '../../preferences/locale-context'
import { MemberFeatureGrantAction } from './MemberFeatureGrantAction'
import { DecisionButtons, DecisionNotice } from './MembershipDecision'
import { useMembershipReview } from './use-membership-review'
import { useMembershipPage } from './use-membership-page'
import { copy, reviewLabels } from './membership-copy'

function PageControls({ name, page, next, count, go }: {
  name: string; page: number; next?: number; count: string; go: (page: number) => void
}) {
  const { locale } = useLocale()
  const labels = copy[locale]
  return <footer className="hhc-pagination-bar">
    <div className="hhc-pagination-bar__count">{listCopy[locale].page} · {count}</div>
    <nav className="hhc-pagination-bar__navigation" aria-label={name}>
      <Button variant="ghost" aria-label={labels.previous} isDisabled={page === 1} onPress={() => go(page - 1)}><ChevronLeft aria-hidden="true" /></Button>
      <span aria-live="polite">{page}</span>
      <Button variant="ghost" aria-label={labels.next} isDisabled={!next} onPress={() => next && go(next)}><ChevronRight aria-hidden="true" /></Button>
    </nav>
  </footer>
}

export function MembershipListPage() {
  const { operationsAccess, operationsApi, profile } = useAuth()
  const { locale } = useLocale()
  const labels = copy[locale]
  const strings = listCopy[locale]
  const { queue, setQueue, origin: previous, remember, reviewed } = useMembershipReview()
  // Capture the return target only on entry, never while leaving for a detail.
  const [origin, clearOrigin] = useState(previous)
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const q = params.get('q')?.trim() || undefined
  const requested = Number(params.get('page'))
  const page = Number.isInteger(requested) && requested >= 1 && requested <= 10000 ? requested : 1
  const sort = (['displayName', 'email', 'church', 'status'] as const).find(key => params.get('sort') === key)
  const direction = params.get('direction') === 'desc' ? 'desc' : 'asc'
  const current = sort ? { key: sort, direction } as const : null
  const common = (['displayName', 'email', 'church'] as const).map(key => ({
    key, label: key === 'displayName' ? labels.member : key === 'email' ? 'Email' : labels.church,
  }))
  const columns = [...common, { key: 'status' as const, label: labels.status }]
  const canCreate = hasPermission(profile, 'memberships:manage') || (operationsAccess.status === 'available' &&
    (operationsAccess.snapshot.responsibilities.length > 0 || operationsAccess.snapshot.orgRoles.some(item => item.role === 'church_membership_manager')))
  const readDirectory = useCallback((page: number, signal: AbortSignal) => operationsApi.listMemberDirectory({
    page, limit: 50, q, sort, direction: sort ? direction : undefined,
  }, signal), [operationsApi, q, sort, direction])
  const readQueue = useCallback((page: number, signal: AbortSignal) => operationsApi.listMembershipRequestQueue({
    page, limit: 20, sort: queue.sort?.key, direction: queue.sort?.direction,
  }, signal), [operationsApi, queue.sort])

  function go(page: number) {
    const next = new URLSearchParams(params)
    if (page > 1) next.set('page', String(page))
    else next.delete('page')
    setParams(next, { replace: true })
  }
  function applySort(value: {key: typeof columns[number]['key']; direction: SortDirection}) {
    const next = new URLSearchParams(params)
    next.set('sort', value.key)
    next.set('direction', value.direction)
    next.delete('page')
    setParams(next, { replace: true })
  }
  function goQueue(page: number) { setQueue(previous => ({ ...previous, page })) }
  function sortQueue(sort: NonNullable<typeof queue.sort>) { setQueue(previous => ({ ...previous, sort, page: 1 })) }
  const directory = useMembershipPage(readDirectory, page, go)
  const pending = useMembershipPage(readQueue, queue.page, goQueue, reviewed)
  const showQueue = pending.error || pending.items.length > 0 || pending.loading
  const table = useRef<HTMLTableElement>(null)
  const path = location.pathname + location.search
  useEffect(() => {
    if (!origin || directory.loading || pending.loading || directory.error) return
    const source = new URL(origin.path, 'https://admin.invalid')
    const destination = new URL(path, source)
    for (const url of [source, destination]) url.searchParams.delete('page')
    if (source.href === destination.href) {
      const links = table.current?.querySelectorAll<HTMLAnchorElement>('a')
      const target = links && (Array.from(links).find(link => link.dataset.member === origin.id) ?? links[Math.min(origin.index, links.length - 1)])
      const element = target ?? table.current
      element?.focus({preventScroll: true})
      element?.scrollIntoView?.({block: 'nearest'})
    }
    clearOrigin(undefined)
    remember(undefined)
  }, [origin, remember, path, directory.loading, pending.loading, directory.error])

  return <AdminListPageLayout
    className={'membership-list-page' + (showQueue ? ' has-requests' : '')}
    title={labels.title}
    headerActions={<>
      <MemberFeatureGrantAction />
      {canCreate && <Link aria-label={labels.create} className="hhc-button hhc-button--primary hhc-button--md mobile-icon-action" to="/memberships/new"><Plus size={17} aria-hidden="true" /><span className="mobile-action-label">{labels.create}</span></Link>}
    </>}
    notices={<>
      <DecisionNotice />
      {showQueue && <details className="operations-editor-card" open={queue.open || pending.error}>
        <summary onClick={event => { event.preventDefault(); setQueue(old => ({ ...old, open: !old.open })) }}>
          {labels.pendingTitle}{q && ' · ' + strings.unfiltered}
        </summary>
        {pending.error ? <div className="error-notice" role="alert">{reviewLabels[locale].queueError}
          <Button size="sm" variant="outline" onPress={pending.retry}>{labels.retry}</Button></div>
        : pending.loading ? <p role="status">…</p> : <>
          <NarrowTableSort columns={common} current={queue.sort} onChange={sortQueue} />
          <DataTableFrame className="membership-request-frame" footer={<PageControls name={labels.pendingTitle} page={queue.page} count={String(pending.items.length)} next={pending.next} go={goQueue} />}>
            <table className="data-table membership-table membership-requests" aria-label={labels.pendingTitle}>
              <thead><tr>{common.map(({key, label}) => <SortableColumnHeader key={key} direction={queue.sort?.key === key ? queue.sort.direction : undefined}
                onSort={() => sortQueue(nextSort(queue.sort ?? null, key))}>{label}</SortableColumnHeader>)}
                <th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{labels.actions}</span></th>
              </tr></thead>
              <tbody>{pending.items.map(row => <tr key={row.id}>
                <td data-column-kind="primary">{row.displayName || row.email || labels.unknownMember}</td>
                <td data-label="Email" className={row.displayName ? undefined : "membership-duplicate-email"}>{row.email}</td>
                <td data-label={labels.church}>{row.churchName || labels.unknownChurch}</td>
                <td className="data-table-actions"><DecisionButtons row={row} /></td>
              </tr>)}</tbody>
            </table>
          </DataTableFrame>
        </>}
      </details>}
      {directory.error && <div className="error-notice" role="alert">{labels.loadError}
        <Button size="sm" variant="outline" onPress={directory.retry}>{labels.retry}</Button></div>}
      <NarrowTableSort columns={columns} current={current} onChange={applySort} />
    </>}>
    <DataTableFrame className="cms-list-frame" footer={!directory.loading && !directory.error &&
      <PageControls name={labels.title} page={page} count={directory.items.length + ' ' + labels.count} next={directory.next} go={go} />}>
      <table ref={table} tabIndex={-1} className="data-table membership-table" aria-label={labels.title} aria-busy={directory.loading}>
        <thead><tr>{columns.map(({key, label}) => <SortableColumnHeader key={key} direction={sort === key ? direction : undefined}
          onSort={() => applySort(nextSort(current, key))}>{label}</SortableColumnHeader>)}
          <th data-sort-excluded="detail">{labels.latestUpdate}</th><th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{labels.actions}</span></th>
        </tr></thead>
        <tbody>
          {!directory.loading && !directory.error && !directory.items.length && <tr><td className="empty-table-cell" colSpan={6}>{q ? <NoFilterMatches filters={['q']} /> : labels.empty}</td></tr>}
          {directory.items.map((member, index) => {
            const status = member.churchStatus
            const memberName = member.account?.displayName || member.account?.email || labels.unknownMember
            return <tr key={member.id}>
              <td data-column-kind="primary"><strong>{memberName}</strong></td>
              <td className={member.account?.displayName ? undefined : "membership-duplicate-email"}>{member.account?.email}</td>
              <td className={status ? undefined : "membership-empty-church"}>{member.churchName || (status ? labels.unknownChurch : labels.noChurch)}</td>
              <td><StatusBadge tone={status === 'active' ? 'success' : status === 'pending' ? 'warning' : 'neutral'}>{status ? labels[status] : labels.noChurch}</StatusBadge></td>
              <td>{member.updatedAt ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(member.updatedAt)) : '—'}</td>
              <td className="data-table-actions"><Link aria-label={labels.edit + ' ' + (member.account?.email ?? memberName)}
                className="table-icon-action" data-member={member.id} to={'/memberships/' + member.id}
                onClick={event => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) remember({ path, id: member.id, index }) }}>
                <Pencil size={16} aria-hidden="true" /></Link></td>
            </tr>
          })}
        </tbody>
      </table>
    </DataTableFrame>
  </AdminListPageLayout>
}
