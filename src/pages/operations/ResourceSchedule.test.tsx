import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { today } from '@internationalized/date'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAuth } from '../../auth/auth-context'
import { MockCmsApi } from '../../lib/mock-cms-api'
import type { ResourceScheduleItem } from '../../lib/operations-api'
import { deferred } from '../../test/deferred'
import { ResourceSchedule } from './ResourceSchedule'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en', messages: { loading: 'Loading', retry: 'Retry', previous: 'Previous', next: 'Next' } }) }))

const api = { listResourceSchedule: vi.fn(), listMeetings: vi.fn(), listResourceReservations: vi.fn() }
const meeting: ResourceScheduleItem = { kind: 'meeting', startsAt: '2028-02-02T00:30:00Z', endsAt: '2028-02-02T01:30:00Z', sourceId: 'meeting/1', recurring: true, occurrenceDate: '2028-02-02' }
const booking: ResourceScheduleItem = { ...meeting, kind: 'reservation', sourceId: 'booking/2', recurring: false }

function authorize(permissions: string[], roles: string[] = [], actor = 'actor') {
  vi.mocked(useAuth).mockReturnValue({ profile: { id: actor, permissions }, operationsApi: api,
    operationsAccess: { status: 'available', snapshot: { version: '1', orgRoles: roles.map(role => ({ role })) } } } as never)
}

function renderSchedule() {
  return render(<ResourceSchedule id="room" date="2028-02-02" />, { wrapper: MemoryRouter })
}

beforeEach(() => {
  vi.resetAllMocks()
  authorize(['operations:resources:read'])
  api.listResourceSchedule.mockResolvedValue({ items: [] })
  api.listResourceReservations.mockResolvedValue([])
})
afterEach(() => { vi.unstubAllGlobals() })

