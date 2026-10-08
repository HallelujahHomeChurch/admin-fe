import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { MembershipCreatePage } from './MembershipCreatePage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en', messages: { discardChangesTitle: 'Discard changes?', unsavedChangesDescription: 'Unsaved changes', discardChanges: 'Discard changes', keepEditing: 'Keep editing' } }) }))
const operationsApi = { listChurchUnits: vi.fn(), listChurchUnitAccountCandidates: vi.fn(), admitChurchUnitMembers: vi.fn() }
beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'church', kind: 'church', name: 'Church', status: 'active' }])
  operationsApi.listChurchUnitAccountCandidates.mockResolvedValue({ items: [{ account: { accountUserId: 'account-1', displayName: 'Alice', email: 'alice@example.test' }, state: 'available' }], page: 1 })
  operationsApi.admitChurchUnitMembers.mockResolvedValue([{ index: 0, status: 'completed' }])
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { orgRoles: [], responsibilities: [] } }, operationsApi, profile: { permissions: ['*'] } } as never)
})

function mountContextual(destination = false) {
  return render(<RouterProvider router={createMemoryRouter([{ path: '/memberships/organization-units/:orgUnitId/members/new', element: <MembershipCreatePage /> }, ...(destination ? [{ path: '/memberships/organization-units/:orgUnitId', element: <p>Unit page</p> }] : [])], { initialEntries: ['/memberships/organization-units/church/members/new'] })} />)
}

async function selectAccount(query: string, name: string) {
  await userEvent.click(screen.getByRole('button', { name: 'HHC account: Search account name or email' }))
  await userEvent.type(screen.getByRole('searchbox', { name: 'HHC account' }), query)
  await userEvent.click(await screen.findByRole('option', { name: new RegExp(name) }))
}

it('searches HHC accounts and admits selected accounts to the chosen fixed target', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <MembershipCreatePage /> }])} />)
  await selectAccount('alice', 'Alice')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(operationsApi.admitChurchUnitMembers).toHaveBeenCalledWith('church', ['account-1'], expect.any(String)))
  expect(operationsApi.listChurchUnitAccountCandidates).toHaveBeenCalledWith('church', 'alice', 1, expect.any(AbortSignal))
})

it('fixes contextual admission to the route unit on an independent page', async () => {
  mountContextual()

  expect(await screen.findByRole('heading', { name: 'Add members' })).toBeInTheDocument()
  expect(screen.getByText('Church', { selector: '.member-create-target strong' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/memberships/organization-units/church')
  expect(screen.queryByRole('button', { name: /Church/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Initial affiliation/ })).not.toBeInTheDocument()
  await waitFor(() => expect(operationsApi.listChurchUnits).toHaveBeenCalled())
  expect(operationsApi.listChurchUnitAccountCandidates).not.toHaveBeenCalled()

  await userEvent.click(screen.getByRole('button', { name: 'HHC account: Search account name or email' }))
  await userEvent.type(screen.getByRole('searchbox', { name: 'HHC account' }), 'a')
  expect(operationsApi.listChurchUnitAccountCandidates).not.toHaveBeenCalled()
})

it('opens a paginated account-list dialog and keeps selections across pages', async () => {
  operationsApi.listChurchUnitAccountCandidates.mockImplementation((_target: string, _query: string, page: number) => Promise.resolve({
    items: page === 1
      ? [{ account: { accountUserId: 'account-1', displayName: 'Alice', email: 'alice@example.test' }, state: 'available' }]
      : [{ account: { accountUserId: 'account-2', displayName: 'Bob', email: 'bob@example.test' }, state: 'available' }],
    page,
    nextPage: page === 1 ? 2 : undefined,
  }))
  mountContextual()

  await userEvent.click(await screen.findByRole('button', { name: 'Browse account list' }))
  const dialog = await screen.findByRole('dialog', { name: 'Browse account list' })
  await waitFor(() => expect(operationsApi.listChurchUnitAccountCandidates).toHaveBeenCalledWith('church', '', 1, expect.any(AbortSignal)))
  await userEvent.click(await within(dialog).findByRole('checkbox', { name: /Alice/ }))
  await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }))
  await userEvent.click(await within(dialog).findByRole('checkbox', { name: /Bob/ }))
  expect(within(dialog).getByRole('checkbox', { name: /Bob/ })).toBeChecked()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Done' }))

  expect(screen.getByRole('list', { name: 'Selected HHC accounts' })).toHaveTextContent('Alicealice@example.testBobbob@example.test')
})

