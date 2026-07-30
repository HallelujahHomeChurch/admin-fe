import { describe, expect, it, vi } from 'vitest'

import { AdminApi } from './api'

describe('AdminApi request cancellation', () => {
  it('passes the caller signal to user directory requests', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ users: [], total: 0, page: 1, per_page: 20 })))
    const api = new AdminApi({ baseUrl: 'https://account.example.test', fetcher })
    const controller = new AbortController()

    await api.listUsers({ signal: controller.signal })

    expect(fetcher).toHaveBeenCalledWith(
      'https://account.example.test/admin/users',
      expect.objectContaining({ signal: controller.signal }),
    )
  })
})

describe('AdminApi session bootstrap', () => {
  it('returns null only when the host has no usable refresh session', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error_code: 'ACC_AUTH_REFRESH_TOKEN_REQUIRED' }), { status: 400 }))
    const api = new AdminApi({ baseUrl: '/api/account/v1', fetcher })

    await expect(api.refreshAccessToken()).resolves.toBeNull()
  })

  it('surfaces service failures instead of starting a new login', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error_code: 'ACC_INTERNAL' }), { status: 500 }))
    const api = new AdminApi({ baseUrl: '/api/account/v1', fetcher })

    await expect(api.refreshAccessToken()).rejects.toMatchObject({ status: 500 })
  })
})

describe('AdminApi token refresh', () => {
  it('refreshes once and retries an authenticated request after a 401', async () => {
    let accessToken = 'expired'
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/admin/users')) {
        if (accessToken === 'expired') {
          return new Response(JSON.stringify({ error_code: 'ACC_AUTH_TOKEN_INVALID' }), { status: 401 })
        }
        return new Response(JSON.stringify({ users: [], total: 0, page: 1, per_page: 20 }))
      }
      if (url.endsWith('/csrf-token')) {
        return new Response(JSON.stringify({ csrf_token: 'csrf' }))
      }
      if (url.endsWith('/refresh')) {
        return new Response(JSON.stringify({ access_token: 'fresh' }))
      }
      throw new Error(`Unexpected request: ${url}`)
    })
    const api = new AdminApi({
      baseUrl: 'https://account.example.test',
      fetcher,
      getAccessToken: () => accessToken,
      setAccessToken: (token) => { accessToken = token ?? '' },
    })

    await expect(api.listUsers()).resolves.toMatchObject({ total: 0 })
    expect(accessToken).toBe('fresh')
    expect(fetcher.mock.calls.filter(([input]) => String(input).endsWith('/refresh'))).toHaveLength(1)
    expect(fetcher.mock.calls.filter(([input]) => String(input).endsWith('/admin/users'))).toHaveLength(2)
  })

  it('coalesces concurrent refresh requests', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/csrf-token')) return new Response(JSON.stringify({ csrf_token: 'csrf' }))
      if (url.endsWith('/refresh')) return new Response(JSON.stringify({ access_token: 'fresh' }))
      throw new Error(`Unexpected request: ${url}`)
    })
    const api = new AdminApi({ baseUrl: 'https://account.example.test', fetcher })

    await expect(Promise.all([api.refreshAccessToken(), api.refreshAccessToken()]))
      .resolves.toEqual(['fresh', 'fresh'])
    expect(fetcher.mock.calls.filter(([input]) => String(input).endsWith('/refresh'))).toHaveLength(1)
  })
})
