import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { MembershipListPage } from './MembershipListPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))
const operationsApi = { listMemberships: vi.fn(), listChurchUnits: vi.fn(), createMembership: vi.fn() }
const api = { getMembershipDirectoryUser: vi.fn(), listMembershipDirectoryUsers: vi.fn() }

beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.listMemberships.mockResolvedValue([{ id: 'membership-1', userId: 'user-1', orgUnitId: 'unit-1', status: 'active', isPrimary: true, validFrom: '2026-09-01T00:00:00Z', createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z', version: 1 }])
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'unit-1', name: 'Main Church', status: 'active' }])
  api.getMembershipDirectoryUser.mockResolvedValue({ id: 'user-1', email: 'member@example.test' })
  api.listMembershipDirectoryUsers.mockResolvedValue({ users: [], total: 0 })
  vi.mocked(useAuth).mockReturnValue({ api, operationsApi, profile: { permissions: ['memberships:read', 'memberships:manage'] } } as never)
})

it('shows the member and links to qualification and entitlement management', async () => {
  render(<MemoryRouter><MembershipListPage /></MemoryRouter>)
  expect(await screen.findByRole('link', { name: 'member@example.test' })).toHaveAttribute('href', '/memberships/user-1')
  expect(screen.getByText('Main Church')).toBeInTheDocument()
})
