import { it, expect } from 'vitest'
import { hasCapability, routeCapabilities } from './access-control'
it('Harness management requires canonical current Admin presentation, never a delegated permission', () => {
  const base = {
    id: 'user',
    email: 'test@example.test',
    is_active: true,
    is_email_verified: true,
  }
  expect(
    hasCapability({ ...base, roles: ['admin'], permissions: [] }, 'role:admin'),
  ).toBe(true)
  expect(
    hasCapability(
      {
        ...base,
        roles: ['member'],
        permissions: ['*', 'presenter:line:manage'],
      },
      'role:admin',
    ),
  ).toBe(false)
  expect(
    hasCapability(
      { ...base, roles: ['admin'], is_active: false },
      'role:admin',
    ),
  ).toBe(false)
  expect(routeCapabilities['/line-harness']).toBe('role:admin')
})
