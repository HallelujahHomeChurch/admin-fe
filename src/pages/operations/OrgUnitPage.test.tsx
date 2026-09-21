import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { OrgUnitPage } from './OrgUnitPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))

const operationsApi = { listChurchUnits: vi.fn() }
beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'unit-1', kind: 'church', name: 'Main Church', status: 'active', version: 1 }, { id: 'unit-2', kind: 'family', name: 'North Family', parentId: 'unit-1', status: 'active', version: 1 }])
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { orgRoles: [] } }, operationsApi, profile: { permissions: ['memberships:read', 'memberships:manage'] } } as never)
})

it('shows churches first and links to the drill-down page', async () => {
  render(<MemoryRouter><OrgUnitPage /></MemoryRouter>)
  expect(await screen.findByText('Main Church')).toBeInTheDocument()
  expect(screen.queryByText('North Family')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Edit Main Church' })).toHaveAttribute('href', '/memberships/organization-units/unit-1')
  expect(screen.getByRole('link', { name: '+ Unit' })).toHaveAttribute('href', '/memberships/organization-units/new')
  expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Name', 'Email', 'Type', 'Unit kind', 'Actions'])
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
})

it('labels scoped entry points as managed units', async () => {
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { orgRoles: [{ role: 'family_leader', orgUnit: { id: 'unit-2' } }] } }, operationsApi, profile: { permissions: [] } } as never)
  render(<MemoryRouter><OrgUnitPage /></MemoryRouter>)
  expect(await screen.findByText('North Family')).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Organization units' })).toHaveTextContent('Managed units')
  expect(screen.queryByText('Main Church')).not.toBeInTheDocument()
})
