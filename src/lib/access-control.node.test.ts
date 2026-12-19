import type { OperationsAccessState } from '@hallelujahhomechurch/operations-client'
import { describe, expect, it } from 'vitest'

import { firstAuthorizedAdminRoute, hasCapability, hasConsoleAccess, hasPermission, hasPresenterCloudAccess, routeCapabilities } from './access-control'

const profile = (permissions: string[] = []) => ({ id: '1', email: 'a@example.test', permissions })
const scoped = (role: 'church_membership_manager' | 'meeting_manager' | 'resource_manager' | 'reservation_approver'): OperationsAccessState => ({
  status: 'available',
  snapshot: {
    memberDetailsEligible: false,
    memberships: [],
    entitlements: [],
    responsibilities: [],
    version: '1',
    orgRoles: [{
      assignmentId: '00000000-0000-0000-0000-000000000001',
      role,
      orgUnit: { id: '00000000-0000-0000-0000-000000000002', kind: 'church', name: 'Test' },
    }],
  },
})

const responsible = (): OperationsAccessState => ({
  status: 'available',
  snapshot: {
    memberDetailsEligible: false,
    memberships: [],
    entitlements: [],
    orgRoles: [],
    responsibilities: [{ responsibilityId: '00000000-0000-0000-0000-000000000003', orgUnit: { id: '00000000-0000-0000-0000-000000000002', kind: 'family', name: 'Test' } }],
    version: '1',
  },
})

