import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { MembershipDetailPage } from './MembershipDetailPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))
const operationsApi = { listMemberships: vi.fn(), listMembershipQualifications: vi.fn(), listEntitlementAssignments: vi.fn(), listOrgRoleAssignments: vi.fn(), createEntitlementAssignment: vi.fn(), revokeEntitlementAssignment: vi.fn(), createMembershipQualification: vi.fn(), transitionMembershipQualification: vi.fn(), transitionMembership: vi.fn(), createMembership: vi.fn(), listChurchUnits: vi.fn(), createOrgRoleAssignment: vi.fn(), revokeOrgRoleAssignment: vi.fn() }
const api = { getMembershipDirectoryUser: vi.fn() }

beforeEach(() => {
  vi.resetAllMocks()
  api.getMembershipDirectoryUser.mockResolvedValue({ id: 'user-1', email: 'member@example.test', first_name: 'Ada', last_name: 'Lin' })
  operationsApi.listMemberships.mockResolvedValue([])
  operationsApi.listMembershipQualifications.mockResolvedValue([{ id: 'qualification-1', userId: 'user-1', status: 'active', validFrom: '2026-09-01T00:00:00Z', createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z', version: 1 }])
  operationsApi.listEntitlementAssignments.mockResolvedValue([])
  operationsApi.listOrgRoleAssignments.mockResolvedValue([])
  operationsApi.listChurchUnits.mockResolvedValue([])
  operationsApi.createEntitlementAssignment.mockResolvedValue({})
  vi.mocked(useAuth).mockReturnValue({ api, operationsApi, profile: { permissions: ['memberships:read', 'memberships:manage'] } } as never)
})

it('grants one explicit bulletin edition entitlement without a staff permission', async () => {
  render(<MemoryRouter initialEntries={['/memberships/user-1']}><Routes><Route path="/memberships/:userId" element={<MembershipDetailPage />} /></Routes></MemoryRouter>)
  expect(await screen.findByRole('heading', { name: /member@example.test/ })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Grant Traditional Chinese bulletin' }))
  expect(operationsApi.createEntitlementAssignment).not.toHaveBeenCalled()
  const dialog = await screen.findByRole('alertdialog', { name: 'Grant Traditional Chinese bulletin?' })
  await userEvent.click(within(dialog).getByRole('button', { name: 'Grant' }))
  await waitFor(() => expect(operationsApi.createEntitlementAssignment).toHaveBeenCalledWith(expect.objectContaining({ subjectType: 'user', subjectId: 'user-1', entitlementCode: 'bulletin.general.zh-Hant.access', source: 'manual_assignment' }), expect.any(String)))
  expect(screen.getByRole('status')).toHaveTextContent('recorded in the audit log')
})

it('keeps organization responsibilities in the member profile', async () => {
  operationsApi.listOrgRoleAssignments.mockResolvedValue([{ id: 'role-1', userId: 'user-1', orgUnitId: 'unit-1', role: 'family_leader', status: 'active', validFrom: '2026-09-01T00:00:00Z', assignedBy: 'admin-1', assignedAt: '2026-09-01T00:00:00Z', version: 1 }])
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'unit-1', key: 'family', kind: 'family', name: 'North Family', status: 'active', version: 1 }])
  render(<MemoryRouter initialEntries={['/memberships/user-1']}><Routes><Route path="/memberships/:userId" element={<MembershipDetailPage />} /></Routes></MemoryRouter>)
  expect(await screen.findByRole('heading', { name: 'Organization responsibilities' })).toBeInTheDocument()
  expect(screen.getByText('Family leader')).toBeInTheDocument()
  expect(screen.getByText('North Family')).toBeInTheDocument()
  expect(screen.getAllByText('Active')).toHaveLength(2)
})
