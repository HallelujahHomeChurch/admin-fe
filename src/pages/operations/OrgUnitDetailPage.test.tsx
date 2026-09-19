import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { OrgUnitDetailPage } from './OrgUnitDetailPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))

const operationsApi = {
  getChurchUnit: vi.fn(), listChurchUnits: vi.fn(), listMembers: vi.fn(), listOrgRoleAssignments: vi.fn(),
  listChurchUnitMemberCandidates: vi.fn(), createOrgRoleAssignment: vi.fn(), revokeOrgRoleAssignment: vi.fn(),
  getChurchUnitDependencies: vi.fn(), updateChurchUnit: vi.fn(), setChurchUnitStatus: vi.fn(), deleteChurchUnit: vi.fn(),
}

beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.getChurchUnit.mockResolvedValue({ id: 'church', kind: 'church', name: 'Taipei Church', status: 'active', version: 1 })
  operationsApi.listChurchUnits.mockResolvedValue([
    { id: 'church', kind: 'church', name: 'Taipei Church', status: 'active', version: 1 },
    { id: 'family', kind: 'family', parentId: 'church', name: 'North Family', status: 'active', version: 1 },
  ])
  operationsApi.listMembers.mockResolvedValue([{ id: 'member', account: { email: 'member@example.test', displayName: 'Member' } }])
  operationsApi.listOrgRoleAssignments.mockResolvedValue([])
  operationsApi.listChurchUnitMemberCandidates.mockResolvedValue([])
  operationsApi.getChurchUnitDependencies.mockResolvedValue({ children: { active: 1, total: 1 }, churchMemberships: { active: 0, total: 0 }, affiliations: { active: 0, total: 0 }, responsibilities: { active: 0, total: 0 }, meetings: { active: 0, total: 0 }, resources: { active: 0, total: 0 }, transfers: { active: 0, total: 0 }, canArchive: false, canDelete: false })
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { memberships: [], orgRoles: [], entitlements: [], version: '1' } }, operationsApi, profile: { permissions: ['*'] } } as never)
})

it('uses church-scoped tabs and switches to the member table', async () => {
  render(<MemoryRouter initialEntries={['/memberships/organization-units/church?tab=family&q=north']}><Routes><Route path="/memberships/organization-units/:orgUnitId" element={<OrgUnitDetailPage />} /></Routes></MemoryRouter>)
  expect((await screen.findAllByText('North Family')).length).toBeGreaterThan(0)
  await userEvent.click(screen.getByRole('button', { name: 'Members' }))
  expect(await screen.findByText('member@example.test')).toBeInTheDocument()
})

it('renames an authorized organization unit through the shared save action', async () => {
  operationsApi.updateChurchUnit.mockResolvedValue({ id: 'church', kind: 'church', name: 'Renamed Church', status: 'active', version: 2 })
  render(<MemoryRouter initialEntries={['/memberships/organization-units/church']}><Routes><Route path="/memberships/organization-units/:orgUnitId" element={<OrgUnitDetailPage />} /></Routes></MemoryRouter>)
  const settings = (await screen.findByRole('heading', { name: 'Unit settings' })).closest('section')!
  await userEvent.clear(within(settings).getByRole('textbox', { name: 'Name' }))
  await userEvent.type(within(settings).getByRole('textbox', { name: 'Name' }), 'Renamed Church')
  await userEvent.click(within(settings).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(operationsApi.updateChurchUnit).toHaveBeenCalledWith('church', 1, expect.objectContaining({ name: 'Renamed Church' })))
})
