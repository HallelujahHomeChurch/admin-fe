import { useSyncExternalStore } from 'react'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { OperationsApiError } from '@hallelujahhomechurch/operations-client'

import { deferred } from '../../test/deferred'
import { useAuth } from '../../auth/auth-context'
import { ResourceAccessBoundary } from './ResourceAccessBoundary'
import { ReservationDetailPage } from './ReservationDetailPage'
import { reservationListPath } from './resource-routes'
import { ReservationListPage } from './ReservationListPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en', messages:{loading:'Loading', back:'Back', reservations:'Booking management'} }) }))

const operationsApi = {
  listResourceReservations: vi.fn(), getOperationOptions: vi.fn(), listOperationsResources: vi.fn(), approveResourceReservation: vi.fn(),
  rejectResourceReservation: vi.fn(), cancelResourceReservation: vi.fn(), getResourceReservation: vi.fn(),
}
const api = { getMembershipDirectoryUser: vi.fn() }

beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.listResourceReservations.mockResolvedValue([{ id: 'reservation-1', resourceId: 'resource-1', requesterUserId: 'user-1', purpose: 'Choir practice', startsAt: '2098-09-20T02:00:00Z', endsAt: '2098-09-20T04:00:00Z', status: 'requested', createdAt: '2026-09-17T00:00:00Z', updatedAt: '2026-09-17T00:00:00Z', version: 3 }])
  operationsApi.getOperationOptions.mockResolvedValue({ orgUnits: [], resources: [{ id: 'resource-1', name: 'Sanctuary' }] })
  operationsApi.approveResourceReservation.mockResolvedValue({ id: 'reservation-1', status: 'approved', version: 4 })
  operationsApi.getResourceReservation.mockResolvedValue({ id: 'reservation-1', resourceId: 'resource-1', requesterUserId: 'user-1', purpose: 'Choir practice', startsAt: '2098-09-20T02:00:00Z', endsAt: '2098-09-20T04:00:00Z', status: 'requested', createdAt: '2026-09-17T00:00:00Z', updatedAt: '2026-09-17T01:00:00Z', version: 3 })
  api.getMembershipDirectoryUser.mockResolvedValue({ id: 'user-1', email: 'member@example.test' })
  vi.mocked(useAuth).mockReturnValue({ api, operationsApi, profile: { permissions: ['operations:reservations:read', 'operations:reservations:approve'] }, operationsAccess: { status: 'available', snapshot: { memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: '1' } } } as never)
})

function renderReservations(initial = reservationListPath as string) {
  const router = createMemoryRouter([
    { path: reservationListPath, element: <ReservationListPage /> },
    { path: reservationListPath + '/:reservationId', element: <ReservationDetailPage /> },
  ], { initialEntries: [initial] })
  render(<RouterProvider router={router} />)
  return router
}

it('loads reservation detail only when requested', async () => {
  const router = renderReservations()
  const view = await screen.findByRole('link', { name: 'View Choir practice' })
  expect(operationsApi.getResourceReservation).not.toHaveBeenCalled()
  await userEvent.click(view)
  expect(router.state.location.pathname).toBe(reservationListPath + '/reservation-1')
  expect(operationsApi.getResourceReservation).toHaveBeenCalledWith('reservation-1', expect.any(AbortSignal))
  expect(await screen.findByRole('heading', { name: 'Reservation details' })).toBeVisible()
  expect(await screen.findByText('member@example.test')).toBeVisible()
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
})

it('shows scope-filtered requests and approves with the current version', async () => {
  renderReservations()
  expect(await screen.findByText('Choir practice')).toBeInTheDocument()
  expect(operationsApi.listOperationsResources).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Approve Choir practice' }))
  await waitFor(() => expect(operationsApi.approveResourceReservation).toHaveBeenCalledWith('reservation-1', 3))
})