it('aligns search and browse controls without implementation guidance copy', async () => {
  mountContextual()
  const browse = await screen.findByRole('button', { name: 'Browse account list' })
  expect(browse.closest('.organization-account-selector')).toHaveClass('organization-account-selector')
  expect(screen.queryByText(/does not load the account list/i)).not.toBeInTheDocument()
})

it('accumulates unique accounts across searches and removes a selected account', async () => {
  operationsApi.listChurchUnitAccountCandidates.mockImplementation((_target: string, query: string) => Promise.resolve({
    items: query === 'alice'
      ? [{ account: { accountUserId: 'account-1', displayName: 'Alice', email: 'alice@example.test' }, state: 'available' }]
      : [{ account: { accountUserId: 'account-2', displayName: 'Bob', email: 'bob@example.test' }, state: 'available' }],
    page: 1,
  }))
  mountContextual()

  await selectAccount('alice', 'Alice')
  await selectAccount('bob', 'Bob')
  expect(screen.getByRole('list', { name: 'Selected HHC accounts' })).toHaveTextContent('Alicealice@example.testBobbob@example.test')
  await userEvent.click(screen.getByRole('button', { name: 'Remove Alice' }))
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(operationsApi.admitChurchUnitMembers).toHaveBeenCalledWith('church', ['account-2'], expect.any(String)))
})

it('disables same-church accounts already joined to the target', async () => {
  operationsApi.listChurchUnitAccountCandidates.mockResolvedValue({ items: [{ account: { accountUserId: 'account-1', displayName: 'Alice', email: 'alice@example.test' }, state: 'already_joined' }], page: 1 })
  mountContextual()

  await userEvent.click(screen.getByRole('button', { name: 'HHC account: Search account name or email' }))
  await userEvent.type(screen.getByRole('searchbox', { name: 'HHC account' }), 'alice')
  expect(await screen.findByRole('option', { name: /Alice.*Already in unit/ })).toHaveAttribute('aria-disabled', 'true')
  await userEvent.keyboard('{Escape}')
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
})

it('keeps failed accounts selected after a partial admission', async () => {
  operationsApi.listChurchUnitAccountCandidates.mockImplementation((_target: string, query: string) => Promise.resolve({
    items: query === 'alice'
      ? [{ account: { accountUserId: 'account-1', displayName: 'Alice', email: 'alice@example.test' }, state: 'available' }]
      : [{ account: { accountUserId: 'account-2', displayName: 'Bob', email: 'bob@example.test' }, state: 'available' }],
    page: 1,
  }))
  operationsApi.admitChurchUnitMembers.mockResolvedValue([{ index: 0, status: 'failed', error: 'Nope' }, { index: 1, status: 'completed' }])
  mountContextual()
  await selectAccount('alice', 'Alice')
  await selectAccount('bob', 'Bob')

  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByRole('status')).toHaveTextContent('Alice: Nope')
  expect(screen.getByRole('list', { name: 'Selected HHC accounts' })).toHaveTextContent('Alice')
  expect(screen.getByRole('list', { name: 'Selected HHC accounts' })).not.toHaveTextContent('Bob')
})

it('returns to the unit after all contextual admissions complete', async () => {
  mountContextual(true)
  await selectAccount('alice', 'Alice')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Unit page')).toBeInTheDocument()
})

it('shows a fixed title and keeps save in the right header action cell', async () => {
  mountContextual()
  const heading = await screen.findByRole('heading', { name: 'Add members' })
  const header = heading.closest('header')
  expect(heading).toHaveClass('editor-page-title')
  expect(header?.lastElementChild).toHaveClass('editor-header-actions')
  expect(header?.lastElementChild).toContainElement(screen.getByRole('button', { name: 'Save' }))
})

