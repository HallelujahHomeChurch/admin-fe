import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { hasConsoleAccess } from '../lib/access-control'
import { AuthProvider, useAuth } from './auth-context'
import browserTokenResponse from './testdata/browser-access-token.json'
import { readRuntimeConfig } from './runtime-config'

afterEach(() => vi.unstubAllGlobals())

it('keeps an available empty permission list authenticated', async () => {
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/session')) return json({
      authenticated: true,
      user: {
        id: 'user-1',
        email: 'user@example.test',
        display_name: '',
        avatar_url: null,
      },
      permissions: [],
      permission_availability: { status: 'available' },
    })
    if (url.endsWith('/csrf-token')) return json({ csrf_token: 'csrf-1' })
    if (url.endsWith('/session/access-token')) return json({ access_token: 'access-token', expires_in: 900 })
    if (url.endsWith('/me')) return json({ id: 'user-1', email: 'user@example.test', permissions: [] })
    throw new Error(`Unexpected request: ${url}`)
  })
  vi.stubGlobal('fetch', fetcher)

  render(
    <AuthProvider config={readRuntimeConfig({}, new URL('https://admin.alive.org.tw/'))}>
      <StatusProbe />
    </AuthProvider>,
  )

  expect(await screen.findByText('authenticated')).toBeInTheDocument()
  expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/session/access-token'))).toBe(true)
  expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/me'))).toBe(true)
})

it('keeps permission-unavailable identity authenticated without issuing an access token', async () => {
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/session')) return json({
      authenticated: true,
      user: { id: 'user-1', email: 'user@example.test', display_name: '', avatar_url: null },
      permissions: [],
      permission_availability: { status: 'unavailable', code: 'permission_unavailable' },
    })
    throw new Error(`Unexpected request: ${url}`)
  })
  vi.stubGlobal('fetch', fetcher)

  render(
    <AuthProvider config={readRuntimeConfig({}, new URL('https://admin.alive.org.tw/'))}>
      <AuthorizationProbe />
    </AuthProvider>,
  )

  expect(await screen.findByText('authenticated:unavailable')).toBeInTheDocument()
  expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/session/access-token'))).toBe(false)
})

it('keeps the refreshed token after focus revalidation', async () => {
  const meTokens: Array<string | null> = []
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/session')) return json({ authenticated: true, user: { id: 'admin-1', email: 'admin@example.test', display_name: 'Admin', avatar_url: null }, permissions: ['audit:read'], permission_availability: { status: 'available' } })
    if (url.endsWith('/csrf-token')) return json({ csrf_token: 'csrf-1' })
    if (url.endsWith('/session/access-token')) return json({ access_token: 'expired-token', expires_in: 900 })
    if (url.endsWith('/refresh')) return json({ access_token: 'fresh-token', expires_in: 900 })
    if (url.endsWith('/me')) {
      meTokens.push(new Headers(init?.headers).get('Authorization'))
      return json({ id: 'admin-1', email: 'admin@example.test', roles: ['admin'], permissions: ['*'] })
    }
    throw new Error(`Unexpected request: ${url}`)
  })
  vi.stubGlobal('fetch', fetcher)

  render(
    <AuthProvider config={readRuntimeConfig({}, new URL('http://localhost:5175/'))} navigateExternal={vi.fn()}>
      <TokenProbe />
    </AuthProvider>,
  )
  await screen.findByText('authenticated')

  await userEvent.click(screen.getByRole('button', { name: 'refresh token' }))
  expect(screen.getByRole('status')).toHaveTextContent('fresh-token')

  window.dispatchEvent(new Event('focus'))
  await waitFor(() => expect(meTokens).toHaveLength(2))
  await userEvent.click(screen.getByRole('button', { name: 'read token' }))

  expect(screen.getByRole('status')).toHaveTextContent('fresh-token')
  expect(meTokens).toEqual(['Bearer expired-token', 'Bearer fresh-token'])
})

const noOperationsGrants = {
  memberDetailsEligible: false,
  memberships: [],
  orgRoles: [],
  responsibilities: [],
  entitlements: [],
  version: 'v1',
}

function renderOperationsProbe(operations: () => Response | Promise<Response>,annualFees?:unknown) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url.endsWith('/session')) return json({
      authenticated: true,
      user: { id: 'staff-1', email: 'staff@example.test', display_name: 'Staff', avatar_url: null },
      permissions: [],
      permission_availability: { status: 'available' },
    })
    if (url.endsWith('/csrf-token')) return json({ csrf_token: 'csrf-1' })
    if (url.endsWith('/session/access-token')) return json(browserTokenResponse)
    if (url.endsWith('/me')) return json({ id: 'staff-1', email: 'staff@example.test', permissions: [] })
    if (url.endsWith('/api/operations/me/access')) return operations()
    if (url.endsWith('/registrations/windows/query')) return json({rows:[],annualFees})
    throw new Error(`Unexpected request: ${url}`)
  }))
  function OperationsProbe() {
    const { operationsAccess, profile } = useAuth()
    return <output>{operationsAccess.status}:{hasConsoleAccess(profile, operationsAccess) ? 'admin' : 'member'}</output>
  }
  render(<AuthProvider config={readRuntimeConfig({}, new URL('https://admin.alive.org.tw'))}><OperationsProbe /></AuthProvider>)
}

