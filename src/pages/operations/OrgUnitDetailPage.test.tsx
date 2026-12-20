import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'

import { useAuth } from '../../auth/auth-context'
import { useLocale } from '../../preferences/locale-context'
import { OrgUnitDetailPage } from './OrgUnitDetailPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: vi.fn(() => ({ locale: 'en', messages: { discardChangesTitle: 'Discard changes?', unsavedChangesDescription: 'Unsaved changes', discardChanges: 'Discard changes', keepEditing: 'Keep editing' } })) }))

const operationsApi = { getEntitlementBatchOptions: vi.fn(),
  getChurchUnit: vi.fn(), listChurchUnits: vi.fn(), listCurrentUnitMembers: vi.fn(), listUnitResponsibilities: vi.fn(),
  listChurchUnitMemberCandidates: vi.fn(), listChurchUnitAccountCandidates: vi.fn(), admitChurchUnitMembers: vi.fn(),
  createUnitResponsibility: vi.fn(), revokeUnitResponsibility: vi.fn(), getChurchUnitDependencies: vi.fn(), listOrgMemberships: vi.fn(), removeOrgMembership: vi.fn(),
  updateChurchUnit: vi.fn(), setChurchUnitStatus: vi.fn(), deleteChurchUnit: vi.fn(), getMember: vi.fn(),
}

function mount(path = '/memberships/organization-units/church') {
  return render(<RouterProvider router={createMemoryRouter([{ path: "/memberships/organization-units/:orgUnitId", element: <OrgUnitDetailPage /> }], { initialEntries: [path] })} />)
}

beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.getEntitlementBatchOptions.mockResolvedValue({ global: false, entitlementCodes: [], audienceKinds: [], units: [] })
  operationsApi.getChurchUnit.mockResolvedValue({ id: 'church', kind: 'church', name: 'Taipei Church', status: 'active', version: 1 })
  operationsApi.listChurchUnits.mockResolvedValue([
    { id: 'church', kind: 'church', name: 'Taipei Church', status: 'active', version: 1 },
    { id: 'family', kind: 'family', parentId: 'church', name: 'North Family', status: 'active', version: 1 },
    { id: 'group', kind: 'small_group', parentId: 'family', name: 'Hidden Group', status: 'active', version: 1 },
  ])
  operationsApi.listCurrentUnitMembers.mockResolvedValue({ items: [{ id: 'member', account: { email: 'member@example.test', displayName: 'Member' } }], page: 1, nextPage: 2 })
  operationsApi.listUnitResponsibilities.mockResolvedValue([])
  operationsApi.listChurchUnitMemberCandidates.mockResolvedValue([])
  operationsApi.listChurchUnitAccountCandidates.mockResolvedValue({ items: [{ account: { accountUserId: 'account-1', displayName: 'Alice', email: 'alice@example.test' }, state: 'available' }], page: 1 })
  operationsApi.admitChurchUnitMembers.mockResolvedValue([{ index: 0, status: 'completed' }])
  operationsApi.getChurchUnitDependencies.mockResolvedValue({ canArchive: false, canDelete: false })
  operationsApi.getMember.mockResolvedValue({ id: 'member', account: { displayName: 'Member', email: 'member@example.test' } })
  operationsApi.listOrgMemberships.mockResolvedValue([])
  operationsApi.removeOrgMembership.mockResolvedValue({})
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: '1' } }, operationsApi, profile: { id: 'actor', permissions: ['*'] } } as never)
})

it('shows direct units and current-unit members in one table without descendant role requests', async () => {
  mount()
  const table = await screen.findByRole('table')
  expect(document.querySelectorAll('.hhc-data-table-frame')).toHaveLength(1)
  expect(within(table).getByText('North Family')).toBeInTheDocument()
  expect(within(table).getByText('member@example.test')).toBeInTheDocument()
  expect(within(table).queryByText('Hidden Group')).not.toBeInTheDocument()
  expect(operationsApi.listUnitResponsibilities).toHaveBeenCalledWith({ orgUnitId: 'church', status: 'active', limit: 100 })
  expect(operationsApi.listUnitResponsibilities).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('link', { name: 'Unit' })).toHaveAttribute('href', '/memberships/organization-units/new?parentId=church')
  expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent?.trim())).toEqual(['Name', 'Email', 'Type', 'Unit kind', 'Latest update', 'Actions'])
  expect(within(table).getAllByRole('row').map((row) => row.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('North Family'), expect.stringContaining('Member')]))
  expect(within(table).getByText('North Family').closest('tr')!.compareDocumentPosition(within(table).getByText('Member').closest('tr')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(within(table).getByRole('link', { name: 'Edit Member' })).toHaveAttribute('href', '/memberships/member?returnTo=%2Fmemberships%2Forganization-units%2Fchurch')
  expect(operationsApi.listCurrentUnitMembers).toHaveBeenCalledWith('church', 1, undefined, undefined, undefined, undefined, false)
})