it('adds the selected access with the batch and keeps a stable key after an unknown outcome', async () => {
 operationsApi.listChurchUnitAccountCandidates.mockResolvedValue({items:[{account:{accountUserId:'account-1',displayName:'Alice',email:'alice@example.test'},state:'available'}],page:1,grantableEntitlementCodes:['bulletin.general.zh-Hant.access']})
 operationsApi.admitChurchUnitMembers.mockRejectedValueOnce(new Error('connection lost')).mockResolvedValueOnce([{index:0,status:'completed'}])
 mountContextual()
 await selectAccount('alice','Alice')
 const control=await screen.findByRole('switch',{name:'Traditional Chinese bulletin'})
 expect(control).not.toBeChecked()
 await userEvent.click(control)
 await userEvent.click(screen.getByRole('button',{name:'Save'}))
 await screen.findByRole('alert')
 const first=operationsApi.admitChurchUnitMembers.mock.calls[0]
 expect(first).toEqual(['church',['account-1'],expect.any(String),['bulletin.general.zh-Hant.access']])
 await userEvent.click(screen.getByRole('button',{name:'Save'}))
 await waitFor(()=>expect(operationsApi.admitChurchUnitMembers).toHaveBeenCalledTimes(2))
 expect(operationsApi.admitChurchUnitMembers.mock.calls[1]).toEqual(first)
})

it('keeps failed people selected when admission with access partially succeeds', async () => {
 operationsApi.listChurchUnitAccountCandidates.mockResolvedValue({items:[{account:{accountUserId:'account-1',displayName:'Alice',email:'alice@example.test'},state:'available'},{account:{accountUserId:'account-2',displayName:'Bob',email:'bob@example.test'},state:'available'}],page:1,grantableEntitlementCodes:['bulletin.general.zh-Hant.access']})
 operationsApi.admitChurchUnitMembers.mockResolvedValue([{index:0,status:'completed'},{index:1,status:'failed',error:'restricted'}])
 mountContextual()
 await userEvent.click(await screen.findByRole('button',{name:'Browse account list'}))
 const dialog=await screen.findByRole('dialog')
 await userEvent.click(await within(dialog).findByRole('checkbox',{name:'Alice'}))
 await userEvent.click(within(dialog).getByRole('checkbox',{name:'Bob'}))
 await userEvent.click(within(dialog).getByRole('button',{name:'Done'}))
 await userEvent.click(await screen.findByRole('switch',{name:'Traditional Chinese bulletin'}))
 await userEvent.click(screen.getByRole('button',{name:'Save'}))
 await waitFor(()=>expect(screen.queryByRole('button',{name:'Remove Alice'})).not.toBeInTheDocument())
 expect(screen.getByRole('button',{name:'Remove Bob'})).toBeInTheDocument()
})

it('clears selected grants that disappear from a refreshed target policy', async () => {
 const items=[{account:{accountUserId:'account-1',displayName:'Alice',email:'alice@example.test'},state:'available'}]
 operationsApi.listChurchUnitAccountCandidates.mockResolvedValueOnce({items,page:1,grantableEntitlementCodes:['bulletin.general.zh-Hant.access']}).mockResolvedValue({items:[],page:1,grantableEntitlementCodes:[]})
 mountContextual()
 await selectAccount('alice','Alice')
 await userEvent.click(await screen.findByRole('switch',{name:'Traditional Chinese bulletin'}))
 await userEvent.click(screen.getByRole('button',{name:'Browse account list'}))
 await waitFor(()=>expect(screen.queryByRole('switch',{name:'Traditional Chinese bulletin'})).not.toBeInTheDocument())
 await userEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Done'}))
 await userEvent.click(screen.getByRole('button',{name:'Save'}))
 await waitFor(()=>expect(operationsApi.admitChurchUnitMembers).toHaveBeenCalledWith('church',['account-1'],expect.any(String)))
})

it('protects failed admissions and releases protection after successful retry', async () => {
  operationsApi.admitChurchUnitMembers.mockResolvedValueOnce([{ index: 0, status: 'failed', error: 'Unavailable' }])
  mountContextual(true)
  await selectAccount('alice', 'Alice')
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByText('Alice: Unavailable')
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByText('Unit page')
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
})
