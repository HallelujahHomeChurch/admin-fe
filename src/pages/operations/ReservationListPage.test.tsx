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
let locale = 'en'
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale, messages:{clearSearch:'Clear search', loading:'Loading', retry:'Retry', previous:'Previous', next:'Next', back:'Back', reservations:'Booking management'} }) }))

const operationsApi = {
  listResourceReservations: vi.fn(), getOperationOptions: vi.fn(), listOperationsResources: vi.fn(), approveResourceReservation: vi.fn(),
  rejectResourceReservation: vi.fn(), cancelResourceReservation: vi.fn(), getResourceReservation: vi.fn(), finishReturnAction: vi.fn(),
}
const api = { getMembershipDirectoryUser: vi.fn(), listMembershipDirectoryUsers: vi.fn() }

beforeEach(() => {
  locale = 'en'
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

async function inspect(purpose = 'Choir practice', action = 'Review') {
  await userEvent.click(await screen.findByRole('button', {name: action + ' ' + purpose}))
  return within(await screen.findByRole('dialog', {name: 'Reservation details'}))
}

it('loads reservation detail only when requested', async () => {
  const router = renderReservations()
  const view = await screen.findByRole('button', { name: 'Review Choir practice' })
  expect(operationsApi.getResourceReservation).not.toHaveBeenCalled()
  await userEvent.click(view)
  expect(router.state.location.pathname).toBe(reservationListPath)
  const drawer = await screen.findByRole('dialog', { name: 'Reservation details' })
  expect(await within(drawer).findByText('member@example.test')).toBeVisible()
  await userEvent.click(within(drawer).getByRole('link', { name: 'Full page' }))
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
  const drawer = await inspect()
  await userEvent.click(await drawer.findByRole('button', { name: 'Approve Choir practice' }))
  await waitFor(() => expect(operationsApi.approveResourceReservation).toHaveBeenCalledWith('reservation-1', 3))
})

it('shows pending, conflict and success feedback for the affected reservation', async () => {
  const request = deferred<unknown>()
  operationsApi.approveResourceReservation.mockReturnValueOnce(request.promise)
  const user = userEvent.setup()
  renderReservations()
  const drawer = await inspect()
  const approve = await drawer.findByRole('button', { name: 'Approve Choir practice' })
  const row = screen.getByRole('dialog')
  await user.click(approve)
  expect(approve).toBeDisabled()
  expect(within(row).getByRole('button', { name: 'Reject Choir practice' })).toBeDisabled()
  expect(within(row).getByText('Submitting…')).toBeInTheDocument()
  await act(async () => request.reject(new OperationsApiError(409, 'resource_time_conflict')))
  expect(await within(row).findByRole('alert')).toHaveTextContent('This change conflicts')
  expect(approve).toBeDisabled()
  await user.click(within(row).getByRole('button', {name:'Reload'}))
  await user.click(approve)
  expect(await screen.findByText('Changes saved.')).toBeInTheDocument()
  expect(screen.queryByRole('button', {name:'Approve Choir practice'})).not.toBeInTheDocument()
})

it('refreshes the affected reservation after a stale version without resubmitting', async () => {
  operationsApi.approveResourceReservation.mockRejectedValueOnce(new OperationsApiError(412, 'version_mismatch'))
  const user = userEvent.setup()
  renderReservations()
  const drawer = await inspect()
  await user.click(await drawer.findByRole('button', { name: 'Approve Choir practice' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('This item changed')
  expect(operationsApi.approveResourceReservation).toHaveBeenCalledTimes(1)
  await user.click(screen.getByRole('button', { name: 'Reload' }))
  expect(await screen.findByRole('button', { name: 'Approve Choir practice' })).toBeEnabled()
  expect(operationsApi.getResourceReservation).toHaveBeenCalledTimes(2)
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
  renderReservations(reservationListPath + '?view=queue')
  const row = await screen.findByRole('row',{name:/Choir practice/})
  expect(row).toHaveTextContent('Time conflict')
  const [change] = await operationsApi.listResourceReservations()
  operationsApi.getResourceReservation.mockResolvedValue(change)
  const drawer = await inspect()
  expect(await drawer.findByRole('button',{name:'Approve time change Choir practice'})).toBeDisabled()
  await userEvent.click(drawer.getByRole('button',{name:'Reject time change Choir practice'}))
  expect(operationsApi.rejectResourceReservation).toHaveBeenCalledWith('reservation-1',3)
  await userEvent.click(drawer.getByRole('button', {name: 'Close'}))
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
  expect(row).toHaveTextContent('GMT+8')
  expect(row.textContent?.match(/10:00/gi)).toHaveLength(2)
  expect(row.textContent?.match(/12:00/gi)).toHaveLength(2)
})

it('explains how staff can complete a historical review with a missing contact', async () => {
  operationsApi.approveResourceReservation.mockRejectedValue(new OperationsApiError(428, 'verified_review_contact_required'))
  renderReservations()
  const drawer = await inspect()
  await userEvent.click(await drawer.findByRole('button', {name: 'Approve Choir practice'}))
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
  renderReservations(reservationListPath + '?view=queue')
  await screen.findByText('Earlier change')
  expect(api.getMembershipDirectoryUser).not.toHaveBeenCalledWith('history-user', expect.any(AbortSignal))
  expect(screen.getAllByRole('row').filter(row => row.hasAttribute('aria-label')).map(row => row.querySelector('strong')?.textContent)).toEqual(['Earlier change','Later request'])
  await userEvent.click(screen.getByRole('radio', {name:'All reservations'}))
  for (const reason of ['Original started','Proposal started']) {
    const row = screen.getByRole('row', {name:new RegExp(reason)})
    expect(row).toHaveTextContent('Time change expired')
    const records = await operationsApi.listResourceReservations()
    operationsApi.getResourceReservation.mockResolvedValue(records.find((item: {purpose:string}) => item.purpose === reason))
    const drawer = await inspect(reason, 'View')
    expect(await drawer.findByText(/Time change expired/)).toBeVisible()
    expect(drawer.queryByRole('button', {name:/Approve|Reject/})).toBeNull()
    await userEvent.click(drawer.getByRole('button',{name:'Close'}))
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
  await act(async () => { renderReservations(reservationListPath + '?view=queue') })
  expect(screen.getByText('Choir practice')).toBeInTheDocument()
  await act(async () => { vi.advanceTimersByTime(1000) })
  expect(screen.queryByText('Choir practice')).toBeNull()
  expect(screen.getByText('No matching reservations.')).toBeInTheDocument()
  expect(operationsApi.rejectResourceReservation).not.toHaveBeenCalled()
})

it('shows approval actions only on individually authorized requests for a global reader', async () => {
  vi.mocked(useAuth).mockReturnValue({api,operationsApi,profile:{permissions:['operations:reservations:read']},operationsAccess:{status:'available',snapshot:{orgRoles:[{role:'reservation_approver'}]}}} as never)
  const [request] = await operationsApi.listResourceReservations({})
  operationsApi.listResourceReservations.mockResolvedValue([{...request,canReview:true},{...request,id:'other',resourceId:'other-room',purpose:'Other booking'}])
  renderReservations()
  expect(await screen.findByRole('button',{name:'View Other booking'})).toBeVisible()
  operationsApi.getResourceReservation.mockResolvedValueOnce({...request,id:'other',purpose:'Other booking',canReview:false}).mockResolvedValue({...request,canReview:true})
  const other = await inspect('Other booking', 'View')
  expect(await other.findByText('Other booking')).toBeVisible()
  expect(other.queryByRole('button',{name:'Approve Other booking'})).toBeNull()
  await userEvent.click(other.getByRole('button',{name:'Close'}))
  const own = await inspect()
  await userEvent.click(await own.findByRole('button',{name:'Approve Choir practice'}))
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
  renderReservations(reservationListPath + '?view=queue')
  expect(await screen.findByText('My assignment')).toBeInTheDocument()
  expect(screen.queryByText('Different scope')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('radio',{name:'All reservations'}))
  await userEvent.click(await screen.findByRole('button',{name:'View Different scope'}))
  const drawer = await screen.findByRole('dialog')
  expect(await within(drawer).findByText('Different scope')).toBeVisible()
  expect(screen.queryByText('Tire warning')).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'View return photo'})).not.toBeInTheDocument()
  await userEvent.click(within(drawer).getAllByRole('button', {name:'Close'})[0])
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
  await userEvent.click(await screen.findByRole('button',{name:'Review Choir practice'}))
  expect(await screen.findByText(/The photo is being scanned/)).toHaveAttribute('role', 'status')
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

it('filters the queue by resource type and requester or purpose without changing totals', async () => {
  const [record] = await operationsApi.listResourceReservations()
  operationsApi.listResourceReservations.mockResolvedValue([
    {...record, resourceKind:'venue'},
    {...record, id:'van', resourceKind:'vehicle', purpose:'Van ride', requesterUserId:'driver'},
  ])
  api.listMembershipDirectoryUsers.mockResolvedValue({users:[{id:'driver',email:'driver@example.test'}]})
  renderReservations()
  await screen.findByText('Van ride')
  await userEvent.click(screen.getByRole('button', {name:/Type/}))
  await userEvent.click(screen.getByRole('option', {name:'Vehicle'}))
  expect(screen.queryByText('Choir practice')).toBeNull()
  const search = screen.getByRole('searchbox')
  await userEvent.type(search, 'DRIVER@')
  expect(await screen.findByText('Van ride')).toBeVisible()
  expect(api.getMembershipDirectoryUser).not.toHaveBeenCalled()
  await userEvent.type(search, 'missing')
  expect(screen.getByText('No matching reservations.')).toBeVisible()
  expect(screen.getByRole('radio', {name:'Reviews and vehicle issues'}).parentElement).toHaveTextContent('2')
  await userEvent.click(screen.getByRole('button', {name:'Clear search'}))
  expect(search).toHaveFocus()
  expect(search).toHaveValue('')
  expect(screen.getByText('Van ride')).toBeVisible()
  expect(screen.queryByText('Choir practice')).toBeNull()
})

it.each(['approve', 'reject'] as const)('lets a reviewer %s in the drawer using the detail version', async decision => {
  const item = await operationsApi.getResourceReservation()
  operationsApi.getResourceReservation.mockResolvedValue({...item, version:8})
  operationsApi[`${decision}ResourceReservation`].mockResolvedValue({...item, version:9, status:decision === 'approve' ? 'approved' : 'rejected'})
  renderReservations()
  await userEvent.click(await screen.findByRole('button', {name:'Review Choir practice'}))
  const drawer = within(screen.getByRole('dialog'))
  await userEvent.click(await drawer.findByRole('button', {name: new RegExp('^' + decision + ' Choir', 'i')}))
  expect(operationsApi[`${decision}ResourceReservation`]).toHaveBeenCalledWith('reservation-1', 8)
  expect(await drawer.findByText('Changes saved.')).toBeVisible()
})

it('resolves a return issue and confirms releasing the remaining slot in the same drawer', async () => {
  const [base] = await operationsApi.listResourceReservations({})
  const result = {condition:'issue',note:'Tire warning',returnedAt:'2026-12-02T12:00:00Z'}
  const item = {...base, status:'approved', vehicleReturn:result}
  operationsApi.getResourceReservation.mockResolvedValue(item)
  operationsApi.listResourceReservations.mockResolvedValue([item])
  const resolved = {...item, version:4, vehicleReturn:{...result, resolvedAt:'2026-12-02T13:00:00Z'}}
  operationsApi.finishReturnAction.mockResolvedValueOnce(resolved).mockResolvedValueOnce({...resolved, version:5, vehicleReturn:{...resolved.vehicleReturn, releasedAt:'2026-12-02T14:00:00Z'}})
  renderReservations()
  await userEvent.click(await screen.findByRole('button', {name:'Review Choir practice'}))
  const drawer = within(screen.getByRole('dialog'))
  await userEvent.click(await drawer.findByRole('button', {name:'Mark as resolved'}))
  expect(await drawer.findByText('Resolved')).toBeVisible()
  await userEvent.click(drawer.getByRole('button', {name:'Release remaining time'}))
  expect(operationsApi.finishReturnAction).toHaveBeenCalledTimes(1)
  await userEvent.click(drawer.getByRole('button', {name:'Confirm'}))
  expect(operationsApi.finishReturnAction.mock.calls).toEqual([['reservation-1','resolve-return'],['reservation-1','release-return']])
  await waitFor(() => expect(drawer.queryByRole('button', {name:'Release remaining time'})).toBeNull())
})

it('keeps approval blocked for a conflict on the standalone detail route', async () => {
  const item = await operationsApi.getResourceReservation()
  operationsApi.getResourceReservation.mockResolvedValue({...item, hasConflict:true})
  operationsApi.rejectResourceReservation.mockResolvedValue({...item,status:'rejected',version:4})
  renderReservations(reservationListPath + '/reservation-1')
  expect(await screen.findByRole('button', {name:'Approve Choir practice'})).toBeDisabled()
  await userEvent.click(screen.getByRole('button', {name:'Reject Choir practice'}))
  expect(operationsApi.rejectResourceReservation).toHaveBeenCalledWith('reservation-1', 3)
})

it('opens the full-width mobile drawer and returns focus after dismissal', async () => {
  const media = window.matchMedia
  window.matchMedia = vi.fn((query: string) => ({
    matches:query === '(max-width: 900px)',media:query,onchange:null,addListener:vi.fn(),removeListener:vi.fn(),
    addEventListener:vi.fn(),removeEventListener:vi.fn(),dispatchEvent:vi.fn(),
  }))
  try {
    renderReservations()
    const trigger = await screen.findByRole('button', {name:'Review Choir practice'})
    await userEvent.click(trigger)
    const drawer = await screen.findByRole('dialog', {name:'Reservation details'})
    expect(await within(drawer).findByRole('button', {name:'Approve Choir practice'})).toBeVisible()
    await userEvent.click(within(drawer).getAllByRole('button', {name:'Close'})[0])
    await waitFor(() => expect(drawer).not.toBeInTheDocument())
    await waitFor(() => expect(trigger).toHaveFocus())
  } finally {
    window.matchMedia = media
  }
})

it('shows a private return preview and opens the original in a dialog', async () => {
  const [base] = await operationsApi.listResourceReservations({})
  const item = {...base,status:'approved',vehicleReturn:{condition:'issue',returnedAt:'2026-12-02T12:00:00Z',photoId:'p'}}
  operationsApi.listResourceReservations.mockResolvedValue([item])
  operationsApi.getResourceReservation.mockResolvedValue(item)
  const read = vi.fn().mockResolvedValue(new Blob(['photo'], {type:'image/jpeg'}))
  vi.mocked(useAuth).mockReturnValue({api, operationsApi:{...operationsApi,getReturnPhoto:read}, profile:{permissions:['operations:reservations:approve']}} as never)
  const createURL = URL.createObjectURL
  const revokeURL = URL.revokeObjectURL
  URL.createObjectURL = vi.fn(() => 'blob:private-return')
  URL.revokeObjectURL = vi.fn()
  try {
    renderReservations()
    await userEvent.click(await screen.findByRole('button', {name:'Review Choir practice'}))
    const panel = within(screen.getByRole('dialog'))
    expect(await panel.findByRole('img', {name:'View return photo'})).toHaveAttribute('src','blob:private-return')
    await userEvent.click(panel.getByRole('button', {name:'Original photo'}))
    const dialog = within(screen.getByRole('dialog', {name:'View return photo'}))
    expect(dialog.getByRole('img')).toHaveAttribute('src','blob:private-return')
    await userEvent.click(dialog.getByRole('button',{name:'Close'}))
    await userEvent.click(panel.getAllByRole('button',{name:'Close'})[0])
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:private-return')
    expect(read).toHaveBeenCalledTimes(1)
  } finally {
    URL.createObjectURL = createURL
    URL.revokeObjectURL = revokeURL
  }
})

it('keeps a newer drawer decision when an earlier cross-booking conflict read returns late', async () => {
  const [base] = await operationsApi.listResourceReservations({})
  const other = {...base, id:'other', purpose:'Other booking'}
  const staleRead = deferred<typeof base>()
  const approval = deferred<typeof base>()
  const rejection = deferred<typeof base>()
  operationsApi.listResourceReservations.mockResolvedValue([base, other])
  operationsApi.getResourceReservation.mockResolvedValueOnce(other).mockResolvedValueOnce(base)
    .mockReturnValueOnce(staleRead.promise).mockResolvedValue({...base, version:4, status:'approved'})
  operationsApi.approveResourceReservation.mockReturnValueOnce(approval.promise)
  operationsApi.rejectResourceReservation.mockReturnValueOnce(rejection.promise)
  renderReservations()
  const otherPanel = await inspect('Other booking')
  await userEvent.click(await otherPanel.findByRole('button',{name:'Reject Other booking'}))
  await userEvent.click(otherPanel.getByRole('button',{name:'Close'}))
  const panel = await inspect()
  await userEvent.click(await panel.findByRole('button',{name:'Approve Choir practice'}))
  await act(async () => rejection.resolve({...other, version:4, status:'rejected'}))
  await waitFor(() => expect(operationsApi.getResourceReservation).toHaveBeenCalledTimes(3))
  await act(async () => approval.resolve({...base, version:4, status:'approved'}))
  expect(await panel.findByText('Confirmed')).toBeVisible()
  await act(async () => staleRead.resolve({...base, hasConflict:true}))
  expect(panel.getByText('Confirmed')).toBeVisible()
  expect(panel.queryByRole('button',{name:'Approve Choir practice'})).toBeNull()
})

it.each(['return', 'decision'] as const)('synchronizes a pending %s action after closing and reopening its drawer', async type => {
  const [base] = await operationsApi.listResourceReservations({})
  const isReturn = type === 'return'
  const item = isReturn ? {...base, status:'approved', vehicleReturn:{condition:'issue', returnedAt:'2026-12-02T12:00:00Z'}} : base
  // Return metadata can change without incrementing the booking version.
  const updated = isReturn ? {...item, vehicleReturn:{...item.vehicleReturn, resolvedAt:'2026-12-02T12:15:00Z'}} : {...item, version:4, status:'approved'}
  const completion = deferred<typeof item>()
  const refresh = deferred<Array<typeof item>>()
  const reopeningRead = deferred<typeof item>()
  const mutate = isReturn ? operationsApi.finishReturnAction : operationsApi.approveResourceReservation
  mutate.mockReturnValue(completion.promise)
  operationsApi.listResourceReservations.mockResolvedValueOnce([item]).mockReturnValueOnce(refresh.promise)
  operationsApi.getResourceReservation.mockResolvedValueOnce(item).mockReturnValueOnce(reopeningRead.promise).mockResolvedValue(updated)
  const actionName = isReturn ? 'Mark as resolved' : 'Approve Choir practice'
  renderReservations()
  const open = () => userEvent.click(screen.getByRole('button', {name:'Review Choir practice'}))
  await screen.findByText('Choir practice')
  await open()
  const first = within(screen.getByRole('dialog'))
  await userEvent.click(await first.findByRole('button', {name:actionName}))
  await userEvent.click(first.getAllByRole('button', {name:'Close'})[0])
  await open()
  const second = within(screen.getByRole('dialog'))
  await act(async () => reopeningRead.resolve(item))
  const pending = await second.findByRole('button', {name:actionName})
  expect(pending).toBeDisabled()
  await userEvent.click(pending)
  expect(mutate).toHaveBeenCalledTimes(1)
  await act(async () => completion.resolve(updated))
  expect(await second.findByText(isReturn ? 'Resolved' : 'Confirmed')).toBeVisible()
  expect(second.queryByRole('button', {name:actionName})).toBeNull()
  await act(async () => refresh.resolve([updated]))
  expect(await second.findByText(isReturn ? 'Resolved' : 'Confirmed')).toBeVisible()
})


it('reviews the selected change, clips its overnight conflict and updates all queue counts after rejection', async () => {
  const [base] = await operationsApi.listResourceReservations({})
  const change = {...base, id:'change', status:'approved', purpose:'Overnight transfer', hasConflict:true,
    pendingReschedule:{startsAt:'2098-09-20T18:00:00Z', endsAt:'2098-09-21T10:00:00Z'}}
  const other = {...base, id:'other', status:'approved', purpose:'Morning visit', startsAt:'2098-09-21T08:30:00Z', endsAt:'2098-09-21T12:00:00Z'}
  const updated = {...change, version:4, hasConflict:false, pendingReschedule:undefined}
  operationsApi.listResourceReservations.mockResolvedValueOnce([base, change, other]).mockResolvedValue([base, updated, other])
  operationsApi.getResourceReservation.mockResolvedValueOnce(change).mockResolvedValue(updated)
  operationsApi.rejectResourceReservation.mockResolvedValue(updated)
  const listResourceSchedule = vi.fn().mockResolvedValue({items:[
    {kind:'reservation',sourceId:'other',startsAt:other.startsAt,endsAt:other.endsAt},
    {kind:'reservation',sourceId:'change',...change.pendingReschedule},
    {kind:'maintenance',sourceId:'adjacent',startsAt:change.pendingReschedule.endsAt, endsAt:other.endsAt},
  ]})
  vi.mocked(useAuth).mockReturnValue({api,operationsApi:{...operationsApi,listResourceSchedule},
    profile:{permissions:['operations:resources:read','operations:reservations:approve']}} as never)
  renderReservations()
  const changes = await screen.findByRole('radio', {name:'Time changes'})
  await userEvent.click(changes)
  expect(changes.parentElement).toHaveTextContent('1')
  expect(screen.queryByRole('row', {name:'Choir practice'})).toBeNull()
  const panel = await inspect('Overnight transfer')
  expect(await panel.findByText('Morning visit')).toBeVisible()
  expect(listResourceSchedule).toHaveBeenCalledWith(base.resourceId, change.pendingReschedule.startsAt, change.pendingReschedule.endsAt, expect.any(AbortSignal))
  const overlap = panel.getByText('Actual overlap').parentElement
  expect(overlap).toHaveTextContent(/08:30.*10:00/)
  expect(overlap).not.toHaveTextContent('12:00')
  expect(panel.getByRole('button', {name:'Approve time change Overnight transfer'})).toBeDisabled()
  await userEvent.click(panel.getByRole('button', {name:'Reject time change Overnight transfer'}))
  expect(operationsApi.rejectResourceReservation).toHaveBeenCalledWith('change', 3)
  expect(await panel.findByText('Changes saved.')).toBeVisible()
  expect(panel.queryByText('Proposed time')).toBeNull()
  await userEvent.click(panel.getByRole('button', {name:'Close'}))
  expect(changes.parentElement).toHaveTextContent('0')
  expect(screen.getByRole('radio',{name:'Reviews and vehicle issues'}).parentElement).toHaveTextContent('1')
  expect(screen.getByRole('radio',{name:'All reservations'}).parentElement).toHaveTextContent('3')
})

const vehicle = {
  reservationId: 'van', resourceId: 'v1', resourceName: 'Shuttle', version: 5, kind: 'vehicle', status: 'approved',
  startsAt:'2098-09-20T02:00:00Z', endsAt:'2098-09-20T04:00:00Z', affectedCount: 1,
  reasons:['vehicle_issue','notification_failed'], noticeState:'unreachable', availableActions:['resolve_return','notify_affected'],
}
const page = {asOf:'2098-09-20T03:00:00Z', counts:{today:2, urgent:1, notificationFailures:1, changes:0, attention:1, all:3}, items:[vehicle]}
function setupQueue(getBookingQueue = vi.fn().mockResolvedValue(page)) {
  const auth = vi.mocked(useAuth).getMockImplementation()!()
  const notifyAffected = vi.fn().mockResolvedValue({queued:true})
  const confirmHandoff = vi.fn()
  vi.mocked(useAuth).mockReturnValue({...auth, operationsApi:{...operationsApi,getBookingQueue,notifyAffected,confirmHandoff}} as never)
  const details = {...vehicle, id:'van', resourceKind:'vehicle', canReview:true, availableActions:[], purpose:'Transfer', requesterUserId:'driver',
    createdAt:vehicle.startsAt, updatedAt:vehicle.startsAt, vehicleReturn:{condition:'issue', returnedAt:page.asOf, note:'Warning light'}}
  operationsApi.getResourceReservation.mockResolvedValue(details)
  api.getMembershipDirectoryUser.mockRejectedValue(new Error('no directory access'))
  return {getBookingQueue, notifyAffected, confirmHandoff, details}
}
it('paginates server counts and time changes without loading history, details or names', async () => {
  const {getBookingQueue} = setupQueue()
  getBookingQueue.mockResolvedValueOnce({...page,nextCursor:'next'}).mockResolvedValue({...page,items:[{
    ...vehicle,resourceName:'Chapel', reasons:['change_requested'],reviewDeadline:vehicle.startsAt, availableActions:['reject'],
  }]})
  renderReservations(reservationListPath+'?kind=vehicle')
  expect(await screen.findByText('Shuttle')).toBeVisible()
  expect(screen.getByText('Today').parentElement).toHaveTextContent('2')
  expect(screen.getByText('Urgent').parentElement).toHaveTextContent('1')
  expect(screen.getByText('Failed notifications').parentElement).toHaveTextContent('1')
  expect(screen.getByText('Vehicle return issue')).toBeVisible()
  expect(screen.getByText('No reachable recipient')).toBeVisible()
  await userEvent.click(screen.getByRole('button',{name:'Next'}))
  expect(await screen.findByText('Chapel')).toBeVisible()
  expect(screen.getByText(/Review by/)).toHaveTextContent('10:00')
  expect(getBookingQueue).toHaveBeenLastCalledWith(expect.objectContaining({view:'attention', kind:'vehicle',cursor:'next',limit:25}))
  await userEvent.click(screen.getByRole('radio',{name:'Time changes'}))
  expect(getBookingQueue.mock.lastCall?.[0].cursor).toBeUndefined()
  expect(getBookingQueue.mock.lastCall?.[0].view).toBe('changes')
  expect(operationsApi.listResourceReservations).not.toHaveBeenCalled()
  expect(operationsApi.getResourceReservation).not.toHaveBeenCalled()
  expect(api.getMembershipDirectoryUser).not.toHaveBeenCalled()
})
it.each([401,403,500])('never expands or claims empty after a %s, retaining the previous timestamp only', async status => {
  const {getBookingQueue} = setupQueue()
  getBookingQueue.mockResolvedValueOnce(page).mockRejectedValueOnce(new OperationsApiError(status)).mockResolvedValue({...page,items:[],counts:{...page.counts,attention:0}})
  renderReservations()
  await screen.findByText('Shuttle')
  await userEvent.click(screen.getByRole('button',{name:'Refresh'}))
  await screen.findByRole('alert')
  expect(screen.queryByText('Shuttle')).toBeNull()
  expect(screen.queryByText('No reservations need review.')).toBeNull()
  expect(screen.getByText(/Last updated/)).toHaveTextContent('11:00')
  expect(operationsApi.listResourceReservations).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button',{name:'Retry'}))
  expect(await screen.findByText('No reservations need review.')).toBeVisible()
})
it.each([404,405])('offers explicit history access on a legacy producer returning %s', async status => {
  setupQueue(vi.fn().mockRejectedValue(new OperationsApiError(status)))
  renderReservations()
  await screen.findByText(/Queue unavailable/)
  expect(operationsApi.listResourceReservations).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button',{name:'Search bookings'}))
  expect(await screen.findByText('Choir practice')).toBeVisible()
})
it('keeps the issue on hold and retries only the explicitly chosen confirmed slot with the same key', async () => {
  const {notifyAffected, details} = setupQueue()
  notifyAffected.mockRejectedValueOnce(new Error('offline'))
  const target = {...details,id:'next',version:7,purpose:'Pickup',vehicleReturn:undefined}
  operationsApi.listResourceReservations.mockResolvedValue([target,{...target,id:'other',resourceId:'foreign',purpose:'Secret'},
    {...target,id:'request',status:'requested',purpose:'Requested'}])
  renderReservations()
  await userEvent.click(await screen.findByRole('button',{name:/Shuttle/}))
  const dialog = within(screen.getByRole('dialog'))
  expect(await dialog.findByText('Pickup')).toBeVisible()
  expect(dialog.getByText('Requested')).toBeVisible()
  expect(dialog.queryByText('Secret')).toBeNull()
  expect(operationsApi.listResourceReservations).toHaveBeenCalledWith({affectedBy:'van',signal:expect.any(AbortSignal)})
  expect(notifyAffected).not.toHaveBeenCalled()
  expect(dialog.queryByRole('button',{name:'Release remaining time'})).toBeNull()
  const send = dialog.getByRole('button',{name:'Notify Pickup'})
  await userEvent.click(send)
  await dialog.findByRole('alert')
  await userEvent.click(send)
  expect(await dialog.findByText(/Queued.*Delivery/)).toBeVisible()
  expect(notifyAffected.mock.calls[0]).toEqual(['van',5,'next',7,expect.any(String)])
  expect(notifyAffected.mock.calls[1]).toEqual(notifyAffected.mock.calls[0])
  await userEvent.click(dialog.getByRole('button',{name:'Keep issue open'}))
  expect(operationsApi.finishReturnAction).not.toHaveBeenCalled()
  expect(screen.queryByRole('dialog')).toBeNull()
})
it('requires a reason to confirm handoff and refreshes a stale version without replay or loss of scope', async () => {
  const {getBookingQueue,confirmHandoff,details} = setupQueue()
  getBookingQueue.mockResolvedValue({...page,items:[{...vehicle,reasons:['return_unconfirmed','handoff_soon'],availableActions:['confirm_handoff']}]})
  const missing = {...details,vehicleReturn:undefined,handoffState:'return_unconfirmed'}
  operationsApi.getResourceReservation.mockResolvedValueOnce(missing).mockResolvedValue({...missing,version:6,handoffState:'confirmed_by_staff',handoffReason:'unused_verified'})
  confirmHandoff.mockRejectedValue(new OperationsApiError(412))
  operationsApi.listResourceReservations.mockResolvedValue([])
  const router = renderReservations(reservationListPath+'?kind=vehicle')
  await userEvent.click(await screen.findByRole('button',{name:/Shuttle/}))
  const dialog = within(screen.getByRole('dialog'))
  const confirm = await dialog.findByRole('button',{name:'Confirm handoff'})
  expect(confirm).toBeDisabled()
  await userEvent.click(dialog.getByRole('radio',{name:'Verified unused'}))
  await userEvent.click(confirm)
  expect(await dialog.findByText(/Confirmed by staff/)).toBeVisible()
  expect(confirmHandoff.mock.calls).toEqual([['van',5,'unused_verified',expect.any(String)]])
  expect(router.state.location.search).toBe('?kind=vehicle')
  expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
})
it('honors read-only detail after revocation even for an earlier reviewer', async () => {
  const {details} = setupQueue()
  operationsApi.getResourceReservation.mockResolvedValue({...details,canReview:false})
  renderReservations()
  await userEvent.click(await screen.findByRole('button',{name:/Shuttle/}))
  await screen.findByText('Transfer')
  expect(screen.queryByText('Warning light')).toBeNull()
  expect(screen.queryByRole('button',{name:/Cancel Transfer|Mark as resolved/})).toBeNull()
  expect(operationsApi.listResourceReservations).not.toHaveBeenCalled()
})

it('intersects the scoped queue and detail actions and refreshes a changed review after 409', async () => {
  const {getBookingQueue,details} = setupQueue()
  const row = {...vehicle,reasons:['requested'],availableActions:['approve','reject'],status:'requested'}
  getBookingQueue.mockResolvedValue({...page,items:[row]})
  const review = {...details,status:'requested',vehicleReturn:undefined,availableActions:['reject','cancel'],reviewOutcome:'pending'}
  operationsApi.getResourceReservation.mockResolvedValueOnce(review).mockResolvedValue({...review,availableActions:[],reviewOutcome:'expired'})
  operationsApi.rejectResourceReservation.mockRejectedValueOnce(new OperationsApiError(409))
  renderReservations()
  await userEvent.click(await screen.findByRole('button',{name:/Shuttle/}))
  const drawer = within(screen.getByRole('dialog'))
  const reject = await drawer.findByRole('button',{name:'Reject Transfer'})
  expect(drawer.queryByRole('button',{name:/Approve Transfer|Cancel Transfer/})).toBeNull()
  await userEvent.click(reject)
  expect(await drawer.findByText('Expired')).toBeVisible()
  expect(drawer.queryByRole('button',{name:/Approve Transfer|Reject Transfer/})).toBeNull()
  expect(operationsApi.rejectResourceReservation).toHaveBeenCalledTimes(1)
  expect(getBookingQueue).toHaveBeenCalledTimes(2)
})
it('does not present an active automatic hold without a server signal', async () => {
  setupQueue()
  operationsApi.listResourceReservations.mockResolvedValue([])
  renderReservations()
  await userEvent.click(await screen.findByRole('button',{name:/Shuttle/}))
  expect(await screen.findByText(/Check that new bookings are suspended/)).toHaveTextContent('Keeping the issue open does not change booking settings or cancel existing bookings.')
})
it('distinguishes an expired proposal from a cancelled original after the proposal has been removed', async () => {
  const record = await operationsApi.getResourceReservation()
  operationsApi.getResourceReservation.mockResolvedValue({...record,canReview:true,status:'approved',reviewOutcome:'change_expired',availableActions:['cancel']})
  renderReservations(reservationListPath+'/reservation-1')
  expect(await screen.findByText('Confirmed · Time change expired')).toBeVisible()
  expect(screen.queryByRole('button',{name:/Approve|Reject/})).toBeNull()
  expect(screen.getByRole('button',{name:'Cancel Choir practice'})).toBeEnabled()
})

it.each(['notification_failed','return_unconfirmed'])('opens full search without replacing %s with a false zero queue count',async reason => {
  setupQueue(vi.fn().mockResolvedValue({...page,items:[{...vehicle,reasons:[reason]}]}))
  operationsApi.listResourceReservations.mockResolvedValue([{
    ...vehicle,id:'van',requesterUserId:'driver',purpose:'Transfer',canReview:true,availableActions:[],handoffState:'return_unconfirmed',
  }])
  renderReservations()
  await userEvent.click(await screen.findByRole('button',{name:'Search bookings'}))
  expect(screen.getByRole('radio',{name:'All reservations'})).toBeChecked()
  expect(await screen.findByText('Transfer')).toBeVisible()
  expect(screen.getByRole('link',{name:/Booking review/})).not.toHaveTextContent('0')
  await userEvent.click(screen.getByRole('radio',{name:'Reviews and vehicle issues'}))
  expect(screen.getByText('No matching reservations.')).toBeVisible()
  expect(screen.queryByText('No reservations need review.')).toBeNull()
  await userEvent.click(screen.getByRole('button',{name:'Back to queue'}))
  expect(await screen.findByText('Shuttle')).toBeVisible()
  expect(screen.getByRole('radio',{name:'Needs review'})).toBeChecked()
})

it.each(['denied',403,404,'version'] as const)('removes stale queue content after a %s detail read even if a replica returns the old page',async failure => {
  const {getBookingQueue,details} = setupQueue()
  if (typeof failure === 'number') operationsApi.getResourceReservation.mockRejectedValue(new OperationsApiError(failure))
  else operationsApi.getResourceReservation.mockResolvedValue({...details,canReview:failure !== 'denied',version:failure === 'version' ? 6 : 5})
  renderReservations()
  await userEvent.click(await screen.findByRole('button',{name:/Shuttle/}))
  const dialog = within(screen.getByRole('dialog'))
  if (typeof failure === 'number') await dialog.findByRole('alert')
  else await dialog.findByText('Transfer')
  await userEvent.click(dialog.getAllByRole('button',{name:'Close'})[0])
  expect(await screen.findByText(/Booking details or access changed/)).toBeVisible()
  expect(screen.queryByText('Vehicle return issue')).toBeNull()
  expect(screen.queryByText('No reachable recipient')).toBeNull()
  expect(screen.queryByRole('button',{name:/Shuttle/})).toBeNull()
  expect(screen.queryByText('No reservations need review.')).toBeNull()
  expect(getBookingQueue).toHaveBeenCalledTimes(2)
  expect(operationsApi.getResourceReservation).toHaveBeenCalledTimes(1)
})

it('allows a return to the first page after a failed cursor request',async () => {
  const {getBookingQueue} = setupQueue()
  getBookingQueue.mockResolvedValueOnce({...page,nextCursor:'bad'}).mockRejectedValueOnce(new OperationsApiError(500))
  renderReservations()
  await userEvent.click(await screen.findByRole('button',{name:'Next'}))
  await screen.findByRole('alert')
  await userEvent.click(screen.getByRole('button',{name:'Previous'}))
  expect(await screen.findByText('Shuttle')).toBeVisible()
  expect(getBookingQueue.mock.lastCall?.[0].cursor).toBeUndefined()
})

it('shows the newer queue version when a lagging replica catches up after the drawer closes',async () => {
  const {getBookingQueue,details} = setupQueue()
  operationsApi.getResourceReservation.mockResolvedValue({...details,version:6})
  renderReservations()
  await userEvent.click(await screen.findByRole('button',{name:/Shuttle/}))
  const dialog = within(screen.getByRole('dialog'))
  await dialog.findByText('Transfer')
  await userEvent.click(dialog.getAllByRole('button',{name:'Close'})[0])
  expect(await screen.findByText(/Booking details or access changed/)).toBeVisible()
  getBookingQueue.mockResolvedValue({...page,items:[{...vehicle,version:7,resourceName:'Updated vehicle'}]})
  await userEvent.click(screen.getByRole('button',{name:'Refresh'}))
  expect(await screen.findByText('Updated vehicle')).toBeVisible()
  expect(getBookingQueue).toHaveBeenCalledTimes(3)
})
it.each([
  ['zh-Hant','已逾時','待審核','查看'],
  ['zh-Hans','已逾时','待审核','查看'],
  ['en','Expired','Awaiting review','View'],
])('uses the server snapshot for read-only requests in the all view (%s)', async (language,expired,pending,view) => {
  locale = language
  const {getBookingQueue} = setupQueue()
  const request = {...vehicle,status:'requested',reasons:[],availableActions:[],noticeState:undefined,affectedCount:undefined}
  getBookingQueue.mockResolvedValue({...page,items:[
    {...request,resourceName:'Past'},
    {...request,reservationId:'now',resourceName:'Starting',startsAt:'2098-09-20T11:00:00+08:00'},
    {...request,reservationId:'next',resourceName:'Upcoming',startsAt:'2098-09-20T03:01:00Z'},
  ]})
  renderReservations(reservationListPath+'?view=all')
  for (const [name,status] of [['Past',expired],['Starting',expired],['Upcoming',pending]]) {
    const card = within((await screen.findByText(name)).closest('li')!)
    expect(card.getByText(status)).toBeVisible()
    expect(card.getByRole('button')).toHaveTextContent(view)
  }
})

it('retains a redacted all-view card without refetching when detail confirms read-only access',async () => {
  const {getBookingQueue,details} = setupQueue()
  getBookingQueue.mockResolvedValue({...page,items:[{...vehicle,reasons:[],availableActions:[],noticeState:undefined,affectedCount:undefined}]})
  operationsApi.getResourceReservation.mockResolvedValue({...details,canReview:false})
  renderReservations(reservationListPath+'?view=all')
  await userEvent.click(await screen.findByRole('button',{name:/Shuttle/}))
  const dialog = within(screen.getByRole('dialog'))
  await dialog.findByText('Transfer')
  await userEvent.click(dialog.getAllByRole('button',{name:'Close'})[0])
  expect(screen.getByText('Shuttle')).toBeVisible()
  expect(screen.queryByText(/Booking details or access changed/)).toBeNull()
  expect(getBookingQueue).toHaveBeenCalledTimes(1)
})

it.each([[5,6,6],[6,5,6],[5,6,7]])('restores and opens a synchronized booking after queue v%i and detail v%i converge at v%i',async (queueVersion,detailVersion,version) => {
  const {getBookingQueue,details} = setupQueue()
  getBookingQueue.mockResolvedValue({...page,items:[{...vehicle,version:queueVersion}]})
  operationsApi.getResourceReservation.mockResolvedValueOnce({...details,version:detailVersion}).mockResolvedValue({...details,version})
  operationsApi.listResourceReservations.mockResolvedValue([])
  renderReservations()
  await userEvent.click(await screen.findByRole('button',{name:/Shuttle/}))
  const drawer = within(screen.getByRole('dialog'))
  await drawer.findByText('Transfer')
  expect(drawer.queryByRole('button',{name:'Mark as resolved'})).toBeNull()
  await userEvent.click(drawer.getByRole('button',{name:'Close'}))
  expect(await screen.findByText(/Booking details or access changed/)).toBeVisible()
  getBookingQueue.mockResolvedValue({...page,items:[{...vehicle,version,resourceName:'Synchronized'}]})
  await userEvent.click(screen.getByRole('button',{name:'Refresh'}))
  await userEvent.click(await screen.findByRole('button',{name:/Synchronized/}))
  expect(await screen.findByRole('button',{name:'Mark as resolved'})).toBeEnabled()
  expect(getBookingQueue).toHaveBeenCalledTimes(3)
  expect(operationsApi.getResourceReservation).toHaveBeenCalledTimes(2)
})

it('does not restore a revoked booking on a newer queue version',async () => {
  const {getBookingQueue,details} = setupQueue()
  operationsApi.getResourceReservation.mockResolvedValue({...details,canReview:false,version:6})
  renderReservations()
  await userEvent.click(await screen.findByRole('button',{name:/Shuttle/}))
  const dialog = within(screen.getByRole('dialog'))
  await dialog.findByText('Transfer')
  await userEvent.click(dialog.getByRole('button',{name:'Close'}))
  getBookingQueue.mockResolvedValue({...page,items:[{...vehicle,version:7},{...vehicle,reservationId:'other',resourceName:'Other vehicle'}]})
  await userEvent.click(screen.getByRole('button',{name:'Refresh'}))
  await screen.findByText('Other vehicle')
  expect(screen.queryByText('Shuttle')).toBeNull()
  expect(getBookingQueue).toHaveBeenCalledTimes(3)
})

it('uses full search without a misleading queue count on a client without getBookingQueue',async () => {
  const [base] = await operationsApi.listResourceReservations()
  operationsApi.listResourceReservations.mockResolvedValue([{...base,status:'approved',canReview:true,handoffState:'return_unconfirmed'}])
  renderReservations()
  expect(screen.getByRole('radio',{name:'All reservations'})).toBeChecked()
  expect(await screen.findByText('Choir practice')).toBeVisible()
  expect(screen.getByRole('link',{name:/Booking review/})).not.toHaveTextContent('0')
  expect(screen.queryByRole('button',{name:'Back to queue'})).toBeNull()
  await userEvent.click(screen.getByRole('radio',{name:'Reviews and vehicle issues'}))
  expect(screen.getByText('No matching reservations.')).toBeVisible()
  expect(screen.queryByText('No reservations need review.')).toBeNull()
})
