import { afterEach, expect, it, vi } from 'vitest'
import { firstAuthorizedAdminRoute, hasCapability, hasGlobalConsoleAccess } from '../../lib/access-control'

const receive = 'operations:secure-transfer:receive'
const profile = { id: '1', email: 'a@example.test', is_active: true, is_email_verified: true, permissions: [receive] }
afterEach(() => { vi.unstubAllEnvs() })

it('requires a live direct grant and a rollout, even for administrators', () => {
  vi.stubEnv('VITE_SECURE_TRANSFER_ENABLED', 'false')
  expect(hasCapability(profile, receive)).toBe(false)
  expect(hasGlobalConsoleAccess(profile)).toBe(false)
  vi.stubEnv('VITE_SECURE_TRANSFER_ENABLED', 'true')
  expect(hasCapability({ ...profile, permissions: ['*'] }, receive)).toBe(false)
  expect(hasCapability({ ...profile, is_active: false }, receive)).toBe(false)
  expect(hasGlobalConsoleAccess(profile)).toBe(true)
  expect(firstAuthorizedAdminRoute(profile, {status: 'unavailable'})).toBe('/secure')
})