it('searches the full account directory before member paging and hints on one character', async () => {
  mount('/memberships/organization-units/church?q=member')
  await waitFor(() => expect(operationsApi.listCurrentUnitMembers).toHaveBeenCalledWith('church', 1, 'member', undefined, undefined, undefined, false))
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
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { orgRoles: [], responsibilities: [{ responsibilityId: 'responsibility-1', orgUnit: { id: 'family', kind: 'family', name: 'North Family' } }] } }, operationsApi, profile: { id: 'actor', permissions: [] } } as never)
  operationsApi.getChurchUnit.mockResolvedValue({ id: 'group', kind: 'small_group', parentId: 'family', name: 'Hidden Group', status: 'active', version: 1 })
  mount('/memberships/organization-units/group')
  const breadcrumb = await screen.findByRole('navigation', { name: 'Parent' })
  expect(breadcrumb).toHaveTextContent('Managed units›North Family›Hidden Group')
  expect(breadcrumb).not.toHaveTextContent('Taipei Church')
  expect(within(breadcrumb).getByRole('link', { name: 'Managed units' })).toHaveAttribute('href', '/memberships/organization-units')
})

it('keeps two unit leaders in settings and saves contact email', async () => {
  operationsApi.listUnitResponsibilities.mockResolvedValue([
    { id: 'responsibility-1', orgUnitId: 'church', memberId: 'leader-1', status: 'active', version: 1 },
    { id: 'responsibility-2', orgUnitId: 'church', memberId: 'leader-2', status: 'active', version: 1 },
  ])
  operationsApi.updateChurchUnit.mockResolvedValue({ id: 'church', kind: 'church', name: 'Taipei Church', email: 'office@example.org', status: 'active', version: 2 })
  mount()
  await userEvent.click(await screen.findByRole('button', { name: 'Unit settings' }))
  const dialog = screen.getByRole('dialog', { name: 'Unit settings' })
  expect(within(dialog).getAllByRole('checkbox')).toHaveLength(2)
  expect(within(dialog).queryByRole('combobox', { name: 'Responsible people' })).not.toBeInTheDocument()
  await userEvent.type(within(dialog).getByRole('textbox', { name: 'Email' }), 'office@example.org')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(operationsApi.updateChurchUnit).toHaveBeenCalledWith('church', 1, expect.objectContaining({ email: 'office@example.org' })))
})

