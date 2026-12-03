import { DataTableFrame, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { Pencil, Plus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { AdminListPageLayout } from '../../components/patterns'
import { hasPermission } from '../../lib/access-control'
import type { OperationsResource } from '../../lib/operations-api'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { useLocale } from '../../preferences/locale-context'
import { rosterLabels } from './booking-roster-labels'
import { OperationNotice } from './operation-feedback'
import { resourceLabels } from './resource-labels'
import { resourceListPath, resourceListSearch } from './resource-routes'
import './resource-pages.css'

const sortKeys = ['name', 'timezone', 'visibility', 'reservations', 'status'] as const
let returnFocus: { listKey: string; elementId: string } | undefined

export function ResourceListPage() {
  const { operationsApi, profile } = useAuth()
  const { locale, messages } = useLocale()
  const labels = resourceLabels[locale]
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const legacyId = params.get('resource')
  const query = params.get('q')?.trim() ?? ''
  const listSearch = resourceListSearch(location.search)
  const fromList = { fromResourceList: true }
  const [resources, setResources] = useState<OperationsResource[] | null>(null)
  const [error, setError] = useState(false)
  const sortKey = sortKeys.find(key => key === params.get('sort'))
  const direction: SortDirection = params.get('dir') === 'desc' ? 'desc' : 'asc'
  const sort = sortKey ? { key: sortKey, direction } : null
  useEffect(() => {
    if (resources && returnFocus?.listKey === location.key) {
      document.getElementById(returnFocus.elementId)?.focus()
      returnFocus = undefined
    }
  }, [resources, location.key])
  const canCreate = hasPermission(profile, 'operations:resources:write')

  useEffect(() => {
    if (legacyId) return
    const controller = new AbortController()
    setError(false)
    setResources(null)
    void operationsApi.listOperationsResources({ signal: controller.signal }).then(items => {
      if (!controller.signal.aborted) setResources(items)
    }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [operationsApi, legacyId])

  if (legacyId) {
    const next = new URLSearchParams(params)
    next.delete('resource')
    return <Navigate replace to={{ pathname: resourceListPath + '/' + encodeURIComponent(legacyId), search: next.toString() }} />
  }
  const matchingResources = (resources ?? []).filter(item => item.name.toLocaleLowerCase(locale).includes(query.toLocaleLowerCase(locale)))
  const visibleResources = sort ? sortTableRows(matchingResources, (resource) => ({ name: resource.name, timezone: resource.timezone, visibility: labels[resource.visibility], reservations: Number(Boolean(resource.reservationEnabled)), status: messages[`${resource.status}MeetingStatus`] })[sort.key], sort.direction, locale) : matchingResources
  function header(key: typeof sortKeys[number], label: string) {
    return <SortableColumnHeader direction={sortKey === key ? direction : undefined} onSort={() => {
      const next = nextSort(sort, key)
      const search = new URLSearchParams(params)
      search.set('sort', next.key)
      search.set('dir', next.direction)
      setParams(search, { replace: true })
    }}>{label}</SortableColumnHeader>
  }
  function focusReturn(elementId: string) {
    return { id: elementId, onClick: () => { returnFocus = { listKey: location.key, elementId } } }
  }
  return (
    <AdminListPageLayout
      className="operations-resource-list"
      title={labels.title}
      countLabel={resources ? `${visibleResources.length} ${messages.items}` : undefined}
      headerActions={canCreate ? (
        <>
          <Link className="hhc-button hhc-button--secondary hhc-button--md" state={{ ...fromList, resourceSearch: location.search }} to={resourceListPath + '/rosters'}><Users size={16} aria-hidden="true" />{rosterLabels[locale].title}</Link>
          <Link className="hhc-button hhc-button--primary hhc-button--md" {...focusReturn('resource-create-action')} state={fromList} to={resourceListPath + '/new' + listSearch}><Plus size={17} aria-hidden="true" />{labels.createAction}</Link>
        </>
      ) : null}
      notices={location.state?.resourceSaved || error ? (
        <>
          <OperationNotice state={location.state?.resourceSaved ? 'saved' : null} />
          {error && <p role="alert" className="error-notice">{labels.error}</p>}
        </>
      ) : null}
    >
      <DataTableFrame className="cms-list-frame"><table className="data-table resource-table" aria-busy={resources === null && !error}>
        <thead><tr>{header('name', labels.name)}{header('timezone', labels.timezone)}{header('visibility', labels.visibility)}{header('reservations', labels.reservations)}{header('status', labels.status)}<th className="data-table-actions" data-sort-excluded="action"><span className="sr-only">{labels.actions}</span></th></tr></thead>
        <tbody>{visibleResources.map(resource => {
          const path = resourceListPath + '/' + encodeURIComponent(resource.id)
          return <tr key={resource.id}>
            <td data-column-kind="primary"><Link {...focusReturn('resource-calendar-' + resource.id)} state={fromList} to={path + listSearch}><strong>{resource.name}</strong></Link></td>
            <td data-label={labels.timezone}>{resource.timezone}</td><td data-label={labels.visibility}>{labels[resource.visibility]}</td>
            <td data-label={labels.reservations}>{resource.reservationEnabled ? labels.enabled : labels.disabled}</td>
            <td data-label={labels.status}><StatusBadge tone={resource.status === 'active' ? 'success' : resource.status === 'paused' ? 'warning' : 'neutral'}>{messages[`${resource.status}MeetingStatus`]}</StatusBadge></td>
            <td className="data-table-actions">{(canCreate || resource.canManage) && <div className="table-row-actions">
              <Link className="table-icon-action" {...focusReturn('resource-edit-' + resource.id)} aria-label={messages.edit + ' ' + resource.name} state={fromList} to={path + '/edit' + listSearch}><Pencil size={16} aria-hidden="true" /></Link>
            </div>}</td>
          </tr>
        })}
        {resources && !visibleResources.length && <tr><td className="empty-table-cell" colSpan={6}>{query ? labels.noMatch : labels.empty}</td></tr>}
        </tbody>
      </table></DataTableFrame>
    </AdminListPageLayout>
  )
}
