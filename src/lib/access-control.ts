import type { Profile } from './api'

export type AdminCapability = 'cms:read' | 'users:manage' | 'rbac:manage' | 'oauth:manage'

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
