import type { OperationsAccessState } from '@hallelujahhomechurch/operations-client'
import { describe, expect, it } from 'vitest'

import { firstAuthorizedAdminRoute, hasCapability, hasConsoleAccess, hasPermission, routeCapabilities } from './access-control'

const profile = (permissions: string[] = []) => ({ id: '1', email: 'a@example.test', permissions })
const scoped = (role: 'church_membership_manager' | 'family_leader' | 'small_group_leader' | 'fellowship_leader' | 'meeting_manager' | 'resource_manager' | 'reservation_approver'): OperationsAccessState => ({
  status: 'available',
  snapshot: {
    memberships: [],
    entitlements: [],
    version: '1',
    orgRoles: [{
      assignmentId: '00000000-0000-0000-0000-000000000001',
      role,
      orgUnit: { id: '00000000-0000-0000-0000-000000000002', kind: 'church', name: 'Test' },
    }],
  },
})

describe('canonical Admin access control', () => {
  it('maps every destination to its exact canonical requirement', () => {
    expect(routeCapabilities).toMatchObject({
      '/content/pages': 'cms:pages:read',
      '/content/news': 'cms:news:read',
      '/content/bulletins': 'cms:bulletins:read',
      '/operations/meetings': { global: 'operations:meetings:read', scopedRoles: ['meeting_manager'] },
      '/operations/resources': { global: 'operations:resources:read', scopedRoles: ['resource_manager'] },
      '/operations/reservations': { global: 'operations:reservations:read', scopedRoles: ['reservation_approver'] },
      '/memberships': { global: 'memberships:read', scopedRoles: ['church_membership_manager', 'family_leader', 'small_group_leader', 'fellowship_leader'] },
      '/audit': 'audit:read',
    })
  })

  it('does not accept removed aliases or infer sibling CMS access', () => {
    for (const removed of ['cms:read', 'cms:write', 'cms:publish', 'media-sync:manage', 'bulletin:read']) {
      expect(hasConsoleAccess(profile([removed]), { status: 'unavailable' })).toBe(false)
    }
    expect(hasCapability(profile(['cms:bulletins:read']), routeCapabilities['/content/bulletins'])).toBe(true)
    expect(hasCapability(profile(['cms:bulletins:read']), routeCapabilities['/content/news'])).toBe(false)
    expect(hasCapability(profile(['cms:bulletins:read']), routeCapabilities['/content/pages'])).toBe(false)
  })

  it.each([
    ['meeting_manager', '/operations/meetings'],
    ['resource_manager', '/operations/resources'],
    ['reservation_approver', '/operations/reservations'],
  ] as const)('allows %s only into its matching scoped destination', (role, allowedPath) => {
    const operations = scoped(role)
    for (const path of ['/operations/meetings', '/operations/resources', '/operations/reservations'] as const) {
      expect(hasCapability(profile(), routeCapabilities[path], operations)).toBe(path === allowedPath)
    }
    expect(hasCapability(profile(), routeCapabilities['/content/bulletins'], operations)).toBe(false)
    expect(hasConsoleAccess(profile(), operations)).toBe(true)
  })

  it.each(['church_membership_manager', 'family_leader', 'small_group_leader', 'fellowship_leader'] as const)('routes %s only to membership management', (role) => {
    const operations = scoped(role)
    expect(hasCapability(profile(), routeCapabilities['/memberships'], operations)).toBe(true)
    expect(hasCapability(profile(), routeCapabilities['/operations/meetings'], operations)).toBe(false)
    expect(hasConsoleAccess(profile(), operations)).toBe(true)
    expect(firstAuthorizedAdminRoute(profile(), operations)).toBe('/memberships')
  })

  it('fails closed while scoped access is unavailable but keeps exact global access', () => {
    expect(hasConsoleAccess(profile(), { status: 'loading' })).toBe(false)
    expect(hasConsoleAccess(profile(['audit:read']), { status: 'unavailable' })).toBe(true)
    expect(hasPermission(profile(['*']), 'audit:read')).toBe(true)
  })

  it('selects the first authorized landing route without exposing siblings', () => {
    expect(firstAuthorizedAdminRoute(profile(['*']), { status: 'unavailable' })).toBe('/')
    expect(firstAuthorizedAdminRoute(profile(['cms:bulletins:read']), { status: 'unavailable' })).toBe('/content/bulletins')
    expect(firstAuthorizedAdminRoute(profile(['audit:read']), { status: 'unavailable' })).toBe('/audit')
    expect(firstAuthorizedAdminRoute(profile(['dsr:read']), { status: 'unavailable' }, false)).toBeNull()
    expect(firstAuthorizedAdminRoute(profile(['dsr:read']), { status: 'unavailable' }, true)).toBe('/data-requests')
  })
})
