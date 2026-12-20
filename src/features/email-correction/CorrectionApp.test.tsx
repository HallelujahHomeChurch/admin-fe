import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../../App'

const base = '/api/account/v1/admin/data-requests/requests'
const serverTime = '2026-10-16T00:00:00Z'
const reviewer = { id: 'reviewer', email: 'reviewer@example.test', display_name: 'Reviewer', avatar_url: null }
const item = (n: number) => ({
  id: 'request-' + n, kind: 'email_change', status: 'pending_approval', requestVersion: 3,
  expiresAt: '2026-10-23T00:00:00Z', serverTime, allowedActions: [], verifiedAt: serverTime,
  applicantId: 'user-' + n, applicantName: 'Person ' + n,
})
const page = (start: number, nextCursor?: string) => Response.json({
  serverTime, items: Array.from({ length: 20 }, (_, index) => item(start + index)), nextCursor,
})
const detail = (n: number) => ({
  ...item(n), allowedActions: ['approve'], currentEmail: 'old@example.test', newEmail: n + '@example.test',
})

function requestLink(n: number) {
  const link = screen.getByText('Person ' + n).closest('tr')!.querySelector('a')!
  expect(link).toHaveAccessibleName('View request — Person ' + n + ' user-' + n)
  return link
}

function open(path: string, respond: (url: string, method: string) => Response | Promise<Response>) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url.endsWith('/session')) return Response.json({
      authenticated: true, user: reviewer, permissions: ['*'], permission_availability: { status: 'available' },
    })
    if (url.endsWith('/csrf-token')) return Response.json({ csrf_token: 'synthetic' })
    if (url.endsWith('/refresh')) return Response.json({ access_token: 'refreshed', expires_in: 900 })
    if (url.endsWith('/session/access-token')) return Response.json({ access_token: 'synthetic', expires_in: 900 })
    if (url.endsWith('/me')) return Response.json({ ...reviewer, permissions: ['*'], is_active: true, is_email_verified: true })
    if (url.endsWith('/oauth-providers')) return Response.json({ dataRequests: { emailCorrection: { enabled: true } } })
    if (url.startsWith(base)) {
      const method = options?.method ?? 'GET'
      calls.push(method + ' ' + url.slice(base.length))
      return respond(url, method)
    }
    return Response.json({ memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: 'empty' })
  })
  window.history.replaceState({}, '', path)
  render(<App config={{ mockApi: false }} navigateExternal={vi.fn()} />)
  return calls
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.history.replaceState({}, '', '/')
})

