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
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { orgRoles: [] } }, operationsApi, profile: { permissions: ['*'] } } as never)
})
it('searches HHC accounts and admits selected accounts to the chosen fixed target', async () => {
  render(<MemoryRouter><MembershipCreatePage /></MemoryRouter>)
  await userEvent.type(screen.getByPlaceholderText('Search account name or email'), 'alice')
  await waitFor(() => expect(operationsApi.listChurchUnitAccountCandidates).toHaveBeenCalledWith('church', 'alice', 1, expect.any(AbortSignal)))
  await userEvent.click(await screen.findByRole('checkbox'))
  await userEvent.click(screen.getByRole('button', { name: 'Add members' }))
  await waitFor(() => expect(operationsApi.admitChurchUnitMembers).toHaveBeenCalledWith('church', ['account-1'], expect.any(String)))
})

it('fixes contextual admission to the route unit on an independent page', async () => {
  render(<MemoryRouter initialEntries={['/memberships/organization-units/church/members/new']}><Routes><Route path="/memberships/organization-units/:orgUnitId/members/new" element={<MembershipCreatePage />} /></Routes></MemoryRouter>)

  expect(await screen.findByRole('heading', { name: 'Add members' })).toBeInTheDocument()
  expect(screen.getByText('Church', { selector: '.member-create-target strong' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/memberships/organization-units/church')
  expect(screen.queryByRole('button', { name: /Church/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Initial affiliation/ })).not.toBeInTheDocument()

  await userEvent.type(screen.getByPlaceholderText('Search account name or email'), 'a')
  expect(operationsApi.listChurchUnitAccountCandidates).not.toHaveBeenCalled()
})