it('names scoped sources in one read per kind and only links records returned by the authorized list', async () => {
  authorize([], ['meeting_manager', 'reservation_approver'])
  api.listResourceSchedule.mockResolvedValue({ items: [meeting, { ...meeting, sourceId: 'missing' }, booking, { ...booking, sourceId: 'wrong-room' }] })
  api.listMeetings.mockResolvedValue([{ id: meeting.sourceId, name: 'Choir rehearsal' }])
  api.listResourceReservations.mockResolvedValue([
    { id: booking.sourceId, resourceId: 'room', purpose: 'Youth service' },
    { id: 'wrong-room', resourceId: 'hall', purpose: 'Private class' },
  ])
  renderSchedule()
  const entry = await screen.findByRole('link', { name: 'Choir rehearsal' })
  expect(entry).toHaveAttribute('href', '/operations/meetings/meeting%2F1?date=2028-02-02')
  const event = within(entry.closest('li')!)
  expect(event.getByText('08:30 – 09:30')).toBeVisible()
  expect(event.getByText('Meeting')).toBeVisible()
  expect(event.getByText('Weekly')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Youth service' })).toHaveAttribute('href', '/operations/resources/reservations/booking%2F2')
  expect(screen.getAllByText('Occupied')).toHaveLength(2)
  expect(screen.queryByText('Private class')).toBeNull()
  expect(api.listMeetings).toHaveBeenCalledTimes(1)
  expect(api.listResourceReservations).toHaveBeenCalledTimes(1)
  expect(api.listResourceReservations).toHaveBeenCalledWith({ resourceId: 'room', signal: expect.any(AbortSignal) })
})

it('retains occupied times without reading or disclosing inaccessible and redacted sources', async () => {
  authorize(['operations:meetings:read'])
  api.listResourceSchedule.mockResolvedValue({ items: [{ ...meeting, sourceId: undefined }, booking] })
  renderSchedule()
  expect(await screen.findAllByText('Occupied')).toHaveLength(2)
  expect(screen.queryByRole('link')).toBeNull()
  expect(screen.queryByText('Weekly')).toBeNull()
  expect(api.listMeetings).not.toHaveBeenCalled()
  expect(api.listResourceReservations).not.toHaveBeenCalled()
})

it('shows the other source and correctly splits an overnight period when one lookup fails', async () => {
  authorize(['operations:meetings:read', 'operations:reservations:read'])
  api.listResourceSchedule.mockResolvedValue({ items: [meeting, { ...booking, startsAt: '2028-02-02T15:30:00Z', endsAt: '2028-02-02T17:00:00Z' }] })
  api.listMeetings.mockRejectedValue(new Error('forbidden'))
  api.listResourceReservations.mockResolvedValue([{ id: booking.sourceId, resourceId: 'room', purpose: 'Overnight' }])
  renderSchedule()
  expect(await screen.findAllByRole('link', { name: 'Overnight' })).toHaveLength(2)
  expect(screen.getByText('Occupied')).toBeVisible()
  expect(screen.getByText('23:30 – 24:00')).toBeVisible()
  expect(screen.getByText('00:00 – 01:00')).toBeVisible()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('discards in-flight source names following an account change', async () => {
  authorize(['operations:meetings:read'])
  const pending = deferred<{ id: string; name: string }[]>()
  api.listResourceSchedule.mockResolvedValue({ items: [meeting] })
  api.listMeetings.mockReturnValue(pending.promise)
  const { rerender } = renderSchedule()
  await waitFor(() => expect(api.listMeetings).toHaveBeenCalledTimes(1))
  authorize(['operations:resources:read'], [], 'other')
  rerender(<ResourceSchedule id="room" date="2028-02-02" />)
  await act(async () => pending.resolve([{ id: 'meeting/1', name: 'Former account' }]))
  expect(await screen.findByText('Occupied')).toBeVisible()
  expect(screen.queryByText('Former account')).toBeNull()
  expect(api.listMeetings.mock.calls[0][0].signal.aborted).toBe(true)
})

it('navigates whole weeks on desktop and retries a failed schedule', async () => {
  api.listResourceSchedule.mockRejectedValueOnce(new Error('offline'))
  renderSchedule()
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load this schedule.')
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('No scheduled use')).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Next week' }))
  expect(api.listResourceSchedule).toHaveBeenLastCalledWith('room', '2028-02-08T16:00:00.000Z', '2028-02-15T16:00:00.000Z', expect.any(AbortSignal))
  await userEvent.click(screen.getByRole('button', { name: 'Previous week' }))
  expect(api.listResourceSchedule).toHaveBeenLastCalledWith('room', '2028-02-01T16:00:00.000Z', '2028-02-08T16:00:00.000Z', expect.any(AbortSignal))
})

it('shows the linked Taipei day on mobile and navigates by day including Today', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(width < 700px)', addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  renderSchedule()
  expect(await screen.findByText('No scheduled use')).toBeVisible()
  expect(api.listResourceSchedule).toHaveBeenLastCalledWith('room', '2028-02-01T16:00:00.000Z', '2028-02-08T16:00:00.000Z', expect.any(AbortSignal))
  await userEvent.click(screen.getByRole('button', { name: 'Next day' }))
  expect(api.listResourceSchedule).toHaveBeenLastCalledWith('room', '2028-02-02T16:00:00.000Z', '2028-02-09T16:00:00.000Z', expect.any(AbortSignal))
  await userEvent.click(screen.getByRole('button', { name: 'Today' }))
  const current = today('Asia/Taipei')
  expect(api.listResourceSchedule).toHaveBeenLastCalledWith('room', current.toDate('Asia/Taipei').toISOString(), current.add({ days: 7 }).toDate('Asia/Taipei').toISOString(), expect.any(AbortSignal))
})

it('shows the mock Operations meeting and booking titles through the same schedule interface', async () => {
  const operationsApi = new MockCmsApi()
  authorize(['operations:meetings:read', 'operations:reservations:read'])
  const auth = vi.mocked(useAuth).getMockImplementation()!()
  vi.mocked(useAuth).mockReturnValue({ ...auth, operationsApi })
  const { rerender } = render(<ResourceSchedule id="venue-classroom" date="2028-02-02" />, { wrapper: MemoryRouter })
  expect(await screen.findByRole('link', { name: '主日聚會' })).toHaveAttribute('href', '/operations/meetings/meeting-sunday?date=2028-02-06')
  rerender(<ResourceSchedule key="vehicle-demo" id="vehicle-demo" />)
  const [bookingLink] = await screen.findAllByRole('link', { name: '探訪接送' })
  expect(bookingLink).toHaveAttribute('href', '/operations/resources/reservations/demo-vehicle-return')
})

it('positions overlapping week events, extends the hours for overnight use, and reuses authorized links and rule actions', async () => {
  authorize(['operations:meetings:read'])
  api.listMeetings.mockResolvedValue([{id: meeting.sourceId, name: 'Choir'}])
  const overnight = {...booking, kind: 'maintenance', startsAt: '2028-02-02T15:30:00Z', endsAt: '2028-02-02T17:00:00Z', sourceId: 'rule'}
  api.listResourceSchedule.mockResolvedValue({items: [meeting, booking, overnight]})
  const onMaintenance = vi.fn()
  render(<ResourceSchedule id="room" date="2028-02-02" onMaintenance={onMaintenance}
    maintenanceBlocks={[{ id: 'rule', resourceId: 'room', reason: 'Cleaning' } as never]} />, {wrapper: MemoryRouter})
  await screen.findByRole('link', {name: 'Choir'})
  await userEvent.click(screen.getByRole('button', {name: 'Week'}))
  expect(screen.getByText('00:00')).toBeVisible()
  expect(screen.getByText('24:00')).toBeVisible()
  const choir = screen.getByRole('link', {name: 'Choir'})
  expect(choir).toHaveAttribute('href', '/operations/meetings/meeting%2F1?date=2028-02-02')
  expect(choir.closest('li')).toHaveStyle({top: '25.5rem', height: '3rem', width: '50%'})
  await userEvent.click(screen.getAllByRole('button', {name: 'Cleaning'})[0])
  expect(onMaintenance).toHaveBeenCalledWith('rule')
  expect(api.listResourceSchedule).toHaveBeenCalledTimes(2)
})

it('focuses a short occupied slot only in week view without disclosing a hidden source', async () => {
  api.listResourceSchedule.mockResolvedValue({items:[{...meeting, endsAt:'2028-02-02T00:45:00Z'}]})
  renderSchedule()
  expect((await screen.findByText('Occupied')).closest('.booking-schedule-event')).not.toHaveAttribute('tabindex')
  await userEvent.click(screen.getByRole('button',{name:'Week'}))
  const slot = await screen.findByRole('group',{name:'08:30 – 08:45 · Occupied'})
  expect(slot).toHaveAttribute('tabindex','0')
  slot.focus()
  expect(slot).toHaveFocus()
  expect(within(slot).queryByRole('link')).toBeNull()
  expect(api.listMeetings).not.toHaveBeenCalled()
  expect(slot.outerHTML).not.toContain('meeting/1')
})

it('falls back from a selected week grid to the selected day when the viewport narrows', async () => {
  const media = new EventTarget()
  vi.stubGlobal('matchMedia', (query: string) => query === '(width < 700px)' ? media : {matches: false})
  renderSchedule()
  await userEvent.click(screen.getByRole('button', {name: 'Week'}))
  expect(await screen.findAllByRole('heading', {level: 3})).toHaveLength(7)
  act(() => { media.dispatchEvent(Object.assign(new Event('change'), {matches: true})) })
  expect(screen.queryByRole('button', {name: 'Week'})).toBeNull()
  expect(await screen.findByText('No scheduled use')).toBeVisible()
  expect(api.listResourceSchedule).toHaveBeenLastCalledWith('room', '2028-02-01T16:00:00.000Z', '2028-02-08T16:00:00.000Z', expect.any(AbortSignal))
})

it('separates requested changes from effective occupation and links only authorized review actions', async () => {
  authorize(['operations:reservations:read'])
  api.listResourceSchedule.mockResolvedValue({ items: [booking] })
  const confirmed = { ...booking, id: booking.sourceId, resourceId: 'room', purpose: 'Choir transport',
    status: 'approved', canReview: true, pendingReschedule: { startsAt: '2028-02-03T02:00:00Z', endsAt: '2028-02-03T03:00:00Z' } }
  api.listResourceReservations.mockResolvedValue([
    confirmed, { ...confirmed, id: 'readonly', status: 'requested', purpose: 'Read only', canReview: false, pendingReschedule: undefined },
    { ...confirmed, id: 'foreign', resourceId: 'another', purpose: 'Other resource' },
  ])
  renderSchedule()
  const review = await screen.findByRole('link', { name: 'Review Choir transport' })
  expect(review).toHaveAttribute('href', '/operations/resources/reservations/booking%2F2')
  expect(review.closest('li')).toHaveTextContent('10:00 – 11:00')
  expect(review.closest('li')).toHaveTextContent('Time change requested')
  expect(screen.getByText('Confirmed').closest('li')).toHaveTextContent('08:30 – 09:30')
  expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(2)
  expect(screen.queryByRole('link', { name: 'Review Read only' })).toBeNull()
  expect(screen.queryByText('Other resource')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Week' }))
  expect(await screen.findByRole('link', { name: 'Choir transport' })).toBeVisible()
  expect(screen.queryByText('Read only')).toBeNull()
  expect(screen.queryByText('10:00 – 11:00')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Next week' }))
  expect(api.listResourceReservations).toHaveBeenCalledTimes(1)
})

it('retains occupied periods and reports failed reservation reads independently', async () => {
  authorize(['operations:reservations:read'])
  api.listResourceSchedule.mockResolvedValue({ items: [booking] })
  api.listResourceReservations.mockRejectedValueOnce(new Error('denied'))
  renderSchedule()
  expect(await screen.findByRole('alert')).toHaveTextContent('Reservations could not be loaded.')
  expect(await screen.findByText('Occupied')).toBeVisible()
  expect(screen.queryByRole('link')).toBeNull()
})

it('returns from a reservation to the chosen date and preserves resource list filters', async () => {
  authorize(['operations:reservations:read'])
  const request = { id: 'visit', status: 'requested', resourceId: 'room', purpose: 'Pastoral visit', canReview: true,
    startsAt: '2028-02-10T02:00:00Z', endsAt: '2028-02-10T04:00:00Z' }
  api.listResourceReservations.mockResolvedValue([request])
  const router = createMemoryRouter([
    { path: '/operations/resources/room', element: <ResourceSchedule id="room" date="2028-02-02" /> },
    { path: '/operations/resources/reservations/:id', element: <p>Reservation detail</p> },
  ], { initialEntries: [{ pathname: '/operations/resources/room', search: '?q=Choir', state: { fromResourceList: true } }] })
  render(<RouterProvider router={router} />)
  await userEvent.click(screen.getByRole('button', { name: 'Next week' }))
  await userEvent.click(await screen.findByRole('link', { name: 'Review Pastoral visit' }))
  expect(router.state.location.state).toMatchObject({ fromResourceSchedule: true })
  await act(async () => { await router.navigate(-1) })
  expect(await screen.findByRole('link', { name: 'Review Pastoral visit' })).toBeVisible()
  expect(router.state.location.search).toBe('?q=Choir')
  expect(router.state.location.state).toMatchObject({ fromResourceList: true })
})

it('identifies a missing return only for reviewers and honors an empty server action list', async () => {
  authorize(['operations:reservations:read','operations:reservations:approve'])
  api.listResourceSchedule.mockResolvedValue({ items: [booking] })
  const entry = { ...booking, id: booking.sourceId, resourceId:'room', purpose:'Vehicle', status:'approved',
    canReview:true, availableActions:[], handoffState:'return_unconfirmed' }
  api.listResourceReservations.mockResolvedValue([entry,{...entry,id:'second',status:'requested',purpose:'Hidden review',canReview:false}])
  renderSchedule()
  expect(await screen.findByText('Awaiting return confirmation')).toBeVisible()
  expect(screen.queryByRole('link',{name:'Review Hidden review'})).toBeNull()
})

it('looks up impacted slots on demand from an authorized vehicle issue, excluding other resources', async () => {
  authorize(['operations:reservations:read'])
  api.listResourceSchedule.mockResolvedValue({items:[booking]})
  const vehicle = {...booking,id:booking.sourceId,resourceId:'room',resourceKind:'vehicle',status:'approved',purpose:'Shuttle',
    canReview:true,availableActions:[],handoffState:'issue',vehicleReturn:{condition:'issue'}}
  const other = {...vehicle,id:'second',vehicleReturn:undefined,handoffState:'not_due',purpose:'Next pickup'}
  api.listResourceReservations.mockResolvedValueOnce([vehicle]).mockResolvedValueOnce([other,{...other,id:'third',resourceId:'other',purpose:'Hidden'}])
  renderSchedule()
  const action = await screen.findByRole('button',{name:'Affected bookings'})
  expect(api.listResourceReservations).toHaveBeenCalledTimes(1)
  await userEvent.click(action)
  expect(await screen.findByText('Next pickup')).toBeVisible()
  expect(api.listResourceReservations).toHaveBeenLastCalledWith({affectedBy:booking.sourceId,signal:expect.any(AbortSignal)})
  expect(screen.queryByText('Hidden')).toBeNull()
  expect(screen.queryByRole('button',{name:/Notify/})).toBeNull()
})
