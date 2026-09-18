import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { MembershipDetailPage } from './MembershipDetailPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))
const operationsApi = { listMemberships: vi.fn(), listMembershipQualifications: vi.fn(), listEntitlementAssignments: vi.fn(), createEntitlementAssignment: vi.fn(), revokeEntitlementAssignment: vi.fn(), createMembershipQualification: vi.fn(), transitionMembershipQualification: vi.fn(), transitionMembership: vi.fn(), listChurchUnits: vi.fn() }
const api = { getMembershipDirectoryUser: vi.fn() }

beforeEach(() => {
  vi.resetAllMocks()
  api.getMembershipDirectoryUser.mockResolvedValue({ id: 'user-1', email: 'member@example.test', first_name: 'Ada', last_name: 'Lin' })
  operationsApi.listMemberships.mockResolvedValue([])
  operationsApi.listMembershipQualifications.mockResolvedValue([])
  operationsApi.listEntitlementAssignments.mockResolvedValue([])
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
