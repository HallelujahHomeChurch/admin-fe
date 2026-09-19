import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { MembershipDetailPage } from './MembershipDetailPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))
const operationsApi = { getMember: vi.fn(), listChurchMemberships: vi.fn(), transitionChurchMembership: vi.fn(), listMembershipTransfers: vi.fn(), createMembershipTransfer: vi.fn(), transitionMembershipTransfer: vi.fn(), listOrgMemberships: vi.fn(), createOrgMembership: vi.fn(), removeOrgMembership: vi.fn(), listEntitlementAssignments: vi.fn(), listOrgRoleAssignments: vi.fn(), createEntitlementAssignment: vi.fn(), revokeEntitlementAssignment: vi.fn(), listChurchUnits: vi.fn(), createOrgRoleAssignment: vi.fn(), revokeOrgRoleAssignment: vi.fn() }

beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.getMember.mockResolvedValue({ id: 'member-1', accountUserId: 'user-1', account: { accountUserId: 'user-1', email: 'member@example.test', displayName: 'Ada Lin' }, version: 1, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z' })
  operationsApi.listChurchMemberships.mockResolvedValue([])
  operationsApi.listOrgMemberships.mockResolvedValue([])
  operationsApi.listEntitlementAssignments.mockResolvedValue([])
  operationsApi.listOrgRoleAssignments.mockResolvedValue([])
  operationsApi.listMembershipTransfers.mockResolvedValue([])
  operationsApi.listChurchUnits.mockResolvedValue([])
  operationsApi.createEntitlementAssignment.mockResolvedValue({})
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { memberships: [], orgRoles: [], entitlements: [], version: '1' } }, operationsApi, profile: { permissions: ['memberships:read', 'memberships:manage'] } } as never)
})

it('grants one explicit bulletin edition entitlement without a staff permission', async () => {
  render(<MemoryRouter initialEntries={['/memberships/member-1']}><Routes><Route path="/memberships/:memberId" element={<MembershipDetailPage />} /></Routes></MemoryRouter>)
  expect(await screen.findByRole('heading', { name: /Ada Lin/ })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Grant Traditional Chinese bulletin' }))
  await waitFor(() => expect(operationsApi.createEntitlementAssignment).toHaveBeenCalledWith(expect.objectContaining({ memberId: 'member-1', entitlementCode: 'bulletin.general.zh-Hant.access', source: 'manual_assignment' }), expect.any(String)))
  expect(screen.getByRole('status')).toHaveTextContent('Saved')
})

it('keeps organization responsibilities in the member profile', async () => {
  operationsApi.listOrgRoleAssignments.mockResolvedValue([{ id: 'role-1', memberId: 'member-1', orgUnitId: 'unit-1', role: 'family_leader', status: 'active', assignedBy: 'admin-1', assignedAt: '2026-09-01T00:00:00Z', version: 1 }])
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'unit-1', kind: 'family', name: 'North Family', status: 'active', version: 1 }])
  render(<MemoryRouter initialEntries={['/memberships/member-1']}><Routes><Route path="/memberships/:memberId" element={<MembershipDetailPage />} /></Routes></MemoryRouter>)
  expect(await screen.findByRole('heading', { name: 'Organization responsibilities' })).toBeInTheDocument()
  expect(screen.getByText('Family leader')).toBeInTheDocument()
  expect(screen.getAllByText('North Family').length).toBeGreaterThan(0)
  expect(screen.getAllByText('Member').length).toBeGreaterThan(0)
})

it('approves the source side of a pending church transfer', async () => {
  operationsApi.listChurchMemberships.mockResolvedValue([{ id: 'church-membership', memberId: 'member-1', churchOrgUnitId: 'church-a', status: 'active', requestedBy: 'admin-1', version: 1, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z' }])
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'church-a', kind: 'church', name: 'Church A', status: 'active', version: 1 }, { id: 'church-b', kind: 'church', name: 'Church B', status: 'active', version: 1 }])
  operationsApi.listMembershipTransfers.mockResolvedValue([{ id: 'transfer-1', memberId: 'member-1', sourceChurchOrgUnitId: 'church-a', targetChurchOrgUnitId: 'church-b', status: 'pending_source_approval', initiatedBy: 'admin-1', version: 1, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z' }])
  operationsApi.transitionMembershipTransfer.mockResolvedValue({})
  render(<MemoryRouter initialEntries={['/memberships/member-1']}><Routes><Route path="/memberships/:memberId" element={<MembershipDetailPage />} /></Routes></MemoryRouter>)
  expect(await screen.findByText('Awaiting source approval')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
  await waitFor(() => expect(operationsApi.transitionMembershipTransfer).toHaveBeenCalledWith('transfer-1', 1, 'approve-source'))
})
