import { describe, expect, it, vi } from 'vitest'

import { createOperationsClient } from '@hallelujahhomechurch/operations-client'

import { OperationsApi } from './operations-api'

function result<T>(data: T, status = 200) {
  return Promise.resolve({ data, response: new Response(JSON.stringify(data), { status }) })
}

describe('OperationsApi', () => {
  it('serializes a vehicle and versioned policy using the published authenticated client', async () => {
    const requests: Request[] = []
    const api = new OperationsApi(createOperationsClient({
      baseUrl: 'https://test.invalid',
      getAccessToken: async () => 'test-token',
      refreshAfterUnauthorized: async () => null,
      fetcher: async (input) => {
        requests.push(new Request(input))
        return Response.json({ id: 'resource-1' })
      },
    }))
    await api.createOperationsResource({ key: 'van', name: 'Van', kind: 'vehicle', initialBookingPolicy:'designated_vehicle', timezone: 'Asia/Taipei', visibility: 'internal' }, 'request-key')
    await api.updateResourceReservationSettings('resource-1', 2, true, 'automatic')
    await api.updateResourceReservationSettings('resource-1', 3, false)
    await api.getResourceReservationSettings('resource-1',undefined,'Mary Lin')
    await api.updateResourceReservationSettings('resource-1',4,true,'automatic',{audience:'designated',designatedMemberIds:['member-1']})
    expect(requests.map((request) => request.method)).toEqual(['POST', 'PUT', 'PUT', 'GET', 'PUT'])
    expect(await requests[0].json()).toEqual({ key: 'van', name: 'Van', kind: 'vehicle', initialBookingPolicy:'designated_vehicle', timezone: 'Asia/Taipei', visibility:'internal' })
    expect(requests[0].headers.get('Idempotency-Key')).toBe('request-key')
    expect(await requests[1].json()).toEqual({ enabled: true, approvalMode: 'automatic' })
    expect(requests[1].headers.get('If-Match')).toBe('"2"')
    expect(await requests[2].json()).toEqual({ enabled: false })
    expect(new URL(requests[3].url).searchParams.get('candidateSearch')).toBe('Mary Lin')
    expect(await requests[4].json()).toEqual({enabled:true,approvalMode:'automatic',audience:'designated',designatedMemberIds:['member-1']})
  })

  it('sends one versioned roster mutation for members and multiple assets through the authenticated transport', async () => {
    const requests: Request[] = []
    const api = new OperationsApi(createOperationsClient({
      baseUrl: 'https://test.invalid', getAccessToken: async () => 'test-token', refreshAfterUnauthorized: async () => null,
      fetcher: async req => { requests.push(new Request(req)); return Response.json({ items: [], resources: [] }) },
    }))
    const input = { name: 'Drivers', memberIds: ['member'], resourceIds: ['van-a', 'van-b', 'van-c'] }
    await api.listBookingRosters()
    await api.findBookingRosterMembers('Demo Member')
    await api.getBookingRoster('test/id')
    await api.createBookingRoster(input, 'test-key')
    await api.updateBookingRoster('test/id', 3, input)
    const prefix = '/api/admin/operations/booking-rosters'
    expect(requests.map(req => [req.method, new URL(req.url).pathname])).toEqual([
      ['GET', prefix], ['GET', prefix + '/candidates'], ['GET', prefix + '/test%2Fid'], ['POST', prefix], ['PUT', prefix + '/test%2Fid'],
    ])
    expect(new URL(requests[1].url).searchParams.get('q')).toBe('Demo Member')
    expect(requests[3].headers.get('Idempotency-Key')).toBe('test-key')
    expect(requests[4].headers.get('If-Match')).toBe('"3"')
    expect(await requests[3].json()).toEqual(input)
    expect(await requests[4].json()).toEqual(input)
  })

  it('sends weekly and one-time blocks over the existing resource-scoped maintenance routes', async () => {
    const requests: Request[] = []
    const input = { resourceId: 'room', reason: 'Cleaning', startsAt: '2026-12-05T02:00:00Z', endsAt: '2026-12-05T03:00:00Z' }
    const weekly = { ...input, recurrence: 'weekly' } as const
    const api = new OperationsApi(createOperationsClient({
      baseUrl: 'https://test.invalid', getAccessToken: async () => 'test-token', refreshAfterUnauthorized: async () => null,
      fetcher: async req => {
        const request = new Request(req)
        requests.push(request)
        return Response.json(request.method === 'GET' ? [weekly, input] : weekly)
      },
    }))
    await api.createResourceMaintenanceBlock(weekly, 'weekly-key')
    await api.createResourceMaintenanceBlock(input, 'once-key')
    expect(await api.listResourceMaintenanceBlocks('room')).toEqual([weekly, input])
    await api.cancelResourceMaintenanceBlock('weekly-id', 3)
    await api.releaseMaintenanceOccurrence('weekly-id', 4, '2099-01-18')
    const route = '/api/admin/operations/resource-maintenance-blocks'
    expect(requests.map(r => [r.method, new URL(r.url).pathname])).toEqual([
      ['POST', route], ['POST', route], ['GET', route], ['POST', route + '/weekly-id/cancel'], ['POST', route + '/weekly-id/exceptions'],
    ])
    expect(new URL(requests[2].url).searchParams.get('resourceId')).toBe('room')
    expect(await requests[0].json()).toEqual(weekly)
    expect(await requests[1].json()).toEqual(input)
    expect(requests[0].headers.get('Idempotency-Key')).toBe('weekly-key')
    expect(requests[1].headers.get('Idempotency-Key')).toBe('once-key')
    expect(requests[3].headers.get('If-Match')).toBe('"3"')
    expect(requests[4].headers.get('If-Match')).toBe('"4"')
    expect(await requests[4].json()).toEqual({date:'2099-01-18'})
  })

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
      DELETE: vi.fn().mockReturnValue(result({ id: 'record-1', version: 2 })),
    }
    const api = new OperationsApi({ raw } as never)

    await api.listMembers({ memberId: 'member-1' })
    await api.createOrgRoleAssignment({
      memberId: crypto.randomUUID(), orgUnitId: crypto.randomUUID(), role: 'meeting_manager',
    }, 'role-key')
    await api.listUnitResponsibilities({ orgUnitId: 'unit-1', status: 'active' })
    await api.createUnitResponsibility({ memberId: 'member-1', orgUnitId: 'unit-1' }, 'responsibility-key')
    await api.revokeUnitResponsibility('responsibility-1', 4)
    await api.removeOrgMembership('binding-1', 5, true)
    await api.approveResourceReservation('reservation-1', 2)

    expect(raw.GET).toHaveBeenCalledWith('/api/admin/operations/members', expect.objectContaining({
      params: { query: { memberId: 'member-1' } },
    }))
    expect(raw.POST).toHaveBeenCalledWith('/api/admin/operations/org-role-assignments', expect.objectContaining({
      params: { header: { 'Idempotency-Key': 'role-key' } },
    }))
    expect(raw.GET).toHaveBeenCalledWith('/api/admin/operations/unit-responsibilities', expect.objectContaining({ params: { query: { orgUnitId: 'unit-1', status: 'active' } } }))
    expect(raw.POST).toHaveBeenCalledWith('/api/admin/operations/unit-responsibilities', expect.objectContaining({ params: { header: { 'Idempotency-Key': 'responsibility-key' } }, body: { memberId: 'member-1', orgUnitId: 'unit-1' } }))
    expect(raw.DELETE).toHaveBeenCalledWith('/api/admin/operations/unit-responsibilities/{id}', expect.objectContaining({ params: { path: { id: 'responsibility-1' }, header: { 'If-Match': '"4"' } } }))
    expect(raw.DELETE).toHaveBeenCalledWith('/api/admin/operations/org-memberships/{id}', expect.objectContaining({
      params: expect.objectContaining({ query: { endChurchMembership: true } }),
    }))
    expect(raw.DELETE).not.toHaveBeenCalledWith('/api/admin/operations/org-memberships/{id}', expect.objectContaining({ body: expect.anything() }))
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

  it('keeps account admission bound to one unit and pages its roster', async () => {
    const raw = {
      GET: vi.fn().mockReturnValue(result({ items: [], page: 2 })),
      POST: vi.fn().mockReturnValue(result([{ index: 0, status: 'completed' }])),
    }
    const api = new OperationsApi({ raw } as never)
    await api.listChurchUnitAccountCandidates('unit-1', 'a+b@example.com', 2)
    await api.listCurrentUnitMembers('unit-1', 2)
    await api.admitChurchUnitMembers('unit-1', ['account-1', 'account-2'], 'retry-key')
    expect(raw.GET).toHaveBeenCalledWith('/api/admin/operations/org-units/{id}/account-candidates', expect.objectContaining({ params: { path: { id: 'unit-1' }, query: { q: 'a+b@example.com', page: 2, limit: 20 } } }))
    expect(raw.GET).toHaveBeenCalledWith('/api/admin/operations/org-units/{id}/members', expect.objectContaining({ params: { path: { id: 'unit-1' }, query: { page: 2, limit: 50 } } }))
    expect(raw.POST).toHaveBeenCalledWith('/api/admin/operations/org-units/{id}/members/batch', expect.objectContaining({ params: { path: { id: 'unit-1' }, header: { 'Idempotency-Key': 'retry-key' } }, body: { accountUserIds: ['account-1', 'account-2'] } }))
  })

  it('sends optional admission grants through the existing batch route', async () => {
    const raw = { POST: vi.fn().mockReturnValue(result([{ index: 0, status: 'completed' }])) }
    const api = new OperationsApi({ raw } as never)
    await api.admitChurchUnitMembers('unit-1', ['account-1'], 'retry-key', ['bulletin.general.zh-Hant.access'])
    expect(raw.POST).toHaveBeenCalledWith('/api/admin/operations/org-units/{id}/members/batch', expect.objectContaining({
      params: { path: { id: 'unit-1' }, header: { 'Idempotency-Key': 'retry-key' } },
      body: { accountUserIds: ['account-1'], entitlementCodes: ['bulletin.general.zh-Hant.access'] },
    }))
  })

  it('checks effective membership for only the supplied account page', async () => {
	const raw = { POST: vi.fn().mockReturnValue(result({ accountUserIds: ['account-1'] })) }
	const api = new OperationsApi({ raw } as never)

	await expect(api.listEffectiveVerifiedMemberAccountIDs(['account-1', 'account-2'])).resolves.toEqual({ accountUserIds: ['account-1'] })
	expect(raw.POST).toHaveBeenCalledWith('/api/admin/operations/members/effective-verification', expect.objectContaining({ body: { accountUserIds: ['account-1', 'account-2'] } }))
  })
})

