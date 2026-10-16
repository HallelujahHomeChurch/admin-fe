import { expect, it } from 'vitest'
import { AdminCorrectionController, type CorrectionClient } from './controller'
import { canReviewEmailCorrection } from '../../lib/access-control'
import type { EmailCorrectionRequest } from '@hallelujahhomechurch/account-client'
const row: EmailCorrectionRequest = { id: 'request', kind: 'email_change', status: 'pending_approval', requestVersion: 3, expiresAt: '2026-10-23T00:00:00Z', serverTime: '2026-10-16T00:00:00Z', allowedActions: ['approve'], applicantId: 'applicant', currentEmail: 'old@example.test', newEmail: 'new@example.test', verifiedAt: '2026-10-16T00:00:00Z' }
function setup(overrides: Partial<CorrectionClient> = {}) { return new AdminCorrectionController({ capability: async () => ({ dataRequests: { emailCorrection: { enabled: true } } }), adminRequest: async () => row, adminList: async () => ({ items: [row], serverTime: row.serverTime }), approve: async () => ({ ...row, status: 'completed', requestVersion: 4, allowedActions: [] }), ...overrides } as CorrectionClient, 'reviewer') }
it('only accepts active verified human profile with exact highest permission', () => {
  expect(canReviewEmailCorrection({ id: 'id', email: 'email', permissions: ['*'], is_active: true, is_email_verified: true })).toBe(true)
  expect(canReviewEmailCorrection({ id: 'id', email: 'email', permissions: ['users:write'], is_active: true, is_email_verified: true })).toBe(false)
  expect(canReviewEmailCorrection({ id: 'id', email: 'email', permissions: ['*'] })).toBe(false)
})
it('reconciles approval response loss by exact request and never repeats approval after completion', async () => {
  let approved = 0
  const c = setup({ approve: async () => { approved++; throw new TypeError('lost') }, adminRequest: async () => approved ? { ...row, status: 'completed', requestVersion: 4, allowedActions: [] } : row })
  await c.load('request'); await c.approve(); await c.approve()
  expect(approved).toBe(1); expect(c.getSnapshot().view).toBe('completed')
})
it('does not make a failed queue read empty or discard known detail on 503', async () => {
  let fail = false
  const c = setup({ adminRequest: async () => { if (fail) throw { status: 503 }; return row } })
  await c.load('request'); fail = true; await c.load('request')
  expect(c.getSnapshot()).toMatchObject({ view: 'detail', error: 'unavailable' })
  const empty = setup({ adminList: async () => { throw { status: 503 } } }); await empty.load()
  expect(empty.getSnapshot().view).toBe('error')
})
it('removes approval after revocation and blocks own approval', async () => {
  const c = setup({ approve: async () => { throw { status: 403, code: 'ACC_CORRECTION_FORBIDDEN' } } })
  await c.load('request'); await c.approve(); expect(c.getSnapshot().view).toBe('forbidden')
  let writes = 0
  const self = setup({ adminRequest: async () => ({ ...row, applicantId: 'reviewer' }), approve: async () => { writes++; return row } })
  await self.load('request'); await self.approve(); expect(writes).toBe(0)
})
it('does not approve when disabled even if a stale row advertises approval', async () => {
  let writes = 0
  const c = setup({ capability: async () => ({ dataRequests: { emailCorrection: { enabled: false } } }), approve: async () => { writes++; return row } })
  await c.load('request'); await c.approve(); expect(writes).toBe(0)
})
