import type { Profile } from './api'

export type AdminCapability = 'cms:read' | 'campaigns:read' | 'users:read' | 'rbac:read' | 'media-sync:manage'

export const routeCapabilities = {
  '/content/bulletins': 'cms:read',
  '/content/news': 'cms:read',
  '/content/history': 'cms:read',
  '/content/videos': 'cms:read',
  '/content/locations': 'cms:read',
  '/content/pages': 'cms:read',
  '/site-settings': 'cms:read',
  '/campaigns': 'campaigns:read',
  '/campaign-schedules': 'campaigns:read',
  '/users': 'users:read',
  '/access': 'rbac:read',
  '/media-sync': 'media-sync:manage',
} as const satisfies Record<string, AdminCapability>

export function hasPermission(profile: Profile | null, permission: string) {
  if (!profile) return false
  if (profile.roles?.includes('admin') === true ||
    profile.permissions?.includes('*') === true ||
    profile.permissions?.includes(permission) === true) return true
  const legacyPermission = {
    'campaigns:read': 'cms:read',
    'campaigns:write': 'cms:write',
    'campaigns:send': 'cms:write',
    'users:read': 'users:manage',
    'rbac:read': 'rbac:manage',
  }[permission]
  return legacyPermission ? profile.permissions?.includes(legacyPermission) === true : false
}

export function hasCapability(profile: Profile | null, capability: AdminCapability) {
  return hasPermission(profile, capability)
}

export function hasConsoleAccess(profile: Profile | null) {
  return (['cms:read', 'campaigns:read', 'users:read', 'rbac:read', 'media-sync:manage'] as const)
    .some((capability) => hasCapability(profile, capability))
}
