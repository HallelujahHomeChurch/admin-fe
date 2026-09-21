import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { MembershipListPage } from './MembershipListPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))
const operationsApi = { listMembers: vi.fn(), listChurchUnits: vi.fn(), listChurchMemberships: vi.fn(), transitionChurchMembership: vi.fn() }

beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.listMembers.mockResolvedValue([{ id: 'member-1', accountUserId: 'user-1', account: { accountUserId: 'user-1', email: 'member@example.test', displayName: 'Member' }, version: 1, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z' }])
  operationsApi.listChurchMemberships.mockResolvedValue([{ id: 'membership-1', memberId: 'member-1', churchOrgUnitId: 'unit-1', status: 'active', requestedBy: 'admin-1', version: 1, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z' }])
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'unit-1', kind: 'church', name: 'Main Church', status: 'active', version: 1 }])
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { memberships: [], orgRoles: [], entitlements: [], version: '1' } }, operationsApi, profile: { permissions: ['memberships:read', 'memberships:manage'] } } as never)
})

it('shows the member and links to membership management', async () => {
  render(<MemoryRouter><MembershipListPage /></MemoryRouter>)
  expect(await screen.findByRole('link', { name: 'Actions member@example.test' })).toHaveAttribute('href', '/memberships/member-1')
  expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Member', 'Email', 'Church', 'Status', 'Actions'])
  expect(screen.getByText('Main Church')).toBeInTheDocument()
})
