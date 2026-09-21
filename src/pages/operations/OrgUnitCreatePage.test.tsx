import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { OrgUnitCreatePage } from './OrgUnitCreatePage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))
const operationsApi = { listChurchUnits: vi.fn(), createChurchUnitBatch: vi.fn() }
beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.listChurchUnits.mockResolvedValue([{ id: 'church', kind: 'church', name: 'Church', status: 'active' }, { id: 'family', kind: 'family', name: 'Family', parentId: 'church', status: 'active' }])
  operationsApi.createChurchUnitBatch.mockResolvedValue([])
  vi.mocked(useAuth).mockReturnValue({ operationsAccess: { status: 'available', snapshot: { orgRoles: [] } }, operationsApi, profile: { permissions: ['*'] } } as never)
})
it('fixes the parent and child kind in contextual creation', async () => {
  render(<MemoryRouter initialEntries={['/memberships/organization-units/new?parentId=family']}><OrgUnitCreatePage /></MemoryRouter>)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Name' }), 'New group')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(operationsApi.createChurchUnitBatch).toHaveBeenCalledWith({ items: [{ name: 'New group', kind: 'small_group', parentId: 'family' }] }, expect.any(String)))
})

it('submits an optional unit contact email with aligned creation fields', async () => {
  render(<MemoryRouter initialEntries={['/memberships/organization-units/new?parentId=family']}><OrgUnitCreatePage /></MemoryRouter>)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Name' }), 'New group')
  await userEvent.type(screen.getByRole('textbox', { name: 'Email' }), 'group@example.org')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(operationsApi.createChurchUnitBatch).toHaveBeenCalledWith({ items: [{ name: 'New group', email: 'group@example.org', kind: 'small_group', parentId: 'family' }] }, expect.any(String)))
  expect(screen.getByRole('textbox', { name: 'Name' }).closest('.organization-create-row')).toHaveClass('organization-create-row')
})
