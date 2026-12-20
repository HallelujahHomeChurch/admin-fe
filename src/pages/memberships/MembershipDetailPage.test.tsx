import { MembershipWorkspace } from './MembershipWorkspace'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'

import { useAuth } from '../../auth/auth-context'
import { OperationsApi } from '../../lib/operations-api'
import { MembershipDetailPage } from './MembershipDetailPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en', messages: { discardChangesTitle: 'Discard changes?', unsavedChangesDescription: 'Unsaved changes', discardChanges: 'Discard changes', keepEditing: 'Keep editing' } }) }))
const operationsApi = { listMembershipRequestQueue: vi.fn(), getMember: vi.fn(), listChurchMemberships: vi.fn(), transitionChurchMembership: vi.fn(), listMembershipTransfers: vi.fn(), createMembershipTransfer: vi.fn(), transitionMembershipTransfer: vi.fn(), listOrgMemberships: vi.fn(), createOrgMembership: vi.fn(), removeOrgMembership: vi.fn(), listEntitlementAssignments: vi.fn(), listOrgRoleAssignments: vi.fn(), createEntitlementAssignment: vi.fn(), revokeEntitlementAssignment: vi.fn(), listChurchUnits: vi.fn(), createOrgRoleAssignment: vi.fn(), revokeOrgRoleAssignment: vi.fn() }

beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.getMember.mockResolvedValue({ id: 'member-1', accountUserId: 'user-1', account: { accountUserId: 'user-1', email: 'member@example.test', displayName: 'Ada Lin' }, version: 1, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z' })
  operationsApi.listMembershipRequestQueue.mockResolvedValue({items: [], page: 1})
  operationsApi.listChurchMemberships.mockResolvedValue([])
  operationsApi.listOrgMemberships.mockResolvedValue([])
  operationsApi.listEntitlementAssignments.mockResolvedValue([])
  operationsApi.listOrgRoleAssignments.mockResolvedValue([])
  operationsApi.listMembershipTransfers.mockResolvedValue([])
  operationsApi.listChurchUnits.mockResolvedValue([])
  operationsApi.createEntitlementAssignment.mockResolvedValue({})
  operationsApi.removeOrgMembership.mockResolvedValue({})
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: '1' } }, operationsApi, profile: { permissions: ['memberships:read', 'memberships:manage'] } } as never)
})

