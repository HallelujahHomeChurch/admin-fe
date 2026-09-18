import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { OrgResponsibilityPage } from './OrgResponsibilityPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))
vi.mock('../../components/AdminUserPicker', () => ({ AdminUserPicker: ({ label, onChange }: { label: string; onChange: (id: string) => void }) => <label>{label}<select aria-label={label} onChange={(event) => onChange(event.target.value)}><option value="" /><option value="11111111-1111-4111-8111-111111111111">leader@example.test</option></select></label> }))

const operationsApi = { listOrgRoleAssignments: vi.fn(), listChurchUnits: vi.fn(), createOrgRoleAssignment: vi.fn(), revokeOrgRoleAssignment: vi.fn() }
const api = { listUsers: vi.fn() }
beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.listOrgRoleAssignments.mockResolvedValue([])
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'unit-1', name: 'Main Church', status: 'active' }])
  operationsApi.createOrgRoleAssignment.mockResolvedValue({})
  api.listUsers.mockResolvedValue({ users: [{ id: '11111111-1111-4111-8111-111111111111', email: 'leader@example.test', first_name: 'Ada', last_name: 'Lin' }] })
  vi.mocked(useAuth).mockReturnValue({ api, operationsApi, profile: { permissions: ['memberships:read', 'memberships:manage'] } } as never)
})

it('assigns a fixed scoped role without action checkboxes', async () => {
  render(<OrgResponsibilityPage />)
  await userEvent.click(screen.getByRole('button', { name: 'Assign responsibility' }))
  await userEvent.selectOptions(screen.getByLabelText('Person'), '11111111-1111-4111-8111-111111111111')
  await userEvent.selectOptions(screen.getByLabelText('Organization unit'), 'unit-1')
  await userEvent.selectOptions(screen.getByLabelText('Responsibility'), 'meeting_manager')
  await userEvent.click(screen.getByRole('button', { name: 'Save responsibility' }))
  expect(operationsApi.createOrgRoleAssignment).not.toHaveBeenCalled()
  const dialog = await screen.findByRole('alertdialog', { name: 'Assign this organization responsibility?' })
  await userEvent.click(within(dialog).getByRole('button', { name: 'Save responsibility' }))
  await waitFor(() => expect(operationsApi.createOrgRoleAssignment).toHaveBeenCalledWith(expect.objectContaining({ userId: '11111111-1111-4111-8111-111111111111', orgUnitId: 'unit-1', role: 'meeting_manager' }), expect.any(String)))
  expect(screen.getByRole('status')).toHaveTextContent('recorded in the audit log')
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
})
