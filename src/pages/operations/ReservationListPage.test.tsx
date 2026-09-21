import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { ReservationListPage } from './ReservationListPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))

const operationsApi = {
  listResourceReservations: vi.fn(), getOperationOptions: vi.fn(), listOperationsResources: vi.fn(), approveResourceReservation: vi.fn(),
  rejectResourceReservation: vi.fn(), cancelResourceReservation: vi.fn(), getResourceReservation: vi.fn(),
}
const api = { getMembershipDirectoryUser: vi.fn() }

beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.listResourceReservations.mockResolvedValue([{ id: 'reservation-1', resourceId: 'resource-1', requesterUserId: 'user-1', purpose: 'Choir practice', startsAt: '2026-09-20T02:00:00Z', endsAt: '2026-09-20T04:00:00Z', status: 'requested', createdAt: '2026-09-17T00:00:00Z', updatedAt: '2026-09-17T00:00:00Z', version: 3 }])
  operationsApi.getOperationOptions.mockResolvedValue({ orgUnits: [], resources: [{ id: 'resource-1', name: 'Sanctuary' }] })
  operationsApi.approveResourceReservation.mockResolvedValue({ id: 'reservation-1', status: 'approved', version: 4 })
  operationsApi.getResourceReservation.mockResolvedValue({ id: 'reservation-1', resourceId: 'resource-1', requesterUserId: 'user-1', purpose: 'Choir practice', startsAt: '2026-09-20T02:00:00Z', endsAt: '2026-09-20T04:00:00Z', status: 'requested', createdAt: '2026-09-17T00:00:00Z', updatedAt: '2026-09-17T01:00:00Z', version: 3 })
  api.getMembershipDirectoryUser.mockResolvedValue({ id: 'user-1', email: 'member@example.test' })
  vi.mocked(useAuth).mockReturnValue({ api, operationsApi, profile: { permissions: ['operations:reservations:read', 'operations:reservations:approve'] }, operationsAccess: { status: 'available', snapshot: { memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: '1' } } } as never)
})

it('loads reservation detail only when requested', async () => {
  render(<ReservationListPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'View Choir practice' }))
  expect(operationsApi.getResourceReservation).toHaveBeenCalledWith('reservation-1')
  expect(await screen.findByRole('dialog', { name: 'Reservation details' })).toHaveTextContent('member@example.test')
})

it('shows scope-filtered requests and approves with the current version', async () => {
  render(<ReservationListPage />)
  expect(await screen.findByText('Choir practice')).toBeInTheDocument()
  expect(operationsApi.listOperationsResources).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Approve Choir practice' }))
  await waitFor(() => expect(operationsApi.approveResourceReservation).toHaveBeenCalledWith('reservation-1', 3))
})
