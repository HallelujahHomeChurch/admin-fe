import { hasPermission as hasExactPermission } from '@hallelujahhomechurch/account-client'
import { canAccessAdmin } from '@hallelujahhomechurch/account-client/admin-access'
import type { OperationsAccessState } from '@hallelujahhomechurch/operations-client'

import type { Profile } from './api'
import { recordingTraceEnabled } from '../auth/runtime-config'

const membershipGrantRoles = ['church_membership_manager'] as const
const operationsScopedRoles = ['meeting_manager', 'resource_manager', 'reservation_approver'] as const
const scopedRoles = [...membershipGrantRoles, ...operationsScopedRoles] as const
type ScopedRole = typeof scopedRoles[number]
type ScopedCapability = { global: string; grantRoles?: readonly ScopedRole[]; responsibilities?: boolean }
export type AdminCapability = string | ScopedCapability | { fellowshipResponsibility: true }

export const routeCapabilities = {
 '/operations/service': { fellowshipResponsibility: true },
  '/content/bulletins': 'cms:bulletins:read',
  '/content/recordings': 'cms:recordings:read',
  '/content/recordings/investigations': 'cms:recordings:investigate',
  '/content/bulletins/investigations': 'cms:bulletins:investigate',
  '/content/news': 'cms:news:read',
  '/content/pages': 'cms:pages:read',
  '/campaigns': 'campaigns:read',
  '/campaign-schedules': 'campaigns:read',
  '/users': 'users:read',
  '/access': 'rbac:read',
  '/service-principals': 'iam:service-principals:read',
  '/oauth-clients': 'oauth:read',
  '/assets': 'assets:read',
  '/presenter/cloud': 'presenter:cloud:manage',
  '/presenter/line': 'presenter:line:manage',
  '/operations/media-sync': 'presenter:line:manage',
  '/operations/meetings': { global: 'operations:meetings:read', grantRoles: ['meeting_manager'] },
  '/operations/resources': { global: 'operations:resources:read', grantRoles: ['resource_manager'] },
  '/operations/reservations': { global: 'operations:reservations:read', grantRoles: ['reservation_approver'] },
  '/memberships': { global: 'memberships:read', grantRoles: membershipGrantRoles, responsibilities: true },
  '/audit': 'audit:read',
  '/data-requests': 'dsr:read',
  '/donations/sandbox': 'donations:sandbox:test',
} as const satisfies Record<string, AdminCapability>

export function hasPermission(profile: Profile | null, permission: string) {
  return profile !== null && hasExactPermission(profile.permissions ?? [], permission)
}

export function hasPresenterCloudAccess(permissions: readonly string[]) {
  return ['*', 'presenter:cloud:manage', 'presenter:cloud:use'].some((code) => permissions.includes(code))
}

export function hasCapability(
  profile: Profile | null,
  capability: AdminCapability,
  operations: OperationsAccessState = { status: 'unavailable' },
) {
  if (typeof capability === 'string') return hasPermission(profile, capability)
  if ('fellowshipResponsibility' in capability) return profile !== null && operations.status === 'available' && operations.snapshot.responsibilities.some(r=>r.orgUnit.kind==='fellowship')
  if (hasPermission(profile, capability.global)) return true
  return operations.status === 'available'
    && (Boolean(capability.responsibilities && operations.snapshot.responsibilities.length)
      || operations.snapshot.orgRoles.some(({ role }) => capability.grantRoles?.includes(role as ScopedRole)))
}

export function hasConsoleAccess(profile: Profile | null, operations: OperationsAccessState) {
  if (!profile) return false
  return hasGlobalConsoleAccess(profile)
    || operations.status === 'available' && (operations.snapshot.responsibilities.length > 0
      || operations.snapshot.orgRoles.some(({ role }) => scopedRoles.includes(role as ScopedRole)))
}

export function hasGlobalConsoleAccess(profile: Profile | null) {
  return profile !== null && canAccessAdmin(profile.permissions ?? [])
}

export function firstScopedOperationsRoute(operations: OperationsAccessState) {
  if (operations.status !== 'available') return null
  const roles = new Set(operations.snapshot.orgRoles.map(({ role }) => role))
  if (operations.snapshot.responsibilities.length || roles.has('church_membership_manager')) return '/memberships'
  if (roles.has('meeting_manager')) return '/operations/meetings'
  if (roles.has('resource_manager')) return '/operations/resources'
  if (roles.has('reservation_approver')) return '/operations/reservations'
  return null
}

export function firstAuthorizedAdminRoute(
  profile: Profile | null,
  operations: OperationsAccessState,
  dsrEnabled = false,
  donationSandboxEnabled = false,
  serviceDutiesEnabled = false,
) {
  if (hasPermission(profile, '*')) return '/'
  const routes = [
    ...(serviceDutiesEnabled ? ['/operations/service'] : []),
    '/content/pages', '/content/news', '/content/bulletins', '/content/recordings', ...(recordingTraceEnabled ? ['/content/recordings/investigations'] : []), '/content/bulletins/investigations', '/campaigns',
    '/operations/meetings', '/operations/resources', '/operations/reservations',
    '/memberships', '/users', '/access', '/service-principals', '/audit', '/operations/media-sync',
    ...(dsrEnabled ? ['/data-requests'] : []),
    ...(donationSandboxEnabled ? ['/donations/sandbox'] : []),
  ] as Array<keyof typeof routeCapabilities>
  return routes.find((path) => hasCapability(profile, routeCapabilities[path], operations))
    ?? firstScopedOperationsRoute(operations)
}
