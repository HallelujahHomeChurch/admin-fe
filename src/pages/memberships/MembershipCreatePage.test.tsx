import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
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
