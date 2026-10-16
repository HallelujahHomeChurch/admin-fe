import { createNavigationPresentation } from '@hallelujahhomechurch/account-client'
import type { OperationsAccessState } from '@hallelujahhomechurch/operations-client'
import type { Profile } from './api'
import { canReviewEmailCorrection, hasCapability, hasGlobalConsoleAccess, hasPermission, routeCapabilities } from './access-control'

const paths = Object.keys(routeCapabilities) as Array<keyof typeof routeCapabilities>
export function createAdminNavigationPresentation() {
  return createNavigationPresentation({ key: 'hhc:navigation:admin-web', allowedIds: ['shell', '/', '/memberships/organization-units', ...paths] })
}
export function accountNavigation(profile: Profile): string[] {
  return [
    ...(hasGlobalConsoleAccess(profile) ? ['shell'] : []),
    ...(hasPermission(profile, '*') ? ['/'] : []),
    ...paths.filter(path => path === '/data-requests' ? canReviewEmailCorrection(profile) : hasCapability(profile, routeCapabilities[path])),
    ...(hasCapability(profile, routeCapabilities['/memberships']) ? ['/memberships/organization-units'] : []),
  ]
}
export function operationsNavigation(operations: OperationsAccessState): string[] {
  const ids: string[] = paths.filter(path => hasCapability(null, routeCapabilities[path], operations))
  if (ids.includes('/memberships')) ids.push('/memberships/organization-units')
  return ids.length ? ['shell', ...ids] : []
}
