import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { ResourceListPage } from './ResourceListPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en', messages: { discardChangesTitle: 'Discard changes?', unsavedChangesDescription: 'Unsaved changes', discardChanges: 'Discard changes', keepEditing: 'Keep editing' } }) }))

const operationsApi = {
  listOperationsResources: vi.fn(), getOperationOptions: vi.fn(), listChurchUnits: vi.fn(), createOperationsResource: vi.fn(),
  getResourceReservationSettings: vi.fn(), updateResourceReservationSettings: vi.fn(),
  listResourceMaintenanceBlocks: vi.fn(), createResourceMaintenanceBlock: vi.fn(), cancelResourceMaintenanceBlock: vi.fn(),
}

beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.listOperationsResources.mockResolvedValue([{ id: 'resource-1', key: 'sanctuary', name: 'Sanctuary', kind: 'venue', churchUnitId: 'unit-1', timezone: 'Asia/Taipei', visibility: 'public', reservationEnabled: false, status: 'active', version: 1 }])
  operationsApi.getOperationOptions.mockResolvedValue({ orgUnits: [{ id: 'unit-1', kind: 'church', name: 'Main Church', status: 'active', version: 1 }], resources: [] })
  operationsApi.createOperationsResource.mockResolvedValue({})
  operationsApi.getResourceReservationSettings.mockResolvedValue({ resourceId: 'resource-1', enabled: false, version: 2 })
  operationsApi.updateResourceReservationSettings.mockResolvedValue({ resourceId: 'resource-1', enabled: true, version: 3 })
  operationsApi.listResourceMaintenanceBlocks.mockResolvedValue([{ id: 'maintenance-1', resourceId: 'resource-1', reason: 'Floor repair', startsAt: '2026-09-20T02:00:00Z', endsAt: '2026-09-20T04:00:00Z', status: 'active', createdBy: 'admin-1', createdAt: '2026-09-17T00:00:00Z', updatedAt: '2026-09-17T00:00:00Z', version: 1 }])
  operationsApi.createResourceMaintenanceBlock.mockResolvedValue({})
  operationsApi.cancelResourceMaintenanceBlock.mockResolvedValue({})
  vi.mocked(useAuth).mockReturnValue({ operationsApi, profile: { permissions: ['operations:resources:read', 'operations:resources:write'] }, operationsAccess: { status: 'available', snapshot: { memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: '1' } } } as never)
})

it('manages reservation settings and maintenance only for resource editors', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Configure Sanctuary' }))
  await waitFor(() => expect(operationsApi.getResourceReservationSettings).toHaveBeenCalledWith('resource-1'))
  expect(await screen.findByText('Floor repair')).toBeInTheDocument()

  await userEvent.click(screen.getByLabelText('Reservations enabled'))
  await waitFor(() => expect(operationsApi.updateResourceReservationSettings).toHaveBeenCalledWith('resource-1', 2, true))

  await userEvent.type(screen.getByLabelText('Maintenance reason'), 'Audio wiring')
  await userEvent.type(screen.getByLabelText('Maintenance starts'), '2026-09-21T10:00')
  await userEvent.type(screen.getByLabelText('Maintenance ends'), '2026-09-21T11:00')
  await userEvent.click(screen.getByRole('button', { name: 'Add maintenance' }))
  await waitFor(() => expect(operationsApi.createResourceMaintenanceBlock).toHaveBeenCalledWith(expect.objectContaining({ resourceId: 'resource-1', reason: 'Audio wiring' }), expect.any(String)))
})

it('shows scoped resources and creates a venue through Operations', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  expect(await screen.findByText('Sanctuary')).toBeInTheDocument()
  expect(operationsApi.listChurchUnits).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Add resource' }))
  await userEvent.type(screen.getByLabelText('Key'), 'classroom')
  await userEvent.type(screen.getByLabelText('Name'), 'Classroom')
  await userEvent.click(screen.getByLabelText('Organization unit'))
  await userEvent.click(await screen.findByRole('option', { name: 'Main Church' }))
  await userEvent.click(screen.getByRole('button', { name: 'Create resource' }))
  await waitFor(() => expect(operationsApi.createOperationsResource).toHaveBeenCalledWith(expect.objectContaining({ key: 'classroom', name: 'Classroom', churchUnitId: 'unit-1' }), expect.any(String)))
})

it('protects unfinished maintenance without guarding immediately persisted settings', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Configure Sanctuary' }))
  await screen.findByLabelText('Maintenance reason')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Reservations enabled' }))
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
  await userEvent.type(screen.getByLabelText('Maintenance reason'), 'Unfinished')
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
})

it('confirms cancellation of a new resource and clears only its draft', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add resource' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Draft resource')
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Draft resource')
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
  expect(screen.queryByRole('textbox', { name: 'Name' })).not.toBeInTheDocument()
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
})
