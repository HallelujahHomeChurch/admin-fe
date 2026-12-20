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
export type AdminCapability = string | ScopedCapability

export const routeCapabilities = {
  "/line-harness": "role:admin",
  '/content/bulletins': 'cms:bulletins:read',
  '/content/recordings': 'cms:recordings:read',
  '/content/recordings/analytics': 'cms:recordings:read',
  '/content/recordings/investigations': 'cms:recordings:investigate',
  '/content/bulletins/investigations': 'cms:bulletins:investigate',
  '/content/news': 'cms:news:read',
  '/content/pages': 'cms:pages:read',
  '/campaigns': 'campaigns:read',
  '/campaign-schedules': 'campaigns:read',
  '/users': 'users:read',
  '/data-requests': '*',
  '/access': 'rbac:read',
  '/service-principals': 'iam:service-principals:read',
  '/oauth-clients': 'oauth:read',
  '/assets': 'assets:read',
  '/presenter/cloud': 'presenter:cloud:manage',
  '/presenter/line': 'presenter:line:manage',
  '/secure': 'operations:secure-transfer:receive',
  '/operations/registrations': 'operations:registrations:manage',
  '/operations/meetings': { global: 'operations:meetings:read', grantRoles: ['meeting_manager'] },
  '/operations/resources': { global: 'operations:resources:read', grantRoles: ['resource_manager'] },
  '/operations/resources/reservations': { global: 'operations:reservations:read', grantRoles: ['reservation_approver'] },
  '/memberships': { global: 'memberships:read', grantRoles: membershipGrantRoles, responsibilities: true },
  '/audit': 'audit:read',
  '/donations/sandbox': 'donations:sandbox:test',
} as const satisfies Record<string, AdminCapability>

export function hasPermission(profile: Profile | null, permission: string) {
  if (permission === routeCapabilities['/secure']) {
    return import.meta.env.VITE_SECURE_TRANSFER_ENABLED === 'true'
      && profile?.is_active === true && profile.is_email_verified === true
      && profile.permissions?.includes(permission) === true
  }
  // Account includes the named grant for the built-in admin role. A wildcard alone is insufficient.
  if (permission === routeCapabilities['/operations/registrations']) return profile?.permissions?.includes(permission) === true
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
  if (capability === routeCapabilities['/operations/registrations'] && (profile?.annualDesk || hasHarnessAdmin(profile) || profile?.permissions?.includes('operations:registrations:assigned'))) return true
  if (capability === 'role:admin') return hasHarnessAdmin(profile)
  if (typeof capability === 'string') return hasPermission(profile, capability)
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
  return profile?.annualDesk === true || hasHarnessAdmin(profile) || hasPermission(profile, routeCapabilities['/secure'])
    || profile !== null && canAccessAdmin((profile.permissions ?? []).filter(code => code !== routeCapabilities['/secure']))
}

export function firstScopedOperationsRoute(operations: OperationsAccessState) {
  if (operations.status !== 'available') return null
  const roles = new Set(operations.snapshot.orgRoles.map(({ role }) => role))
  if (operations.snapshot.responsibilities.length || roles.has('church_membership_manager')) return '/memberships'
  if (roles.has('meeting_manager')) return '/operations/meetings'
  if (roles.has('resource_manager')) return '/operations/resources'
  if (roles.has('reservation_approver')) return '/operations/resources/reservations'
  return null
}

export function firstAuthorizedAdminRoute(
  profile: Profile | null,
  operations: OperationsAccessState,
  donationSandboxEnabled = false,
  exclude?: string,
) {
  if (hasPermission(profile, '*')) return '/'
  const routes = [
    '/content/pages', '/content/news', '/content/bulletins', '/content/recordings', ...(recordingTraceEnabled ? ['/content/recordings/investigations'] : []), '/content/bulletins/investigations', '/campaigns',
    '/operations/registrations', '/operations/meetings', '/operations/resources', '/operations/resources/reservations',
    '/memberships', '/users', '/access', '/service-principals', '/audit', '/line-harness', '/secure',
    ...(donationSandboxEnabled ? ['/donations/sandbox'] : []),
  ] as Array<keyof typeof routeCapabilities>
  return routes.find((path) => path !== exclude && hasCapability(profile, routeCapabilities[path], operations))
    ?? firstScopedOperationsRoute(operations)
}

// /me is the authenticated human user projection; missing eligibility fails closed.
export function canReviewEmailCorrection(profile: Profile | null) {
  return Boolean(profile?.is_active === true && profile.is_email_verified === true && profile.permissions?.includes('*'))
}

export function hasHarnessAdmin(profile:Profile|null){return profile?.is_active===true && profile.is_email_verified===true && profile.roles?.includes("admin")===true}