it('shows the selected responsible person immediately', async () => {
  operationsApi.listChurchUnitMemberCandidates.mockResolvedValue([{ id: 'leader-1', account: { displayName: 'Alice', email: 'alice@example.test' } }])
  mount()
  await userEvent.click(await screen.findByRole('button', { name: 'Unit settings' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Members: Assign responsible person' }))
  const picker = await screen.findByRole('searchbox', { name: 'Members' })
  expect(picker).toBeInTheDocument()
  await userEvent.click(await screen.findByRole('option', { name: /Alice/ }))
  expect(await screen.findByRole('button', { name: 'Members: Alice' })).toBeInTheDocument()
})

it('renders Pencil then compact Trash and removes a non-final binding without a dialog', async () => {
  operationsApi.listOrgMemberships.mockResolvedValue([{ id: 'binding-1', memberId: 'member', orgUnitId: 'church', version: 2 }])
  mount()
  const row = (await screen.findByText('member@example.test')).closest('tr')!
  const actions = within(row).getAllByRole('link').concat(within(row).getAllByRole('button'))
  expect(actions.map((item) => item.getAttribute('aria-label'))).toEqual(['Edit Member', 'Revoke Member'])
  await userEvent.click(within(row).getByRole('button', { name: 'Revoke Member' }))
  await waitFor(() => expect(operationsApi.removeOrgMembership).toHaveBeenCalledWith('binding-1', 2, false))
  expect(screen.queryByRole('dialog', { name: 'Revoke' })).not.toBeInTheDocument()
})

it('asks to end church membership only after the server reports the final binding', async () => {
  operationsApi.listOrgMemberships.mockResolvedValue([{ id: 'binding-1', memberId: 'member', orgUnitId: 'church', version: 2 }])
  operationsApi.removeOrgMembership.mockRejectedValueOnce(new OperationsApiError(409, 'last_binding_requires_membership_end')).mockResolvedValueOnce({})
  mount()
  await userEvent.click(await screen.findByRole('button', { name: 'Revoke Member' }))
  const dialog = await screen.findByRole('dialog', { name: 'Revoke' })
  expect(dialog).toHaveTextContent('Member · Taipei Church')
  expect(dialog).toHaveTextContent('End this person’s Taipei Church membership?')
  await userEvent.click(within(dialog).getByRole('button', { name: 'End membership' }))
  await waitFor(() => expect(operationsApi.removeOrgMembership).toHaveBeenLastCalledWith('binding-1', 2, true))
})

it('keeps the final-binding dialog open when confirmation becomes stale', async () => {
  operationsApi.listOrgMemberships.mockResolvedValue([{ id: 'binding-1', memberId: 'member', orgUnitId: 'church', version: 2 }])
  operationsApi.removeOrgMembership.mockRejectedValueOnce(new OperationsApiError(409, 'last_binding_requires_membership_end')).mockRejectedValueOnce(new OperationsApiError(412, 'version_mismatch'))
  mount()
  await userEvent.click(await screen.findByRole('button', { name: 'Revoke Member' }))
  const dialog = await screen.findByRole('dialog', { name: 'Revoke' })
  await userEvent.click(within(dialog).getByRole('button', { name: 'End membership' }))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Could not remove this affiliation')
  expect(within(dialog).getByRole('button', { name: 'End membership' })).toBeDisabled()
  expect(dialog).toBeInTheDocument()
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
  expect(await screen.findAllByRole('table')).toHaveLength(1)
  expect(document.querySelectorAll('.hhc-data-table-frame')).toHaveLength(1)
  expect(screen.queryByRole('heading', { name: 'Unit settings' })).not.toBeInTheDocument()
  expect(screen.getByText('Member page 1')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Next' }))
  await waitFor(() => expect(operationsApi.listCurrentUnitMembers).toHaveBeenCalledWith('church', 2, undefined, undefined, undefined, undefined, false))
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

it('opens the independent fixed-target member page', async () => {
  mount()
  expect(await screen.findByRole('link', { name: 'Member' })).toHaveAttribute('href', '/memberships/organization-units/church/members/new')
  expect(screen.queryByRole('searchbox', { name: 'Search HHC accounts' })).not.toBeInTheDocument()
})

it('keeps editing open and names a partial responsibility failure', async () => {
  operationsApi.listUnitResponsibilities.mockResolvedValue([{ id: 'responsibility-1', orgUnitId: 'church', memberId: 'member', status: 'active', version: 1 }])
  operationsApi.updateChurchUnit.mockResolvedValue({ id: 'church', kind: 'church', name: 'Renamed Church', status: 'active', version: 2 })
  operationsApi.revokeUnitResponsibility.mockRejectedValue(new Error('unavailable'))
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

it('saves a Traditional bulletin and video-only delegated unit policy', async () => {
 operationsApi.getChurchUnit.mockResolvedValue({id:'church',kind:'church',name:'Taipei Church',status:'active',version:1,inheritsGrantableEntitlements:false,grantableEntitlementCodes:['bulletin.general.zh-Hant.access','bulletin.general.zh-Hans.access','bulletin.general.en.access'],effectiveGrantableEntitlementCodes:['bulletin.general.zh-Hant.access','bulletin.general.zh-Hans.access','bulletin.general.en.access']})
 mount()
 await userEvent.click(await screen.findByRole('button',{name:'Unit settings'}))
 const policy = screen.getByRole('group',{name:'Grantable access'})
 await userEvent.click(within(policy).getByRole('switch',{name:'Simplified Chinese bulletin'}))
 await userEvent.click(within(policy).getByRole('switch',{name:'English bulletin'}))
 await userEvent.click(within(policy).getByRole('switch',{name:'Member videos'}))
 await userEvent.click(screen.getByRole('button',{name:'Save'}))
 await waitFor(()=>expect(operationsApi.updateChurchUnit).toHaveBeenCalledWith('church',1,expect.objectContaining({grantableEntitlementCodes:['bulletin.general.zh-Hant.access','video.meeting-recordings.access']})))
})

it('restores inherited defaults without sending custom codes', async () => {
 operationsApi.listChurchUnits.mockResolvedValue([{id:'parent',kind:'church',name:'Parent',status:'active',version:1,inheritsGrantableEntitlements:false,grantableEntitlementCodes:['video.meeting-recordings.access'],effectiveGrantableEntitlementCodes:['video.meeting-recordings.access']}])
 operationsApi.getChurchUnit.mockResolvedValue({id:'church',parentId:'parent',kind:'family',name:'Family',status:'active',version:1,inheritsGrantableEntitlements:false,grantableEntitlementCodes:[],effectiveGrantableEntitlementCodes:[]})
 mount()
 await userEvent.click(await screen.findByRole('button',{name:'Unit settings'}))
 await userEvent.click(screen.getByRole('switch',{name:'Inherit from parent'}))
 expect(screen.getByRole('switch',{name:'Member videos'})).toBeChecked()
 await userEvent.click(screen.getByRole('button',{name:'Save'}))
 await waitFor(()=>expect(operationsApi.updateChurchUnit).toHaveBeenCalledWith('church',1,{kind:'family',name:'Family',parentId:'parent',inheritsGrantableEntitlements:true}))
})

it('keeps unit settings when close is cancelled and releases protection after discarding', async () => {
  mount()
  await userEvent.click(await screen.findByRole('button', { name: 'Unit settings' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), ' draft')
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
  await userEvent.click(screen.getAllByRole('button', { name: 'Cancel' }).at(-1)!)
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Taipei Church draft')
  await userEvent.click(screen.getAllByRole('button', { name: 'Cancel' }).at(-1)!)
  await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
  expect(screen.queryByRole('dialog', { name: 'Unit settings' })).not.toBeInTheDocument()
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
})

it('retains unsaved unit fields after a failed save reloads confirmed server data', async () => {
  operationsApi.updateChurchUnit.mockRejectedValueOnce(new Error('unavailable'))
  mount()
  await userEvent.click(await screen.findByRole('button', { name: 'Unit settings' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), ' draft')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByRole('alert')
  await waitFor(() => expect(operationsApi.getChurchUnit).toHaveBeenCalledTimes(2))
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Taipei Church draft')
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
})

it('keeps organization settings while the UI language changes', async () => {
  mount()
  await userEvent.click(await screen.findByRole('button', { name: 'Unit settings' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), ' draft')
  vi.mocked(useLocale).mockReturnValue({ locale: 'zh-Hant', messages: { discardChangesTitle: 'Discard changes?', unsavedChangesDescription: 'Unsaved changes', discardChanges: 'Discard changes', keepEditing: 'Keep editing' } } as never)
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), '!')
  expect(screen.getByRole('textbox', { name: '名稱' })).toHaveValue('Taipei Church draft!')
  expect(operationsApi.getChurchUnit).toHaveBeenCalledTimes(1)
})

it('links church batch access only when server options authorize that church', async () => {
  operationsApi.getEntitlementBatchOptions.mockResolvedValue({ global: false, entitlementCodes: ['video.meeting-recordings.access'], audienceKinds: ['church', 'members'], units: [{ id: 'church', kind: 'church', name: 'Main Church', entitlementCodes: ['video.meeting-recordings.access'] }] })
  mount()
  expect(await screen.findByRole('button', { name: 'Grant feature' })).toBeInTheDocument()
})

it('labels responsible members without duplicating them and keeps membership actions', async () => {
  operationsApi.listCurrentUnitMembers.mockResolvedValue({ items: [{ id: 'member', isResponsible: true, account: { displayName: 'Alice', email: 'alice@example.test' } }], page: 1 })
  mount()
  const row = (await screen.findByText('alice@example.test')).closest('tr')!
  expect(within(row).getByText('Responsible person')).toBeInTheDocument()
  expect(screen.getAllByText('alice@example.test')).toHaveLength(1)
  expect(within(row).getByRole('link', { name: 'Edit Alice' })).toHaveAttribute('href', expect.stringContaining('/memberships/member?'))
})

it('requests the complete responsible-person page and hides units', async () => {
  operationsApi.listCurrentUnitMembers.mockImplementation((_unit, _page, _query, _sort, _direction, _signal, responsibilityOnly) => Promise.resolve({ items: responsibilityOnly ? [{ id: 'leader', isResponsible: true, account: { displayName: 'Leader from another page', email: 'leader@example.test' } }] : [], page: 1 }))
  mount('/memberships/organization-units/church?type=responsibility')
  expect(await screen.findByText('leader@example.test')).toBeInTheDocument()
  expect(screen.queryByText('North Family')).not.toBeInTheDocument()
  expect(screen.queryByText('member@example.test')).not.toBeInTheDocument()
})

it('keeps responsible people in the member filter and accepts search', async () => {
  operationsApi.listCurrentUnitMembers.mockResolvedValue({ items: [{ id: 'member', isResponsible: true, account: { displayName: 'Alice', email: 'alice@example.test' } }], page: 1 })
  mount('/memberships/organization-units/church?type=member&q=Alice')
  const row = (await screen.findByText('alice@example.test')).closest('tr')!
  expect(within(row).getByText('Responsible person')).toBeInTheDocument()
  expect(within(row).queryByRole('button', { name: 'Revoke Alice' })).not.toBeInTheDocument()
  expect(screen.queryByText('North Family')).not.toBeInTheDocument()
  expect(operationsApi.listCurrentUnitMembers).toHaveBeenLastCalledWith('church', 1, 'Alice', undefined, undefined, undefined, false)
})

it('does not show stale ordinary members after responsible-person filtering fails', async () => {
  operationsApi.listCurrentUnitMembers.mockImplementation((_unit, _page, _query, _sort, _direction, _signal, responsibilityOnly) => responsibilityOnly ? Promise.reject(new Error('Unavailable')) : Promise.resolve({ items: [{ id: 'member', account: { displayName: 'Alice', email: 'alice@example.test' } }], page: 1 }))
  mount()
  await screen.findByText('alice@example.test')
  await userEvent.click(screen.getByRole('button', { name: /Type/ }))
  await userEvent.click(await screen.findByRole('option', { name: 'Responsible person' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load organization unit')
  expect(screen.queryByText('alice@example.test')).not.toBeInTheDocument()
})

it('compares unit names without case sensitivity even when member search is excluded', async () => {
  mount('/memberships/organization-units/church?q=NORTH&type=unit')
  expect(await screen.findByText('North Family')).toBeVisible()
  expect(operationsApi.listCurrentUnitMembers).not.toHaveBeenCalled()
})

it('does not escalate a final binding when the operator cancels', async () => {
  operationsApi.listOrgMemberships.mockResolvedValue([{ id: 'binding-1', memberId: 'member', orgUnitId: 'church', version: 2 }])
  operationsApi.removeOrgMembership.mockRejectedValueOnce(new OperationsApiError(409, 'last_binding_requires_membership_end'))
  mount()
  await userEvent.click(await screen.findByRole('button', {name: 'Revoke Member'}))
  const dialog = await screen.findByRole('dialog', {name:'Revoke'})
  await userEvent.click(within(dialog).getByText('Cancel'))
  expect(operationsApi.removeOrgMembership.mock.calls).toEqual([['binding-1',2,false]])
})

it('does not retry a confirmed removal after a failed roster read', async () => {
  operationsApi.listOrgMemberships.mockResolvedValue([{ id:'binding-1', memberId:'member', orgUnitId:'church', version:2 }])
  operationsApi.removeOrgMembership.mockRejectedValueOnce(new OperationsApiError(409, 'last_binding_requires_membership_end')).mockResolvedValueOnce({})
  mount()
  await userEvent.click(await screen.findByRole('button', {name:'Revoke Member'}))
  const dialog = await screen.findByRole('dialog', {name:'Revoke'})
  operationsApi.listCurrentUnitMembers.mockRejectedValueOnce(new OperationsApiError(503, 'unavailable')).mockResolvedValueOnce({items:[], page:1})
  await userEvent.click(within(dialog).getByRole('button', {name:'End membership'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load organization unit.')
  expect(screen.queryByRole('button', {name:'Revoke Member'})).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', {name:'Retry'}))
  await waitFor(() => expect(operationsApi.listCurrentUnitMembers).toHaveBeenCalledTimes(3))
  expect(operationsApi.removeOrgMembership.mock.calls).toEqual([['binding-1', 2, false], ['binding-1', 2, true]])
})
