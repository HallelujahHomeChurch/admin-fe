import { DataTableFrame, SortableColumnHeader, StatusBadge } from '@hallelujahhomechurch/ui'
import { Building2, CalendarDays, Car, Pencil, Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { hasPermission } from '../../lib/access-control'
import type { OperationsResource } from '../../lib/operations-api'
import { nextSort, sortTableRows, type SortDirection } from '../../lib/table-sort'
import { useLocale } from '../../preferences/locale-context'
import { ResourceWorkspaceNav } from './ResourceWorkspaceNav'
import { ResourceCreateForm } from './ResourceCreatePage'
import { resourceListCopy } from './resource-list-copy'
import { OperationNotice } from './operation-feedback'
import { resourceLabels } from './resource-labels'
import { resourceListPath, resourceListSearch } from './resource-routes'
import './resource-pages.css'

const sortKeys = ['name', 'timezone', 'visibility', 'reservations', 'status', 'approval'] as const
let returnFocus: { listKey: string; elementId: string } | undefined

export function ResourceListPage() {
  const { operationsApi, profile } = useAuth()
  const { locale, messages } = useLocale()
  const labels = resourceLabels[locale]
  const copy = resourceListCopy[locale]
  const [createOpen, setCreateOpen] = useState(false)
  const [revision, setRevision] = useState(0)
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
  }, [operationsApi, legacyId, revision])

  if (legacyId) {
    const next = new URLSearchParams(params)
    next.delete('resource')
    return <Navigate replace to={{ pathname: resourceListPath + '/' + encodeURIComponent(legacyId), search: next.toString() }} />
  }
  const kind = params.get('kind')
  const activeKind = kind === 'venue' || kind === 'vehicle' ? kind : 'all'
  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  function status(resource: OperationsResource) {
    if (resource.status === 'paused') return copy.paused
    if (resource.status !== 'active') return messages.archivedMeetingStatus
    return resource.reservationEnabled ? labels.enabled : labels.disabled
  }
  const matchingResources = (resources ?? []).filter(item =>
    (activeKind === 'all' || item.kind === activeKind) &&
    [item.name, item.key].some(value => value.toLocaleLowerCase(locale).includes(query.toLocaleLowerCase(locale))))
  const visibleResources = sort ? sortTableRows(matchingResources, (resource) => ({
    name: resource.name, timezone: resource.timezone, visibility: labels[resource.visibility],
    reservations: Number(Boolean(resource.reservationEnabled)), status: status(resource), approval: labels[resource.approvalMode ?? 'manual'],
  })[sort.key], sort.direction, locale) : matchingResources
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
  return <section className="page-stack cms-list-page operations-resource-list">
    <ResourceWorkspaceNav action={canCreate && <Link className="hhc-button hhc-button--primary hhc-button--md"
      id="resource-create-action" state={fromList} to={resourceListPath + '/new' + listSearch}
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
        returnFocus = { listKey: location.key, elementId: 'resource-create-action' }
        if (window.matchMedia?.('(min-width: 761px)').matches) {
          event.preventDefault()
          setCreateOpen(true)
        }
      }}><Plus size={17} aria-hidden="true" />{labels.createAction}</Link>} />
    <div className="resource-directory-tools">
      <div className="resource-kind-filter" role="group" aria-label={labels.kind}>
        {(['all', 'venue', 'vehicle'] as const).map(type => <button key={type} type="button" aria-pressed={type === activeKind}
          onClick={() => setFilter('kind', type === 'all' ? '' : type)}>{type === 'all' ? copy.all : labels[type]} <span>{resources && (type === 'all' ? resources.length : resources.filter(item => item.kind === type).length)}</span></button>)}
      </div>
      <label className="resource-directory-search"><Search size={16} aria-hidden="true" />
        <input type="search" aria-label={labels.search} placeholder={copy.search} value={params.get('q') ?? ''} onChange={event => setFilter('q', event.target.value)} />
      </label>
    </div>
    <div className="resource-directory-body">
      <OperationNotice state={revision || location.state?.resourceSaved ? 'saved' : null} />
      {error && <p role="alert" className="error-notice">{labels.error}</p>}
      <DataTableFrame className="cms-list-frame"><table className="data-table resource-table" aria-busy={resources === null && !error}>
        <thead><tr>{header('name', labels.name)}{header('visibility', labels.visibility)}{header('approval', copy.rule)}{header('status', labels.status)}<th className="data-table-actions" data-sort-excluded="action">{labels.actions}</th></tr></thead>
        <tbody>{visibleResources.map(resource => {
          const path = resourceListPath + '/' + encodeURIComponent(resource.id)
          const Icon = resource.kind === 'vehicle' ? Car : Building2
          return <tr key={resource.id}>
            <td data-column-kind="primary"><div className="resource-directory-name"><Icon size={20} aria-hidden="true" />
              <div><Link {...focusReturn('resource-calendar-' + resource.id)} state={fromList} to={path + listSearch}><strong>{resource.name}</strong></Link>
                <small>{resource.key}{resource.timezone !== 'Asia/Taipei' && ' · ' + resource.timezone}</small></div></div></td>
            <td data-label={labels.visibility}>{labels[resource.visibility]}</td>
            <td data-label={copy.rule}>{labels[resource.approvalMode ?? 'manual']}</td>
            <td data-label={labels.status}>{resource.status === 'active' && resource.reservationEnabled
              ? <span className="resource-available">{status(resource)}</span>
              : <StatusBadge tone={resource.status === 'paused' ? 'warning' : 'neutral'}>{status(resource)}</StatusBadge>}</td>
            <td className="data-table-actions"><div className="table-row-actions">
              <Link className="table-icon-action" {...focusReturn('resource-schedule-' + resource.id)} aria-label={copy.schedule + ' ' + resource.name} state={fromList} to={path + listSearch}><CalendarDays size={16} /></Link>
              {(canCreate || resource.canManage) && <Link className="table-icon-action" {...focusReturn('resource-edit-' + resource.id)} aria-label={messages.edit + ' ' + resource.name} state={fromList} to={path + '/edit' + listSearch}><Pencil size={16} /></Link>}
            </div></td>
          </tr>
        })}
        {resources && !visibleResources.length && <tr><td className="empty-table-cell" colSpan={5}>{query || activeKind !== 'all' ? labels.noMatch : labels.empty}</td></tr>}
        </tbody>
      </table></DataTableFrame>
      {resources && <footer className="resource-directory-footer">{copy.total} {visibleResources.length} · GMT+8</footer>}
    </div>
    {createOpen && canCreate && <ResourceCreateForm onClose={() => setCreateOpen(false)} onSaved={() => { setCreateOpen(false); setRevision(value => value + 1) }} />}
  </section>
}