it('preserves snapshot idempotency keys and executes only the existing batch without body or key', async () => {
  const raw = { GET: vi.fn().mockReturnValue(result({})), POST: vi.fn().mockReturnValue(result({})) }
  const api = new OperationsApi({ raw } as never)
  const input = { entitlementCode: 'video.meeting-recordings.access' as const, audience: { kind: 'all' as const }, excludedMemberIds: ['excluded'] }
  await api.getEntitlementBatchOptions()
  await api.previewEntitlementBatch(input, 'preview-key')
  await api.getEntitlementBatch('batch-1')
  await api.listEntitlementBatchItems('batch-1', 'cursor-50')
  await api.confirmEntitlementBatch('batch-1', 3, 'confirm-key')
  await api.executeEntitlementBatch('batch-1')
  expect(raw.GET).toHaveBeenCalledWith('/api/admin/operations/entitlement-batches/options', expect.anything())
  expect(raw.POST).toHaveBeenCalledWith('/api/admin/operations/entitlement-batches/previews', { body: input, params: { header: { 'Idempotency-Key': 'preview-key' } } })
  expect(raw.GET).toHaveBeenCalledWith('/api/admin/operations/entitlement-batches/{batchId}/items', expect.objectContaining({ params: { path: { batchId: 'batch-1' }, query: { cursor: 'cursor-50', limit: 50 } } }))
  expect(raw.POST).toHaveBeenCalledWith('/api/admin/operations/entitlement-batches/{batchId}/confirm', { body: { version: 3 }, params: { path: { batchId: 'batch-1' }, header: { 'Idempotency-Key': 'confirm-key' } } })
  expect(raw.POST).toHaveBeenCalledWith('/api/admin/operations/entitlement-batches/{batchId}/execute', { params: { path: { batchId: 'batch-1' } } })
})