it.each([true,false,'true',undefined])('only admits an explicit post-event fee marker, supplied %s', async marker=>{
  renderOperationsProbe(()=>json(noOperationsGrants),marker)
  await screen.findByText(marker===true?'available:admin':'available:member')
})

it('ignores older scoped access after the same account revalidates with a failed lookup', async () => {
  let resolvePrevious!: (response: Response) => void
  const previous = new Promise<Response>((resolve) => { resolvePrevious = resolve })
  const operations = vi.fn()
    .mockReturnValueOnce(previous)
    .mockReturnValueOnce(json({ error: { code: 'temporarily_unavailable' } }, 503))
  renderOperationsProbe(operations)
  await waitFor(() => expect(operations).toHaveBeenCalledTimes(1))
  expect(screen.getByRole('status')).toHaveTextContent('loading:member')

  window.dispatchEvent(new Event('focus'))
  await screen.findByText('unavailable:member')
  expect(operations).toHaveBeenCalledTimes(2)

  await act(async () => resolvePrevious(json({
    ...noOperationsGrants,
    orgRoles: [{
      assignmentId: 'assignment-1',
      role: 'resource_manager',
      orgUnit: { id: 'church-1', kind: 'church', name: 'Church' },
    }],
  })))
  expect(screen.getByRole('status')).toHaveTextContent('unavailable:member')
})

it.each([
  { responsibilities: [{}] },
  { orgRoles: [{ role: 42 }] },
  { orgRoles: [{ role: 'resource_manager', assignmentId: 'assignment-1' }] },
])('marks malformed Operations authorization as unavailable (%j)', async (malformed) => {
  renderOperationsProbe(() => json({ ...noOperationsGrants, ...malformed }))
  expect(await screen.findByText('unavailable:member')).toBeInTheDocument()
})

function StatusProbe() {
  const { status } = useAuth()
  return <span>{status}</span>
}

function AuthorizationProbe() {
  const { authorizationStatus, status } = useAuth()
  return <span>{status}:{authorizationStatus}</span>
}

function TokenProbe() {
  const { getAccessToken, refreshAccessToken, status } = useAuth()
  const [token, setToken] = useState('')
  return <>
    <span>{status}</span>
    <button onClick={() => void refreshAccessToken().then((value) => setToken(value ?? ''))}>refresh token</button>
    <button onClick={() => setToken(getAccessToken() ?? '')}>read token</button>
    <output role="status">{token}</output>
  </>
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

it('treats legacy-only permissions as unavailable rather than trusting admin_access', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => json({authenticated: true, user: {
    id: 'legacy', email: 'legacy@example.test', display_name: 'Legacy', avatar_url: null, admin_access: true
  }})))
  render(<AuthProvider config={readRuntimeConfig({}, new URL('http://localhost:5175/'))}><StatusProbe /></AuthProvider>)
  expect(await screen.findByText('unavailable')).toBeInTheDocument()
})