it('shows pending, conflict and success feedback for the affected reservation', async () => {
  const request = deferred<unknown>()
  operationsApi.approveResourceReservation.mockReturnValueOnce(request.promise)
  const user = userEvent.setup()
  renderReservations()
  const approve = await screen.findByRole('button', { name: 'Approve Choir practice' })
  const row = screen.getByRole('row', { name: /Choir practice/ })
  await user.click(approve)
  expect(approve).toBeDisabled()
  expect(within(row).getByRole('button', { name: 'Reject Choir practice' })).toBeDisabled()
  expect(within(row).getByText('Submitting…')).toBeInTheDocument()
  await act(async () => request.reject(new OperationsApiError(409, 'resource_time_conflict')))
  expect(await within(row).findByRole('alert')).toHaveTextContent('This change conflicts')
  await user.click(approve)
  expect(await screen.findByText('Changes saved.')).toBeInTheDocument()
  expect(screen.queryByRole('button', {name:'Approve Choir practice'})).not.toBeInTheDocument()
})

it('refreshes the affected reservation after a stale version without resubmitting', async () => {
  operationsApi.approveResourceReservation.mockRejectedValueOnce(new OperationsApiError(412, 'version_mismatch'))
  const user = userEvent.setup()
  renderReservations()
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
  renderReservations()
  await userEvent.click(screen.getByRole('radio', { name: 'All reservations' }))
  const row = await screen.findByRole('row', { name: /Van booking/ })
  expect(within(row).getByText('Confirmed')).toBeInTheDocument()
  expect(within(row).queryByRole('button', { name: /Approve|Reject/ })).not.toBeInTheDocument()
})

it('keeps the original interval visible while a conflicting time change awaits review', async () => {
  const [prior] = await operationsApi.listResourceReservations()
  operationsApi.listResourceReservations.mockResolvedValue([{...prior, status:'approved', hasConflict:true,
    pendingReschedule:{startsAt:'2098-10-02T09:00:00Z',endsAt:'2098-10-02T10:00:00Z'}}])
  operationsApi.rejectResourceReservation.mockResolvedValue({...prior,status:'approved',version:4})
  renderReservations()
  const row = await screen.findByRole('row',{name:/Requested new time/})
  expect(row).toHaveTextContent('Time already occupied')
  expect(within(row).getByRole('button',{name:'Approve time change Choir practice'})).toBeDisabled()
  await userEvent.click(within(row).getByRole('button',{name:'Reject time change Choir practice'}))
  expect(operationsApi.rejectResourceReservation).toHaveBeenCalledWith('reservation-1',3)
  await waitFor(() => expect(screen.queryByRole('row', {name:/Choir practice/})).not.toBeInTheDocument())
  await userEvent.click(screen.getByRole('radio', { name: 'All reservations' }))
  expect(screen.getByRole('row', {name:/Choir practice/})).toHaveTextContent('Confirmed')
})

it('shows the original and proposed intervals in the resource time zone', async () => {
  operationsApi.getOperationOptions.mockResolvedValue({orgUnits: [], resources: [{id: 'resource-1', name: 'Sanctuary', timezone: 'Asia/Taipei'}]})
  const [record] = await operationsApi.listResourceReservations()
  operationsApi.listResourceReservations.mockResolvedValue([{...record, status: 'approved', pendingReschedule: {startsAt: '2098-09-21T02:00:00Z', endsAt: '2098-09-21T04:00:00Z'}}])
  renderReservations()
  const row = await screen.findByRole('row', {name: /Choir practice/})
  expect(row).toHaveTextContent('Asia/Taipei')
  expect(row.textContent?.match(/10:00\s*AM/gi)).toHaveLength(2)
  expect(row.textContent?.match(/12:00\s*PM/gi)).toHaveLength(2)
})

