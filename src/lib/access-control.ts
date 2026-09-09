import { canAccessAdmin, hasAdminCapability, type AdminCapability as SharedAdminCapability } from '@hallelujahhomechurch/account-client'
import type { Profile } from './api'

export type AdminCapability = SharedAdminCapability | 'presenter:line:manage'

export const routeCapabilities = {
  '/content/bulletins': 'cms:read',
  '/content/news': 'cms:read',
  '/content/pages': 'cms:read',
  '/campaigns': 'campaigns:read',
  '/campaign-schedules': 'campaigns:read',
  '/users': 'users:read',
  '/access': 'rbac:read',
  '/media-sync': 'presenter:line:manage',
  '/operations/meetings': 'cms:read',
  '/operations/media-sync': 'presenter:line:manage',
  '/data-requests': 'dsr:read',
} as const satisfies Record<string, AdminCapability>

export function hasPermission(profile: Profile | null, permission: string) {
  if (!profile) return false
  const permissions = profile.permissions ?? []
  return hasAdminCapability(permissions, permission)
    || permission === 'presenter:line:manage' && hasAdminCapability(permissions, 'media-sync:manage')
}

export function hasCapability(profile: Profile | null, capability: AdminCapability) {
  return hasPermission(profile, capability)
}

export function hasConsoleAccess(profile: Profile | null) {
  return profile !== null && (canAccessAdmin(profile.permissions ?? []) || hasPermission(profile, 'presenter:line:manage'))
}
