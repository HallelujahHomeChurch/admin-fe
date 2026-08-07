import type { Profile } from './api'

export type AdminCapability = 'cms:read' | 'users:manage' | 'rbac:manage' | 'oauth:manage'

export const routeCapabilities = {
  '/content/bulletins': 'cms:read',
  '/content/news': 'cms:read',
  '/content/history': 'cms:read',
  '/content/videos': 'cms:read',
  '/campaigns': 'cms:read',
  '/campaign-schedules': 'cms:read',
  '/users': 'users:manage',
  '/access': 'rbac:manage',
  '/oauth-clients': 'oauth:manage',
} as const satisfies Record<string, AdminCapability>

export function hasPermission(profile: Profile | null, permission: string) {
  if (!profile) return false
  return profile.roles?.includes('admin') === true ||
    profile.permissions?.includes('*') === true ||
    profile.permissions?.includes(permission) === true
}

export function hasCapability(profile: Profile | null, capability: AdminCapability) {
  return hasPermission(profile, capability)
}

export function hasConsoleAccess(profile: Profile | null) {
  return (['cms:read', 'users:manage', 'rbac:manage', 'oauth:manage'] as const)
    .some((capability) => hasCapability(profile, capability))
}