describe('canonical Admin access control', () => {
  it('admits and routes a service-account reader without unrelated IAM privileges', () => {
    const user = profile(['iam:service-principals:read'])
    expect(hasConsoleAccess(user, { status: 'unavailable' })).toBe(true)
    expect(firstAuthorizedAdminRoute(user, { status: 'unavailable' })).toBe('/service-principals')
    expect(hasCapability(user, routeCapabilities['/users'])).toBe(false)
  })
	it('recognizes canonical and legacy Presenter cloud grants', () => {
		expect(hasPresenterCloudAccess([])).toBe(false)
		expect(hasPresenterCloudAccess(['presenter:cloud:manage'])).toBe(true)
		expect(hasPresenterCloudAccess(['presenter:cloud:use'])).toBe(true)
		expect(hasPresenterCloudAccess(['*'])).toBe(true)
	})
  it('maps every destination to its exact canonical requirement', () => {
    expect(routeCapabilities).toMatchObject({
      '/content/pages': 'cms:pages:read',
      '/content/news': 'cms:news:read',
      '/content/bulletins': 'cms:bulletins:read',
      '/content/bulletins/investigations': 'cms:bulletins:investigate',
      '/content/recordings/investigations': 'cms:recordings:investigate',
      '/operations/meetings': { global: 'operations:meetings:read', grantRoles: ['meeting_manager'] },
      '/operations/resources': { global: 'operations:resources:read', grantRoles: ['resource_manager'] },
      '/operations/resources/reservations': { global: 'operations:reservations:read', grantRoles: ['reservation_approver'] },
      '/memberships': { global: 'memberships:read', grantRoles: ['church_membership_manager'], responsibilities: true },
      '/audit': 'audit:read',
    })
  })

  it('does not accept removed aliases or infer sibling CMS access', () => {
    for (const removed of ['cms:read', 'cms:write', 'cms:publish', 'media-sync:manage', 'bulletin:read']) {
      expect(hasConsoleAccess(profile([removed]), { status: 'unavailable' })).toBe(false)
    }
    expect(hasCapability(profile(['cms:bulletins:read']), routeCapabilities['/content/bulletins'])).toBe(true)
    expect(hasCapability(profile(['cms:bulletins:investigate']), routeCapabilities['/content/bulletins/investigations'])).toBe(true)
    expect(hasCapability(profile(['cms:bulletins:read']), routeCapabilities['/content/bulletins/investigations'])).toBe(false)
    expect(hasConsoleAccess(profile(['cms:bulletins:investigate']), {status: 'unavailable'})).toBe(true)
    expect(hasCapability(profile(['cms:bulletins:read']), routeCapabilities['/content/news'])).toBe(false)
    expect(hasCapability(profile(['cms:bulletins:read']), routeCapabilities['/content/pages'])).toBe(false)
  })

  it.each([
    ['meeting_manager', '/operations/meetings'],
    ['resource_manager', '/operations/resources'],
    ['reservation_approver', '/operations/resources/reservations'],
  ] as const)('allows %s only into its matching scoped destination', (role, allowedPath) => {
    const operations = scoped(role)
    expect(firstAuthorizedAdminRoute(profile(), operations)).toBe(allowedPath)
    for (const path of ['/operations/meetings', '/operations/resources', '/operations/resources/reservations'] as const) {
      expect(hasCapability(profile(), routeCapabilities[path], operations)).toBe(path === allowedPath)
    }
    expect(hasCapability(profile(), routeCapabilities['/content/bulletins'], operations)).toBe(false)
    expect(hasConsoleAccess(profile(), operations)).toBe(true)
  })

  it('routes responsibility facts only to membership management', () => {
    const operations = responsible()
    expect(hasCapability(profile(), routeCapabilities['/memberships'], operations)).toBe(true)
    expect(hasCapability(profile(), routeCapabilities['/operations/meetings'], operations)).toBe(false)
    expect(hasConsoleAccess(profile(), operations)).toBe(true)
    expect(firstAuthorizedAdminRoute(profile(), operations)).toBe('/memberships')
  })

  it('keeps the church membership manager grant scoped to membership management', () => {
    const operations = scoped('church_membership_manager')
    expect(hasCapability(profile(), routeCapabilities['/memberships'], operations)).toBe(true)
    expect(hasCapability(profile(), routeCapabilities['/operations/meetings'], operations)).toBe(false)
  })

  it('fails closed while scoped access is unavailable but keeps exact global access', () => {
    expect(hasConsoleAccess(profile(), { status: 'loading' })).toBe(false)
    expect(hasConsoleAccess(profile(['audit:read']), { status: 'unavailable' })).toBe(true)
    expect(hasPermission(profile(['*']), 'audit:read')).toBe(true)
  })

  it.each(['dsr:read', 'dsr:manage'])('does not grant console access for retired %s', permission => {
    expect(hasConsoleAccess(profile([permission]), {status: 'unavailable'})).toBe(false)
    expect(firstAuthorizedAdminRoute(profile([permission]), {status: 'unavailable'})).toBeNull()
  })

  it('selects the first authorized landing route without exposing siblings', () => {
    expect(firstAuthorizedAdminRoute(profile(['*']), { status: 'unavailable' })).toBe('/')
    expect(firstAuthorizedAdminRoute(profile(['cms:bulletins:read']), { status: 'unavailable' })).toBe('/content/bulletins')
    expect(firstAuthorizedAdminRoute(profile(['cms:bulletins:investigate']), {status: 'unavailable'})).toBe('/content/bulletins/investigations')
    expect(firstAuthorizedAdminRoute(profile(['audit:read']), { status: 'unavailable' })).toBe('/audit')
    expect(firstAuthorizedAdminRoute(profile(['dsr:read']), { status: 'unavailable' }, false)).toBeNull()
    expect(firstAuthorizedAdminRoute(profile(['dsr:read']), { status: 'unavailable' }, true)).toBeNull()
  })
})

 it('restricts LINE groups to full administrators, not legacy media managers', () => {
   expect(hasCapability(profile(['presenter:line:manage']), routeCapabilities['/line-harness'])).toBe(false)
   expect(hasCapability(profile(['*']), routeCapabilities['/line-harness'])).toBe(false)
   expect(hasCapability({ ...profile(['*']), roles: ['admin'], is_active: true, is_email_verified: true }, routeCapabilities['/line-harness'])).toBe(true)
 })

it('opens registrations independently of meeting or reservation access', () => {
  const manager = profile(['operations:registrations:manage'])
  const unavailable = { status: 'unavailable' } as const
  expect(hasConsoleAccess(manager, unavailable)).toBe(true)
  expect(firstAuthorizedAdminRoute(manager, unavailable)).toBe('/operations/registrations')
  expect(hasCapability(profile(), routeCapabilities['/operations/registrations'], scoped('meeting_manager'))).toBe(false)
})

it('requires an explicit registration grant even on wildcard accounts', () => {
  const capability = routeCapabilities['/operations/registrations']
  expect(hasCapability(profile(['*']), capability)).toBe(false)
  expect(hasPermission(profile(['*']), capability)).toBe(false)
  expect(hasCapability(profile(['*', 'operations:registrations:manage']), capability)).toBe(true)
})

it('admits assigned staff to the route without authorizing module management', () => {
  const staff = profile(['operations:registrations:assigned'])
  expect(hasCapability(staff, routeCapabilities['/operations/registrations'])).toBe(true)
  expect(hasPermission(staff, 'operations:registrations:manage')).toBe(false)
})
