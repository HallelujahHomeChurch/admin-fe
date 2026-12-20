import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { CorrectionRoute } from './CorrectionRoute'
import { AppLayout } from '../../components/AppLayout'
import { useAuth } from '../../auth/auth-context'
import { LocaleProvider } from '../../preferences/locale-context'
vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
const profile = { id: 'reviewer', email: 'reviewer@example.test', is_active: true, is_email_verified: true, permissions: ['*'] }
function auth(value: Record<string, unknown> = {}) { return { profile, status: 'authenticated', authorizationStatus: 'available', api: { dataRequests: { capability: async () => ({ dataRequests: { emailCorrection: { enabled: true } } }), adminList: async () => ({ items: [], serverTime: '2026-10-16T00:00:00Z' }) } }, navigation: { sources: { account: { ids: ['/data-requests'] } } }, operationsAccess: { status: 'unavailable' }, ...value } }
it('rejects a non-highest direct URL using the existing ForbiddenPage without requesting queue data', () => {
  vi.mocked(useAuth).mockReturnValue(auth({ profile: { ...profile, permissions: ['users:write'] } }) as never)
  render(<MemoryRouter initialEntries={['/data-requests']}><LocaleProvider><CorrectionRoute /></LocaleProvider></MemoryRouter>)
  expect(screen.getByRole('heading', { name: 'Access denied' })).toBeInTheDocument()
})
it('does not use an operations-source cached route as authority for Account navigation', async () => {
  vi.mocked(useAuth).mockReturnValue(auth({ navigation: { sources: { operations: { ids: ['/data-requests'] } } } }) as never)
  const view = render(<MemoryRouter initialEntries={['/data-requests']}><LocaleProvider><AppLayout /></LocaleProvider></MemoryRouter>)
  await waitFor(() => expect(screen.queryByRole('link', { name: 'Data requests' })).not.toBeInTheDocument())
  vi.mocked(useAuth).mockReturnValue(auth() as never)
  view.rerender(<MemoryRouter initialEntries={['/data-requests']}><LocaleProvider><AppLayout /></LocaleProvider></MemoryRouter>)
  await waitFor(() => expect(screen.getByRole('link', { name: 'Data requests' })).toBeInTheDocument())
  vi.mocked(useAuth).mockReturnValue(auth({ profile: { ...profile, permissions: ['users:read'] } }) as never)
  view.rerender(<MemoryRouter initialEntries={['/data-requests']}><LocaleProvider><AppLayout /></LocaleProvider></MemoryRouter>)
  expect(screen.queryByRole('link', { name: 'Data requests' })).not.toBeInTheDocument()
})

it('revalidates after 30 seconds and removes the current batch if authorization is lost', async () => {
  const page = (offset: number) => ({
    items: Array.from({length: 20}, (_, index) => ({id: String(index + offset), applicantName: 'Person ' + (index + offset), status: 'pending_approval', expiresAt: '2026-10-23T00:00:00Z', serverTime: '2026-10-16T00:00:00Z'})),
    nextCursor: offset === 1 ? 'more' : undefined, serverTime: '2026-10-16T00:00:00Z',
  })
  const adminList = vi.fn().mockResolvedValueOnce(page(1)).mockResolvedValueOnce(page(21)).mockRejectedValueOnce({status:403})
  const context = auth()
  context.api.dataRequests.adminList = adminList
  vi.mocked(useAuth).mockReturnValue(context as never)
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  try {
    render(<MemoryRouter initialEntries={['/data-requests']}><LocaleProvider><CorrectionRoute /></LocaleProvider></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', {name:/next batch/i}))
    expect(await screen.findByText('Person 35')).toBeVisible()
    clock.mockReturnValue(now + 29999)
    fireEvent.focus(window)
    expect(adminList).toHaveBeenCalledTimes(2)
    clock.mockReturnValue(now + 30000)
    await act(async () => { fireEvent.focus(window) })
    expect(adminList).toHaveBeenCalledTimes(3)
    expect(screen.queryByText('Person 35')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', {name:'Access denied'})).toBeVisible()
  } finally { clock.mockRestore() }
})

it('coalesces the timer with focus and visibility events and discards a previous reviewer’s rows', async () => {
  vi.useFakeTimers()
  const serverTime = '2026-10-16T00:00:00Z'
  const adminList = vi.fn().mockResolvedValue({
    items: [{ id: '1', status: 'pending_approval', applicantName: 'Person 1', serverTime, expiresAt: '2026-10-23T00:00:00Z' }],
    serverTime,
  })
  const context = auth()
  context.api.dataRequests.adminList = adminList
  vi.mocked(useAuth).mockReturnValue(context as never)
  const route = <MemoryRouter initialEntries={['/data-requests']}><LocaleProvider><CorrectionRoute /></LocaleProvider></MemoryRouter>
  try {
    const view = render(route)
    await act(async () => vi.advanceTimersByTimeAsync(29_999))
    expect(adminList).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
      fireEvent.focus(window)
      fireEvent(document, new Event('visibilitychange'))
    })
    expect(adminList).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Person 1')).toBeVisible()
    expect(screen.queryByText('Pending requests updated.')).toBeNull()
    vi.mocked(useAuth).mockReturnValue(auth({ profile: { ...profile, id: 'other' } }) as never)
    view.rerender(<MemoryRouter initialEntries={['/data-requests']}><LocaleProvider><CorrectionRoute /></LocaleProvider></MemoryRouter>)
    expect(screen.queryByText('Person 1')).toBeNull()
    await act(async () => vi.advanceTimersByTimeAsync(0))
    expect(screen.getByText('There are no requests awaiting approval.')).toBeVisible()
  } finally { vi.useRealTimers() }
})

it('masks a pending detail at 60s while hidden even when the 30s poll timer fired first', async () => {
  vi.useFakeTimers()
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const adminRequest = vi.fn().mockResolvedValue({
    id: 'one', kind: 'email_change', requestVersion: 1, status: 'pending_approval',
    applicantId: 'applicant', allowedActions: ['approve'], currentEmail: 'old@example.test', newEmail: 'new@example.test',
    serverTime: '2026-10-16T00:00:00Z', expiresAt: '2026-10-16T00:01:00Z',
  })
  const context = auth()
  vi.mocked(useAuth).mockReturnValue({
    ...context, api: { dataRequests: { ...context.api.dataRequests, adminRequest } },
  } as never)
  try {
    render(<MemoryRouter initialEntries={['/data-requests/one']}><LocaleProvider>
      <Routes><Route path="/data-requests/:requestId?" element={<CorrectionRoute />} /></Routes>
    </LocaleProvider></MemoryRouter>)
    await act(async () => vi.advanceTimersByTimeAsync(0))
    expect(screen.getByText('new@example.test')).toBeInTheDocument()
    // A browser may delay the visibility event. The already scheduled poll
    // must still arm an expiry timer even without a React state update.
    visibility.mockReturnValue('hidden')
    await act(async () => vi.advanceTimersByTimeAsync(59_999))
    expect(screen.getByText('new@example.test')).toBeInTheDocument()
    await act(async () => vi.advanceTimersByTimeAsync(1))
    expect(screen.queryByText('new@example.test')).toBeNull()
    expect(screen.getByText('Request expired')).toBeInTheDocument()
    expect(adminRequest).toHaveBeenCalledTimes(1)
  } finally {
    visibility.mockRestore()
    vi.useRealTimers()
  }
})