it('returns to the originating account for an allowlisted return path', async () => {
  const userId = '018f47d2-e5d1-7f3f-8f18-6c8e32621f71'
  render(<RouterProvider router={createMemoryRouter([{ path: "/memberships/:memberId", element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: [`/memberships/member-1?returnTo=${encodeURIComponent(`/users/${userId}`)}`] })} />)

  expect(await screen.findByRole('link', { name: 'Back' })).toHaveAttribute('href', `/users/${userId}`)
})

it('removes a non-final direct binding without confirmation', async () => {
  operationsApi.listOrgMemberships.mockResolvedValue([{ id: 'binding-1', orgUnitId: 'group', memberId: 'member-1', version: 2 }])
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'church', kind: 'church', name: 'Church', status: 'active' }, { id: 'group', kind: 'small_group', parentId: 'church', name: 'Group', status: 'active' }])
  render(<RouterProvider router={createMemoryRouter([{ path: "/memberships/:memberId", element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Remove affiliation Group' }))
  await waitFor(() => expect(operationsApi.removeOrgMembership).toHaveBeenCalledWith('binding-1', 2, false))
  expect(screen.queryByRole('dialog', { name: 'Remove affiliation' })).not.toBeInTheDocument()
})

it('ends membership through the final-binding conflict and exposes no direct end action', async () => {
  operationsApi.listChurchMemberships.mockResolvedValue([{ id: 'membership-1', memberId: 'member-1', churchOrgUnitId: 'church', status: 'active', version: 1 }])
  operationsApi.listOrgMemberships.mockResolvedValue([{ id: 'binding-1', orgUnitId: 'church', memberId: 'member-1', version: 2 }])
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'church', kind: 'church', name: 'Church', status: 'active' }])
  operationsApi.removeOrgMembership.mockRejectedValueOnce(new OperationsApiError(409, 'last_binding_requires_membership_end')).mockResolvedValueOnce({})
  render(<RouterProvider router={createMemoryRouter([{ path: "/memberships/:memberId", element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Remove affiliation Church' }))
  const dialog = await screen.findByRole('dialog', { name: 'Remove affiliation' })
  expect(dialog).toHaveTextContent('End this person’s Church membership?')
  await userEvent.click(within(dialog).getByRole('button', { name: 'End membership' }))
  await waitFor(() => expect(operationsApi.removeOrgMembership).toHaveBeenLastCalledWith('binding-1', 2, true))
  await userEvent.click(screen.getByRole('button', { name: 'Church' }))
  expect(screen.queryByRole('button', { name: 'End church membership' })).not.toBeInTheDocument()
})

it('reports a final-binding removal failure as a removal error', async () => {
  operationsApi.listChurchMemberships.mockResolvedValue([{ id: 'membership-1', memberId: 'member-1', churchOrgUnitId: 'church', status: 'active', version: 1 }])
  operationsApi.listOrgMemberships.mockResolvedValue([{ id: 'binding-1', orgUnitId: 'church', memberId: 'member-1', version: 2 }])
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'church', kind: 'church', name: 'Church', status: 'active' }])
  operationsApi.removeOrgMembership.mockRejectedValueOnce(new OperationsApiError(409, 'last_binding_requires_membership_end')).mockRejectedValueOnce(new OperationsApiError(500, 'internal_error'))
  render(<RouterProvider router={createMemoryRouter([{ path: "/memberships/:memberId", element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Remove affiliation Church' }))
  const dialog = await screen.findByRole('dialog', { name: 'Remove affiliation' })
  await userEvent.click(within(dialog).getByRole('button', { name: 'End membership' }))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Could not remove this affiliation')
})

it('grants one explicit bulletin edition entitlement without a staff permission', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: "/memberships/:memberId", element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  expect(await screen.findByRole('heading', { name: /Ada Lin/ })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Grant Traditional Chinese bulletin' }))
  await waitFor(() => expect(operationsApi.createEntitlementAssignment).toHaveBeenCalledWith(expect.objectContaining({ memberId: 'member-1', entitlementCode: 'bulletin.general.zh-Hant.access', source: 'manual_assignment' }), expect.any(String)))
  expect(screen.getByRole('status')).toHaveTextContent('Saved')
})

it('grants video access only through the active member entitlement', async () => {
  operationsApi.listChurchMemberships.mockResolvedValue([{ id: 'church-membership', memberId: 'member-1', churchOrgUnitId: 'church', status: 'active', version: 1 }])
  render(<RouterProvider router={createMemoryRouter([{ path: "/memberships/:memberId", element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Grant Member videos' }))
  await waitFor(() => expect(operationsApi.createEntitlementAssignment).toHaveBeenCalledWith(expect.objectContaining({ memberId: 'member-1', entitlementCode: 'video.meeting-recordings.access', source: 'manual_assignment' }), expect.any(String)))
})

it('does not offer video access for a pending church member', async () => {
  operationsApi.listChurchMemberships.mockResolvedValue([{ id: 'church-membership', memberId: 'member-1', churchOrgUnitId: 'church', status: 'pending', version: 1 }])
  render(<RouterProvider router={createMemoryRouter([{ path: "/memberships/:memberId", element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  expect(await screen.findByRole('heading', { name: /Ada Lin/ })).toBeInTheDocument()
  expect(screen.queryByText('Member videos')).not.toBeInTheDocument()
})

it('shows only extra permissions in the member profile', async () => {
  operationsApi.listOrgRoleAssignments.mockResolvedValue([{ id: 'role-1', memberId: 'member-1', orgUnitId: 'unit-1', role: 'meeting_manager', status: 'active', assignedBy: 'admin-1', assignedAt: '2026-09-01T00:00:00Z', version: 1 }])
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'unit-1', kind: 'family', name: 'North Family', status: 'active', version: 1 }])
  render(<RouterProvider router={createMemoryRouter([{ path: "/memberships/:memberId", element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  const section = (await screen.findByRole('heading', { name: 'Extra permissions' })).closest('section')!
  expect(within(section).getAllByText('Meeting manager').length).toBeGreaterThan(0)
})

it('places entitlements and affiliations side by side with extra permissions below', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: "/memberships/:memberId", element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  const entitlements = (await screen.findByRole('heading', { name: 'Member access' })).closest('section')!
  const affiliations = screen.getByRole('heading', { name: 'Organization units' }).closest('section')!
  const extraPermissions = screen.getByRole('heading', { name: 'Extra permissions' }).closest('section')!
  expect(entitlements).not.toHaveClass('user-settings-section--wide')
  expect(affiliations).not.toHaveClass('user-settings-section--wide')
  expect(extraPermissions).toHaveClass('user-settings-section--wide')
  expect(entitlements.compareDocumentPosition(affiliations) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(affiliations.compareDocumentPosition(extraPermissions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

it('approves the source side of a pending church transfer', async () => {
  operationsApi.listChurchMemberships.mockResolvedValue([{ id: 'church-membership', memberId: 'member-1', churchOrgUnitId: 'church-a', status: 'active', requestedBy: 'admin-1', version: 1, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z' }])
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'church-a', kind: 'church', name: 'Church A', status: 'active', version: 1 }, { id: 'church-b', kind: 'church', name: 'Church B', status: 'active', version: 1 }])
  operationsApi.listMembershipTransfers.mockResolvedValue([{ id: 'transfer-1', memberId: 'member-1', sourceChurchOrgUnitId: 'church-a', targetChurchOrgUnitId: 'church-b', status: 'pending_source_approval', initiatedBy: 'admin-1', version: 1, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z' }])
  operationsApi.transitionMembershipTransfer.mockResolvedValue({})
  render(<RouterProvider router={createMemoryRouter([{ path: "/memberships/:memberId", element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Church' }))
  expect(await screen.findByText('Awaiting source approval')).toBeInTheDocument()
  expect(screen.queryByRole('textbox', { name: 'Reason' })).not.toBeInTheDocument()
  expect(screen.queryByRole('table', { name: 'Church transfer' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
  await waitFor(() => expect(operationsApi.transitionMembershipTransfer).toHaveBeenCalledWith('transfer-1', 1, 'approve-source'))
})

it('shows only leaf affiliations and a one-line desktop title', async () => {
  operationsApi.listOrgMemberships.mockResolvedValue([
    { id: 'family-row', orgUnitId: 'family', memberId: 'member-1' },
    { id: 'group-row', orgUnitId: 'group', memberId: 'member-1' },
    { id: 'fellowship-row', orgUnitId: 'fellowship', memberId: 'member-1' },
  ])
  operationsApi.listChurchUnits.mockResolvedValue([
    { id: 'church', kind: 'church', name: 'Church', status: 'active' },
    { id: 'family', kind: 'family', name: 'Family', parentId: 'church', status: 'active' },
    { id: 'group', kind: 'small_group', name: 'Group', parentId: 'family', status: 'active' },
    { id: 'fellowship', kind: 'fellowship', name: 'Fellowship', parentId: 'church', status: 'active' },
  ])
  render(<RouterProvider router={createMemoryRouter([{ path: "/memberships/:memberId", element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  expect((await screen.findByRole('heading', { name: /Ada Lin/ })).textContent).toBe('Ada Lin (member@example.test)')
  const affiliationSection = screen.getByRole('heading', { name: 'Organization units' }).closest('section')!
  expect(affiliationSection).toHaveTextContent('Group')
  expect(affiliationSection).toHaveTextContent('Fellowship')
  expect(affiliationSection.querySelector('tbody')).not.toHaveTextContent('Family')
})

it('protects an unfinished church transfer when closing its dialog', async () => {
  operationsApi.listChurchMemberships.mockResolvedValue([{ id: 'membership-1', memberId: 'member-1', churchOrgUnitId: 'church', status: 'active', version: 1 }])
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'church', kind: 'church', name: 'Church', status: 'active' }, { id: 'target', kind: 'church', name: 'Target Church', status: 'active' }])
  render(<RouterProvider router={createMemoryRouter([{ path: '/memberships/:memberId', element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Church' }))
  await userEvent.click(screen.getByRole('button', { name: /Target church/ }))
  await userEvent.click(await screen.findByRole('option', { name: 'Target Church' }))
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
  await userEvent.keyboard('{Escape}')
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
  expect(screen.getByRole('dialog', { name: 'Church' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
})


it('opens final-binding confirmation through the real Admin response parser', async () => {
  operationsApi.listChurchMemberships.mockResolvedValue([{ id: 'membership-1', memberId: 'member-1', churchOrgUnitId: 'church', status: 'active', version: 1 }])
  operationsApi.listOrgMemberships.mockResolvedValue([{ id: 'binding-1', orgUnitId: 'group', memberId: 'member-1', version: 2 }])
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'church', kind: 'church', name: 'Church', status: 'active' }, { id: 'group', kind: 'small_group', parentId: 'church', name: 'Group', status: 'active' }])
  const raw = { DELETE: vi.fn().mockResolvedValue({ error: { error: 'conflict', error_code: 'last_binding_requires_membership_end' }, response: new Response(null, { status: 409 }) }) }
  const realApi = new OperationsApi({ raw } as never)
  operationsApi.removeOrgMembership.mockImplementation((...args) => realApi.removeOrgMembership(...args as Parameters<OperationsApi['removeOrgMembership']>))
  render(<RouterProvider router={createMemoryRouter([{ path: '/memberships/:memberId', element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Remove affiliation Group' }))
  expect(await screen.findByRole('dialog', { name: 'Remove affiliation' })).toHaveTextContent('End this person’s Church membership?')
  expect(screen.queryByText('Unable to load member.')).not.toBeInTheDocument()
})

it('confirms an upward move and shows the new direct unit after saving', async () => {
  operationsApi.listChurchUnits.mockResolvedValue([
    { id: 'church', kind: 'church', name: 'Church', status: 'active' },
    { id: 'family', kind: 'family', name: 'Family', parentId: 'church', status: 'active' },
    { id: 'group', kind: 'small_group', name: 'Group', parentId: 'family', status: 'active' },
    { id: 'fellowship', kind: 'fellowship', name: 'Fellowship', parentId: 'church', status: 'active' },
  ])
  operationsApi.listOrgMemberships.mockResolvedValue([{ id: 'binding-1', memberId: 'member-1', orgUnitId: 'group', version: 2 }, { id: 'binding-2', memberId: 'member-1', orgUnitId: 'fellowship', version: 1 }])
  operationsApi.createOrgMembership.mockImplementation(async input => {
    expect(input).toEqual({ memberId: 'member-1', orgUnitId: 'family', replaceAffiliations: [{ id: 'binding-1', version: 2 }] })
    operationsApi.listOrgMemberships.mockResolvedValue([{ id: 'binding-3', memberId: 'member-1', orgUnitId: 'family', version: 1 }, { id: 'binding-2', memberId: 'member-1', orgUnitId: 'fellowship', version: 1 }])
    return {}
  })
  render(<RouterProvider router={createMemoryRouter([{ path: '/memberships/:memberId', element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  const section = (await screen.findByRole('heading', { name: 'Organization units' })).closest('section')!
  await userEvent.click(within(section).getByRole('button', { name: /Organization unit:/ }))
  await userEvent.click(await screen.findByRole('option', { name: 'Family' }))
  await userEvent.click(within(section).getByRole('button', { name: 'Add' }))
  let dialog = await screen.findByRole('dialog', { name: 'Move to parent unit' })
  expect(dialog).toHaveTextContent('Family')
  expect(dialog).toHaveTextContent('Group')
  expect(dialog).not.toHaveTextContent('Fellowship')
  expect(operationsApi.createOrgMembership).not.toHaveBeenCalled()
  await userEvent.click(within(dialog).getAllByRole('button', { name: 'Cancel' }).at(-1)!)
  expect(operationsApi.createOrgMembership).not.toHaveBeenCalled()
  await userEvent.click(within(section).getByRole('button', { name: 'Add' }))
  dialog = await screen.findByRole('dialog', { name: 'Move to parent unit' })
  await userEvent.click(within(dialog).getByRole('button', { name: 'Move' }))
  await waitFor(() => expect(within(section).getByRole('table')).toHaveTextContent('Family'))
  expect(within(section).getByRole('table')).toHaveTextContent('Fellowship')
  expect(within(section).getByRole('table')).not.toHaveTextContent('Group')
})


it.each([409, 412])('keeps a rejected upward move in its dialog with an actionable error (%s)', async status => {
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'family', kind: 'family', name: 'Family', status: 'active' }, { id: 'group', kind: 'small_group', name: 'Group', parentId: 'family', status: 'active' }])
  operationsApi.listOrgMemberships.mockResolvedValue([{ id: 'binding-1', memberId: 'member-1', orgUnitId: 'group', version: 2 }])
  operationsApi.createOrgMembership.mockRejectedValue(new OperationsApiError(status, status === 412 ? 'version_mismatch' : 'conflict'))
  render(<RouterProvider router={createMemoryRouter([{ path: '/memberships/:memberId', element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  const section = (await screen.findByRole('heading', { name: 'Organization units' })).closest('section')!
  await userEvent.click(within(section).getByRole('button', { name: /Organization unit:/ }))
  await userEvent.click(await screen.findByRole('option', { name: 'Family' }))
  await userEvent.click(within(section).getByRole('button', { name: 'Add' }))
  const dialog = await screen.findByRole('dialog', { name: 'Move to parent unit' })
  await userEvent.click(within(dialog).getByRole('button', { name: 'Move' }))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(status === 412 ? 'Affiliations changed' : 'responsible-person eligibility')
  expect(screen.queryByText('Unable to load member.')).not.toBeInTheDocument()
  if (status === 412) {
    expect(within(dialog).queryByRole('button', { name: 'Move' })).not.toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Move to parent unit' })).not.toBeInTheDocument())
  } else {
    const firstKey = operationsApi.createOrgMembership.mock.calls[0][1]
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move' }))
    await waitFor(() => expect(operationsApi.createOrgMembership.mock.calls[1][1]).toBe(firstKey))
  }
})

it('only retries the read when ending membership succeeded but the member lookup failed', async () => {
  operationsApi.listOrgMemberships.mockResolvedValueOnce([{id:'binding-1', orgUnitId:'church', memberId:'member-1', version:2}])
  operationsApi.listChurchUnits.mockResolvedValue([{id:'church', kind:'church', name:'Church', status:'active'}])
  operationsApi.removeOrgMembership.mockRejectedValueOnce(new OperationsApiError(409, 'last_binding_requires_membership_end')).mockResolvedValueOnce({})
  render(<RouterProvider router={createMemoryRouter([{path:'/memberships/:memberId', element:<MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace>}], {initialEntries:['/memberships/member-1']})} />)
  await userEvent.click(await screen.findByRole('button', { name:'Remove affiliation Church' }))
  const dialog = await screen.findByRole('dialog', {name:'Remove affiliation'})
  operationsApi.getMember.mockRejectedValueOnce(new OperationsApiError(503, 'unavailable'))
  await userEvent.click(within(dialog).getByRole('button', { name:'End membership' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load member.')
  expect(screen.queryByText('Saved.')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', {name:'Remove affiliation Church'})).not.toBeInTheDocument()
  expect(screen.queryByRole('button', {name:'Church'})).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', {name:'Retry'}))
  expect(await screen.findByText('No family, small-group, or fellowship affiliations.')).toBeVisible()
  expect(operationsApi.getMember).toHaveBeenCalledTimes(3)
  expect(operationsApi.removeOrgMembership.mock.calls).toEqual([['binding-1', 2, false], ['binding-1', 2, true]])
})

it('only approves the scoped application even if the legacy church query did not return it', async () => {
  const request = { id: 'pending-id', memberId: 'member-1', version: 9, churchOrgUnitId: 'church', displayName: 'Ada Lin', churchName: 'West', allowedActions: ['approve'] }
  operationsApi.listMembershipRequestQueue.mockResolvedValueOnce({ items: [request], page: 1 })
  operationsApi.transitionChurchMembership.mockResolvedValue({ ...request, version: 10, status: 'active' })
  render(<RouterProvider router={createMemoryRouter([{ path: '/memberships/:memberId', element: <MembershipWorkspace><MembershipDetailPage /></MembershipWorkspace> }], { initialEntries: ['/memberships/member-1'] })} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Church' }))
  expect(operationsApi.listMembershipRequestQueue).toHaveBeenCalledWith({ memberId: 'member-1', page: 1, limit: 1 }, expect.any(AbortSignal))
  await userEvent.click(await screen.findByRole('button', { name: 'Approve' }))
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Approve' }))
  expect(await screen.findByText('Request processed.')).toBeVisible()
  expect(operationsApi.transitionChurchMembership).toHaveBeenCalledWith('pending-id', 9, 'approve')
  expect(operationsApi.transitionChurchMembership).toHaveBeenCalledTimes(1)
})
