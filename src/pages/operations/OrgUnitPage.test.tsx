import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { OrgUnitPage } from './OrgUnitPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))

const operationsApi = { listChurchUnits: vi.fn(), getChurchUnitDependencies: vi.fn(), deleteChurchUnit: vi.fn() }
beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'unit-1', kind: 'church', name: 'Main Church', status: 'active', version: 1, updatedAt: '2026-09-24T01:02:03Z' }, { id: 'unit-2', kind: 'family', name: 'North Family', parentId: 'unit-1', status: 'active', version: 1 }])
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { orgRoles: [], responsibilities: [] } }, operationsApi, profile: { permissions: ['memberships:read', 'memberships:manage'] } } as never)
})

it('adds Pencil then Trash for an administrator and reloads after deleting a never-used unit', async () => {
  operationsApi.getChurchUnitDependencies.mockResolvedValue({ canArchive: true, canDelete: true })
  operationsApi.deleteChurchUnit.mockResolvedValue(undefined)
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { orgRoles: [], responsibilities: [] } }, operationsApi, profile: { permissions: ['*'] } } as never)
  render(<MemoryRouter><OrgUnitPage /></MemoryRouter>)
  const row = (await screen.findByText('Main Church')).closest('tr')!
  expect(within(row).getByRole('link', { name: 'Edit Main Church' })).toBeInTheDocument()
  await userEvent.click(within(row).getByRole('button', { name: 'Delete Main Church' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Delete unit' }))
  await waitFor(() => expect(operationsApi.deleteChurchUnit).toHaveBeenCalledWith('unit-1', 1))
  expect(operationsApi.listChurchUnits).toHaveBeenCalledTimes(2)
})

it('shows churches first and links to the drill-down page', async () => {
  render(<MemoryRouter><OrgUnitPage /></MemoryRouter>)
  expect(await screen.findByText('Main Church')).toBeInTheDocument()
  expect(screen.queryByText('North Family')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Edit Main Church' })).toHaveAttribute('href', '/memberships/organization-units/unit-1')
  expect(screen.getByRole('link', { name: '+ Unit' })).toHaveAttribute('href', '/memberships/organization-units/new')
  const table = screen.getByRole('table')
  expect(document.querySelectorAll('.hhc-data-table-frame')).toHaveLength(1)
  expect(document.querySelector('.organization-unit-grid')).not.toBeInTheDocument()
  expect(document.querySelector('.organization-unit-card')).not.toBeInTheDocument()
  expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent?.trim())).toEqual(['Name', 'Email', 'Type', 'Unit kind', 'Latest update', 'Actions'])
  expect(screen.getByText(new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date('2026-09-24T01:02:03Z')))).toBeInTheDocument()
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
})

it('labels scoped entry points as managed units', async () => {
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { orgRoles: [], responsibilities: [{ responsibilityId: 'responsibility-1', orgUnit: { id: 'unit-2', kind: 'family', name: 'North Family' } }] } }, operationsApi, profile: { permissions: [] } } as never)
  render(<MemoryRouter><OrgUnitPage /></MemoryRouter>)
  expect(await screen.findByText('North Family')).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Organization units' })).toHaveTextContent('Managed units')
  expect(screen.queryByText('Main Church')).not.toBeInTheDocument()
})
