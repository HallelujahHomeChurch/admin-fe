import { describe, expect, it, vi } from 'vitest'

import { MediaSyncApi, MediaSyncApiError } from './media-sync-api'

const collection = {
  id: 'collection-1',
  namespace: 'line.group.media-sync',
  name: 'Media',
  revision: 1,
  createdAt: '2026-08-16T00:00:00.000Z',
  updatedAt: '2026-08-16T00:00:00.000Z',
}

describe('MediaSyncApi', () => {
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
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}
