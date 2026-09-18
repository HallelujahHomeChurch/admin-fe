import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { OrgUnitPage } from './OrgUnitPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))

const operationsApi = { listChurchUnits: vi.fn(), listOrgRoleAssignments: vi.fn(), createChurchUnit: vi.fn() }
const api = { getMembershipDirectoryUser: vi.fn() }
beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'unit-1', key: 'main', kind: 'congregation', name: 'Main Church', status: 'active', version: 1 }])
  operationsApi.listOrgRoleAssignments.mockResolvedValue([])
  operationsApi.createChurchUnit.mockResolvedValue({})
  vi.mocked(useAuth).mockReturnValue({ api, operationsApi, profile: { permissions: ['memberships:read', 'memberships:manage'] } } as never)
})

it('creates a child organization unit with an explicit kind and parent', async () => {
  render(<OrgUnitPage />)
  expect(await screen.findByText('Main Church')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Add organization unit' }))
  await userEvent.type(screen.getByLabelText('Key'), 'north-family')
  await userEvent.type(screen.getByLabelText('Name'), 'North Family')
  await userEvent.selectOptions(screen.getByLabelText('Kind'), 'family')
  await userEvent.selectOptions(screen.getByLabelText('Parent'), 'unit-1')
  await userEvent.click(screen.getByRole('button', { name: 'Create organization unit' }))
  await waitFor(() => expect(operationsApi.createChurchUnit).toHaveBeenCalledWith(expect.objectContaining({ key: 'north-family', kind: 'family', parentId: 'unit-1' }), expect.any(String)))
})
