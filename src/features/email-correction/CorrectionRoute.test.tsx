import { render, screen, waitFor } from '@testing-library/react'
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
