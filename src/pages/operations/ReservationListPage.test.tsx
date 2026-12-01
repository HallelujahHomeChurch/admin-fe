import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

import { OperationsApiError } from '@hallelujahhomechurch/operations-client'

import { deferred } from '../../test/deferred'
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

it('shows pending, conflict and success feedback for the affected reservation', async () => {
  const request = deferred<unknown>()
  operationsApi.approveResourceReservation.mockReturnValueOnce(request.promise)
  const user = userEvent.setup()
  render(<ReservationListPage />)
  const approve = await screen.findByRole('button', { name: 'Approve Choir practice' })
  const row = screen.getByRole('row', { name: /Choir practice/ })
  await user.click(approve)
  expect(approve).toBeDisabled()
  expect(within(row).getByRole('button', { name: 'Reject Choir practice' })).toBeDisabled()
  expect(within(row).getByText('Submitting…')).toBeInTheDocument()
  await act(async () => request.reject(new OperationsApiError(409, 'resource_time_conflict')))
  expect(await within(row).findByRole('alert')).toHaveTextContent('This change conflicts')
  await user.click(approve)
  expect(await within(row).findByText('Changes saved.')).toBeInTheDocument()
  expect(row).toHaveTextContent('Confirmed')
})

it('refreshes the affected reservation after a stale version without resubmitting', async () => {
  operationsApi.approveResourceReservation.mockRejectedValueOnce(new OperationsApiError(412, 'version_mismatch'))
  const user = userEvent.setup()
  render(<ReservationListPage />)
  await user.click(await screen.findByRole('button', { name: 'Approve Choir practice' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('This item changed')
  expect(operationsApi.approveResourceReservation).toHaveBeenCalledTimes(1)
  await user.click(screen.getByRole('button', { name: 'Reload' }))
  expect(await screen.findByRole('button', { name: 'Approve Choir practice' })).toBeEnabled()
  expect(operationsApi.getResourceReservation).toHaveBeenCalledTimes(1)
})

it('shows an already confirmed booking without staff approval actions', async () => {
  const [prior] = await operationsApi.listResourceReservations()
  operationsApi.listResourceReservations.mockResolvedValue([{ ...prior, status: 'approved', purpose: 'Van booking' }])
  render(<ReservationListPage />)
  const row = await screen.findByRole('row', { name: /Van booking/ })
  expect(within(row).getByText('Confirmed')).toBeInTheDocument()
  expect(within(row).queryByRole('button', { name: /Approve|Reject/ })).not.toBeInTheDocument()
})

it('keeps the original interval visible while a conflicting time change awaits review', async () => {
  const [prior] = await operationsApi.listResourceReservations()
  operationsApi.listResourceReservations.mockResolvedValue([{...prior, status:'approved', hasConflict:true,
    pendingReschedule:{startsAt:'2027-02-02T09:00:00Z',endsAt:'2027-02-02T10:00:00Z'}}])
  operationsApi.rejectResourceReservation.mockResolvedValue({...prior,status:'approved',version:4})
  render(<ReservationListPage />)
  const row = await screen.findByRole('row',{name:/Requested new time/})
  expect(row).toHaveTextContent('Time already occupied')
  expect(within(row).getByRole('button',{name:'Approve time change Choir practice'})).toBeDisabled()
  await userEvent.click(within(row).getByRole('button',{name:'Reject time change Choir practice'}))
  expect(operationsApi.rejectResourceReservation).toHaveBeenCalledWith('reservation-1',3)
  await waitFor(() => expect(row).not.toHaveTextContent('Requested new time'))
  expect(row).toHaveTextContent('Confirmed')
})

it('shows the original and proposed intervals in the resource time zone', async () => {
  operationsApi.getOperationOptions.mockResolvedValue({orgUnits: [], resources: [{id: 'resource-1', name: 'Sanctuary', timezone: 'Asia/Taipei'}]})
  const [record] = await operationsApi.listResourceReservations()
  operationsApi.listResourceReservations.mockResolvedValue([{...record, status: 'approved', pendingReschedule: {startsAt: '2026-09-21T02:00:00Z', endsAt: '2026-09-21T04:00:00Z'}}])
  render(<ReservationListPage />)
  const row = await screen.findByRole('row', {name: /Choir practice/})
  expect(row).toHaveTextContent('Asia/Taipei')
  expect(row.textContent?.match(/10:00\s*AM/gi)).toHaveLength(2)
  expect(row.textContent?.match(/12:00\s*PM/gi)).toHaveLength(2)
})

it('explains how staff can complete a historical review with a missing contact', async () => {
  operationsApi.approveResourceReservation.mockRejectedValue(new OperationsApiError(428, 'verified_review_contact_required'))
  render(<ReservationListPage />)
  await userEvent.click(await screen.findByRole('button', {name: 'Approve Choir practice'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Ask the requester to verify their email')
})
