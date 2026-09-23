import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { MembershipCreatePage } from './MembershipCreatePage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))
const operationsApi = { listChurchUnits: vi.fn(), listChurchUnitAccountCandidates: vi.fn(), admitChurchUnitMembers: vi.fn() }
beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'church', kind: 'church', name: 'Church', status: 'active' }])
  operationsApi.listChurchUnitAccountCandidates.mockResolvedValue({ items: [{ account: { accountUserId: 'account-1', displayName: 'Alice', email: 'alice@example.test' }, state: 'available' }], page: 1 })
  operationsApi.admitChurchUnitMembers.mockResolvedValue([{ index: 0, status: 'completed' }])
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { orgRoles: [], responsibilities: [] } }, operationsApi, profile: { permissions: ['*'] } } as never)
})

function mountContextual(destination = false) {
  return render(<MemoryRouter initialEntries={['/memberships/organization-units/church/members/new']}><Routes><Route path="/memberships/organization-units/:orgUnitId/members/new" element={<MembershipCreatePage />} />{destination ? <Route path="/memberships/organization-units/:orgUnitId" element={<p>Unit page</p>} /> : null}</Routes></MemoryRouter>)
}

async function selectAccount(query: string, name: string) {
  await userEvent.click(screen.getByRole('button', { name: 'HHC account: Search account name or email' }))
  await userEvent.type(screen.getByRole('searchbox', { name: 'HHC account' }), query)
  await userEvent.click(await screen.findByRole('option', { name: new RegExp(name) }))
}

it('searches HHC accounts and admits selected accounts to the chosen fixed target', async () => {
  render(<MemoryRouter><MembershipCreatePage /></MemoryRouter>)
  await selectAccount('alice', 'Alice')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(operationsApi.admitChurchUnitMembers).toHaveBeenCalledWith('church', ['account-1'], expect.any(String)))
})

it('fixes contextual admission to the route unit on an independent page', async () => {
  mountContextual()

  expect(await screen.findByRole('heading', { name: 'Add members' })).toBeInTheDocument()
  expect(screen.getByText('Church', { selector: '.member-create-target strong' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/memberships/organization-units/church')
  expect(screen.queryByRole('button', { name: /Church/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Initial affiliation/ })).not.toBeInTheDocument()
  await waitFor(() => expect(operationsApi.listChurchUnitAccountCandidates).toHaveBeenCalledWith('church', '', 1, expect.any(AbortSignal)))
  operationsApi.listChurchUnitAccountCandidates.mockClear()

  await userEvent.click(screen.getByRole('button', { name: 'HHC account: Search account name or email' }))
  await userEvent.type(screen.getByRole('searchbox', { name: 'HHC account' }), 'a')
  expect(operationsApi.listChurchUnitAccountCandidates).not.toHaveBeenCalled()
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

it('disables accounts that cannot be admitted to the target', async () => {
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
