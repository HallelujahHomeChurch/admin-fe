import { describe, expect, it, vi } from 'vitest'

import { AdminApi } from './api'

describe('service principal administration', () => {
  it('invalidates rejected CSRF without replaying issuance', async () => {
    let csrfCalls = 0
    let issues = 0
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/csrf-token')) return new Response(JSON.stringify({ csrf_token: `csrf-${++csrfCalls}` }))
      issues++
      return issues === 1 ? new Response(JSON.stringify({ error_code: 'ACC_CSRF_TOKEN_INVALID' }), { status: 403 }) : new Response(JSON.stringify({ client_secret: 'test-only' }))
    })
    const api = new AdminApi({ baseUrl: 'https://account.example.test', fetcher })
    await expect(api.createServiceCredential('principal-1')).rejects.toMatchObject({ status: 403 })
    expect(issues).toBe(1)
    await api.createServiceCredential('principal-1')
    expect({ csrfCalls, issues }).toEqual({ csrfCalls: 2, issues: 2 })
  })
  it('uses paged owner endpoints and issues a credential once without retrying an uncertain response', async () => {
    const fetcher = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).endsWith('/csrf-token')) return new Response(JSON.stringify({ csrf_token: 'csrf' }))
      if (String(url).endsWith('/credentials')) throw new TypeError('connection lost')
      return new Response(JSON.stringify({ principals: [], page: 2, per_page: 20, has_more: false }))
    })
    const api = new AdminApi({ baseUrl: 'https://account.example.test', fetcher })
    await api.listServicePrincipals(2)
    expect(fetcher).toHaveBeenCalledWith('https://account.example.test/admin/service-principals?page=2&per_page=20', expect.anything())
    await expect(api.createServiceCredential('principal-1')).rejects.toThrow('connection lost')
    expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/credentials'))).toHaveLength(1)
  })
})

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

  it('serializes user sorting only when selected', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ users: [], total: 0, page: 1, per_page: 20 })))
    const api = new AdminApi({ baseUrl: 'https://account.example.test', fetcher })

    await api.listUsers({ sort: 'email', direction: 'asc' })

    expect(fetcher).toHaveBeenCalledWith('https://account.example.test/admin/users?sort=email&direction=asc', expect.anything())
  })

  it('passes the caller signal to role directory requests', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify([])))
    const api = new AdminApi({ baseUrl: 'https://account.example.test', fetcher })
    const controller = new AbortController()

    await api.listRoles(controller.signal)

    expect(fetcher).toHaveBeenCalledWith(
      'https://account.example.test/admin/rbac/roles',
      expect.objectContaining({ signal: controller.signal }),
    )
  })
})

describe('AdminApi membership directory', () => {
  it('uses the bounded membership directory instead of IAM user detail', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ users: [], total: 0, page: 1, per_page: 20 })))
    const api = new AdminApi({ baseUrl: 'https://account.example.test', fetcher })

    await api.listMembershipDirectoryUsers({ search: 'ada', page: 1, perPage: 20 })

    expect(fetcher).toHaveBeenCalledWith(
      'https://account.example.test/admin/membership-directory/users?page=1&per_page=20&search=ada',
      expect.objectContaining({ method: 'GET' }),
    )
  })

  it('gets one encoded bounded directory identity', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ id: 'user/1', email: 'member@example.test' })))
    const api = new AdminApi({ baseUrl: 'https://account.example.test', fetcher })

    await api.getMembershipDirectoryUser('user/1')

    expect(fetcher).toHaveBeenCalledWith(
      'https://account.example.test/admin/membership-directory/users/user%2F1',
      expect.objectContaining({ method: 'GET' }),
    )
  })
})

