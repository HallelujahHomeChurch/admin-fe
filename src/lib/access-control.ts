import { canAccessAdmin, hasAdminCapability, type AdminCapability } from '@hallelujahhomechurch/account-client'
import type { Profile } from './api'

export type { AdminCapability } from '@hallelujahhomechurch/account-client'

export const routeCapabilities = {
  '/content/bulletins': 'cms:read',
  '/content/news': 'cms:read',
  '/content/pages': 'cms:read',
  '/campaigns': 'campaigns:read',
  '/campaign-schedules': 'campaigns:read',
  '/users': 'users:read',
  '/access': 'rbac:read',
  '/media-sync': 'media-sync:manage',
  '/operations/meetings': 'cms:read',
  '/operations/media-sync': 'media-sync:manage',
  '/data-requests': 'dsr:read',
} as const satisfies Record<string, AdminCapability>

export function hasPermission(profile: Profile | null, permission: string) {
  if (!profile) return false
  // Preserve legacy profile compatibility until all supported Admin role grants are verified.
  if (profile.roles?.includes('admin') === true) return true
  return hasAdminCapability(profile.permissions ?? [], permission)
}

export function hasCapability(profile: Profile | null, capability: AdminCapability) {
  return hasPermission(profile, capability)
}

export function hasConsoleAccess(profile: Profile | null) {
  return profile !== null && canAccessAdmin(profile.permissions ?? [])
}
