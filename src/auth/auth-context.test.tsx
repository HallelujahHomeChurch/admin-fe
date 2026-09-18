import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { AuthProvider, useAuth } from './auth-context'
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
    if (url.endsWith('/session')) return json({ authenticated: true, user: { id: 'admin-1', email: 'admin@example.test', display_name: 'Admin', avatar_url: null }, permissions: ['dsr:read'], permission_availability: { status: 'available' } })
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

it.each([
  ['enabled', true, 200],
  ['disabled', false, 200],
] as const)('discovers DSR capability as %s once during authenticated bootstrap', async (_name, enabled, status) => {
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/session')) return json({ authenticated: true, user: { id: 'admin-1', email: 'admin@example.test', display_name: 'Admin', avatar_url: null }, permissions: ['dsr:read'], permission_availability: { status: 'available' } })
    if (url.endsWith('/csrf-token')) return json({ csrf_token: 'csrf-1' })
    if (url.endsWith('/session/access-token')) return json({ access_token: 'access-token', expires_in: 900 })
    if (url.endsWith('/me')) return json({ id: 'admin-1', email: 'admin@example.test', permissions: ['dsr:read'] })
    if (url.endsWith('/oauth-providers')) return json({ providers: [], registration_enabled: false, policy: { enforced: false, terms_version: '', privacy_notice_version: '' }, dsr: { enabled } }, status)
    throw new Error(`Unexpected request: ${url}`)
  })
  vi.stubGlobal('fetch', fetcher)

  render(<AuthProvider config={readRuntimeConfig({}, new URL('http://localhost:5175/'))}><CapabilityProbe /></AuthProvider>)

  expect(await screen.findByText(`authenticated:${enabled}`)).toBeInTheDocument()
  window.dispatchEvent(new Event('focus'))
  await new Promise((resolve) => window.setTimeout(resolve, 200))
  expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/oauth-providers'))).toHaveLength(1)
})

it('fails DSR discovery closed without making the Admin session unavailable', async () => {
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/session')) return json({ authenticated: true, user: { id: 'admin-1', email: 'admin@example.test', display_name: 'Admin', avatar_url: null }, permissions: ['dsr:read'], permission_availability: { status: 'available' } })
    if (url.endsWith('/csrf-token')) return json({ csrf_token: 'csrf-1' })
    if (url.endsWith('/session/access-token')) return json({ access_token: 'access-token', expires_in: 900 })
    if (url.endsWith('/me')) return json({ id: 'admin-1', email: 'admin@example.test', permissions: ['dsr:read'] })
    if (url.endsWith('/oauth-providers')) return json({ error_code: 'ACC_INTERNAL' }, 503)
    throw new Error(`Unexpected request: ${url}`)
  })
  vi.stubGlobal('fetch', fetcher)

  render(<AuthProvider config={readRuntimeConfig({}, new URL('http://localhost:5175/'))}><CapabilityProbe /></AuthProvider>)

  expect(await screen.findByText('authenticated:false')).toBeInTheDocument()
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

function CapabilityProbe() {
  const { capabilities, status } = useAuth()
  return <span>{status}:{String(capabilities.dsr.enabled)}</span>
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