describe('batch candidate authority context', () => {
  it('forwards the exact feature, selected family, search and cursor with cancellation', async () => {
    const raw = { GET: vi.fn().mockReturnValue(result({ items: [], nextCursor: 'member-next' })) }
    const api = new OperationsApi({ raw } as never)
    const signal = new AbortController().signal
    const query = { entitlementCode: 'video.meeting-recordings.access' as const, audienceKind: 'members' as const, unitId: 'family', q: 'Alex', cursor: 'member-last', limit: 50 }
    expect(await api.listEntitlementBatchCandidates({ ...query, signal })).toEqual({ items: [], nextCursor: 'member-next' })
    expect(raw.GET).toHaveBeenCalledWith('/api/admin/operations/entitlement-batches/candidates', { params: { query }, signal })
  })
})

it('preserves the specific final-binding code from a real conflict response', async () => {
  const raw = { DELETE: vi.fn().mockResolvedValue({ error: { error: 'conflict', error_code: 'last_binding_requires_membership_end', message: 'Removing the final binding ends church membership' }, response: new Response(null, { status: 409 }) }) }
  const api = new OperationsApi({ raw } as never)
  await expect(api.removeOrgMembership('binding-1', 2)).rejects.toMatchObject({ status: 409, code: 'last_binding_requires_membership_end' })
})


