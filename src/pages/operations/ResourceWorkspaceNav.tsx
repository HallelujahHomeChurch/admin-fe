import { useEffect, useState, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { AdminPageHeader } from '../../components/patterns'
import { hasCapability, hasPermission, routeCapabilities } from '../../lib/access-control'
import type { ResourceReservation } from '../../lib/operations-api'
import { useLocale } from '../../preferences/locale-context'
import { rosterLabels } from './booking-roster-labels'
import { isPendingReview } from './pending-review'
import { resourceLabels } from './resource-labels'
import { resourceListCopy } from './resource-list-copy'
import { reservationListPath, resourceListPath } from './resource-routes'
import { useReservationClock } from './useReservationClock'
import './resource-workspace-nav.css'

function PendingReviewBadge() {
  const { operationsApi, profile, operationsAccess } = useAuth()
  const [items, setItems] = useState<ResourceReservation[] | null>(null)
  const now = useReservationClock(items)
  useEffect(() => {
    const controller = new AbortController()
    setItems(null)
    void operationsApi.listResourceReservations({ signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setItems(result)
    }).catch(() => {})
    return () => controller.abort()
  }, [operationsApi, profile, operationsAccess])
  if (!items) return null
  const globalApproval = hasPermission(profile, 'operations:reservations:approve')
  return <span className="resource-tab-count">{items.filter(item => isPendingReview(item, now, globalApproval)).length}</span>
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
