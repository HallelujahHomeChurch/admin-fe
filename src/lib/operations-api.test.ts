import { describe, expect, it, vi } from 'vitest'

import { OperationsApi } from './operations-api'

function result<T>(data: T, status = 200) {
  return Promise.resolve({ data, response: new Response(JSON.stringify(data), { status }) })
}

describe('OperationsApi', () => {
  it('uses the typed archived filter and quoted optimistic version', async () => {
    const raw = {
      GET: vi.fn().mockReturnValue(result([])),
      PUT: vi.fn().mockReturnValue(result({ id: 'meeting-1' })),
    }
    const api = new OperationsApi({ raw } as never)

    await api.listMeetings({ includeArchived: true })
    await api.updateMeeting('meeting-1', 3, {
      key: 'sunday', name: 'Sunday', churchUnitId: crypto.randomUUID(), venueResourceId: crypto.randomUUID(),
      timezone: 'Asia/Taipei', schedule: { type: 'weekly', daysOfWeek: [0], startTime: '10:00' },
      durationMinutes: 90, visibility: 'public',
    })

    expect(raw.GET).toHaveBeenCalledWith('/api/admin/operations/meetings', expect.objectContaining({ params: { query: { includeArchived: true } } }))
    expect(raw.PUT).toHaveBeenCalledWith('/api/admin/operations/meetings/{id}', expect.objectContaining({
      params: { path: { id: 'meeting-1' }, header: { 'If-Match': '"3"' } },
    }))
  })

  it('keeps membership, responsibility, and reservation calls on their owned admin routes', async () => {
    const raw = {
      GET: vi.fn().mockReturnValue(result([])),
      POST: vi.fn().mockReturnValue(result({ id: 'record-1', version: 2 })),
    }
    const api = new OperationsApi({ raw } as never)

    await api.listMemberships({ userId: 'user-1' })
    await api.createOrgRoleAssignment({
      userId: crypto.randomUUID(), orgUnitId: crypto.randomUUID(), role: 'meeting_manager', validFrom: '2026-09-17T00:00:00Z',
    }, 'role-key')
    await api.approveResourceReservation('reservation-1', 2)

    expect(raw.GET).toHaveBeenCalledWith('/api/admin/operations/memberships', expect.objectContaining({
      params: { query: { userId: 'user-1' } },
    }))
    expect(raw.POST).toHaveBeenCalledWith('/api/admin/operations/org-role-assignments', expect.objectContaining({
      params: { header: { 'Idempotency-Key': 'role-key' } },
    }))
    expect(raw.POST).toHaveBeenCalledWith('/api/admin/operations/resource-reservations/{reservationId}/approve', expect.objectContaining({
      params: { path: { reservationId: 'reservation-1' }, header: { 'If-Match': '"2"' } },
    }))
  })

  it('loads reference options through the selected Operations domain', async () => {
    const raw = { GET: vi.fn().mockReturnValue(result({ orgUnits: [], resources: [] })) }
    const api = new OperationsApi({ raw } as never)

    await api.getOperationOptions('meetings')

    expect(raw.GET).toHaveBeenCalledWith('/api/admin/operations/options/{domain}', {
      params: { path: { domain: 'meetings' } }, signal: undefined,
    })
  })
})