it('explains how staff can complete a historical review with a missing contact', async () => {
  operationsApi.approveResourceReservation.mockRejectedValue(new OperationsApiError(428, 'verified_review_contact_required'))
  renderReservations()
  await userEvent.click(await screen.findByRole('button', {name: 'Approve Choir practice'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Ask the requester to verify their email')
})

afterEach(() => vi.useRealTimers())

it('sorts outstanding proposals by proposed start and shows elapsed items and original bookings in history', async () => {
  const [record] = await operationsApi.listResourceReservations()
  const future = '2098-01-05T04:00:00Z'
  const expired = '2001-01-05T04:00:00Z'
  operationsApi.listResourceReservations.mockResolvedValue([
    {...record, purpose:'Later request'},
    {...record, id:'change', purpose:'Earlier change', status:'approved', pendingReschedule:{startsAt:future, endsAt:future}},
    {...record, id:'past-original', purpose:'Original started', startsAt:expired, status:'approved', pendingReschedule:{startsAt:future, endsAt:future}},
    {...record, id:'past-change', purpose:'Proposal started', status:'approved', pendingReschedule:{startsAt:expired, endsAt:expired}},
    {...record, id:'server-expired', requesterUserId:'history-user', purpose:'Server deadline', reviewExpired:true},
    {...record, id:'rejected', purpose:'Declined', startsAt:expired, status:'rejected', reviewExpired:true},
  ])
  renderReservations()
  await screen.findByText('Earlier change')
  expect(api.getMembershipDirectoryUser).not.toHaveBeenCalledWith('history-user', expect.any(AbortSignal))
  expect(screen.getAllByRole('row').slice(1).map(row => row.querySelector('strong')?.textContent)).toEqual(['Earlier change','Later request'])
  await userEvent.click(screen.getByRole('radio', {name:'All reservations'}))
  for (const reason of ['Original started','Proposal started']) {
    const row = screen.getByRole('row', {name:new RegExp(reason)})
    expect(row).toHaveTextContent('Confirmed')
    expect(row).toHaveTextContent('Time change expired')
    expect(within(row).queryByRole('button', {name:/Approve/})).toBeNull()
    expect(within(row).getByRole('button', {name:/Reject time change/})).toBeEnabled()
  }
  expect(screen.getByRole('row', {name:/Server deadline/})).toHaveTextContent('Expired')
  expect(screen.getByRole('row', {name:/Declined/})).not.toHaveTextContent(/expired/i)
  expect(operationsApi.rejectResourceReservation).not.toHaveBeenCalled()
})

it('removes a request exactly at its start without a write or page reload', async () => {
  vi.useFakeTimers()
  const now = new Date('2031-04-05T01:59:59Z')
  vi.setSystemTime(now)
  const [record] = await operationsApi.listResourceReservations()
  operationsApi.listResourceReservations.mockResolvedValue([{...record, startsAt:'2031-04-05T02:00:00Z'}])
  await act(async () => { renderReservations() })
  expect(screen.getByText('Choir practice')).toBeInTheDocument()
  await act(async () => { vi.advanceTimersByTime(1000) })
  expect(screen.queryByText('Choir practice')).toBeNull()
  expect(screen.getByText('No reservations need review.')).toBeInTheDocument()
  expect(operationsApi.rejectResourceReservation).not.toHaveBeenCalled()
})

it('shows approval actions only on individually authorized requests for a global reader', async () => {
  vi.mocked(useAuth).mockReturnValue({api,operationsApi,profile:{permissions:['operations:reservations:read']},operationsAccess:{status:'available',snapshot:{orgRoles:[{role:'reservation_approver'}]}}} as never)
  const [request] = await operationsApi.listResourceReservations({})
  operationsApi.listResourceReservations.mockResolvedValue([{...request,canReview:true},{...request,id:'other',resourceId:'other-room',purpose:'Other booking'}])
  renderReservations()
  expect(await screen.findByRole('link',{name:'View Other booking'})).toBeVisible()
  expect(screen.queryByRole('button',{name:'Approve Other booking'})).not.toBeInTheDocument()
  await userEvent.click(await screen.findByRole('button',{name:'Approve Choir practice'}))
  expect(operationsApi.approveResourceReservation).toHaveBeenCalledWith('reservation-1',3)
})

it('limits the return report and issue queue to the assigned reviewers', async () => {
  const [base] = await operationsApi.listResourceReservations({})
  const report = {condition:'issue',note:'Tire warning',returnedAt:'2026-12-02T12:00:00Z',photoId:'photo-1'}
  const unauthorized = {...base,id:'unassigned',purpose:'Different scope',status:'approved',vehicleReturn:report,canReview:false}
  const own = {...base,id:'assigned',purpose:'My assignment',status:'approved',vehicleReturn:report,canReview:true}
  operationsApi.listResourceReservations.mockResolvedValue([own,unauthorized])
  operationsApi.getResourceReservation.mockResolvedValue(unauthorized)
  vi.mocked(useAuth).mockReturnValue({api,operationsApi,profile:{permissions:['operations:reservations:read']}} as never)
  renderReservations()
  expect(await screen.findByText('My assignment')).toBeInTheDocument()
  expect(screen.queryByText('Different scope')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('radio',{name:'All reservations'}))
  await userEvent.click(await screen.findByRole('link',{name:'View Different scope'}))
  expect(await screen.findByText('Different scope')).toBeVisible()
  expect(screen.queryByText('Tire warning')).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'View return photo'})).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('link', { name:'Back' }))
  expect(await screen.findByRole('radio', {name:'All reservations'})).toBeChecked()
})

