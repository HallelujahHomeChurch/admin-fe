import { hasPermission as hasExactPermission } from '@hallelujahhomechurch/account-client'
import { canAccessAdmin } from '@hallelujahhomechurch/account-client/admin-access'
import type { OperationsAccessState } from '@hallelujahhomechurch/operations-client'

import type { Profile } from './api'

const scopedRoles = ['meeting_manager', 'resource_manager', 'reservation_approver'] as const
type ScopedRole = typeof scopedRoles[number]
type ScopedCapability = { global: string; scopedRole: ScopedRole }
export type AdminCapability = string | ScopedCapability

export const routeCapabilities = {
  '/content/bulletins': 'cms:bulletins:read',
  '/content/news': 'cms:news:read',
  '/content/pages': 'cms:pages:read',
  '/campaigns': 'campaigns:read',
  '/campaign-schedules': 'campaigns:read',
  '/users': 'users:read',
  '/access': 'rbac:read',
  '/oauth-clients': 'oauth:read',
  '/assets': 'assets:read',
  '/presenter/cloud': 'presenter:cloud:manage',
  '/presenter/line': 'presenter:line:manage',
  '/operations/media-sync': 'presenter:line:manage',
  '/operations/meetings': { global: 'operations:meetings:read', scopedRole: 'meeting_manager' },
  '/operations/resources': { global: 'operations:resources:read', scopedRole: 'resource_manager' },
  '/operations/reservations': { global: 'operations:reservations:read', scopedRole: 'reservation_approver' },
  '/memberships': 'memberships:read',
  '/audit': 'audit:read',
  '/data-requests': 'dsr:read',
} as const satisfies Record<string, AdminCapability>

export function hasPermission(profile: Profile | null, permission: string) {
  return profile !== null && hasExactPermission(profile.permissions ?? [], permission)
}

export function hasCapability(
  profile: Profile | null,
  capability: AdminCapability,
  operations: OperationsAccessState = { status: 'unavailable' },
) {
  if (typeof capability === 'string') return hasPermission(profile, capability)
  if (hasPermission(profile, capability.global)) return true
  return operations.status === 'available'
    && operations.snapshot.orgRoles.some(({ role }) => role === capability.scopedRole)
}

export function hasConsoleAccess(profile: Profile | null, operations: OperationsAccessState) {
  if (!profile) return false
  return hasGlobalConsoleAccess(profile)
    || operations.status === 'available' && operations.snapshot.orgRoles.some(({ role }) => (
      scopedRoles.includes(role as ScopedRole)
    ))
}

export function hasGlobalConsoleAccess(profile: Profile | null) {
  return profile !== null && canAccessAdmin(profile.permissions ?? [])
}

export function firstScopedOperationsRoute(operations: OperationsAccessState) {
  if (operations.status !== 'available') return null
  const roles = new Set(operations.snapshot.orgRoles.map(({ role }) => role))
  if (roles.has('meeting_manager')) return '/operations/meetings'
  if (roles.has('resource_manager')) return '/operations/resources'
  if (roles.has('reservation_approver')) return '/operations/reservations'
  return null
}

export function firstAuthorizedAdminRoute(
  profile: Profile | null,
  operations: OperationsAccessState,
  dsrEnabled = false,
) {
  if (hasPermission(profile, '*')) return '/'
  const routes = [
    '/content/pages', '/content/news', '/content/bulletins', '/campaigns',
    '/operations/meetings', '/operations/resources', '/operations/reservations',
    '/memberships', '/users', '/access', '/audit', '/operations/media-sync',
    ...(dsrEnabled ? ['/data-requests'] : []),
  ] as Array<keyof typeof routeCapabilities>
  return routes.find((path) => hasCapability(profile, routeCapabilities[path], operations))
    ?? firstScopedOperationsRoute(operations)
}
