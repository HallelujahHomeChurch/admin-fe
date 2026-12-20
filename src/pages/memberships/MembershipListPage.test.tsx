import { MembershipWorkspace } from './MembershipWorkspace'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { MembershipListPage } from './MembershipListPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))
const operationsApi = {
  getEntitlementBatchOptions: vi.fn(), listMemberDirectory: vi.fn(), listMembershipRequestQueue: vi.fn(),
  transitionChurchMembership: vi.fn(),
}
const member = { id: 'member-1', accountUserId: 'user-1', account: { accountUserId: 'user-1', email: 'member@example.test', displayName: 'Member' },
  churchStatus: 'active', churchName: 'Main Church', version: 1, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z' }
const request = { id: 'request', memberId: member.id, churchOrgUnitId: 'unit-1', displayName: 'Alex', churchName: 'Main Church',
  version: 7, allowedActions: ['approve', 'reject'] }
function show(url = '/memberships') {
  return render(<MemoryRouter initialEntries={[url]}><MembershipWorkspace><MembershipListPage /></MembershipWorkspace></MemoryRouter>)
}

beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.getEntitlementBatchOptions.mockResolvedValue({ global: false, entitlementCodes: [], audienceKinds: [], units: [] })
  operationsApi.listMemberDirectory.mockResolvedValue({ items: [member], page: 1 })
  operationsApi.listMembershipRequestQueue.mockResolvedValue({ items: [], page: 1 })
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: '1' } }, operationsApi, profile: { id: 'actor', permissions: ['memberships:read', 'memberships:manage'] } } as never)
})

it('uses one scoped directory even for multiple responsibilities and keeps the queue independent', async () => {
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { orgRoles: [], responsibilities: [{orgUnit:{id:'group'}},{orgUnit:{id:'family'}}] } }, operationsApi, profile: { id: 'actor', permissions: [] } } as never)
  operationsApi.listMemberDirectory.mockResolvedValueOnce({ items: [member], page: 1, nextPage: 2 })
  show('/memberships?q=%20Lin%20')
  const nav = await screen.findByRole('navigation', { name: 'Memberships' })
  expect(operationsApi.listMemberDirectory).toHaveBeenCalledWith({ page: 1, limit: 50, q: 'Lin', sort: undefined, direction: undefined }, expect.any(AbortSignal))
  await userEvent.click(within(nav).getByRole('button', {name: 'Next'}))
  await waitFor(() => expect(operationsApi.listMemberDirectory).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, q: 'Lin' }), expect.any(AbortSignal)))
  expect(operationsApi.listMembershipRequestQueue).toHaveBeenCalledTimes(1)
  expect(await screen.findByRole('button', {name: 'Next'})).toBeDisabled()
})

it('shows the member and links to membership management', async () => {
  show()
  expect(await screen.findByRole('link', { name: 'Edit member@example.test' })).toHaveAttribute('href', '/memberships/member-1')
  expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent?.replace(/[\u2195\u2191\u2193]/g, '').trim())).toEqual(['Member', 'Email', 'Church', 'Status', 'Latest update', 'Actions'])
  expect(screen.getByText('Main Church')).toBeInTheDocument()
  expect(screen.getByText(new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date('2026-09-01T00:00:00Z')))).toBeInTheDocument()
  expect(screen.queryByText('member-1')).not.toBeInTheDocument()
  expect(screen.queryByText('user-1')).not.toBeInTheDocument()
})

it('shows a missing church affiliation and timestamp without treating the row as test data', async () => {
  operationsApi.listMemberDirectory.mockResolvedValue({ page:1, items:[{ id: 'member-1', accountUserId: 'user-1', account: { accountUserId: 'user-1', email: 'member@example.test', displayName: 'Member' }, version: 1 }] })

  show()

  expect(await screen.findAllByText('No church affiliation')).toHaveLength(2)
  expect(screen.getByText('—')).toBeInTheDocument()
  expect(screen.queryByText(/test data/i)).not.toBeInTheDocument()
})