it('lets the reviewer retry a photo that is still being scanned', async () => {
  const [base] = await operationsApi.listResourceReservations({})
  const row = {...base,status:'approved',vehicleReturn:{condition:'issue',note:'Tire warning',returnedAt:'2026-12-02T12:00:00Z',photoId:'p'}}
  const read = vi.fn().mockRejectedValue(new OperationsApiError(409,'photo_scan_pending'))
  vi.mocked(useAuth).mockReturnValue({api,operationsApi:{...operationsApi,getReturnPhoto:read},profile:{permissions:['operations:reservations:approve']}} as never)
  operationsApi.listResourceReservations.mockResolvedValue([row])
  operationsApi.getResourceReservation.mockResolvedValue(row)
  renderReservations()
  await userEvent.click(await screen.findByRole('link',{name:'View Choir practice'}))
  await userEvent.click(screen.getByRole('button',{name:'View return photo'}))
  expect(await screen.findByRole('status')).toHaveTextContent('The photo is being scanned')
  await userEvent.click(screen.getByRole('button',{name:'View return photo'}))
  expect(read).toHaveBeenCalledTimes(2)
})


it('opens an individual reservation directly without fetching the queue or resource list', async () => {
  renderReservations(reservationListPath + '/reservation-1')
  expect(await screen.findByText('Choir practice')).toBeVisible()
  expect(operationsApi.getResourceReservation).toHaveBeenCalledWith('reservation-1', expect.any(AbortSignal))
  expect(operationsApi.listResourceReservations).not.toHaveBeenCalled()
  expect(operationsApi.listOperationsResources).not.toHaveBeenCalled()
})

it('discards private return details when a scoped approval grant is revoked on the same route', async () => {
  const getSnapshot = (version: string) => ({
    api, operationsApi, profile: {id:'staff', permissions:['operations:reservations:read']},
    operationsAccess:{status:'available',snapshot:{version}},
  })
  let auth = getSnapshot('with-approval')
  const listeners = new Set<() => void>()
  function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }
  vi.mocked(useAuth).mockImplementation(() => useSyncExternalStore(subscribe, () => auth) as never)
  const [row] = await operationsApi.listResourceReservations()
  const limited = deferred<typeof row>()
  operationsApi.getResourceReservation.mockResolvedValueOnce({...row, canReview:true,
    vehicleReturn:{condition:'issue',note:'Inspection note',returnedAt:'2026-12-02T12:00:00Z'}})
    .mockReturnValueOnce(limited.promise)
  const router = createMemoryRouter([{element:<ResourceAccessBoundary />,children:[
    {path:reservationListPath + '/:reservationId',element:<ReservationDetailPage />},
  ]}], {initialEntries:[reservationListPath + '/' + row.id]})
  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Inspection note')).toBeVisible()
  act(() => { auth = getSnapshot('read-only'); listeners.forEach(listener => listener()) })
  expect(screen.queryByText('Inspection note')).toBeNull()
  await act(async () => limited.resolve({...row, canReview:false}))
  expect(operationsApi.getResourceReservation).toHaveBeenCalledTimes(2)
  expect(screen.queryByText('Inspection note')).toBeNull()
})
