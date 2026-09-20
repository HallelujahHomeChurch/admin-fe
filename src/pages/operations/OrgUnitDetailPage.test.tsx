import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { OrgUnitDetailPage } from './OrgUnitDetailPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))

const operationsApi = {
  getChurchUnit: vi.fn(), listChurchUnits: vi.fn(), listCurrentUnitMembers: vi.fn(), listOrgRoleAssignments: vi.fn(),
  listChurchUnitMemberCandidates: vi.fn(), listChurchUnitAccountCandidates: vi.fn(), admitChurchUnitMembers: vi.fn(),
  createOrgRoleAssignment: vi.fn(), revokeOrgRoleAssignment: vi.fn(), getChurchUnitDependencies: vi.fn(),
  updateChurchUnit: vi.fn(), setChurchUnitStatus: vi.fn(), deleteChurchUnit: vi.fn(),
}

function mount(path = '/memberships/organization-units/church') {
  return render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/memberships/organization-units/:orgUnitId" element={<OrgUnitDetailPage />} /></Routes></MemoryRouter>)
}

beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.getChurchUnit.mockResolvedValue({ id: 'church', kind: 'church', name: 'Taipei Church', status: 'active', version: 1 })
  operationsApi.listChurchUnits.mockResolvedValue([
    { id: 'church', kind: 'church', name: 'Taipei Church', status: 'active', version: 1 },
    { id: 'family', kind: 'family', parentId: 'church', name: 'North Family', status: 'active', version: 1 },
    { id: 'group', kind: 'small_group', parentId: 'family', name: 'Hidden Group', status: 'active', version: 1 },
  ])
  operationsApi.listCurrentUnitMembers.mockResolvedValue({ items: [{ id: 'member', account: { email: 'member@example.test', displayName: 'Member' } }], page: 1, nextPage: 2 })
  operationsApi.listOrgRoleAssignments.mockResolvedValue([])
  operationsApi.listChurchUnitMemberCandidates.mockResolvedValue([])
  operationsApi.listChurchUnitAccountCandidates.mockResolvedValue({ items: [{ account: { accountUserId: 'account-1', displayName: 'Alice', email: 'alice@example.test' }, state: 'available' }], page: 1 })
  operationsApi.admitChurchUnitMembers.mockResolvedValue([{ index: 0, status: 'completed' }])
  operationsApi.getChurchUnitDependencies.mockResolvedValue({ canArchive: false, canDelete: false })
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { memberships: [], orgRoles: [], entitlements: [], version: '1' } }, operationsApi, profile: { permissions: ['*'] } } as never)
})

it('shows direct units and current-unit members in one table without descendant role requests', async () => {
  mount()
  const table = await screen.findByRole('table')
  expect(within(table).getByText('North Family')).toBeInTheDocument()
  expect(within(table).getByText('member@example.test')).toBeInTheDocument()
  expect(within(table).queryByText('Hidden Group')).not.toBeInTheDocument()
  expect(operationsApi.listOrgRoleAssignments).toHaveBeenCalledWith({ orgUnitId: 'church', limit: 100 })
  expect(operationsApi.listOrgRoleAssignments).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('link', { name: 'Unit' })).toHaveAttribute('href', '/memberships/organization-units/new?parentId=church')
})

it('pages the current-unit roster and keeps settings above the table', async () => {
  mount()
  const settings = await screen.findByRole('heading', { name: 'Unit settings' })
  expect(settings.closest('section')!.compareDocumentPosition(screen.getByRole('table')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Next' }))
  await waitFor(() => expect(operationsApi.listCurrentUnitMembers).toHaveBeenCalledWith('church', 2))
})

it('opens icon edit and saves the current unit name', async () => {
  operationsApi.updateChurchUnit.mockResolvedValue({ id: 'church', kind: 'church', name: 'Renamed Church', status: 'active', version: 2 })
  mount()
  const settings = (await screen.findByRole('heading', { name: 'Unit settings' })).closest('section')!
  await userEvent.click(within(settings).getByRole('button', { name: 'Edit' }))
  await userEvent.clear(within(settings).getByRole('textbox', { name: 'Name' }))
  await userEvent.type(within(settings).getByRole('textbox', { name: 'Name' }), 'Renamed Church')
  await userEvent.click(within(settings).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(operationsApi.updateChurchUnit).toHaveBeenCalledWith('church', 1, expect.objectContaining({ name: 'Renamed Church' })))
})

it('joins selected accounts only to the current unit', async () => {
  mount()
  await userEvent.click(await screen.findByRole('button', { name: 'Member' }))
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search HHC accounts' }), 'alice')
  await waitFor(() => expect(operationsApi.listChurchUnitAccountCandidates).toHaveBeenCalledWith('church', 'alice', 1, expect.any(AbortSignal)))
  await userEvent.click(await screen.findByRole('checkbox'))
  await userEvent.click(screen.getByRole('button', { name: 'Add members (1)' }))
  await waitFor(() => expect(operationsApi.admitChurchUnitMembers).toHaveBeenCalledWith('church', ['account-1'], expect.any(String)))
})

it('names account search failures and clears the error when the query changes', async () => {
  operationsApi.listChurchUnitAccountCandidates.mockRejectedValueOnce(new Error('unavailable'))
  mount()
  await userEvent.click(await screen.findByRole('button', { name: 'Member' }))
  const search = screen.getByRole('searchbox', { name: 'Search HHC accounts' })
  await userEvent.type(search, 'alice')
  expect(await screen.findByText('Could not search accounts')).toBeInTheDocument()
  await userEvent.clear(search)
  await userEvent.type(search, 'bob')
  expect(screen.queryByText('Could not search accounts')).not.toBeInTheDocument()
  await waitFor(() => expect(operationsApi.listChurchUnitAccountCandidates).toHaveBeenCalledWith('church', 'bob', 1, expect.any(AbortSignal)))
})

it('keeps editing open and names a partial responsibility failure', async () => {
  operationsApi.listOrgRoleAssignments.mockResolvedValue([{ id: 'role-1', orgUnitId: 'church', memberId: 'member', role: 'pastor', status: 'active', version: 1 }])
  operationsApi.updateChurchUnit.mockResolvedValue({ id: 'church', kind: 'church', name: 'Renamed Church', status: 'active', version: 2 })
  operationsApi.revokeOrgRoleAssignment.mockRejectedValue(new Error('unavailable'))
  mount()
  const settings = (await screen.findByRole('heading', { name: 'Unit settings' })).closest('section')!
  await userEvent.click(within(settings).getByRole('button', { name: 'Edit' }))
  await userEvent.clear(within(settings).getByRole('textbox', { name: 'Name' }))
  await userEvent.type(within(settings).getByRole('textbox', { name: 'Name' }), 'Renamed Church')
  await userEvent.click(within(settings).getByRole('checkbox'))
  await userEvent.click(within(settings).getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save responsible people')
  expect(within(settings).getByRole('textbox', { name: 'Name' })).toBeInTheDocument()
})
