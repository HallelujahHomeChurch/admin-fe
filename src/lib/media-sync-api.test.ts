import { describe, expect, it, vi } from 'vitest'

import { MediaSyncApi, MediaSyncApiError } from './media-sync-api'

const collection = {
  id: 'collection-1',
  namespace: 'line.group.media-sync',
  name: 'Media',
  revision: 1,
  retentionDays: 14,
  createdAt: '2026-08-16T00:00:00.000Z',
  updatedAt: '2026-08-16T00:00:00.000Z',
}

const role = {
  id: '018f0000-0000-7000-8000-000000000002',
  type: 'role' as const,
  displayName: 'Worship Team',
}

describe('MediaSyncApi', () => {
  it('keeps collection deletion separate from exact-version binding mutations', () => {
    expect(Object.hasOwn(MediaSyncApi.prototype, 'deleteCollection')).toBe(true)
    expect(Object.hasOwn(MediaSyncApi.prototype, 'mutateBinding')).toBe(true)
  })

  it('uses only the media-sync Gateway routes with bearer, request ID, CSRF, and idempotency headers', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-1' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(collection), {
        status: 201,
        headers: { 'X-HHC-Request-ID': 'request-1' },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        subjects: [{ id: '018f0c1f-18d0-7e81-9f6f-69c456db7003', type: 'user', displayName: 'Ada Lovelace' }],
        page: 1,
        perPage: 20,
        hasMore: false,
      }), { status: 200 }))
    const api = new MediaSyncApi({
      baseUrl: '/api',
      accountApiBaseUrl: '/api/account/v1',
      fetcher,
      getAccessToken: () => 'access-token',
    })

    await expect(api.createCollection('Media', 'create-1')).resolves.toMatchObject({ id: 'collection-1' })
    await expect(api.searchAclSubjects({ subjectType: 'user', query: 'Ada', page: 1, perPage: 20 })).resolves.toMatchObject({
      subjects: [{ displayName: 'Ada Lovelace' }],
    })

    const create = fetcher.mock.calls[1][1] as RequestInit
    expect(String(fetcher.mock.calls[1][0])).toBe('/api/line/media-sync/collections')
    expect(create.method).toBe('POST')
    expect(new Headers(create.headers).get('Authorization')).toBe('Bearer access-token')
    expect(new Headers(create.headers).get('X-CSRF-Token')).toBe('csrf-1')
    expect(new Headers(create.headers).get('Idempotency-Key')).toBe('create-1')
    expect(await new Response(create.body).json()).toEqual({ name: 'Media' })
    expect(String(fetcher.mock.calls[2][0])).toBe('/api/line/media-sync/acl-subjects?subjectType=user&q=Ada&page=1&perPage=20')
    expect(new Headers((fetcher.mock.calls[2][1] as RequestInit).headers).get('Authorization')).toBe('Bearer access-token')
    expect(fetcher.mock.calls.map(([input]) => String(input)).join('\n')).not.toMatch(/\/admin\/(users|rbac)/)
  })

  it('preserves role display names and sends role UUIDs as ACL subject ids', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({ subjects: [role], page: 1, perPage: 6, hasMore: false }))
      .mockResolvedValueOnce(json({ csrf_token: 'csrf-1' }))
      .mockResolvedValueOnce(json({ collection, acl: { id: 'acl-1', collectionId: collection.id, subjectType: 'role', subjectId: role.id, permission: 'read', createdAt: '2026-08-16T00:00:00.000Z' } }))
    const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', fetcher, getAccessToken: () => 'access-token' })

    await expect(api.searchAclSubjects({ subjectType: 'role', query: '', page: 1, perPage: 6 })).resolves.toMatchObject({ subjects: [role] })
    await api.addAcl(collection.id, { subjectType: role.type, subjectId: role.id }, 'role-1')

    expect(await new Response((fetcher.mock.calls[2][1] as RequestInit).body).json()).toEqual({ subjectType: 'role', subjectId: role.id })
  })

  it('retries a protected request once with the fresh token returned by refresh', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ collections: [], hasMore: false }), {
        status: 200,
        headers: { 'X-HHC-Request-ID': 'request-2' },
      }))
    const refreshAccessToken = vi.fn(async () => 'fresh')
    const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', fetcher, getAccessToken: () => 'expired', refreshAccessToken })

    await expect(api.listCollections()).resolves.toEqual({ collections: [], hasMore: false })
    expect(refreshAccessToken).toHaveBeenCalledOnce()
    expect(refreshAccessToken).toHaveBeenCalledWith('expired')
    expect(new Headers((fetcher.mock.calls[0][1] as RequestInit).headers).get('Authorization')).toBe('Bearer expired')
    expect(new Headers((fetcher.mock.calls[1][1] as RequestInit).headers).get('Authorization')).toBe('Bearer fresh')
  })

  it('forwards bounded collection cursor and limit query parameters', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ collections: [], hasMore: false }), { status: 200 }))
    const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', fetcher, getAccessToken: () => 'access-token' })

    await api.listCollections({ cursor: 'next page', limit: 100 })

    expect(String(fetcher.mock.calls[0][0])).toBe('/api/line/media-sync/collections?cursor=next+page&limit=100')
  })

  it('preserves non-secret pending binding metadata', async () => {
    const fetcher = vi.fn().mockResolvedValue(json({
      collections: [{ collection, acls: [], binding: null, pendingBinding: { expiresAt: '2026-08-16T01:00:00.000Z' } }],
      hasMore: false,
    }))
    const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', fetcher, getAccessToken: () => 'access-token' })

    await expect(api.listCollections()).resolves.toMatchObject({
      collections: [{ binding: null, pendingBinding: { expiresAt: '2026-08-16T01:00:00.000Z' } }],
    })
  })

  it('requires and parses retention days from collection list responses', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({
        collections: [{ collection: { ...collection, retentionDays: 30 }, acls: [], binding: null, pendingBinding: null }],
        hasMore: false,
      }))
      .mockResolvedValueOnce(json({
        collections: [{ collection: { ...collection, retentionDays: undefined }, acls: [], binding: null, pendingBinding: null }],
        hasMore: false,
      }))
    const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', fetcher, getAccessToken: () => 'access-token' })

    await expect(api.listCollections()).resolves.toMatchObject({
      collections: [{ collection: { retentionDays: 30 } }],
    })
    await expect(api.listCollections()).rejects.toMatchObject({ status: 502, code: 'invalid_response' })
  })

  it('surfaces forbidden and binding-code replay responses without reflecting their body', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'forbidden', secret: 'nope' }), { status: 403 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-1' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'binding_code_already_issued' }), { status: 409 }))
    const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', fetcher, getAccessToken: () => 'access-token' })

    await expect(api.listCollections()).rejects.toMatchObject({ status: 403, code: 'forbidden' } satisfies Partial<MediaSyncApiError>)
    await expect(api.createBindingCode('collection-1', 'binding-1')).rejects.toMatchObject({
      status: 409,
      code: 'binding_code_already_issued',
    } satisfies Partial<MediaSyncApiError>)
  })

  it('encodes managed item queries for Gateway-valid underscore and hyphen IDs', async () => {
    const fetcher = vi.fn().mockResolvedValue(json({
      items: [{
        id: 'item-1',
        displayName: 'Sunday.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 1200,
        createdAt: '2026-08-18T06:30:00.000Z',
        retentionExempt: false,
      }],
      cursor: 'next page',
      hasMore: true,
    }))
    const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', fetcher, getAccessToken: () => 'access-token' })

    await expect(api.listCollectionItems('collection_one-1', {
      query: 'Sunday & hymn', cursor: 'next page', limit: 100, sort: 'name', direction: 'asc',
    })).resolves.toEqual({
      items: [{
        id: 'item-1',
        displayName: 'Sunday.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 1200,
        createdAt: '2026-08-18T06:30:00.000Z',
        retentionExempt: false,
      }],
      cursor: 'next page',
      hasMore: true,
    })

    expect(String(fetcher.mock.calls[0][0])).toBe('/api/line/media-sync/collections/collection_one-1/items?q=Sunday+%26+hymn&cursor=next+page&limit=100&sort=name&direction=asc')
  })

  it('sends exact managed mutation bodies with cached CSRF and idempotency keys', async () => {
    const managedCollection = { ...collection, retentionDays: 14 }
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({ csrf_token: 'csrf-1' }))
      .mockResolvedValueOnce(json(managedCollection))
      .mockResolvedValueOnce(json({
        id: 'item-1', displayName: 'Renamed.mp4', mimeType: 'video/mp4', sizeBytes: 1200,
        createdAt: '2026-08-18T06:30:00.000Z', retentionExempt: false,
      }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ deleted: 1, alreadyRemoved: 0 }))
      .mockResolvedValueOnce(json({
        tickets: [{ itemId: 'item-1', contentUrl: '/api/assets/content?ticket=opaque', expiresAt: futureIso(), etag: 'etag-1' }],
        unavailableItemIds: [],
      }, 201))
    const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', fetcher, getAccessToken: () => 'access-token' })

    await api.updateCollectionRetention('collection_one-1', 30, 'retention-1')
    await api.renameCollectionItem('collection_one-1', 'item_one-1', 'Renamed.mp4', 'rename-1')
    await api.setCollectionItemsRetention('collection_one-1', ['item-1'], true, 'item-retention-1')
    await api.deleteCollectionItems('collection_one-1', ['item-1'], 'delete-1')
    const tickets = await api.issueCollectionItemTickets('collection_one-1', ['item-1'])

    expect(tickets.tickets[0]?.contentUrl).toBe('/api/assets/content?ticket=opaque')
    const mutations = fetcher.mock.calls.slice(1).map(([input, init]) => ({
      url: String(input),
      headers: new Headers((init as RequestInit).headers),
      body: (init as RequestInit).body,
    }))
    expect(mutations.map(({ url }) => url)).toEqual([
      '/api/line/media-sync/collections/collection_one-1/retention',
      '/api/line/media-sync/collections/collection_one-1/items/item_one-1',
      '/api/line/media-sync/collections/collection_one-1/items/retention',
      '/api/line/media-sync/collections/collection_one-1/items/delete',
      '/api/line/media-sync/collections/collection_one-1/items/content-tickets',
    ])
    expect(mutations.map(({ headers }) => headers.get('X-CSRF-Token'))).toEqual(['csrf-1', 'csrf-1', 'csrf-1', 'csrf-1', 'csrf-1'])
    expect(mutations.map(({ headers }) => headers.get('Idempotency-Key'))).toEqual(['retention-1', 'rename-1', 'item-retention-1', 'delete-1', null])
    await expect(Promise.all(mutations.map(async ({ body }) => new Response(body).json()))).resolves.toEqual([
      { retentionDays: 30 },
      { displayName: 'Renamed.mp4' },
      { itemIds: ['item-1'], retentionExempt: true },
      { itemIds: ['item-1'] },
      { itemIds: ['item-1'] },
    ])
  })

  it('refreshes the managed item request only once after a 401', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(json({ items: [], hasMore: false }))
    const refreshAccessToken = vi.fn(async () => 'fresh')
    const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', fetcher, getAccessToken: () => 'expired', refreshAccessToken })

    await expect(api.listCollectionItems('collection-1')).resolves.toEqual({ items: [], hasMore: false })
    expect(refreshAccessToken).toHaveBeenCalledOnce()
    expect(new Headers((fetcher.mock.calls[0][1] as RequestInit).headers).get('Authorization')).toBe('Bearer expired')
    expect(new Headers((fetcher.mock.calls[1][1] as RequestInit).headers).get('Authorization')).toBe('Bearer fresh')
  })

  it('rejects malformed managed responses and keeps HTTP statuses distinguishable', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({ items: [{ id: 'item-1', contentUrl: '/api/assets/content?ticket=secret' }], hasMore: false }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'collection_not_found' }), { status: 403 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'not_found' }), { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'conflict' }), { status: 409 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
    const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', fetcher, getAccessToken: () => 'access-token' })

    await expect(api.listCollectionItems('collection-1')).rejects.toMatchObject({ status: 502, code: 'invalid_response', data: undefined })
    await expect(api.listCollectionItems('collection-1')).rejects.toMatchObject({ status: 403, code: 'forbidden', data: undefined })
    await expect(api.listCollectionItems('collection-1')).rejects.toMatchObject({ status: 404, code: 'not_found' })
    await expect(api.listCollectionItems('collection-1')).rejects.toMatchObject({ status: 409, code: 'conflict' })
    await expect(api.listCollectionItems('collection-1')).rejects.toMatchObject({ status: 429, code: 'rate_limited' })
    await expect(api.listCollectionItems('collection-1')).rejects.toMatchObject({ status: 503 })
  })

  it('rejects empty or oversized mutation selections before sending a request', async () => {
    const fetcher = vi.fn()
    const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', fetcher, getAccessToken: () => 'access-token' })

    await expect(api.deleteCollectionItems('collection-1', [], 'delete-1')).rejects.toMatchObject({ status: 400, code: 'invalid_request' })
    await expect(api.issueCollectionItemTickets('collection-1', Array.from({ length: 101 }, (_, index) => `item-${index}`))).rejects.toMatchObject({ status: 400, code: 'invalid_request' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('rejects Gateway-invalid collection and item IDs before fetching', async () => {
    const fetcher = vi.fn()
    const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', fetcher, getAccessToken: () => 'access-token' })

    await expect(api.listCollectionItems('collection / one')).rejects.toMatchObject({ status: 400, code: 'invalid_request' })
    await expect(api.renameCollectionItem('collection_one-1', 'item / one', 'Renamed.mp4', 'rename-1')).rejects.toMatchObject({ status: 400, code: 'invalid_request' })
    expect(fetcher).not.toHaveBeenCalled()
  })
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

function futureIso() {
  return new Date(Date.now() + 60_000).toISOString()
}

it('validates synchronization counts and window before exposing a read-only status response', async () => {
  const window = { from: '2026-10-15T00:00:00.000Z', until: '2026-10-16T00:00:00.000Z' }
  const data = { ...window, counts: { received: 0, processing: 0, awaiting_scan: 10, published: 40, failed: 10, cancelled: 0, tombstoned: 0 }, totalReceived: 60, lastPublishedAt: null, items: [], hasMore: false }
  const fetcher = vi.fn().mockImplementation(async () => Response.json(data))
  const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', fetcher, getAccessToken: () => 'synthetic-access' })
  const controller = new AbortController()
  await expect(api.collectionStatus('one', { ...window, signal: controller.signal })).resolves.toMatchObject({ totalReceived: 60 })
  expect(fetcher.mock.calls).toHaveLength(1)
  expect(fetcher.mock.calls[0]?.[0]).toContain('/line/media-sync/collections/one/status?')
  fetcher.mockImplementation(async () => Response.json({ ...data, totalReceived: 61 }))
  await expect(api.collectionStatus('one', window)).rejects.toThrow()
  fetcher.mockImplementation(async () => Response.json({ ...data, from: '2026-10-14T00:00:00.000Z' }))
  await expect(api.collectionStatus('one', window)).rejects.toThrow()
})

describe('media binding lifecycle API', () => {
  const id = '550e8400-e29b-41d4-a716-446655440000'
  const state = { binding: { id, version: 2, groupDisplayName: 'Synthetic group', boundAt: '2026-10-17T00:00:00+00:00', state: 'paused' }, pendingCode: null, settling: { inFlight: 1, uncertain: 2 }, blockedManualCount: 1, controlsEnabled: true }
  it('validates the current binding projection and rejects leaked or malformed fields', async () => {
    for (const value of [state, { ...state, rawGroupId: 'unexpected' }, { ...state, settling: { inFlight: -1, uncertain: 0 } }, { ...state, binding: { ...state.binding, version: '2' } }]) {
      const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', getAccessToken: () => 'token', fetcher: vi.fn().mockResolvedValue(new Response(JSON.stringify(value))) })
      if (value === state) await expect(api.bindingStatus('collection-1')).resolves.toEqual(state)
      else await expect(api.bindingStatus('collection-1')).rejects.toBeInstanceOf(MediaSyncApiError)
    }
  })
  it.each(['pause', 'resume', 'unbind', 'revoke_code'] as const)('sends exact %s proof with CSRF and a stable idempotency identity', async action => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf' }))).mockImplementation(async () => new Response(JSON.stringify({ status: 'updated', version: 3 })))
    const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', getAccessToken: () => 'token', fetcher })
    const mutation = action === 'revoke_code' ? { action, codeId: id } : { action, bindingId: id, expectedVersion: 2 }
    await api.mutateBinding('collection-1', mutation, 'same-key')
    await api.mutateBinding('collection-1', mutation, 'same-key')
    for (const [url, options] of fetcher.mock.calls.slice(1)) {
      expect(url).toBe('/api/line/media-sync/collections/collection-1/' + (action === 'revoke_code' ? 'binding-code' : `binding/${action}`))
      const request = options as RequestInit
      expect(request.method).toBe(action === 'revoke_code' ? 'DELETE' : 'POST')
      expect(new Headers(request.headers).get('Idempotency-Key')).toBe('same-key')
      expect(new Headers(request.headers).get('X-CSRF-Token')).toBe('csrf')
      expect(JSON.parse(request.body as string)).toEqual(action === 'revoke_code' ? { codeId: id } : { bindingId: id, expectedVersion: 2 })
    }
  })
})
it('nudges one work item without accepting arbitrary retry payloads', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf' }))).mockResolvedValueOnce(new Response(JSON.stringify({ status: 'updated' })))
  const api = new MediaSyncApi({ baseUrl: '/api', accountApiBaseUrl: '/api/account/v1', getAccessToken: () => 'token', fetcher })
  await api.retryWork('collection-1', '550e8400-e29b-41d4-a716-446655440000', 'retry-one')
  expect(fetcher.mock.calls[1][0]).toBe('/api/line/media-sync/collections/collection-1/work/550e8400-e29b-41d4-a716-446655440000/retry')
  expect((fetcher.mock.calls[1][1] as RequestInit).body).toBe('{}')
  await expect(api.retryWork('collection-1', 'wrong-work', 'retry-one')).rejects.toBeInstanceOf(MediaSyncApiError)
  expect(fetcher).toHaveBeenCalledTimes(2)
})