describe('AdminApi session bootstrap', () => {
  it('issues a non-rotating access token without committing it', async () => {
    const setAccessToken = vi.fn()
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf' }), { status: 200, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'access', expires_in: 900 }), { status: 200, headers: { 'content-type': 'application/json' } }))
    const api = new AdminApi({ baseUrl: '/api/account/v1', fetcher, setAccessToken })

    await expect(api.issueAccessToken()).resolves.toBe('access')
    expect(setAccessToken).not.toHaveBeenCalled()
  })

  it('returns null only when the host has no usable refresh session', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error_code: 'ACC_AUTH_REFRESH_TOKEN_REQUIRED' }), { status: 400 }))
    const api = new AdminApi({ baseUrl: '/api/account/v1', fetcher })

    await expect(api.refreshAccessToken()).resolves.toBeNull()
  })

  it('surfaces service failures instead of starting a new login', async () => {
    let accessToken = 'existing'
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error_code: 'ACC_INTERNAL' }), { status: 500 }))
    const api = new AdminApi({
      baseUrl: '/api/account/v1',
      fetcher,
      setAccessToken: (token) => { accessToken = token ?? '' },
    })

    await expect(api.refreshAccessToken()).rejects.toMatchObject({ status: 500 })
    expect(accessToken).toBe('existing')
  })

  it('does not classify arbitrary refresh validation errors as anonymous', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error_code: 'ACC_VALIDATION_FAILED' }), { status: 400 }))
    const api = new AdminApi({ baseUrl: '/api/account/validation', fetcher })

    await expect(api.refreshAccessToken()).rejects.toMatchObject({ status: 400, code: 'ACC_VALIDATION_FAILED' })
  })
})

describe('AdminApi token refresh', () => {
  it('does not refresh or retry an authenticated request after a 403', async () => {
    const refreshAfterUnauthorized = vi.fn()
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ error_code: 'ACC_AUTH_FORBIDDEN' }), { status: 403 }))
    const api = new AdminApi({
      baseUrl: 'https://account.example.test',
      fetcher,
      getAccessToken: () => 'access-token',
      refreshAfterUnauthorized,
    })

    await expect(api.listUsers()).rejects.toMatchObject({ status: 403 })
    expect(refreshAfterUnauthorized).not.toHaveBeenCalled()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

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

  it('does not restore a token when logout wins an in-flight 401 recovery', async () => {
    let accessToken = 'expired'
    let finishRefresh!: (response: Response) => void
    const refreshResponse = new Promise<Response>((resolve) => { finishRefresh = resolve })
    const api = new AdminApi({
      baseUrl: '/api/account/v1',
      getAccessToken: () => accessToken,
      setAccessToken: (token) => { accessToken = token ?? '' },
      fetcher: async (input) => {
        const url = String(input)
        if (url.endsWith('/csrf-token')) return new Response(JSON.stringify({ csrf_token: 'csrf' }))
        if (url.endsWith('/refresh')) return refreshResponse
        return new Response(JSON.stringify({ error_code: 'ACC_AUTH_TOKEN_INVALID' }), { status: 401 })
      },
    })

    const request = api.listUsers()
    await Promise.resolve()
    accessToken = ''
    finishRefresh(new Response(JSON.stringify({ access_token: 'late-token' })))

    await expect(request).rejects.toMatchObject({ status: 401 })
    expect(accessToken).toBe('')
  })

  it('retries every concurrent request after their shared refresh succeeds', async () => {
    let accessToken = 'expired'
    let refreshCalls = 0
    let resourceCalls = 0
    const api = new AdminApi({
      baseUrl: '/api/account/v1',
      getAccessToken: () => accessToken,
      setAccessToken: (token) => { accessToken = token ?? '' },
      fetcher: async (input, init) => {
        const url = String(input)
        if (url.endsWith('/csrf-token')) return new Response(JSON.stringify({ csrf_token: 'csrf' }))
        if (url.endsWith('/refresh')) {
          refreshCalls += 1
          return new Response(JSON.stringify({ access_token: 'fresh' }))
        }
        resourceCalls += 1
        return new Headers(init?.headers).get('authorization') === 'Bearer fresh'
          ? new Response(JSON.stringify({ users: [], total: 0, page: 1, per_page: 20 }))
          : new Response(JSON.stringify({ error_code: 'ACC_AUTH_TOKEN_INVALID' }), { status: 401 })
      },
    })

    await expect(Promise.all([api.listUsers(), api.listUsers()])).resolves.toHaveLength(2)
    expect({ refreshCalls, resourceCalls, accessToken }).toEqual({
      refreshCalls: 1,
      resourceCalls: 4,
      accessToken: 'fresh',
    })
  })

  it('retries a superseded refresh once', async () => {
    let refreshCalls = 0
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/csrf-token')) return new Response(JSON.stringify({ csrf_token: 'csrf' }))
      if (url.endsWith('/refresh')) {
        refreshCalls += 1
        return refreshCalls === 1
          ? new Response(JSON.stringify({ error_code: 'ACC_AUTH_REFRESH_SUPERSEDED' }), { status: 409 })
          : new Response(JSON.stringify({ access_token: 'fresh' }))
      }
      throw new Error(`Unexpected request: ${url}`)
    })
    const api = new AdminApi({ baseUrl: 'https://account.example.test/superseded', fetcher })

    await expect(api.refreshAccessToken()).resolves.toBe('fresh')
    expect(refreshCalls).toBe(2)
  })

  it('refreshes an invalid CSRF token once', async () => {
    let csrfCalls = 0
    let mutationCalls = 0
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/csrf-token')) {
        csrfCalls += 1
        return new Response(JSON.stringify({ csrf_token: `csrf-${csrfCalls}` }))
      }
      mutationCalls += 1
      return mutationCalls === 1
        ? new Response(JSON.stringify({ error_code: 'ACC_CSRF_TOKEN_INVALID' }), { status: 403 })
        : new Response(null, { status: 204 })
    })
    const api = new AdminApi({ baseUrl: 'https://account.example.test/csrf', fetcher })

    await expect(api.setUserStatus('user-1', true)).resolves.toBeUndefined()
    expect({ csrfCalls, mutationCalls }).toEqual({ csrfCalls: 2, mutationCalls: 2 })
  })

  it('reserves forced deletion with CSRF and parses the durable state', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/csrf-token')) return new Response(JSON.stringify({ csrf_token: 'csrf' }))
      expect(input).toBe('https://account.example.test/admin/users/user%2F1')
      expect(init).toEqual(expect.objectContaining({
        method: 'DELETE',
        body: JSON.stringify({ confirmation_email: 'member@example.com' }),
      }))
      expect(new Headers(init?.headers).get('x-csrf-token')).toBe('csrf')
      return new Response(JSON.stringify({ status: 'processing', finalizeAfter: '2026-09-23T08:16:00Z' }), { status: 202 })
    })
    const api = new AdminApi({ baseUrl: 'https://account.example.test', fetcher })

    await expect(api.deleteUser('user/1', 'member@example.com')).resolves.toEqual({ status: 'processing', finalizeAfter: '2026-09-23T08:16:00Z' })
  })
})


