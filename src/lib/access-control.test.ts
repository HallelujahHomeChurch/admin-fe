import { describe, expect, it } from 'vitest'

import { hasCapability, hasConsoleAccess, hasPermission, routeCapabilities } from './access-control'

describe('canonical Admin access control', () => {
  it('maps reader routes to their bounded read permissions', () => {
    expect(routeCapabilities['/campaigns']).toBe('campaigns:read')
    expect(routeCapabilities['/users']).toBe('users:read')
    expect(routeCapabilities['/access']).toBe('rbac:read')
    expect(routeCapabilities['/media-sync']).toBe('presenter:line:manage')
    expect(routeCapabilities['/operations/meetings']).toBe('cms:read')
    expect(routeCapabilities['/operations/media-sync']).toBe('presenter:line:manage')
    expect(routeCapabilities['/content/pages']).toBe('cms:read')
    expect(routeCapabilities).not.toHaveProperty('/content/history')
    expect(routeCapabilities).not.toHaveProperty('/content/videos')
    expect(routeCapabilities).not.toHaveProperty('/content/locations')
    expect(routeCapabilities).not.toHaveProperty('/site-settings')
    expect(routeCapabilities).not.toHaveProperty('/oauth-clients')
  })

  it('keeps legacy campaign readers compatible during migration', () => {
    expect(hasPermission({ id: '1', email: 'a', permissions: ['cms:read'] }, 'campaigns:read')).toBe(true)
    expect(hasPermission({ id: '1', email: 'a', permissions: ['cms:write'] }, 'campaigns:write')).toBe(true)
    expect(hasPermission({ id: '1', email: 'a', permissions: ['cms:write'] }, 'campaigns:send')).toBe(true)
    expect(hasPermission({ id: '1', email: 'a', permissions: ['media-sync:manage'] }, 'presenter:line:manage')).toBe(true)
  })

  it('allows every canonical reader into the console and excludes a plain user', () => {
    for (const permission of ['cms:read', 'campaigns:read', 'users:read', 'rbac:read', 'presenter:line:manage', 'media-sync:manage']) {
      expect(hasConsoleAccess({ id: '1', email: 'a', permissions: [permission] })).toBe(true)
    }
    expect(hasConsoleAccess({ id: '1', email: 'a', roles: ['user'], permissions: [] })).toBe(false)
  })

  it('gates DSR routes with only DSR permissions', () => {
    expect(routeCapabilities['/data-requests']).toBe('dsr:read')
    expect(hasCapability({ id: '1', email: 'a', permissions: ['dsr:read'] }, 'dsr:read')).toBe(true)
    expect(hasCapability({ id: '1', email: 'a', permissions: ['dsr:manage'] }, 'dsr:read')).toBe(true)
    expect(hasCapability({ id: '1', email: 'a', permissions: ['users:manage'] }, 'dsr:read')).toBe(false)
  })
})

it('uses effective grants rather than the admin role name', () => {
  const profile = {id: 'u1', email: 'a@example.test', roles: ['admin'], permissions: []}
  expect(hasPermission(profile, 'cms:read')).toBe(false)
  expect(hasConsoleAccess(profile)).toBe(false)
  expect(hasPermission({...profile, permissions: ['*']}, 'cms:read')).toBe(true)
})