it.each([
  ['create', 'profile'], ['preview', 'profile'], ['start', 'profile'], ['end', 'profile'],
  ['create', 'operations'], ['preview', 'operations'], ['start', 'operations'], ['end', 'operations'],
] as const)('renews %s across repeated expiry after a %s update without changing its payload', async (action, update) => {
  let auth: ReturnType<typeof useAuth>
  let refreshes = 0
  let acceptedToken = 'Bearer fresh-1'
  let resolveOperations!: (response: Response) => void
  const operations = new Promise<Response>((resolve) => { resolveOperations = resolve })
  const requests: Array<{ authorization: string | null; body: string }> = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url.endsWith('/session')) return json({ authenticated: true, user: { id: 'admin-1', email: 'admin@example.test', display_name: 'Admin', avatar_url: null }, permissions: ['*'], permission_availability: { status: 'available' } })
    if (url.endsWith('/csrf-token')) return json({ csrf_token: 'csrf-1' })
    if (url.endsWith('/session/access-token')) return json({ ...browserTokenResponse, access_token: 'expired' })
    if (url.endsWith('/refresh')) return json({ ...browserTokenResponse, access_token: `fresh-${++refreshes}` })
    if (url.endsWith('/me')) return json({ id: 'admin-1', email: 'admin@example.test', permissions: ['*'] })
    if (url.endsWith('/api/operations/me/access')) return operations
    if (url.includes('/admin/broadcasts')) {
      const request = input instanceof Request ? input : new Request(input, init)
      const authorization = request.headers.get('Authorization')
      requests.push({ authorization, body: await request.text() })
      return authorization === acceptedToken ? json({ data: { accepted: true } }) : json({ error: { code: 'unauthorized' } }, 401)
    }
    throw new Error(`Unexpected request: ${url}`)
  }))
  function Probe() { auth = useAuth(); return <span>{auth.status}</span> }
  render(<AuthProvider config={readRuntimeConfig({}, new URL('http://localhost:5175/'))}><Probe /></AuthProvider>)
  await screen.findByText('authenticated')
  const createInput = { operationKey: 'same-create-operation', title: 'Fixture broadcast', description: '', scheduledAt: null, policy: { autoStart: false, autoEnd: false, autoPublish: true } }
  const payload = action === 'create' ? createInput : action === 'preview' ? { captureId: 'capture-1', epoch: 2 } : { operationKey: 'same-operation', expectedRevision: 4 }
  const invoke = () => action === 'create' ? auth.cmsApi.createBroadcast(createInput) : action === 'preview'
    ? auth.cmsApi.getBroadcastPreviewAccess('broadcast-1', { captureId: 'capture-1', epoch: 2 })
    : action === 'start'
      ? auth.cmsApi.startBroadcast('broadcast-1', { operationKey: 'same-operation', expectedRevision: 4 })
      : auth.cmsApi.endBroadcast('broadcast-1', { operationKey: 'same-operation', expectedRevision: 4 })
  await act(async () => { await expect(invoke()).resolves.toEqual({ accepted: true }) })
  await act(async () => {
    if (update === 'profile') await auth.refreshProfile()
    resolveOperations(json({ memberDetailsEligible: false, memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: 'v1' }))
  })
  await waitFor(() => expect(auth.operationsAccess.status).toBe('available'))
  // The server now rejects the first refreshed token, as in a long-lived tab.
  acceptedToken = 'Bearer fresh-2'
  await act(async () => { await expect(invoke()).resolves.toEqual({ accepted: true }) })
  expect(refreshes).toBe(2)
  expect(requests.map(({ authorization }) => authorization)).toEqual(['Bearer expired', 'Bearer fresh-1', 'Bearer fresh-1', 'Bearer fresh-2'])
  expect(requests.map(({ body }) => JSON.parse(body))).toEqual([payload, payload, payload, payload])
  expect(auth!.getAccessToken()).toBe('fresh-2')
})

// Missing expires_in is the observed production response; HTTP 200 must not
// adopt that malformed response or replay a mutation with an expired token.
it('rejects the observed token-only refresh response without replaying Create', async () => {
 let auth: ReturnType<typeof useAuth>
 const requests: string[] = []
 vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input)
  if (url.endsWith('/session')) return json({ authenticated: true, user: { id: 'admin-1', email: 'admin@example.test', display_name: 'Admin', avatar_url: null }, permissions: ['*'], permission_availability: { status: 'available' } })
  if (url.endsWith('/csrf-token')) return json({ csrf_token: 'csrf-1' })
  if (url.endsWith('/session/access-token')) return json({ ...browserTokenResponse, access_token: 'expired' })
  if (url.endsWith('/refresh')) return json({ access_token: 'new-but-invalid-contract' })
  if (url.endsWith('/me')) return json({ id: 'admin-1', email: 'admin@example.test', permissions: ['*'] })
  if (url.endsWith('/api/operations/me/access')) return json({ memberDetailsEligible: false, memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: 'v1' })
  if (url.endsWith('/admin/broadcasts')) {
   const request = input instanceof Request ? input : new Request(input, init)
   requests.push(request.headers.get('Authorization') ?? '')
   return json({ error: { code: 'unauthorized' } }, 401)
  }
  throw new Error(`Unexpected request: ${url}`)
 }))
 function Probe() { auth = useAuth(); return <span>{auth.status}</span> }
 render(<AuthProvider config={readRuntimeConfig({}, new URL('http://localhost:5175/'))}><Probe /></AuthProvider>)
 await screen.findByText('authenticated')
 await act(async () => { await expect(auth.cmsApi.createBroadcast({ operationKey: 'same-create-operation', title: 'Fixture broadcast', description: '', scheduledAt: null, policy: { autoStart: false, autoEnd: false, autoPublish: true } })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' }) })
 expect(requests).toEqual(['Bearer expired'])
 expect(auth!.getAccessToken()).not.toBe('new-but-invalid-contract')
})