it('does not expose member or church IDs when related labels are unavailable', async () => {
  operationsApi.listMemberDirectory.mockResolvedValue({page: 1, items: [{id: 'member-hidden', churchStatus: 'pending', churchOrgUnitId:'church-hidden'}]})
  operationsApi.listMembershipRequestQueue.mockResolvedValue({page: 1, items: [{...request, displayName: undefined, churchName: undefined}]})
  show()

  expect((await screen.findAllByText('Member unavailable')).length).toBeGreaterThan(0)
  expect(screen.getAllByText('Church unavailable')).toHaveLength(2)
  expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  expect(screen.queryByText('member-hidden')).not.toBeInTheDocument()
  expect(screen.queryByText('church-hidden')).not.toBeInTheDocument()
})

it('renders church status from the server-paged member projection', async () => {
  operationsApi.listMemberDirectory.mockResolvedValue({page:1, items:[{
    id: 'member-1', accountUserId: 'user-1', churchOrgUnitId: 'projected-church', churchName: 'Projected Church', churchStatus: 'active',
    account: { accountUserId: 'user-1', email: 'member@example.test', displayName: 'Member' }, version: 1,
    createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z',
  }]})

  show()

  expect(await screen.findByText('Projected Church')).toBeInTheDocument()
  expect(screen.getByText('Member', { selector: '.hhc-status-badge' })).toBeInTheDocument()
})

it('hydrates pending member labels without appending them to the paged roster', async () => {
  operationsApi.listMembershipRequestQueue.mockResolvedValue({page: 1, items: [{...request, memberId:'member-2',displayName:'Pending Member',email:'pending@example.test'}]})
  show()

  expect(await screen.findByText('Pending Member')).toBeInTheDocument()
  const roster = screen.getByRole('link', { name: 'Edit member@example.test' }).closest('table')!
  expect(within(roster).getAllByRole('row')).toHaveLength(2)
  expect(within(roster).queryByText('Pending Member')).not.toBeInTheDocument()
  expect(screen.getByText('This page · 1 members')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Edit pending@example.test' })).not.toBeInTheDocument()
  await userEvent.click(within(roster).getByRole('button', { name: 'Member' }))
  await waitFor(() => expect(operationsApi.listMemberDirectory).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, limit: 50, sort: 'displayName', direction: 'asc' }), expect.any(AbortSignal)))
})

it('shows the batch entry only after authoritative grant options allow it', async () => {
  operationsApi.getEntitlementBatchOptions.mockResolvedValue({ global: true, entitlementCodes: ['video.meeting-recordings.access'], audienceKinds: ['all', 'members'], units: [] })
  show()
  expect(await screen.findByRole('button', { name: 'Grant feature' })).toBeInTheDocument()
})

it.each(['Approve', 'Reject'])('separates %s from dismissal and uses the application version and church', async action => {
  operationsApi.listMembershipRequestQueue.mockResolvedValue({page: 1, items: [request]})
  operationsApi.transitionChurchMembership.mockResolvedValue({...request, version: 8, status: action === 'Approve' ? 'active' : 'rejected'})
  show()
  const trigger = await screen.findByRole('button', { name: action })
  await userEvent.click(trigger)
  const dialog = await screen.findByRole('alertdialog')
  expect(dialog).toHaveTextContent('Alex · Main Church')
  expect(within(dialog).getByRole('button', { name: action })).toHaveClass(action === 'Approve' ? 'hhc-button--primary' : 'hhc-button--danger')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Back' }))
  expect(operationsApi.transitionChurchMembership).not.toHaveBeenCalled()
  await userEvent.click(trigger)
  operationsApi.listMembershipRequestQueue.mockRejectedValueOnce(new Error('offline'))
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: action }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load pending requests.')
  expect(screen.getByText('Request processed.')).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(operationsApi.transitionChurchMembership).toHaveBeenCalledTimes(1)
  expect(operationsApi.transitionChurchMembership).toHaveBeenCalledWith('request', 7, action.toLowerCase())
})

