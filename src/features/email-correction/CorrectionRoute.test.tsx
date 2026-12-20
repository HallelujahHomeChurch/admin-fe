import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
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

it('revalidates after 30 seconds and removes expanded rows if authorization is lost', async () => {
  const page = (offset: number) => ({
    items: Array.from({length: 20}, (_, index) => ({id: String(index + offset), applicantName: 'Person ' + (index + offset)})),
    nextCursor: offset === 1 ? 'more' : undefined,
  })
  const adminList = vi.fn().mockResolvedValueOnce(page(1)).mockResolvedValueOnce(page(21)).mockRejectedValueOnce({status:403})
  const context = auth()
  context.api.dataRequests.adminList = adminList
  vi.mocked(useAuth).mockReturnValue(context as never)
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  try {
    render(<MemoryRouter initialEntries={['/data-requests']}><LocaleProvider><CorrectionRoute /></LocaleProvider></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', {name:/more/i}))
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
