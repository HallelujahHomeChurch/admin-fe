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
  updateChurchUnit: vi.fn(), setChurchUnitStatus: vi.fn(), deleteChurchUnit: vi.fn(), getMember: vi.fn(),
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
  operationsApi.getMember.mockResolvedValue({ id: 'member', account: { displayName: 'Member', email: 'member@example.test' } })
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
  expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Name', 'Email', 'Type', 'Unit kind', 'Actions'])
  expect(within(table).getByRole('link', { name: 'Edit Member' })).toHaveAttribute('href', '/memberships/member?returnTo=%2Fmemberships%2Forganization-units%2Fchurch')
})

it('searches the full account directory before member paging and hints on one character', async () => {
  mount('/memberships/organization-units/church?q=member')
  await waitFor(() => expect(operationsApi.listCurrentUnitMembers).toHaveBeenCalledWith('church', 1, 'member'))
})

it('shows a hint instead of a false empty member search for one character', async () => {
  mount('/memberships/organization-units/church?q=m')
  expect(await screen.findByText('Enter at least two characters to search members.')).toBeInTheDocument()
  expect(operationsApi.listCurrentUnitMembers).not.toHaveBeenCalled()
})

it('shows three trailing breadcrumbs with the first hidden on mobile', async () => {
  operationsApi.getChurchUnit.mockResolvedValue({ id: 'group', kind: 'small_group', parentId: 'family', name: 'Hidden Group', status: 'active', version: 1 })
  mount('/memberships/organization-units/group')
  const breadcrumb = await screen.findByRole('navigation', { name: 'Parent' })
  expect(breadcrumb).toHaveTextContent('Taipei Church›North Family›Hidden Group')
  expect(breadcrumb.querySelector('.breadcrumb-desktop-only')).toHaveTextContent('Taipei Church')
})

it('keeps scoped leaders within their managed breadcrumb path', async () => {
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { orgRoles: [{ role: 'family_leader', orgUnit: { id: 'family' } }] } }, operationsApi, profile: { permissions: [] } } as never)
  operationsApi.getChurchUnit.mockResolvedValue({ id: 'group', kind: 'small_group', parentId: 'family', name: 'Hidden Group', status: 'active', version: 1 })
  mount('/memberships/organization-units/group')
  const breadcrumb = await screen.findByRole('navigation', { name: 'Parent' })
  expect(breadcrumb).toHaveTextContent('Managed units›North Family›Hidden Group')
  expect(breadcrumb).not.toHaveTextContent('Taipei Church')
  expect(within(breadcrumb).getByRole('link', { name: 'Managed units' })).toHaveAttribute('href', '/memberships/organization-units')
})

it('keeps two unit leaders in settings and saves contact email', async () => {
  operationsApi.listOrgRoleAssignments.mockResolvedValue([
    { id: 'role-1', orgUnitId: 'church', memberId: 'leader-1', role: 'pastor', status: 'active', version: 1 },
    { id: 'role-2', orgUnitId: 'church', memberId: 'leader-2', role: 'pastor', status: 'active', version: 1 },
  ])
  operationsApi.updateChurchUnit.mockResolvedValue({ id: 'church', kind: 'church', name: 'Taipei Church', email: 'office@example.org', status: 'active', version: 2 })
  mount()
  await userEvent.click(await screen.findByRole('button', { name: 'Unit settings' }))
  const dialog = screen.getByRole('dialog', { name: 'Unit settings' })
  expect(within(dialog).getAllByRole('checkbox')).toHaveLength(2)
  await userEvent.type(within(dialog).getByRole('textbox', { name: 'Email' }), 'office@example.org')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(operationsApi.updateChurchUnit).toHaveBeenCalledWith('church', 1, expect.objectContaining({ email: 'office@example.org' })))
})

it('explains an invalid contact email without saving or closing settings', async () => {
  mount()
  await userEvent.click(await screen.findByRole('button', { name: 'Unit settings' }))
  const dialog = screen.getByRole('dialog', { name: 'Unit settings' })
  await userEvent.type(within(dialog).getByRole('textbox', { name: 'Email' }), 'invalid')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Enter a valid Email address.')
  expect(operationsApi.updateChurchUnit).not.toHaveBeenCalled()
  expect(dialog).toBeInTheDocument()
})

it('pages the current-unit roster with the shared table footer', async () => {
  mount()
  expect(await screen.findByRole('table')).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Unit settings' })).not.toBeInTheDocument()
  expect(screen.getByText('Member page 1')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Next' }))
  await waitFor(() => expect(operationsApi.listCurrentUnitMembers).toHaveBeenCalledWith('church', 2, undefined))
})

it('opens icon edit and saves the current unit name', async () => {
  operationsApi.updateChurchUnit.mockResolvedValue({ id: 'church', kind: 'church', name: 'Renamed Church', status: 'active', version: 2 })
  mount()
  await userEvent.click(await screen.findByRole('button', { name: 'Unit settings' }))
  const settings = screen.getByRole('dialog', { name: 'Unit settings' })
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
  await userEvent.click(await screen.findByRole('button', { name: 'Unit settings' }))
  const settings = screen.getByRole('dialog', { name: 'Unit settings' })
  await userEvent.clear(within(settings).getByRole('textbox', { name: 'Name' }))
  await userEvent.type(within(settings).getByRole('textbox', { name: 'Name' }), 'Renamed Church')
  await userEvent.click(within(settings).getByRole('checkbox'))
  await userEvent.click(within(settings).getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save responsible people')
  expect(within(settings).getByRole('textbox', { name: 'Name' })).toBeInTheDocument()
})
