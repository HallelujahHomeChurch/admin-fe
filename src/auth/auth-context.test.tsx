import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { AuthProvider, useAuth } from './auth-context'
import { readRuntimeConfig } from './runtime-config'

afterEach(() => vi.unstubAllGlobals())

it('rejects a session without admin access before requesting console credentials', async () => {
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/session')) return json({
      authenticated: true,
      user: {
        id: 'user-1',
        email: 'user@example.test',
        display_name: '',
        avatar_url: null,
        admin_access: false,
      },
    })
    throw new Error(`Unexpected request: ${url}`)
  })
  vi.stubGlobal('fetch', fetcher)

  render(
    <AuthProvider config={readRuntimeConfig({}, new URL('https://admin.alive.org.tw/'))}>
      <StatusProbe />
    </AuthProvider>,
  )

  expect(await screen.findByText('denied')).toBeInTheDocument()
  expect(fetcher).toHaveBeenCalledOnce()
  expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/session/access-token'))).toBe(false)
  expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/me'))).toBe(false)
})

it('keeps the refreshed token after focus revalidation', async () => {
  const meTokens: Array<string | null> = []
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/session')) return json({
      authenticated: true,
      user: { id: 'admin-1', email: 'admin@example.test', display_name: 'Admin', avatar_url: null, admin_access: true },
    })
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

function StatusProbe() {
  const { status } = useAuth()
  return <span>{status}</span>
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
