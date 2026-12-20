import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { MembershipListPage } from './MembershipListPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))
const operationsApi = { getEntitlementBatchOptions: vi.fn(), listMembers: vi.fn(), listChurchUnits: vi.fn(), listChurchMemberships: vi.fn(), listMembershipRequests: vi.fn(), getMember: vi.fn(), transitionChurchMembership: vi.fn() }

beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.getEntitlementBatchOptions.mockResolvedValue({ global: false, entitlementCodes: [], audienceKinds: [], units: [] })
  operationsApi.listMembers.mockResolvedValue([{ id: 'member-1', accountUserId: 'user-1', account: { accountUserId: 'user-1', email: 'member@example.test', displayName: 'Member' }, version: 1, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z' }])
  operationsApi.listChurchMemberships.mockResolvedValue([{ id: 'membership-1', memberId: 'member-1', churchOrgUnitId: 'unit-1', status: 'active', requestedBy: 'admin-1', version: 1, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z' }])
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'unit-1', kind: 'church', name: 'Main Church', status: 'active', version: 1 }])
  operationsApi.listMembershipRequests.mockResolvedValue([])
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: '1' } }, operationsApi, profile: { id: 'actor', permissions: ['memberships:read', 'memberships:manage'] } } as never)
})

it('loads a family responsible person roster from the family and descendant units only', async () => {
  operationsApi.listMembers.mockResolvedValue([])
  operationsApi.listChurchMemberships.mockResolvedValue([])
  operationsApi.listChurchUnits.mockResolvedValue([
    { id: 'church', kind: 'church', name: 'Church', status: 'active' },
    { id: 'family', kind: 'family', parentId: 'church', name: 'Family', status: 'active' },
    { id: 'group', kind: 'small_group', parentId: 'family', name: 'Group', status: 'active' },
    { id: 'sibling', kind: 'family', parentId: 'church', name: 'Sibling', status: 'active' },
  ])
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { orgRoles: [], responsibilities: [{ responsibilityId: 'r-1', orgUnit: { id: 'family', kind: 'family', name: 'Family' } }] } }, operationsApi, profile: { id: 'actor', permissions: [] } } as never)
  render(<MemoryRouter><MembershipListPage /></MemoryRouter>)
  await waitFor(() => expect(operationsApi.listMembers).toHaveBeenCalled())
  expect(operationsApi.listMembers).toHaveBeenCalledWith(expect.objectContaining({ orgUnitId: 'family' }))
  expect(operationsApi.listMembers).toHaveBeenCalledWith(expect.objectContaining({ orgUnitId: 'group' }))
  expect(operationsApi.listMembers).not.toHaveBeenCalledWith(expect.objectContaining({ orgUnitId: 'sibling' }))
})

it('shows the member and links to membership management', async () => {
  render(<MemoryRouter><MembershipListPage /></MemoryRouter>)
  expect(await screen.findByRole('link', { name: 'Edit member@example.test' })).toHaveAttribute('href', '/memberships/member-1')
  expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent?.replace(/[\u2195\u2191\u2193]/g, '').trim())).toEqual(['Member', 'Email', 'Church', 'Status', 'Latest update', 'Actions'])
  expect(screen.getByText('Main Church')).toBeInTheDocument()
  expect(screen.getByText(new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date('2026-09-01T00:00:00Z')))).toBeInTheDocument()
  expect(screen.queryByText('member-1')).not.toBeInTheDocument()
  expect(screen.queryByText('user-1')).not.toBeInTheDocument()
})

it('shows a missing church affiliation and timestamp without treating the row as test data', async () => {
  operationsApi.listMembers.mockResolvedValue([{ id: 'member-1', accountUserId: 'user-1', account: { accountUserId: 'user-1', email: 'member@example.test', displayName: 'Member' }, version: 1 }])
  operationsApi.listChurchMemberships.mockResolvedValue([])

  render(<MemoryRouter><MembershipListPage /></MemoryRouter>)

  expect(await screen.findAllByText('No church affiliation')).toHaveLength(2)
  expect(screen.getByText('—')).toBeInTheDocument()
  expect(screen.queryByText(/test data/i)).not.toBeInTheDocument()
})

it('does not expose member or church IDs when related labels are unavailable', async () => {
  operationsApi.listMembers.mockResolvedValue([{ id: 'member-hidden', accountUserId: 'user-hidden', version: 1 }])
  operationsApi.listChurchMemberships.mockResolvedValue([{ id: 'membership-hidden', memberId: 'member-hidden', churchOrgUnitId: 'church-hidden', status: 'pending', requestedBy: 'admin-1', version: 1 }])
  operationsApi.listChurchUnits.mockResolvedValue([])

  render(<MemoryRouter><MembershipListPage /></MemoryRouter>)

  expect((await screen.findAllByText('Member unavailable')).length).toBeGreaterThan(0)
  expect(screen.getAllByText('Church unavailable')).toHaveLength(2)
  expect(screen.queryByText('member-hidden')).not.toBeInTheDocument()
  expect(screen.queryByText('church-hidden')).not.toBeInTheDocument()
})