it('reads binding summaries in one request and leaves malformed or older projections unavailable', async () => {
  const raw = { GET: vi.fn().mockReturnValue(result([{ id: 'one', collectionIds: ['a'] }, { id: 'two' }, { id: 'three', collectionIds: [2] }])) }
  const api = new OperationsApi({ raw } as never)
  const signal = new AbortController().signal
  expect(await api.listMeetingBindingSummaries(signal)).toEqual([{ id: 'one', collectionIds: ['a'] }, { id: 'two', collectionIds: undefined }, { id: 'three', collectionIds: undefined }])
  expect(raw.GET).toHaveBeenCalledOnce()
  expect(raw.GET).toHaveBeenCalledWith('/api/admin/operations/meetings', expect.objectContaining({ signal, params: { query: { includeArchived: true } } }))
})

it('sends responsible-person filtering with member search and pagination', async () => {
  const raw = { GET: vi.fn().mockReturnValue({ data: { items: [], page: 2 }, response: new Response(null, { status: 200 }) }) }
  const api = new OperationsApi({ raw } as never)
  await api.listCurrentUnitMembers('unit', 2, 'Alice', undefined, undefined, undefined, true)
  expect(raw.GET).toHaveBeenCalledWith('/api/admin/operations/org-units/{id}/members', expect.objectContaining({ params: { path: { id: 'unit' }, query: { page: 2, limit: 50, q: 'Alice', sort: undefined, direction: undefined, responsibilityOnly: true } } }))
})

it('uses the authenticated client for the authorized return photo and the independent staff decisions', async () => {
  const requests: Request[] = []
  const api = new OperationsApi(createOperationsClient({
    baseUrl:'https://test.invalid', getAccessToken:async () => 'synthetic', refreshAfterUnauthorized:async () => null,
    fetcher:async input => {
      const request = new Request(input)
      requests.push(request)
      return request.method === 'GET' ? new Response(new Uint8Array([1,2]),{headers:{'Content-Type':'image/jpeg'}}) : Response.json({id:'r'})
    },
  }))
  const blob = await api.getReturnPhoto('r')
  expect(blob.type).toBe('image/jpeg')
  expect(blob.size).toBe(2)
  await api.finishReturnAction('r','resolve-return')
  await api.finishReturnAction('r','release-return')
  expect(requests.map(request => [request.method,new URL(request.url).pathname.split('/').pop(),request.headers.get('Authorization')]))
    .toEqual([['GET','return-photo','Bearer synthetic'],['POST','resolve-return','Bearer synthetic'],['POST','release-return','Bearer synthetic']])
})

