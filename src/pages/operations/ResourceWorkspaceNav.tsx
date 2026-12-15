import { useEffect, useState, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { AdminPageHeader } from '../../components/patterns'
import { hasCapability, hasPermission, routeCapabilities } from '../../lib/access-control'
import { useLocale } from '../../preferences/locale-context'
import { rosterLabels } from './booking-roster-labels'
import { resourceLabels } from './resource-labels'
import { resourceListCopy } from './resource-list-copy'
import { reservationListPath, resourceListPath } from './resource-routes'
import './resource-workspace-nav.css'

function PendingReviewBadge() {
  const { operationsApi, profile, operationsAccess } = useAuth()
  const [count,setCount] = useState<number>()
  useEffect(() => {
    const controller = new AbortController()
    setCount(undefined)
    if (!('getBookingQueue' in operationsApi)) return
    void operationsApi.getBookingQueue({view:'attention',limit:1,signal:controller.signal}).then(page => {
      if (!controller.signal.aborted) setCount(page.counts.attention)
    }).catch(() => {})
    return () => controller.abort()
  }, [operationsApi, profile, operationsAccess])
  return count === undefined ? null : <span className="resource-tab-count">{count}</span>
}

interface Props {
  action?: ReactNode
  pendingCount?: number | null
}

export function ResourceWorkspaceNav({ action, pendingCount }: Props) {
  const { profile, operationsAccess } = useAuth()
  const { locale } = useLocale()
  const title = resourceLabels[locale].title
  const copy = resourceListCopy[locale]
  return <div className="resource-workspace-heading">
    <AdminPageHeader title={title} actions={action} />
    <nav className="resource-workspace-nav" aria-label={title}>
      {hasCapability(profile, routeCapabilities[resourceListPath], operationsAccess) &&
        <NavLink end to={resourceListPath}>{copy.list}</NavLink>}
      {hasCapability(profile, routeCapabilities[reservationListPath], operationsAccess) &&
        <NavLink to={reservationListPath}>{copy.review}{pendingCount === undefined ? <PendingReviewBadge /> :
          pendingCount !== null && <span className="resource-tab-count">{pendingCount}</span>}</NavLink>}
      {hasPermission(profile, 'operations:resources:write') &&
        <NavLink to={resourceListPath + '/rosters'}>{rosterLabels[locale].title}</NavLink>}
    </nav>
  </div>
}