it.each([undefined, null, 'cms:read', ['*', false]])('rejects a malformed profile permission list: %j', async (permissions) => {
  const api = new AdminApi({baseUrl: '/api/account/v1', fetcher: async () => new Response(JSON.stringify({
    id: 'u1', email: 'a@example.test', permissions
  }), {headers: {'content-type': 'application/json'}})})
  await expect(api.me()).rejects.toThrow('Invalid account permissions')
})

describe('email correction approval cancellation', () => {
  it('checks cancellation again after an uncooperative CSRF response and does not cache its token', async () => {
    const controller = new AbortController()
    let finish!: (response: Response) => void
    const pending = new Promise<Response>(resolve => { finish = resolve })
    const fetcher = vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
      if (String(url).endsWith('/csrf-token')) {
        return options?.signal === controller.signal ? pending : Response.json({ csrf_token: 'fresh' })
      }
      return Response.json({}, { status: 409 })
    })
    const api = new AdminApi({ baseUrl: '/api/account/v1', fetcher })
    const approval = api.dataRequests.approve('one', { requestVersion: 2 }, controller.signal)
    expect(fetcher).toHaveBeenCalledWith('/api/account/v1/csrf-token', expect.objectContaining({ signal: controller.signal }))
    controller.abort()
    finish(Response.json({ csrf_token: 'late' }))
    await expect(approval).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetcher).toHaveBeenCalledTimes(1)

    const next = new AbortController()
    await expect(api.dataRequests.approve('two', { requestVersion: 4 }, next.signal)).rejects.toMatchObject({ status: 409 })
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      '/api/account/v1/csrf-token', '/api/account/v1/csrf-token', '/api/account/v1/admin/data-requests/requests/two/approve',
    ])
    expect(fetcher.mock.calls[2][1]).toMatchObject({ method: 'POST', signal: next.signal, body: '{"requestVersion":4}' })
  })
})

it.each(['passportCreate', 'passportAddPhoto', 'passportCorrect'])('sends %s once on the staff photo route', async Action => {
  const calls: string[] = []
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).endsWith('/csrf-token')) return new Response(JSON.stringify({csrf_token:'csrf'}))
    calls.push(String(input))
    throw new TypeError('connection lost')
  })
  const api = new AdminApi({baseUrl:'https://account.example.test', fetcher})
  await expect(api.overseas({Action}, new AbortController().signal)).rejects.toThrow()
  expect(calls).toEqual([expect.stringMatching(/\/admin\/registrations\/overseas\/passport-photo$/)])
})