it('uses the real guarded route and SDK to refresh only batch two, restore focus, and forget the cursor after leaving', async () => {
  let more = false
  let remove = false
  const calls = open('/data-requests', url => {
    if (url.endsWith('/request-35')) return Response.json(detail(35))
    if (url.includes('cursor=second')) return remove
      ? Response.json({ serverTime, items: [item(34), item(36)] })
      : page(21, more ? 'third' : undefined)
    return page(1, 'second')
  })
  await screen.findByText('Person 1')
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  fireEvent.click(screen.getByText('Next batch').closest('button')!)
  await screen.findByText('Person 35')
  expect(screen.queryByText('Person 1')).toBeNull()
  expect(screen.getByText('Next batch').closest('button')!).toBeDisabled()
  const link = requestLink(35)
  act(() => link.focus())
  clock.mockReturnValue(now + 29_999)
  await act(async () => { fireEvent.focus(window) })
  expect(calls).toEqual(['GET ?limit=20', 'GET ?cursor=second&limit=20'])
  more = true
  clock.mockReturnValue(now + 30_000)
  await act(async () => {
    fireEvent.focus(window)
    fireEvent(document, new Event('visibilitychange'))
    fireEvent.focus(window)
  })
  expect(calls.slice(2)).toEqual(['GET ?cursor=second&limit=20'])
  expect(screen.getByText('Next batch').closest('button')!).toBeEnabled()
  expect(link).toHaveFocus()
  fireEvent.click(link)
  await screen.findByText('35@example.test')
  expect(window.location.pathname + window.location.search).toBe('/data-requests/request-35')
  fireEvent.click(screen.getByText('Back to data requests').closest('button')!)
  await screen.findByText('Person 35')
  expect(calls.at(-1)).toBe('GET ?cursor=second&limit=20')
  expect(requestLink(35)).toHaveFocus()
  remove = true
  clock.mockReturnValue(now + 60_000)
  await act(async () => { fireEvent.focus(window) })
  expect(screen.queryByText('Person 35')).toBeNull()
  expect(requestLink(36)).toHaveFocus()
  await act(async () => {
    window.history.pushState({}, '', '/forbidden')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  expect(screen.getByRole('heading', { name: 'Access denied' })).toBeVisible()
  fireEvent.click(screen.getByText('Data requests').closest('a')!)
  await screen.findByText('Person 1')
  expect(calls.at(-1)).toBe('GET ?limit=20')
}, 12000)

it('shares a 45s cooldown with the return route and keeps an exit on a direct detail URL', async () => {
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  const calls = open('/data-requests/request-35', url => url.endsWith('/request-35')
    ? Response.json({}, { status: 429, headers: { 'Retry-After': '45' } }) : page(1))
  await screen.findByText(/^Try again after /)
  fireEvent.click(screen.getByText('Back to data requests').closest('button')!)
  await waitFor(() => expect(window.location.pathname).toBe('/data-requests'))
  expect(screen.getByText(/^Try again after /)).toBeVisible()
  clock.mockReturnValue(now + 44_999)
  await act(async () => { fireEvent.focus(window) })
  expect(calls).toEqual(['GET /request-35'])
  clock.mockReturnValue(now + 45_000)
  await act(async () => { fireEvent(document, new Event('visibilitychange')) })
  await screen.findByText('Person 1')
  expect(calls).toEqual(['GET /request-35', 'GET ?limit=20'])
})

it('sends one approval, queues the latest URL and never renders the late receipt under the new ID', async () => {
  let finish!: (response: Response) => void
  const pending = new Promise<Response>(resolve => { finish = resolve })
  const calls = open('/data-requests/request-1', (url, method) => method === 'POST' ? pending
    : Response.json(detail(url.endsWith('/request-1') ? 1 : 2)))
  const approve = (await screen.findByText('Approve email change')).closest('button')!
  fireEvent.click(approve)
  fireEvent.click(approve)
  await waitFor(() => expect(calls.at(-1)).toBe('POST /request-1/approve'))
  await act(async () => {
    window.history.pushState({}, '', '/data-requests/request-2')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  expect(screen.queryByText('1@example.test')).toBeNull()
  expect(screen.getByText('Back to data requests').closest('button')!).toBeVisible()
  await act(async () => finish(Response.json({
    ...item(1), requestVersion: 4, status: 'completed', completedAt: serverTime, approvedBy: 'Reviewer 2',
  })))
  await screen.findByText('2@example.test')
  expect(screen.queryByText('Reviewer 2')).toBeNull()
  expect(calls).toEqual(['GET /request-1', 'GET /request-1', 'POST /request-1/approve', 'GET /request-2'])
})

it('checks only the original request after a real SDK write 401 and shows the actual reviewer', async () => {
  let submitted = false
  const calls = open('/data-requests/request-1', (_, method) => {
    if (method === 'POST') {
      submitted = true
      return Response.json({ errorCode: 'ACC_AUTH_TOKEN_INVALID' }, { status: 401 })
    }
    return Response.json(submitted
      ? { ...item(1), requestVersion: 4, status: 'completed', completedAt: serverTime, approvedBy: 'Reviewer 2' }
      : detail(1))
  })
  fireEvent.click((await screen.findByText('Approve email change')).closest('button')!)
  await screen.findByText('Reviewer 2')
  expect(screen.queryByText('1@example.test')).toBeNull()
  expect(calls).toEqual(['GET /request-1', 'GET /request-1', 'POST /request-1/approve', 'GET /request-1'])
})
