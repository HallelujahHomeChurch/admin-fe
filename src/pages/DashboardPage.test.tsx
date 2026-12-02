import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'

import { deferred } from '../test/deferred'
import { useAuth } from '../auth/auth-context'
import { LocaleProvider } from '../preferences/locale-context'
import { DashboardPage } from './DashboardPage'

vi.mock('../auth/auth-context', () => ({ useAuth: vi.fn() }))

it('keeps successful counts visible when another fails, and retries only that count', async () => {
  const news = deferred<unknown>()
  const listContent = vi.fn().mockReturnValueOnce(news.promise).mockResolvedValueOnce({ meta: { total: 2 } })
  const listBulletins = vi.fn().mockResolvedValue({ meta: { total: 0 } })
  const listUsers = vi.fn().mockResolvedValue({ total: 3 })
  const listRoles = vi.fn().mockResolvedValue([{ id: 'admin' }])
  vi.mocked(useAuth).mockReturnValue({
    profile: { id: 'editor', permissions: ['cms:news:read', 'cms:bulletins:read', 'users:read', 'rbac:read', 'operations:reservations:read'] },
    api: { listUsers, listRoles },
    cmsApi: { listContent, listBulletins },
    operationsAccess: { status: 'available', snapshot: { responsibilities: [], orgRoles: [] } },
  } as never)

  render(<LocaleProvider><MemoryRouter><DashboardPage /></MemoryRouter></LocaleProvider>)
  expect(await screen.findByRole('link', { name: 'Weekly bulletins 0' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Users 3' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Roles & permissions 1' })).toBeInTheDocument()
  await act(async () => news.reject(new Error('unavailable')))
  const retry = await screen.findByRole('button', { name: 'Retry Latest news' })
  expect(screen.getByRole('link', { name: 'Weekly bulletins 0' })).toBeInTheDocument()
  await userEvent.click(retry)
  expect(await screen.findByRole('link', { name: 'Latest news 2' })).toBeInTheDocument()
  for (const load of [listBulletins, listUsers, listRoles]) expect(load).toHaveBeenCalledTimes(1)

  const shortcuts = screen.getByRole('navigation', { name: 'Common tasks' })
  expect(within(shortcuts).getByRole('link', { name: 'Booking requests' })).toHaveAttribute('href', '/operations/reservations')
  expect(within(shortcuts).queryByRole('link', { name: 'Venues and vehicles' })).not.toBeInTheDocument()
})
