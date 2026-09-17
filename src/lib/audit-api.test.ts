import { afterEach, expect, it, vi } from 'vitest'

import { AuditApi, AuditApiError } from './audit-api'

afterEach(() => vi.restoreAllMocks())

it('queries a redacted audit page with canonical filters', async () => {
  const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => json({ events: [], nextCursor: 'next' }))
  const api = new AuditApi({ baseUrl: 'https://admin.example.test', fetcher, getAccessToken: async () => 'token' })

  await expect(api.listEvents({
    from: '2026-09-01T00:00:00.000Z',
    to: '2026-09-08T00:00:00.000Z',
    action: 'role.assignment.created',
    outcome: 'success',
    resourceType: 'role',
  })).resolves.toEqual({ events: [], nextCursor: 'next' })

  const request = fetcher.mock.calls[0][0] as Request
  expect(request.headers.get('Authorization')).toBe('Bearer token')
  expect(request.url).toBe('https://admin.example.test/api/admin/audit/events?from=2026-09-01T00%3A00%3A00.000Z&to=2026-09-08T00%3A00%3A00.000Z&action=role.assignment.created&outcome=success&resourceType=role&limit=50')
})

it('refreshes once on 401 and never refreshes on 403', async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(json({ error: 'unauthorized' }, 401))
    .mockResolvedValueOnce(json({ events: [] }))
    .mockResolvedValueOnce(json({ error: 'forbidden' }, 403))
  const refreshAfterUnauthorized = vi.fn(async () => 'fresh-token')
  const api = new AuditApi({ baseUrl: 'https://admin.example.test', fetcher, getAccessToken: async () => 'expired-token', refreshAfterUnauthorized })
  const query = { from: '2026-09-01T00:00:00.000Z', to: '2026-09-08T00:00:00.000Z' }

  await expect(api.listEvents(query)).resolves.toEqual({ events: [] })
  expect(refreshAfterUnauthorized).toHaveBeenCalledOnce()
  expect((fetcher.mock.calls[1][0] as Request).headers.get('Authorization')).toBe('Bearer fresh-token')

  await expect(api.listEvents(query)).rejects.toMatchObject({ status: 403 })
  expect(refreshAfterUnauthorized).toHaveBeenCalledOnce()
})

it('loads one redacted event without query parameters', async () => {
  const event = fixtureEvent()
  const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => json(event))
  const api = new AuditApi({ baseUrl: 'https://admin.example.test', fetcher, getAccessToken: async () => 'token' })

  await expect(api.getEvent(event.eventId)).resolves.toEqual(event)
  expect((fetcher.mock.calls[0][0] as Request).url).toBe(`https://admin.example.test/api/admin/audit/events/${event.eventId}`)
})

it('surfaces the provider error without exposing response metadata', async () => {
  const api = new AuditApi({ baseUrl: 'https://admin.example.test', fetcher: async () => json({ error: 'audit_unavailable', secret: 'nope' }, 503), getAccessToken: async () => 'token' })
  await expect(api.listEvents({ from: '2026-09-01T00:00:00.000Z', to: '2026-09-08T00:00:00.000Z' })).rejects.toEqual(new AuditApiError(503, 'audit_unavailable'))
})

function fixtureEvent() {
  return {
    schemaVersion: 1 as const,
    eventId: '018f47d2-e5d1-4f3f-8f18-6c8e32621f71',
    occurredAt: '2026-09-01T00:00:00Z',
    requestId: 'request-1',
    sourceService: 'account-api',
    actorType: 'user' as const,
    actorId: 'user-1',
    action: 'role.assignment.created',
    category: 'authorization',
    resourceOwnerService: 'account-api',
    resourceType: 'role',
    resourceId: 'role-1',
    outcome: 'success' as const,
    severity: 'info' as const,
    metadataClassification: 'internal' as const,
    retentionClass: 'security',
    metadata: { roleId: 'role-1' },
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