it('uses the same server field and direction for narrow sorting without dropping the query', async () => {
  render(<MemoryRouter initialEntries={['/?q=member']}><MembershipWorkspace><MembershipListPage /></MembershipWorkspace></MemoryRouter>)
  await screen.findByText('Main Church')
  await userEvent.click(screen.getByLabelText('Sort'))
  await userEvent.click(await screen.findByRole('option', { name: 'Church · Descending' }))
  await waitFor(() => expect(operationsApi.listMemberDirectory).toHaveBeenLastCalledWith(expect.objectContaining({q:'member', page:1, sort:'church', direction:'desc'}), expect.any(AbortSignal)))
  expect(screen.getByText('This page · 1 members')).toBeVisible()
})

it('bounds empty queue fallback and keeps directory results untouched', async () => {
  operationsApi.listMembershipRequestQueue.mockImplementation(({page}) =>
    Promise.resolve({page, items: [request], nextPage: page + 1}))
  show()
  for (const page of [2, 3, 4]) {
    const nav = await screen.findByRole('navigation', {name: 'Pending members'})
    if (page === 4) operationsApi.listMembershipRequestQueue.mockResolvedValue({page, items: []})
    await userEvent.click(within(nav).getByRole('button', {name:'Next'}))
  }
  await waitFor(() => expect(operationsApi.listMembershipRequestQueue.mock.calls.map(([q]) => q.page)).toEqual([1,2,3,4,3,1]))
  expect(screen.getByText('member@example.test')).toBeVisible()
  expect(operationsApi.listMemberDirectory).toHaveBeenCalledTimes(1)
})

it('keeps an unknown result distinct from a new request by the same member and retries only reads', async () => {
  operationsApi.listMembershipRequestQueue.mockResolvedValueOnce({page:1,items:[request]})
    .mockResolvedValue({page:1,items:[{...request,id:'new-request'}]})
  operationsApi.transitionChurchMembership.mockRejectedValue(new Error('timeout'))
  show()
  await userEvent.click(await screen.findByRole('button', {name:'Approve'}))
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name:'Approve'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to confirm')
  expect(await screen.findByRole('button', {name:'Approve'})).toBeEnabled()
  await userEvent.click(screen.getByRole('button', {name:'Reload'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to confirm')
  expect(operationsApi.transitionChurchMembership).toHaveBeenCalledTimes(1)
})

it('preserves the first failed decision across another approval and unlocks only after a matching reread', async () => {
  const other = {...request,id:'other',memberId:'other-member',displayName:'Jordan'}
  operationsApi.listMembershipRequestQueue.mockResolvedValue({page:1,items:[request,other]})
  operationsApi.transitionChurchMembership.mockRejectedValueOnce({status:412})
    .mockResolvedValueOnce({...other,status:'active',version:8})
  show()
  async function approve(name: string) {
    const row = (await screen.findByText(name)).closest('tr')!
    await userEvent.click(within(row).getByRole('button',{name:'Approve'}))
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Approve'}))
  }
  await approve('Alex')
  expect(await screen.findByRole('alert')).toHaveTextContent('permissions changed')
  operationsApi.listMembershipRequestQueue.mockResolvedValue({page:1,items:[request]})
  await approve('Jordan')
  expect(await screen.findByRole('button',{name:'Approve'})).toBeDisabled()
  expect(screen.getByRole('alert')).toHaveTextContent('permissions changed')
  await userEvent.click(screen.getByRole('button',{name:'Reload'}))
  expect(await screen.findByRole('button',{name:'Approve'})).toBeEnabled()
  expect(operationsApi.transitionChurchMembership).toHaveBeenCalledTimes(2)
})
