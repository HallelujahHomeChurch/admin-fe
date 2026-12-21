import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { OperationsApiError } from '@hallelujahhomechurch/operations-client'

import type { OperationsResource } from '../../lib/operations-api'
import { deferred } from '../../test/deferred'
import { useAuth } from '../../auth/auth-context'
import { ResourceCreatePage } from './ResourceCreatePage'
import { ResourceDetailPage } from './ResourceDetailPage'
import { ResourceListPage } from './ResourceListPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en', messages: { activeMeetingStatus: 'Active', pausedMeetingStatus: 'Paused', archivedMeetingStatus: 'Archived', back: 'Back', edit: 'Edit', save: 'Save', retry: 'Retry', loading: 'Loading…', discardChangesTitle: 'Discard changes?', unsavedChangesDescription: 'Unsaved changes', discardChanges: 'Discard changes', keepEditing: 'Keep editing' } }) }))

const operationsApi = {
  listOperationsResources: vi.fn(), listResourceSchedule: vi.fn(), getOperationOptions: vi.fn(), listChurchUnits: vi.fn(), createOperationsResource: vi.fn(),
  getOperationsResource: vi.fn(), updateOperationsResource: vi.fn(), getResourceReservationSettings: vi.fn(), updateResourceReservationSettings: vi.fn(),
  getArchiveImpact: vi.fn(), setOperationsResourceStatus: vi.fn(), getResourceMaintenanceBlock: vi.fn(), releaseMaintenanceOccurrence: vi.fn(), listResourceMaintenanceBlocks: vi.fn(), createResourceMaintenanceBlock: vi.fn(), cancelResourceMaintenanceBlock: vi.fn(),
}

function renderResources(initial = '/operations/resources') {
  const router = createMemoryRouter([
    { path: '/operations/resources', element: <ResourceListPage /> },
    { path: '/operations/resources/reservations/:bookingId', element: <p>Booking details</p> },
    { path: '/operations/resources/new', element: <ResourceCreatePage /> },
    { path: '/operations/resources/:resourceId/edit', element: <ResourceDetailPage edit /> },
    { path: '/operations/resources/:resourceId', element: <ResourceDetailPage /> },
  ], { initialEntries: [initial] })
  render(<RouterProvider router={router} />)
  return router
}

async function openMetadata() {
  const heading = await screen.findByRole('heading', { name: 'Resource details' })
  await userEvent.click(within(heading.parentElement!).getByRole('button', { name: 'Edit' }))
}

async function openRules() {
  await userEvent.click(await screen.findByRole('link', { name: 'Schedule and bookings' }))
  expect(await screen.findByRole('heading', { name: /Manual unavailability rules/ })).toBeVisible()
}

async function enterDate(label: string, date: string) {
  const picker = screen.getByRole('group', {name: label})
  const [month, day, year] = within(picker).getAllByRole('spinbutton')
  const [y, m, d] = date.split('-')
  await userEvent.type(month, m)
  await userEvent.type(day, d)
  await userEvent.type(year, y)
}
async function enterStamp(label: string, value: string, end = false) {
  const [date, time] = value.split('T')
  await enterDate(end ? 'End date' : 'Start date', date)
  const [hour, minute] = time.split(':')
  await chooseHour(label, hour)
  const group = within(screen.getByRole('group', {name:label}))
  await userEvent.click(group.getAllByRole('button')[1])
  await userEvent.click(within(await screen.findByRole('listbox')).getByText(minute, {exact: true}))
}

async function enterSameDayPeriod(form: ReturnType<typeof within>) {
  await enterDate('Start date', '2026-09-21')
  const end = within(form.getByRole('group', { name: 'End date' }))
  expect(end.getAllByRole('spinbutton').map(part => part.getAttribute('aria-valuenow'))).toEqual(['9', '21', '2026'])
  await chooseHour('Start time', '10')
  await chooseHour('End time', '11')
}

async function chooseHour(label: string, hour: string) {
  const group = within(screen.getByRole('group', {name:label}))
  await userEvent.click(group.getAllByRole('button')[0])
  await userEvent.click(within(await screen.findByRole('listbox')).getByText(hour, {exact: true}))
}

beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.getArchiveImpact.mockResolvedValue({items:[]})
  operationsApi.listResourceSchedule.mockResolvedValue({items:[]})
  operationsApi.listOperationsResources.mockResolvedValue([{ id: 'resource-1', key: 'sanctuary', name: 'Sanctuary', kind: 'venue', timezone: 'Asia/Taipei', visibility: 'public', reservationEnabled: false, status: 'active', version: 1 }])
  operationsApi.getOperationsResource.mockImplementation(async id => (await operationsApi.listOperationsResources()).find((item: OperationsResource) => item.id === id))
  operationsApi.getOperationOptions.mockResolvedValue({ orgUnits: [{ id: 'unit-1', kind: 'church', name: 'Main Church', status: 'active', version: 1 }], resources: [] })
  operationsApi.createOperationsResource.mockResolvedValue({})
  operationsApi.getResourceReservationSettings.mockResolvedValue({ resourceId: 'resource-1', enabled: false, version: 2 })
  operationsApi.updateResourceReservationSettings.mockResolvedValue({ resourceId: 'resource-1', enabled: true, version: 3 })
  operationsApi.listResourceMaintenanceBlocks.mockResolvedValue([{ id: 'maintenance-1', resourceId: 'resource-1', reason: 'Floor repair', startsAt: '2026-09-20T02:00:00Z', endsAt: '2026-09-20T04:00:00Z', status: 'active', createdBy: 'admin-1', createdAt: '2026-09-17T00:00:00Z', updatedAt: '2026-09-17T00:00:00Z', version: 1 }])
  operationsApi.createResourceMaintenanceBlock.mockImplementation(async input => ({ ...input, id: crypto.randomUUID(), status: 'active', version: 1 }))
  operationsApi.cancelResourceMaintenanceBlock.mockResolvedValue({})
  vi.mocked(useAuth).mockReturnValue({ operationsApi, profile: { permissions: ['operations:resources:read', 'operations:resources:write'] }, operationsAccess: { status: 'available', snapshot: { memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: '1' } } } as never)
})

