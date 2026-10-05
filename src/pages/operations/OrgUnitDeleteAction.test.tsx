import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { OrgUnitDeleteAction } from './OrgUnitDeleteAction'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))

const operationsApi = { getChurchUnitDependencies: vi.fn(), deleteChurchUnit: vi.fn() }
const unit = { inheritsGrantableEntitlements: false, grantableEntitlementCodes: [] as [], effectiveGrantableEntitlementCodes: [] as [], id: 'unit-1', name: 'North Family', kind: 'family', status: 'active', version: 3, updatedAt: '2026-09-25T00:00:00Z' } as const

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(useAuth).mockReturnValue({ operationsApi } as never)
})

it('loads dependencies on Trash press and deletes a never-used unit after confirmation', async () => {
  operationsApi.getChurchUnitDependencies.mockResolvedValue({ canArchive: true, canDelete: true })
  operationsApi.deleteChurchUnit.mockResolvedValue(undefined)
  const onDeleted = vi.fn()
  render(<OrgUnitDeleteAction unit={unit} allowed onDeleted={onDeleted} />)
  expect(operationsApi.getChurchUnitDependencies).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Delete North Family' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Delete unit' }))
  await waitFor(() => expect(operationsApi.deleteChurchUnit).toHaveBeenCalledWith('unit-1', 3))
  expect(onDeleted).toHaveBeenCalled()
})

it('lists historical blockers and never offers deletion', async () => {
  operationsApi.getChurchUnitDependencies.mockResolvedValue({ canArchive: false, canDelete: false, memberships: { active: 0, total: 2 }, responsibilities: { active: 0, total: 1 } })
  render(<OrgUnitDeleteAction unit={unit} allowed onDeleted={vi.fn()} />)
  await userEvent.click(screen.getByRole('button', { name: 'Delete North Family' }))
  expect(await screen.findByText('Memberships: 2')).toBeInTheDocument()
  expect(screen.getByText('Responsibilities: 1')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Delete unit' })).not.toBeInTheDocument()
  expect(operationsApi.deleteChurchUnit).not.toHaveBeenCalled()
})