it('keeps asset manager versions, candidate search and photo cover changes scoped to the resource', async () => {
  const requests: Request[] = []
  const api = new OperationsApi(createOperationsClient({
    baseUrl: 'https://example.test', getAccessToken: async () => 'fixture', refreshAfterUnauthorized: async () => null,
    fetcher: async input => { requests.push(new Request(input)); return Response.json({}) },
  }))
  await api.findResourceManagers('van', '同工 +')
  await api.setResourceManagers('van', 3, ['staff-a','staff-b'])
  await api.setGallery('van', 4, ['second','first'], 'first')
  expect(new URL(requests[0].url).searchParams.get('q')).toBe('同工 +')
  expect(requests[1].headers.get('If-Match')).toBe('"3"')
  expect(await requests[1].json()).toEqual({accountIds:['staff-a','staff-b']})
  expect(await requests[2].json()).toEqual({version:4,photoIds:['second','first'],coverPhotoId:'first'})
})

it('uses the published client for scoped queue reads and both versioned handoff commands', async () => {
  const requests: Request[] = []
  const queue = {asOf:'2026-12-15T00:00:00Z',counts:{today:0,urgent:0,notificationFailures:0,attention:0,changes:0,all:0},items:[]}
  const api = new OperationsApi(createOperationsClient({
    baseUrl:'https://test.invalid',getAccessToken:async ()=>'fixture',refreshAfterUnauthorized:async ()=>null,
    fetcher: async input => { requests.push(new Request(input)); return Response.json(queue) },
  }))
  expect(await api.getBookingQueue({view:'changes',kind:'vehicle',limit:25,cursor:'a+b/='})).toEqual(queue)
  await api.listResourceReservations({affectedBy:'source'})
  await api.confirmHandoff('source',3,'returned_verified','first')
  await api.notifyAffected('source',3,'target',8,'second')
  expect(requests.map(request => request.cache)).toEqual(Array(4).fill('no-store'))
  expect(requests.map(r=>new URL(r.url).pathname)).toEqual(['booking-queue','resource-reservations',
    'resource-reservations/source/confirm-handoff','resource-reservations/source/notify-affected'].map(path=>'/api/admin/operations/'+path))
  expect(Object.fromEntries(new URL(requests[0].url).searchParams)).toEqual({view:'changes',kind:'vehicle',limit:'25',cursor:'a+b/='})
  expect(new URL(requests[1].url).search).toBe('?affectedBy=source')
  expect(requests.slice(2).map(r=>[r.method,r.headers.get('If-Match'),r.headers.get('Idempotency-Key')]))
    .toEqual([['POST','"3"','first'],['POST','"3"','second']])
  expect(await requests[2].json()).toEqual({reason:'returned_verified'})
  expect(await requests[3].json()).toEqual({affectedReservationId:'target',affectedVersion:8})
})

it('rejects malformed pages and mismatched scoped applications without falling back to legacy routes', async () => {
  const row = { id:'app', memberId:'member', churchOrgUnitId:'unit', version:1, allowedActions:['approve'] }
  const GET = vi.fn().mockResolvedValueOnce(await result([]))
    .mockResolvedValueOnce(await result({page:1,items:[],nextPage:2}))
    .mockResolvedValueOnce(await result({page:1,items:[row]}))
    .mockResolvedValueOnce(await result({page:1,items:[{...row,version:0}]}))
    .mockResolvedValueOnce(await result({page:1,items:[row,row]}))
  const api = new OperationsApi({raw:{GET}} as never)
  const signal = new AbortController().signal
  await expect(api.listMemberDirectory({page:1},signal)).rejects.toMatchObject({status:502})
  await expect(api.listMemberDirectory({page:1})).rejects.toMatchObject({status:502})
  await expect(api.listMembershipRequestQueue({memberId:'other'})).rejects.toMatchObject({status:502})
  await expect(api.listMembershipRequestQueue({})).rejects.toMatchObject({status:502})
  await expect(api.listMembershipRequestQueue({})).rejects.toMatchObject({status:502})
  expect(GET).toHaveBeenNthCalledWith(1,'/api/admin/operations/member-directory',{params:{query:{page:1}},signal})
  expect(GET).toHaveBeenCalledTimes(5)
})