it('renders church status from the server-paged member projection', async () => {
  operationsApi.listMembers.mockResolvedValue([{
    id: 'member-1', accountUserId: 'user-1', churchOrgUnitId: 'projected-church', churchName: 'Projected Church', churchStatus: 'active',
    account: { accountUserId: 'user-1', email: 'member@example.test', displayName: 'Member' }, version: 1,
    createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z',
  }])
  operationsApi.listChurchMemberships.mockResolvedValue([])

  render(<MemoryRouter><MembershipListPage /></MemoryRouter>)

  expect(await screen.findByText('Projected Church')).toBeInTheDocument()
  expect(screen.getByText('Member', { selector: '.hhc-status-badge' })).toBeInTheDocument()
})

it('hydrates pending member labels without appending them to the paged roster', async () => {
  operationsApi.listChurchMemberships.mockResolvedValue([{ id: 'pending-1', memberId: 'member-2', churchOrgUnitId: 'unit-1', status: 'pending', requestedBy: 'admin-1', version: 1 }])
  operationsApi.getMember.mockResolvedValue({ id: 'member-2', accountUserId: 'user-2', account: { accountUserId: 'user-2', email: 'pending@example.test', displayName: 'Pending Member' }, version: 1 })

  render(<MemoryRouter><MembershipListPage /></MemoryRouter>)

  expect(await screen.findByText('Pending Member')).toBeInTheDocument()
  const roster = screen.getByRole('link', { name: 'Edit member@example.test' }).closest('table')!
  expect(within(roster).getAllByRole('row')).toHaveLength(2)
  expect(within(roster).queryByText('Pending Member')).not.toBeInTheDocument()
  expect(screen.getByText('1 members')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Edit pending@example.test' })).not.toBeInTheDocument()
  await userEvent.click(within(roster).getByRole('button', { name: 'Member' }))
  await waitFor(() => expect(operationsApi.listMembers).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, limit: 50, sort: 'displayName', direction: 'asc' })))
})

it('shows the batch entry only after authoritative grant options allow it', async () => {
  operationsApi.getEntitlementBatchOptions.mockResolvedValue({ global: true, entitlementCodes: ['video.meeting-recordings.access'], audienceKinds: ['all', 'members'], units: [] })
  render(<MemoryRouter><MembershipListPage /></MemoryRouter>)
  expect(await screen.findByRole('button', { name: 'Grant feature' })).toBeInTheDocument()
})

it.each(['Approve', 'Reject'])('separates %s from dismissal and uses the application version and church', async action => {
  operationsApi.listMembers.mockResolvedValue([{ id: 'member-1', account: { displayName: 'Alex' }, churchName: 'Other Church' }])
  operationsApi.listChurchMemberships.mockResolvedValue([{ id: 'request', memberId: 'member-1', churchOrgUnitId: 'unit-1', status: 'pending', version: 7 }])
  render(<MemoryRouter><MembershipListPage /></MemoryRouter>)
  const trigger = await screen.findByRole('button', { name: action })
  await userEvent.click(trigger)
  const dialog = await screen.findByRole('alertdialog')
  expect(dialog).toHaveTextContent('Alex · Main Church')
  expect(within(dialog).getByRole('button', { name: action })).toHaveClass(action === 'Approve' ? 'hhc-button--primary' : 'hhc-button--danger')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Back' }))
  expect(operationsApi.transitionChurchMembership).not.toHaveBeenCalled()
  await userEvent.click(trigger)
  operationsApi.listChurchMemberships.mockRejectedValueOnce(new Error('offline'))
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: action }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load members.')
  expect(screen.getByRole('button', { name: action })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(operationsApi.transitionChurchMembership).toHaveBeenCalledTimes(1)
  expect(operationsApi.transitionChurchMembership).toHaveBeenCalledWith('request', 7, action.toLowerCase())
})

it('uses the same server field and direction for narrow sorting without dropping the query', async () => {
  render(<MemoryRouter initialEntries={['/?q=member']}><MembershipListPage /></MemoryRouter>)
  await screen.findByText('Main Church')
  await userEvent.click(screen.getByLabelText('Sort'))
  await userEvent.click(await screen.findByRole('option', { name: 'Church · Descending' }))
  await waitFor(() => expect(operationsApi.listMembers).toHaveBeenLastCalledWith(expect.objectContaining({q:'member', page:1, sort:'church', direction:'desc'})))
  expect(screen.getByText('This page · 1 members')).toBeVisible()
})