it('manages reservation settings and maintenance only for resource editors', async () => {
  renderResources('/operations/resources/resource-1/edit?date=2026-09-21')
  await waitFor(() => expect(operationsApi.getResourceReservationSettings).toHaveBeenCalledWith('resource-1', expect.any(AbortSignal)))

  await userEvent.click(screen.getByLabelText('Reservations enabled'))
  expect(operationsApi.updateResourceReservationSettings).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button',{name:'Save booking settings'}))
  await waitFor(() => expect(operationsApi.updateResourceReservationSettings).toHaveBeenCalledWith('resource-1', 2, true))

  await openRules()
  expect(await screen.findByText('Floor repair')).toBeInTheDocument()
  expect(screen.queryByLabelText('Reason for blocking bookings')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Next week' }))
  await userEvent.click(screen.getByRole('button', { name: 'Add unavailable period' }))
  const user = userEvent.setup()
  const form = within(await screen.findByRole('form', { name: 'Unavailable periods' }))
  const reason = form.getByLabelText('Reason for blocking bookings')
  await user.click(reason)
  await user.paste('Audio wiring')
  expect(reason).toHaveValue('Audio wiring')
  await enterSameDayPeriod(form)
  await user.click(form.getByRole('button', { name: 'Add unavailable period' }))
  await waitFor(() => expect(operationsApi.createResourceMaintenanceBlock).toHaveBeenCalledWith({
    resourceId: 'resource-1', reason: 'Audio wiring', startsAt: '2026-09-21T02:00:00.000Z', endsAt: '2026-09-21T03:00:00.000Z',
  }, expect.any(String)))
  await waitFor(() => {
    expect(operationsApi.listResourceSchedule).toHaveBeenLastCalledWith('resource-1', '2026-09-20T16:00:00.000Z', '2026-09-27T16:00:00.000Z', expect.any(AbortSignal))
    expect(screen.getByText('No scheduled use')).toBeVisible()
  })
})

it('shows maintenance as plain text for a resource reader', async () => {
  const auth = vi.mocked(useAuth).getMockImplementation()!()
  vi.mocked(useAuth).mockReturnValue({ ...auth, profile: { permissions: ['operations:resources:read'] } } as never)
  operationsApi.listResourceSchedule.mockImplementation(async (_id, from) => {
    const start = Date.parse(from) + 3_600_000
    return { items: [{ kind: 'maintenance', sourceId: 'block-1', startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString() }] }
  })
  renderResources()
  await userEvent.click(await screen.findByRole('link', { name: 'Sanctuary' }))
  const dialog = await screen.findByRole('region', { name: 'Sanctuary' })
  expect((await within(dialog).findAllByText(/Blocked/))[0]).toBeVisible()
  expect(within(dialog).queryByRole('button', { name: /Blocked/ })).toBeNull()
})

it('creates an independent venue without loading unit options', async () => {
  renderResources()
  expect(await screen.findByText('Sanctuary')).toBeInTheDocument()
  expect(operationsApi.listChurchUnits).not.toHaveBeenCalled()
  expect(operationsApi.getOperationOptions).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('link', { name: 'Create resource' }))
  await userEvent.type(screen.getByLabelText('Key'), 'classroom')
  await userEvent.type(screen.getByLabelText('Name'), 'Classroom')
  expect(screen.queryByLabelText('Organization unit')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Create resource' }))
  await waitFor(() => expect(operationsApi.createOperationsResource).toHaveBeenCalledWith(expect.objectContaining({ key: 'classroom', name: 'Classroom' }), expect.any(String)))
})

it('protects uncommitted policy and maintenance drafts', async () => {
  renderResources()
  await userEvent.click(await screen.findByRole('link', { name: 'Edit Sanctuary' }))
  await userEvent.click(await screen.findByRole('switch', { name: 'Reservations enabled' }))
  await userEvent.click(screen.getByRole('link', {name:'Schedule and bookings'}))
  await userEvent.click(screen.getByRole('button', {name:'Keep editing'}))
  expect(screen.getByRole('switch')).toBeChecked()
  await userEvent.click(screen.getByRole('link', {name:'Schedule and bookings'}))
  await userEvent.click(screen.getByRole('button', {name:'Discard changes'}))
  await userEvent.click(await screen.findByRole('button', { name: 'Add unavailable period' }))
  await screen.findByLabelText('Reason for blocking bookings')
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
  await userEvent.type(screen.getByLabelText('Reason for blocking bookings'), 'Unfinished')
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
})

it('confirms cancellation of a new resource and clears only its draft', async () => {
  renderResources()
  await userEvent.click(await screen.findByRole('link', { name: 'Create resource' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Draft resource')
  await userEvent.click(screen.getByRole('link', { name: 'Back' }))
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Draft resource')
  await userEvent.click(screen.getByRole('link', { name: 'Back' }))
  await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
  expect(await screen.findByRole('link', { name: 'Edit Sanctuary' })).toBeVisible()
  expect(screen.queryByRole('textbox', { name: 'Name' })).not.toBeInTheDocument()
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
})

it('discards late settings and maintenance from a closed resource before writing the next one', async () => {
  const [sanctuary] = await operationsApi.listOperationsResources()
  operationsApi.listOperationsResources.mockResolvedValue([sanctuary, { ...sanctuary, id: 'resource-2', name: 'Classroom' }])
  const oldSettings = deferred<unknown>()
  const oldMaintenance = deferred<unknown>()
  operationsApi.getResourceReservationSettings
    .mockReturnValueOnce(oldSettings.promise)
    .mockResolvedValueOnce({ resourceId: 'resource-2', enabled: true, version: 7 })
  operationsApi.listResourceMaintenanceBlocks
    .mockReturnValueOnce(oldMaintenance.promise)
    .mockResolvedValueOnce([])
  operationsApi.updateResourceReservationSettings.mockResolvedValue({ resourceId: 'resource-2', enabled: false, version: 8 })

  const user = userEvent.setup()
  renderResources()
  const first = await screen.findByRole('link', { name: 'Edit Sanctuary' })
  first.focus()
  await user.keyboard('{Enter}')
  expect(await screen.findByRole('heading', { name: 'Sanctuary' })).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).toBeNull()
  await user.click(screen.getByRole('link', { name: 'Venues and vehicles' }))

  await user.click(await screen.findByRole('link', { name: 'Edit Classroom' }))
  const room = await screen.findByRole('region', { name: 'Classroom' })
  const toggle = await within(room).findByRole('switch', { name: 'Reservations enabled' })
  await act(async () => {
    oldSettings.resolve({ resourceId: 'resource-1', enabled: false, version: 2 })
    oldMaintenance.resolve([{ id: 'maintenance-1', resourceId: 'resource-1', reason: 'Floor repair' }])
  })
  expect(toggle).toBeChecked()
  expect(within(room).queryByText('Floor repair')).not.toBeInTheDocument()
  await user.click(toggle)
  await user.click(screen.getByRole('button',{name:'Save booking settings'}))
  await waitFor(() => expect(operationsApi.updateResourceReservationSettings).toHaveBeenCalledWith('resource-2', 7, false))
  expect(await within(room).findByText('Changes saved.')).toBeInTheDocument()
})

it('preserves the maintenance draft after a conflict and displays progress and success', async () => {
  const request = deferred<unknown>()
  operationsApi.createResourceMaintenanceBlock.mockReturnValueOnce(request.promise)
    .mockResolvedValueOnce({ id: 'new-block', resourceId: 'resource-1', reason: 'Wiring', startsAt: '2026-09-21T10:00:00Z', endsAt: '2026-09-21T11:00:00Z', status: 'active', version: 1 })
  const user = userEvent.setup()
  renderResources()
  await user.click(await screen.findByRole('link', { name: 'Sanctuary' }))
  await user.click(await screen.findByRole('button', { name: 'Add unavailable period' }))
  await user.type(await screen.findByLabelText('Reason for blocking bookings'), 'Wiring')
  await enterSameDayPeriod(within(screen.getByRole('form', { name: 'Unavailable periods' })))
  const submit = screen.getByRole('button', { name: 'Add unavailable period' })
  await user.click(submit)
  expect(submit).toBeDisabled()
  expect(screen.getByText('Submitting…')).toBeInTheDocument()
  await act(async () => request.reject(new OperationsApiError(409, 'resource_time_conflict')))
  expect(await screen.findByRole('alert')).toHaveTextContent('This change conflicts')
  expect(screen.getByLabelText('Reason for blocking bookings')).toHaveValue('Wiring')
  await user.click(submit)
  expect(await screen.findByText('Changes saved.')).toBeInTheDocument()
  expect(screen.queryByLabelText('Reason for blocking bookings')).toBeNull()
  await openRules()
  expect(screen.getByText('Wiring')).toBeVisible()
})

it('preserves a failed resource creation and reuses its idempotency key on retry', async () => {
  operationsApi.createOperationsResource.mockRejectedValueOnce(new OperationsApiError(503, 'unavailable'))
  const user = userEvent.setup()
  renderResources()
  await user.click(await screen.findByRole('link', { name: 'Create resource' }))
  await user.type(screen.getByLabelText('Key'), 'classroom')
  await user.type(screen.getByLabelText('Name'), 'Classroom')
  expect(screen.queryByLabelText('Organization unit')).not.toBeInTheDocument()
  const create = screen.getByRole('button', { name: 'Create resource' })
  await user.click(create)
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to complete this action')
  expect(screen.getByLabelText('Name')).toHaveValue('Classroom')
  await user.click(create)
  expect(await screen.findByText('Changes saved.')).toBeInTheDocument()
  expect(operationsApi.createOperationsResource.mock.calls).toHaveLength(2)
  expect(operationsApi.createOperationsResource.mock.calls[1]).toEqual(operationsApi.createOperationsResource.mock.calls[0])
})

it('keeps cancellation feedback outside the scrollable list after a bottom-row action', async () => {
  const [block] = await operationsApi.listResourceMaintenanceBlocks()
  const tail = { ...block, id: 'last-block', reason: 'Last maintenance window' }
  operationsApi.listResourceMaintenanceBlocks.mockResolvedValue([block, tail])
  operationsApi.cancelResourceMaintenanceBlock
    .mockRejectedValueOnce(new OperationsApiError(409, 'resource_time_conflict'))
    .mockResolvedValueOnce({ ...tail, status: 'cancelled', version: 2 })
  const user = userEvent.setup()
  renderResources()
  await user.click(await screen.findByRole('link', { name: 'Edit Sanctuary' }))
  await openRules()
  const room = await screen.findByRole('region', { name: 'Sanctuary' })
  const cancel = await within(room).findByRole('button', { name: 'Cancel Last maintenance window' })
  await user.click(cancel)
  const conflict = await within(room).findByRole('alert')
  expect(conflict).toHaveTextContent('This change conflicts')
  expect(conflict.closest('.operations-maintenance-list')).toBeNull()
  await user.click(cancel)
  const saved = await within(room).findByText('Changes saved.')
  expect(saved.closest('.operations-maintenance-list')).toBeNull()
  expect(within(room).queryByRole('button', { name: 'Cancel Last maintenance window' })).not.toBeInTheDocument()
})

it('configures instant booking separately from opening reservations', async () => {
  operationsApi.getResourceReservationSettings.mockResolvedValue({ resourceId: 'resource-1', enabled: true, approvalMode: 'manual', version: 2 })
  operationsApi.updateResourceReservationSettings.mockResolvedValue({ resourceId: 'resource-1', enabled: true, approvalMode: 'automatic', version: 3 })
  renderResources()
  await userEvent.click(await screen.findByRole('link', { name: 'Edit Sanctuary' }))
  await userEvent.click(await screen.findByRole('radio', { name: 'Auto-approve' }))
  expect(operationsApi.updateResourceReservationSettings).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Save booking settings' }))
  await waitFor(() => expect(operationsApi.updateResourceReservationSettings).toHaveBeenCalledWith('resource-1', 2, true, 'automatic'))
})

it('creates a vehicle as a vehicle', async () => {
  renderResources()
  await userEvent.click(await screen.findByRole('link', { name: 'Create resource' }))
  await userEvent.click(screen.getByRole('radio', { name: 'Vehicle' }))
  await userEvent.type(screen.getByLabelText('Key'), 'gospel-van')
  await userEvent.type(screen.getByLabelText('Name'), 'Gospel van')
  expect(screen.queryByLabelText('Organization unit')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Create resource' }))
  await waitFor(() => expect(operationsApi.createOperationsResource).toHaveBeenCalledWith(expect.objectContaining({ kind: 'vehicle' }), expect.any(String)))
})

it('saves a designated audience and a selected member without changing approval policy', async () => {
  const policy = {resourceId:'resource-1',enabled:false,approvalMode:'manual',audience:'members',nonmemberLimit:2,designatedMemberIds:[],version:3}
  operationsApi.getResourceReservationSettings.mockImplementation(async (_id, _signal, search) => search
    ? {...policy,candidates:[{id:'member-1',displayName:'Mary'}]} : policy)
  operationsApi.updateResourceReservationSettings.mockResolvedValue({...policy,audience:'designated',version:4,designatedMemberIds:['member-1'],designatedMembers:[{id:'member-1',displayName:'Mary'}]})
  renderResources()
  await userEvent.click(await screen.findByRole('link',{name:'Edit Sanctuary'}))
  await userEvent.click(await screen.findByLabelText('Designated members'))
  await userEvent.click(screen.getByRole('button',{name:'Add member'}))
  await userEvent.type(screen.getByLabelText('Find a member by name or member ID'),'Mary')
  await userEvent.click(await screen.findByRole('button',{name:'Add Mary'}))
  await userEvent.click(screen.getByRole('button',{name:'Save booking settings'}))
  expect(operationsApi.updateResourceReservationSettings).toHaveBeenCalledWith('resource-1',3,false,'manual',{audience:'designated',designatedMemberIds:['member-1']})
})

it('requires explicit public visibility before the editor may choose visitor bookings', async () => {
  const item = {id:'resource-1',key:'room',name:'Classroom',description:'Keep this description',kind:'venue',
    locationContentId:'location-1',timezone:'Asia/Taipei',visibility:'internal',status:'active',version:3}
  operationsApi.listOperationsResources.mockResolvedValue([item])
  operationsApi.getOperationsResource.mockResolvedValue(item)
  operationsApi.getResourceReservationSettings.mockResolvedValue({resourceId:item.id,enabled:false,version:3,approvalMode:'manual',audience:'members'})
  operationsApi.updateOperationsResource.mockResolvedValue({...item,visibility:'public',version:4})
  renderResources()
  await userEvent.click(await screen.findByRole('link',{name:'Edit Classroom'}))
  expect(await screen.findByLabelText('Everyone, including visitors')).toBeDisabled()
  await openMetadata()
  await userEvent.click(screen.getByRole('button',{name:'Make publicly visible'}))
  await waitFor(() => expect(screen.getByLabelText('Everyone, including visitors')).toBeEnabled())
  expect(operationsApi.updateOperationsResource).toHaveBeenCalledWith(item.id,3,expect.objectContaining({visibility:'public',description:item.description,locationContentId:item.locationContentId}))
  expect(operationsApi.updateResourceReservationSettings).not.toHaveBeenCalled()
})

it('keeps separate weekly rules for a resource, shows Taipei weekdays across midnight, and cancels only the selected series', async () => {
  const user = userEvent.setup()
  const [repair] = await operationsApi.listResourceMaintenanceBlocks()
  const afternoon = { ...repair, id: 'weekly-afternoon', reason: 'Afternoon', recurrence: 'weekly',
    startsAt: '2026-12-06T06:00:00Z', endsAt: '2026-12-06T09:00:00Z' }
  operationsApi.listResourceMaintenanceBlocks.mockResolvedValue([repair, afternoon])
  renderResources()
  await user.click(await screen.findByRole('link', { name: 'Sanctuary' }))
  await user.click(await screen.findByRole('button', { name: 'Add unavailable period' }))
  const form = within(await screen.findByRole('form', { name: 'Unavailable periods' }))
  await user.click(form.getByRole('radio', { name: 'Weekly' }))
  expect(form.getByRole('group', { name: 'First occurrence starts' }))
    .toHaveAccessibleDescription(/Taipei time.*every week until cancelled/)
  await user.type(form.getByLabelText('Reason for blocking bookings'), 'Overnight')
  await enterStamp('First occurrence starts', '2026-12-05T23:30')
  await enterStamp('First occurrence ends', '2026-12-06T01:00', true)
  await user.click(form.getByRole('button', { name: 'Add unavailable period' }))
  await openRules()
  const overnight = await screen.findByRole('button', { name: 'Cancel weekly series Overnight' })
  expect(overnight).toHaveAccessibleDescription(/Weekly.*Saturday.*23:30.*Sunday.*01:00.*First occurrence Dec 5, 2026.*Asia\/Taipei/)
  expect(operationsApi.createResourceMaintenanceBlock).toHaveBeenCalledWith({
    resourceId: 'resource-1', reason: 'Overnight', startsAt: '2026-12-05T15:30:00.000Z', endsAt: '2026-12-05T17:00:00.000Z', recurrence: 'weekly',
  }, expect.any(String))
  const first = await operationsApi.createResourceMaintenanceBlock.mock.results[0].value
  operationsApi.cancelResourceMaintenanceBlock.mockResolvedValueOnce({...first, status: 'cancelled', version: 2})
  await user.click(overnight)
  const confirm = await screen.findByRole('alertdialog')
  expect(confirm).toHaveTextContent(/Sanctuary.*Overnight.*Saturday.*23:30.*Sunday.*01:00.*Asia\/Taipei/)
  await user.click(within(confirm).getByRole('button',{name:/back/i}))
  expect(operationsApi.cancelResourceMaintenanceBlock).not.toHaveBeenCalled()
  await user.click(overnight)
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button',{name:'Cancel weekly series'}))
  expect(operationsApi.cancelResourceMaintenanceBlock).toHaveBeenCalledTimes(1)
  expect(operationsApi.cancelResourceMaintenanceBlock).toHaveBeenCalledWith(first.id, 1)
  expect(screen.queryByText('Overnight')).toBeNull()
  expect(screen.getByRole('button', { name: 'Cancel weekly series Afternoon' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Cancel Floor repair' })).toBeInTheDocument()
})

it('rejects a zero-length or 24-hour weekly interval and keeps a valid multi-day one-time interval', async () => {
  const user = userEvent.setup()
  renderResources()
  await user.click(await screen.findByRole('link', { name: 'Sanctuary' }))
  await user.click(await screen.findByRole('button', { name: 'Add unavailable period' }))
  await user.click(await screen.findByRole('radio', { name: 'Weekly' }))
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
  await user.type(screen.getByLabelText('Reason for blocking bookings'), 'Cleaning')
  await enterDate('Start date', '2026-12-05')
  await chooseHour('First occurrence starts', '10')
  const ends = screen.getByRole('group', {name:'First occurrence ends'})
  const submit = screen.getByRole('button', { name: 'Add unavailable period' })
  await chooseHour('First occurrence ends', '10')
  for (const day of [5, 6]) {
    if (day === 6) await enterDate('End date', '2026-12-06')
    expect(within(screen.getByRole('group', {name:'End date'})).getAllByRole('spinbutton')[1]).toHaveAttribute('aria-valuenow', String(day))
    await user.click(submit)
    expect(within(ends).getAllByRole('button')[0]).toHaveFocus()
    expect(ends).toHaveAccessibleDescription(/less than 24 hours/)
    expect(operationsApi.createResourceMaintenanceBlock).not.toHaveBeenCalled()
  }
  await user.click(screen.getByRole('radio', { name: 'One time' }))
  await user.click(submit)
  expect(operationsApi.createResourceMaintenanceBlock).toHaveBeenCalledWith({
    resourceId: 'resource-1', reason: 'Cleaning', startsAt: '2026-12-05T02:00:00.000Z', endsAt: '2026-12-06T02:00:00.000Z',
  }, expect.any(String))
})

it('opens only the selected Taipei start date, preserves its draft across a scoped stale-version reload', async () => {
  const [prior] = await operationsApi.listResourceMaintenanceBlocks()
  // 00:30 on Sunday in Taipei, still Saturday in UTC.
  const block = {...prior, id:'weekly', recurrence:'weekly', startsAt:'2099-01-03T16:30:00Z', endsAt:'2099-01-03T17:30:00Z'}
  operationsApi.listResourceMaintenanceBlocks.mockResolvedValue([prior, block])
  operationsApi.releaseMaintenanceOccurrence.mockRejectedValueOnce(new OperationsApiError(412,'version_mismatch'))
    .mockResolvedValueOnce({...block,version:4,excludedDates:['2099-01-11','2099-01-18']})
  operationsApi.getResourceMaintenanceBlock.mockResolvedValueOnce({...block,version:3,excludedDates:['2099-01-11']})
  renderResources()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('link', {name:'Edit Sanctuary'}))
  await openRules()
  await user.click(await screen.findByText('Open one occurrence'))
  await enterDate('Date to open (Taipei time)', '2099-01-18')
  const apply = screen.getByRole('button',{name:'Open this occurrence'})
  await user.click(apply)
  expect(operationsApi.releaseMaintenanceOccurrence).toHaveBeenCalledWith('weekly',1,'2099-01-18')
  expect(apply).toBeDisabled()
  expect(screen.getByRole('alert')).toHaveTextContent('This item changed')
  await user.click(screen.getByRole('button',{name:'Reload'}))
  expect(operationsApi.getResourceMaintenanceBlock).toHaveBeenCalledWith('weekly')
  expect(screen.getByText(/Dates already opened.*2099-01-11/)).toBeInTheDocument()
  await user.click(apply)
  expect(operationsApi.releaseMaintenanceOccurrence).toHaveBeenLastCalledWith('weekly',3,'2099-01-18')
  expect(apply).toBeDisabled()
  expect(screen.getByText(/Dates already opened.*2099-01-11.*2099-01-18/)).toBeInTheDocument()
  expect(operationsApi.cancelResourceMaintenanceBlock).not.toHaveBeenCalled()
  expect(screen.getByRole('button',{name:'Cancel weekly series Floor repair'})).toBeEnabled()
})

it('shows previously granted resources to scoped managers without allowing creation or managing other rows', async () => {
  vi.mocked(useAuth).mockReturnValue({operationsApi,profile:{permissions:['operations:resources:read']},operationsAccess:{status:'available',snapshot:{orgRoles:[{role:'resource_manager'}]}}} as never)
  const [venue] = await operationsApi.listOperationsResources()
  operationsApi.listOperationsResources.mockResolvedValue([{...venue, canManage:true},{...venue, id:'other',name:'Other venue'}])
  renderResources()
  const editor = await screen.findByRole('link',{name:'Edit Sanctuary'})
  expect(screen.queryByRole('link',{name:'Edit Other venue'})).not.toBeInTheDocument()
  expect(screen.queryByRole('link',{name:'Create resource'})).not.toBeInTheDocument()
  await userEvent.click(editor)
  expect(await screen.findByLabelText('Reservations enabled')).toBeEnabled()
})

it('requires a fresh audience choice when replacing a restricted booking church', async () => {
  operationsApi.getResourceReservationSettings.mockResolvedValue({resourceId:'resource-1', enabled:true, version:3, audience:'church_members', bookingChurchId:'a', approvalMode:'manual', churchOptions:[{id:'a',name:'First Church'},{id:'b',name:'Second Church'}]})
  renderResources()
  await userEvent.click(await screen.findByRole('link',{name:'Edit Sanctuary'}))
  expect(await screen.findByRole('radio',{name:'Active members of First Church'})).toBeChecked()
  await userEvent.click(screen.getByRole('button', { name: /Church \(optional\)/ }))
  await userEvent.click(await screen.findByRole('option', { name:'Second Church' }))
  const save = screen.getByRole('button',{name:'Save booking settings'})
  expect(save).toBeDisabled()
  expect(screen.getByRole('radio',{name:'Active members of Second Church'})).not.toBeChecked()
  await userEvent.click(screen.getByRole('radio',{name:'Active members of Second Church'}))
  await userEvent.click(save)
  expect(operationsApi.updateResourceReservationSettings).toHaveBeenCalledWith('resource-1',3,true,'manual',{bookingChurchId:'b',audience:'church_members'})
})

it('opens a filtered row in a full editor and restores the filtered list when returning', async () => {
  const router = renderResources('/operations/resources?q=Sanct')
  await userEvent.click(await screen.findByRole('button', { name: 'Name' }))
  await userEvent.click(screen.getByRole('button', { name: 'Name' }))
  const row = (await screen.findByRole('link', { name: 'Sanctuary' })).closest('tr')!
  const edit = within(row).getByRole('link', { name: 'Edit Sanctuary' })
  expect(row.lastElementChild).toContainElement(edit)
  await userEvent.click(edit)
  expect(router.state.location.pathname).toBe('/operations/resources/resource-1/edit')
  expect(await screen.findByRole('heading', { name: 'Booking settings' })).toHaveFocus()
  expect(screen.queryByRole('dialog')).toBeNull()
  await userEvent.click(screen.getByRole('link', { name: 'Venues and vehicles' }))
  expect(await screen.findByRole('link', { name: 'Edit Sanctuary' })).toHaveFocus()
  expect(router.state.location.search).toBe('?q=Sanct&sort=name&dir=desc')
})

it('preserves the date on a legacy conflict link and never fetches settings for an unauthorized editor URL', async () => {
  vi.mocked(useAuth).mockReturnValue({ operationsApi, profile: { permissions: ['operations:resources:read'] } } as never)
  operationsApi.listResourceSchedule.mockResolvedValue({ items: [] })
  const router = renderResources('/operations/resources?resource=resource-1&date=2028-02-03')
  await screen.findByRole('region', { name: 'Schedule' })
  expect(router.state.location.pathname).toBe('/operations/resources/resource-1')
  expect(router.state.location.search).toBe('?date=2028-02-03')
  expect(operationsApi.listResourceSchedule).toHaveBeenCalledWith('resource-1', '2028-02-02T16:00:00.000Z', '2028-02-09T16:00:00.000Z', expect.any(AbortSignal))
  await act(async () => { await router.navigate('/operations/resources/resource-1/edit') })
  await waitFor(() => expect(router.state.location.pathname).toBe('/operations/resources/resource-1'))
  expect(screen.queryByRole('link', { name: 'Booking settings' })).toBeNull()
  expect(operationsApi.getResourceReservationSettings).not.toHaveBeenCalled()
})

it('shows saved availability on the calendar after leaving settings', async () => {
  operationsApi.listResourceSchedule.mockResolvedValue({ items: [] })
  const router = renderResources('/operations/resources/resource-1/edit')
  const toggle = await screen.findByRole('switch', { name: 'Reservations enabled' })
  expect(toggle).not.toBeChecked()
  await userEvent.click(toggle)
  await waitFor(() => expect(toggle).toBeChecked())
  await userEvent.click(screen.getByRole('button', { name: 'Save booking settings' }))
  expect(router.state.location.pathname).toBe('/operations/resources/resource-1/edit')
  expect(await within(screen.getByRole('region',{name:'Resource settings'})).findByText('Enabled')).toBeVisible()
})

it('starts with maintenance history and cancels a new period without creating a rule', async () => {
  operationsApi.listResourceMaintenanceBlocks.mockResolvedValue([])
  renderResources('/operations/resources/resource-1')
  await openRules()
  expect(screen.getByRole('heading', {name: 'Manual unavailability rules (0)'})).toBeVisible()
  expect(screen.queryByRole('form', { name: 'Unavailable periods' })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Add unavailable period' }))
  await userEvent.type(screen.getByLabelText('Reason for blocking bookings'), 'Cleaning')
  await userEvent.click(within(screen.getByRole('form', {name:'Unavailable periods'})).getByRole('button', { name: 'Cancel' }))
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
  expect(screen.getByLabelText('Reason for blocking bookings')).toHaveValue('Cleaning')
  await userEvent.click(within(screen.getByRole('form', {name:'Unavailable periods'})).getByRole('button', { name: 'Cancel' }))
  await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
  expect(screen.queryByRole('form', { name: 'Unavailable periods' })).toBeNull()
  expect(screen.getByRole('heading', {name:'Manual unavailability rules (0)'})).toBeVisible()
  expect(operationsApi.createResourceMaintenanceBlock).not.toHaveBeenCalled()
})

it('focuses the selected maintenance period from its calendar without expanding the creation form', async () => {
  operationsApi.listResourceSchedule.mockImplementation(async (_id, from) => ({
    items: [{ kind: 'maintenance', sourceId: 'maintenance-1', startsAt: from, endsAt: new Date(Date.parse(from) + 3600000).toISOString() }],
  }))
  renderResources('/operations/resources?resource=resource-1&date=2028-02-03')
  await userEvent.click(await within(await screen.findByRole('region', {name:'Schedule'})).findByRole('button', { name: /Floor repair/ }))
  const period = (await screen.findByRole('button', {name:'Cancel Floor repair'})).closest('li')
  expect(period).toHaveFocus()
  expect(screen.queryByRole('form', { name: 'Unavailable periods' })).toBeNull()
})

it('requires confirmation before reloading conflicted metadata and restores the current resource and all settings drafts', async () => {
  const [original] = await operationsApi.listOperationsResources()
  const a = { ...original, name: 'Room A', version: 2 }
  const c = { ...original, name: 'Room C', visibility: 'internal', version: 3 }
  const settings = { resourceId: a.id, version: 2, enabled: true, audience: 'members', approvalMode: 'manual' }
  operationsApi.getOperationsResource.mockResolvedValue(a)
  operationsApi.getResourceReservationSettings.mockResolvedValue(settings)
  operationsApi.updateOperationsResource.mockRejectedValueOnce(new OperationsApiError(412, 'version_mismatch'))
  const router = renderResources('/operations/resources/resource-1/edit')
  await openMetadata()
  await screen.findByDisplayValue('Room A')
  const name = screen.getByRole('textbox', { name: 'Name' })
  await userEvent.clear(name)
  await userEvent.type(name, 'Room B')
  await userEvent.click(screen.getByLabelText('Designated members'))
  operationsApi.getOperationsResource.mockResolvedValue(c)
  operationsApi.getResourceReservationSettings.mockResolvedValue({ ...settings, version: 3 })
  await userEvent.click(screen.getByRole('button', { name: 'Save Name' }))
  expect(operationsApi.updateOperationsResource).toHaveBeenCalledWith(a.id, 2, expect.objectContaining({ name: 'Room B' }))
  const reload = await screen.findByRole('button', { name: 'Reload' })
  await userEvent.click(reload)
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
  expect(name).toHaveValue('Room B')
  expect(screen.getByLabelText('Designated members')).toBeChecked()
  await userEvent.click(reload)
  await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
  expect(await screen.findByRole('heading', { name: 'Room C' })).toBeVisible()
  expect(name).toHaveValue('Room C')
  expect(screen.getByText('Internal')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Save Name' })).toBeDisabled()
  expect(screen.getByLabelText('Designated members')).not.toBeChecked()
  expect(screen.queryByLabelText('Reason for blocking bookings')).toBeNull()
  await act(async () => { await router.navigate('/operations/resources') })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(operationsApi.updateOperationsResource).toHaveBeenCalledTimes(1)
})

it('lets the editor recover a conflicted archive after closing the preview', async () => {
  const [room] = await operationsApi.listOperationsResources()
  operationsApi.getOperationsResource.mockResolvedValue({...room,version:2})
  operationsApi.getArchiveImpact.mockResolvedValue({items:[]})
  operationsApi.setOperationsResourceStatus.mockRejectedValue(new OperationsApiError(412,'version_mismatch'))
  renderResources('/operations/resources/resource-1/edit')
  await screen.findByRole('switch')
  const openArchive = async () => {
    await userEvent.click(await screen.findByRole('button', {name:'Archive resource'}))
  }
  await openArchive()
  await userEvent.click(await screen.findByRole('button',{name:/Sanctuary/}))
  await screen.findByText('This item changed. Reload it before trying again.')
  await userEvent.click(screen.getByRole('button',{name:'Close'}))
  await userEvent.click(screen.getByRole('button',{name:'Reload'}))
  await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled())
  await openArchive()
  expect(await screen.findByRole('dialog')).toHaveTextContent('No upcoming meetings or bookings.')
})

it('combines the type filter with name or key search and preserves both on detail links', async () => {
  const [venue] = await operationsApi.listOperationsResources()
  operationsApi.listOperationsResources.mockResolvedValue([venue, { ...venue, id: 'van', key: 'shuttle', name: 'Minibus', kind: 'vehicle' }])
  const router = renderResources()
  await userEvent.click(await screen.findByRole('button', { name: /Vehicle 1/ }))
  await userEvent.type(screen.getByRole('searchbox'), 'shutt')
  expect(router.state.location.search).toContain('kind=vehicle')
  const link = screen.getByRole('link', { name: 'Minibus' })
  expect(link.getAttribute('href')).toContain('q=shutt')
  expect(link.getAttribute('href')).toContain('kind=vehicle')
  expect(screen.queryByRole('link', { name: 'Sanctuary' })).toBeNull()
})

it('keeps a desktop creation draft on dismiss and refreshes the list after saving', async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({
    media, matches: media === '(min-width: 761px)', addEventListener: vi.fn(), removeEventListener: vi.fn(),
    addListener: vi.fn(), removeListener: vi.fn(),
  }))
  try {
    const user = userEvent.setup()
    const router = renderResources('/operations/resources?kind=venue')
    await user.click(await screen.findByRole('link', { name: 'Create resource' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Create resource' }))
    await user.type(dialog.getByLabelText('Name'), 'Prayer room')
    await user.click(dialog.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(dialog.getByLabelText('Name')).toHaveValue('Prayer room')
    const keyInput = dialog.getByLabelText('Key')
    await user.type(keyInput, 'Room--202')
    expect(keyInput).toBeInvalid()
    await user.click(dialog.getByRole('button', { name: 'Create resource' }))
    expect(operationsApi.createOperationsResource).not.toHaveBeenCalled()
    await user.clear(keyInput)
    await user.type(keyInput, 'room-202')
    await user.click(dialog.getByRole('button', { name: 'Create resource' }))
    expect(await screen.findByText('Changes saved.')).toBeVisible()
    expect(router.state.location.pathname + router.state.location.search).toBe('/operations/resources?kind=venue')
    expect(operationsApi.listOperationsResources).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('opens asset settings from the default schedule and checks archive impact before offering a mutation', async () => {
  operationsApi.getResourceReservationSettings.mockResolvedValue({
    resourceId: 'resource-1', enabled: true, version: 2, approvalMode: 'manual', audience: 'designated',
    churchOptions: [{id:'church', name:'North Church'}], bookingChurchId: 'church',
    bookingRosters: [{id:'choir/1', name:'Choir'}], designatedMembers: [{id:'mary', displayName:'Mary'}],
  })
  operationsApi.getArchiveImpact.mockResolvedValue({items:[{kind:'meeting', sourceId:'event', status:'scheduled'}]})
  renderResources('/operations/resources/resource-1')
  expect(await screen.findByRole('link',{name:'Schedule and bookings'})).toHaveAttribute('aria-current','page')
  expect(screen.queryByRole('region',{name:'Resource settings'})).toBeNull()
  await userEvent.click(screen.getByRole('link',{name:'Resource settings'}))
  const settings = within(await screen.findByRole('region',{name:'Resource settings'}))
  expect(await settings.findByRole('link', {name:'Choir'})).toHaveAttribute('href', '/operations/resources/rosters/choir%2F1')
  expect(settings.getByText('North Church')).toBeVisible()
  expect(settings.getByText('Mary')).toBeVisible()
  expect(settings.getByText('sanctuary')).toBeVisible()
  await userEvent.click(settings.getByRole('button', {name:'View affected items (1)'}))
  const dialog = within(await screen.findByRole('dialog'))
  expect(await dialog.findByText('Meeting · Scheduled · event')).toBeVisible()
  expect(dialog.queryByRole('button',{name:/Archive.*Sanctuary/})).toBeNull()
  expect(operationsApi.setOperationsResourceStatus).not.toHaveBeenCalled()
})

it('opens an authorized affected booking by purpose and restores the impact list on Back', async () => {
  const auth = vi.mocked(useAuth).getMockImplementation()!()
  const listResourceReservations = vi.fn().mockResolvedValue([{id:'book-1', resourceId:'resource-1', purpose:'Choir rehearsal'}])
  vi.mocked(useAuth).mockReturnValue({...auth, operationsApi:{...operationsApi, listResourceReservations},
    profile:{permissions:['operations:resources:write','operations:reservations:read']}} as never)
  operationsApi.getArchiveImpact.mockResolvedValue({items:[{kind:'reservation', sourceId:'book-1', status:'approved'}]})
  const router = renderResources('/operations/resources/resource-1?view=settings#archive-impact')
  const dialog = within(await screen.findByRole('dialog'))
  const link = await dialog.findByRole('link',{name:'Choir rehearsal · Confirmed'})
  expect(link).toHaveAttribute('href','/operations/resources/reservations/book-1')
  await userEvent.click(link)
  await act(async () => { await router.navigate(-1) })
  expect(await within(await screen.findByRole('dialog')).findByRole('link',{name:'Choir rehearsal · Confirmed'})).toBeVisible()
  expect(operationsApi.setOperationsResourceStatus).not.toHaveBeenCalled()
})

it('does not request the review badge or offer a roster tab to a resource reader', async () => {
  const listResourceReservations = vi.fn().mockResolvedValue([])
  const auth = vi.mocked(useAuth).getMockImplementation()!()
  vi.mocked(useAuth).mockReturnValue({ ...auth,
    operationsApi: { ...operationsApi, listResourceReservations },
    profile: { permissions: ['operations:resources:read'] },
  } as never)
  renderResources()
  await screen.findByRole('link', { name: 'Sanctuary' })
  const nav = within(screen.getByRole('navigation', { name: 'Venues and vehicles' }))
  expect(nav.queryByRole('link', { name: /Booking review/ })).toBeNull()
  expect(nav.queryByRole('link', { name: 'Shared rosters' })).toBeNull()
  expect(listResourceReservations).not.toHaveBeenCalled()
})

const room = {
  id: 'resource-1', version: 2, kind: 'venue', key: 'classroom', name: 'Classroom',
  timezone: 'Asia/Taipei', visibility: 'internal', status: 'active', reservationEnabled: false,
  approvalMode: 'manual', description: 'Original', locationContentId: 'hall',
} satisfies OperationsResource

async function editFacilities(resource: OperationsResource = room) {
  operationsApi.getOperationsResource.mockResolvedValue(resource)
  renderResources('/operations/resources/resource-1?view=settings')
  await userEvent.click(await screen.findByRole('button', { name: 'Edit booking information' }))
}

it('distinguishes failed and empty resource lists from missing facilities and retries failed detail reads', async () => {
  operationsApi.listOperationsResources.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([])
  const router = renderResources()
  expect(await screen.findByText('Venues and vehicles could not be loaded.')).toBeVisible()
  expect(screen.queryByText('No venues or vehicles yet.')).toBeNull()
  operationsApi.getOperationsResource.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(room)
  await act(() => router.navigate('/operations/resources/resource-1?view=settings'))
  expect(await screen.findByText('Venues and vehicles could not be loaded.')).toBeVisible()
  expect(screen.queryByText('Not provided')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findAllByText('Not provided')).toHaveLength(4)
  await act(() => router.navigate('/operations/resources'))
  expect(await screen.findByText('No venues or vehicles yet.')).toBeVisible()
})

it('saves facilities with the displayed version and requires fresh review of changed public text', async () => {
  await editFacilities()
  const save = screen.getByRole('button', { name: 'Save booking information' })
  expect(save).toBeDisabled()
  await userEvent.type(screen.getByLabelText('Capacity'), '020')
  await userEvent.type(screen.getByLabelText('Public location'), ' 2F ')
  const projector = screen.getByRole('checkbox', { name: 'Projector' })
  projector.focus()
  await userEvent.keyboard(' ')
  expect(projector).toBeChecked()
  const reviewed = screen.getByRole('checkbox', { name: /key locations or access details/ })
  expect(save).toBeDisabled()
  await userEvent.click(reviewed)
  expect(save).toBeEnabled()
  await userEvent.type(screen.getByLabelText('Public usage notes'), 'Reset chairs.')
  expect(reviewed).not.toBeChecked()
  await userEvent.click(reviewed)
  const details = {capacity: 20, locationLabel: '2F', usageNotes: 'Reset chairs.', equipmentCodes: ['projector']}
  operationsApi.updateOperationsResource.mockResolvedValue({...room, ...details, version: 3})
  await userEvent.click(save)
  expect(await screen.findByText('Changes saved.')).toBeVisible()
  expect(operationsApi.updateOperationsResource).toHaveBeenCalledWith(room.id, 2, {
    name: 'Classroom', key: 'classroom', kind: 'venue', visibility: 'internal', timezone: 'Asia/Taipei',
    description: 'Original', locationContentId: 'hall', ...details,
  })
  expect(screen.getByText('Reset chairs.')).toBeVisible()
  expect(screen.getByText('Projector')).toBeVisible()
  expect(screen.getByRole('button', {name: 'Edit booking information'})).toHaveFocus()
})

it('clears facilities explicitly without discarding a separate name draft', async () => {
  await editFacilities({...room, capacity: 25, locationLabel: '2F', usageNotes: 'Clean up.', equipmentCodes: ['audio']})
  await openMetadata()
  await userEvent.type(screen.getByLabelText('Name'), ' B')
  await userEvent.clear(screen.getByLabelText('Capacity'))
  await userEvent.clear(screen.getByLabelText('Public location'))
  await userEvent.clear(screen.getByLabelText('Public usage notes'))
  await userEvent.click(screen.getByRole('checkbox', {name: 'Sound system'}))
  operationsApi.updateOperationsResource.mockResolvedValue({...room, version: 3})
  await userEvent.click(screen.getByRole('button', {name: 'Save booking information'}))
  expect(await screen.findAllByText('Not provided')).toHaveLength(4)
  expect(operationsApi.updateOperationsResource).toHaveBeenCalledWith(room.id, 2, expect.objectContaining({
    capacity: null, locationLabel: '', usageNotes: '', equipmentCodes: [], name: 'Classroom',
  }))
  expect(screen.getByLabelText('Name')).toHaveValue('Classroom B')
})

it('bounds facilities by positive int32 capacity and Unicode code point lengths', async () => {
  await editFacilities()
  const save = screen.getByRole('button', {name: 'Save booking information'})
  const capacity = screen.getByLabelText('Capacity')
  for (const invalid of ['0', '-5', '1.5', '2147483648', '1e2']) {
    await userEvent.clear(capacity)
    await userEvent.type(capacity, invalid)
    expect(capacity).toHaveAttribute('aria-invalid', 'true')
    expect(save).toBeDisabled()
  }
  await userEvent.clear(capacity)
  await userEvent.type(capacity, '2147483647')
  expect(save).toBeEnabled()
  for (const [label, count] of [['Public location', 120], ['Public usage notes', 600]] as const) {
    const field = screen.getByLabelText(label)
    await userEvent.click(field)
    await userEvent.paste('𠮷'.repeat(count))
    expect(field).not.toHaveAttribute('aria-invalid', 'true')
    await userEvent.type(field, 'A')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(save).toBeDisabled()
    await userEvent.clear(field)
  }
  expect(operationsApi.updateOperationsResource).not.toHaveBeenCalled()
})

it('retains facilities on stale version until explicit reload and omits untouched fields', async () => {
  await editFacilities({...room, capacity: 10, equipmentCodes: ['display']})
  const capacity = screen.getByLabelText('Capacity')
  await userEvent.clear(capacity)
  await userEvent.type(capacity, '15')
  operationsApi.updateOperationsResource.mockRejectedValueOnce(new OperationsApiError(412, 'version_mismatch'))
  await userEvent.click(screen.getByRole('button', {name: 'Save booking information'}))
  const reload = await screen.findByRole('button', {name: 'Reload'})
  expect(operationsApi.updateOperationsResource.mock.calls[0][2]).not.toHaveProperty('equipmentCodes')
  expect(capacity).toHaveValue('15')
  await userEvent.click(reload)
  await userEvent.click(screen.getByRole('button', {name: 'Keep editing'}))
  expect(capacity).toHaveValue('15')
  operationsApi.getOperationsResource.mockResolvedValue({...room, capacity: 12, version: 3})
  operationsApi.getResourceReservationSettings.mockResolvedValue({resourceId: room.id, version: 3, enabled: false})
  await userEvent.click(reload)
  await userEvent.click(screen.getByRole('button', {name: 'Discard changes'}))
  expect(await screen.findByText('12')).toBeVisible()
  expect(operationsApi.updateOperationsResource).toHaveBeenCalledTimes(1)
})

it('does not save facilities when a scoped grant has been revoked since opening', async () => {
  vi.mocked(useAuth).mockReturnValue({operationsApi, profile: {permissions: ['operations:resources:read']}} as never)
  await editFacilities({...room, canManage: true})
  await userEvent.type(screen.getByLabelText('Capacity'), '12')
  operationsApi.getOperationsResource.mockResolvedValue(room)
  await userEvent.click(screen.getByRole('button', {name: 'Save booking information'}))
  await waitFor(() => expect(screen.queryByLabelText('Capacity')).toBeNull())
  expect(operationsApi.updateOperationsResource).not.toHaveBeenCalled()
})

it('shows only public text for vehicle facilities and reports an unconfirmed write', async () => {
  const van = {...room, kind: 'vehicle' as const}
  await editFacilities(van)
  expect(screen.queryByLabelText('Capacity')).toBeNull()
  expect(screen.queryByRole('checkbox', {name: 'Projector'})).toBeNull()
  await userEvent.type(screen.getByLabelText('Public location'), 'North')
  await userEvent.click(screen.getByRole('checkbox', {name: /key locations or access details/}))
  operationsApi.updateOperationsResource.mockResolvedValue({...van, version: 3})
  await userEvent.click(screen.getByRole('button', {name: 'Save booking information'}))
  expect(await screen.findByText('Unable to complete this action. Try again.')).toBeVisible()
  expect(screen.getByLabelText('Public location')).toHaveValue('North')
  expect(screen.queryByText('Changes saved.')).toBeNull()
})

it('cancels a pending resource list when navigating away and ignores late rows', async () => {
  const pending = deferred<OperationsResource[]>()
  operationsApi.listOperationsResources.mockReturnValueOnce(pending.promise)
  const router = renderResources()
  await waitFor(() => expect(operationsApi.listOperationsResources).toHaveBeenCalledTimes(1))
  const { signal } = operationsApi.listOperationsResources.mock.calls[0][0]
  expect(signal.aborted).toBe(false)
  await act(async () => { await router.navigate('/operations/resources/reservations/other') })
  expect(signal.aborted).toBe(true)
  await act(async () => { pending.resolve([]); await pending.promise })
  expect(screen.getByText('Booking details')).toBeVisible()
})
