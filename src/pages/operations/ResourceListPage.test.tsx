import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { OperationsApiError } from '@hallelujahhomechurch/operations-client'

import { deferred } from '../../test/deferred'
import { useAuth } from '../../auth/auth-context'
import { ResourceListPage } from './ResourceListPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en', messages: { discardChangesTitle: 'Discard changes?', unsavedChangesDescription: 'Unsaved changes', discardChanges: 'Discard changes', keepEditing: 'Keep editing' } }) }))

const operationsApi = {
  listOperationsResources: vi.fn(), listResourceSchedule: vi.fn(), getOperationOptions: vi.fn(), listChurchUnits: vi.fn(), createOperationsResource: vi.fn(),
  getOperationsResource: vi.fn(), updateOperationsResource: vi.fn(), getResourceReservationSettings: vi.fn(), updateResourceReservationSettings: vi.fn(),
  getResourceMaintenanceBlock: vi.fn(), releaseMaintenanceOccurrence: vi.fn(), listResourceMaintenanceBlocks: vi.fn(), createResourceMaintenanceBlock: vi.fn(), cancelResourceMaintenanceBlock: vi.fn(),
}

beforeEach(() => {
  vi.resetAllMocks()
  operationsApi.listOperationsResources.mockResolvedValue([{ id: 'resource-1', key: 'sanctuary', name: 'Sanctuary', kind: 'venue', timezone: 'Asia/Taipei', visibility: 'public', reservationEnabled: false, status: 'active', version: 1 }])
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
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Configure Sanctuary' }))
  await waitFor(() => expect(operationsApi.getResourceReservationSettings).toHaveBeenCalledWith('resource-1', expect.any(AbortSignal)))
  expect(await screen.findByText('Floor repair')).toBeInTheDocument()

  await userEvent.click(screen.getByLabelText('Reservations enabled'))
  await waitFor(() => expect(operationsApi.updateResourceReservationSettings).toHaveBeenCalledWith('resource-1', 2, true))

  await userEvent.type(screen.getByLabelText('Reason for blocking bookings'), 'Audio wiring')
  await userEvent.type(screen.getByLabelText('Start time'), '2026-09-21T10:00')
  await userEvent.type(screen.getByLabelText('End time'), '2026-09-21T11:00')
  await userEvent.click(screen.getByRole('button', { name: 'Add unavailable period' }))
  await waitFor(() => expect(operationsApi.createResourceMaintenanceBlock).toHaveBeenCalledWith({
    resourceId: 'resource-1', reason: 'Audio wiring', startsAt: '2026-09-21T02:00:00.000Z', endsAt: '2026-09-21T03:00:00.000Z',
  }, expect.any(String)))
})

it('shows maintenance as plain text for a resource reader', async () => {
  const auth = vi.mocked(useAuth).getMockImplementation()!()
  vi.mocked(useAuth).mockReturnValue({ ...auth, profile: { permissions: ['operations:resources:read'] } } as never)
  operationsApi.listResourceSchedule.mockImplementation(async (_id, from) => {
    const start = Date.parse(from) + 3_600_000
    return { items: [{ kind: 'maintenance', sourceId: 'block-1', startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString() }] }
  })
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Sanctuary' }))
  const dialog = await screen.findByRole('dialog', { name: 'Sanctuary' })
  expect(await within(dialog).findByText(/Blocked · One time/)).toBeVisible()
  expect(within(dialog).queryByRole('button', { name: /Blocked · One time/ })).toBeNull()
})

it('creates an independent venue without loading unit options', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  expect(await screen.findByText('Sanctuary')).toBeInTheDocument()
  expect(operationsApi.listChurchUnits).not.toHaveBeenCalled()
  expect(operationsApi.getOperationOptions).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Add venue or vehicle' }))
  await userEvent.type(screen.getByLabelText('Key'), 'classroom')
  await userEvent.type(screen.getByLabelText('Name'), 'Classroom')
  expect(screen.queryByLabelText('Organization unit')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Create venue or vehicle' }))
  await waitFor(() => expect(operationsApi.createOperationsResource).toHaveBeenCalledWith(expect.objectContaining({ key: 'classroom', name: 'Classroom' }), expect.any(String)))
})

it('protects unfinished maintenance without guarding immediately persisted settings', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Configure Sanctuary' }))
  await screen.findByLabelText('Reason for blocking bookings')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Reservations enabled' }))
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
  await userEvent.type(screen.getByLabelText('Reason for blocking bookings'), 'Unfinished')
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
})

it('confirms cancellation of a new resource and clears only its draft', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add venue or vehicle' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Draft resource')
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Draft resource')
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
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
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  const first = await screen.findByRole('button', { name: 'Configure Sanctuary' })
  first.focus()
  await user.keyboard('{Enter}')
  expect(screen.getByRole('dialog', { name: 'Sanctuary' })).toBeInTheDocument()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(first).toHaveFocus())

  await user.click(screen.getByRole('button', { name: 'Configure Classroom' }))
  const room = await screen.findByRole('dialog', { name: 'Classroom' })
  const toggle = await within(room).findByRole('checkbox', { name: 'Reservations enabled' })
  await act(async () => {
    oldSettings.resolve({ resourceId: 'resource-1', enabled: false, version: 2 })
    oldMaintenance.resolve([{ id: 'maintenance-1', resourceId: 'resource-1', reason: 'Floor repair' }])
  })
  expect(toggle).toBeChecked()
  expect(within(room).queryByText('Floor repair')).not.toBeInTheDocument()
  await user.click(toggle)
  await waitFor(() => expect(operationsApi.updateResourceReservationSettings).toHaveBeenCalledWith('resource-2', 7, false))
  expect(await within(room).findByText('Changes saved.')).toBeInTheDocument()
})

it('preserves the maintenance draft after a conflict and displays progress and success', async () => {
  const request = deferred<unknown>()
  operationsApi.createResourceMaintenanceBlock.mockReturnValueOnce(request.promise)
    .mockResolvedValueOnce({ id: 'new-block', resourceId: 'resource-1', reason: 'Wiring', startsAt: '2026-09-21T10:00:00Z', endsAt: '2026-09-21T11:00:00Z', status: 'active', version: 1 })
  const user = userEvent.setup()
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  await user.click(await screen.findByRole('button', { name: 'Configure Sanctuary' }))
  await user.type(await screen.findByLabelText('Reason for blocking bookings'), 'Wiring')
  await user.type(screen.getByLabelText('Start time'), '2026-09-21T10:00')
  await user.type(screen.getByLabelText('End time'), '2026-09-21T11:00')
  const submit = screen.getByRole('button', { name: 'Add unavailable period' })
  await user.click(submit)
  expect(submit).toBeDisabled()
  expect(screen.getByText('Submitting…')).toBeInTheDocument()
  await act(async () => request.reject(new OperationsApiError(409, 'resource_time_conflict')))
  expect(await screen.findByRole('alert')).toHaveTextContent('This change conflicts')
  expect(screen.getByLabelText('Reason for blocking bookings')).toHaveValue('Wiring')
  await user.click(submit)
  expect(await screen.findByText('Changes saved.')).toBeInTheDocument()
  expect(screen.getByLabelText('Reason for blocking bookings')).toHaveValue('')
})

it('preserves a failed resource creation and reuses its idempotency key on retry', async () => {
  operationsApi.createOperationsResource.mockRejectedValueOnce(new OperationsApiError(503, 'unavailable'))
  const user = userEvent.setup()
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  await user.click(await screen.findByRole('button', { name: 'Add venue or vehicle' }))
  await user.type(screen.getByLabelText('Key'), 'classroom')
  await user.type(screen.getByLabelText('Name'), 'Classroom')
  expect(screen.queryByLabelText('Organization unit')).not.toBeInTheDocument()
  const create = screen.getByRole('button', { name: 'Create venue or vehicle' })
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
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  await user.click(await screen.findByRole('button', { name: 'Configure Sanctuary' }))
  const room = screen.getByRole('dialog', { name: 'Sanctuary' })
  const cancel = await within(room).findByRole('button', { name: 'Cancel Last maintenance window' })
  await user.click(cancel)
  const conflict = await within(room).findByRole('alert')
  expect(conflict).toHaveTextContent('This change conflicts')
  expect(conflict.closest('.operations-resource-settings-body')).toBeNull()
  await user.click(cancel)
  const saved = await within(room).findByText('Changes saved.')
  expect(saved.closest('.operations-resource-settings-body')).toBeNull()
  expect(within(room).queryByRole('button', { name: 'Cancel Last maintenance window' })).not.toBeInTheDocument()
})

it('configures instant booking separately from opening reservations', async () => {
  operationsApi.getResourceReservationSettings.mockResolvedValue({ resourceId: 'resource-1', enabled: true, approvalMode: 'manual', version: 2 })
  operationsApi.updateResourceReservationSettings.mockResolvedValue({ resourceId: 'resource-1', enabled: true, approvalMode: 'automatic', version: 3 })
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Configure Sanctuary' }))
  await userEvent.click(await screen.findByRole('radio', { name: 'Confirm when available' }))
  expect(operationsApi.updateResourceReservationSettings).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Save approval policy' }))
  await waitFor(() => expect(operationsApi.updateResourceReservationSettings).toHaveBeenCalledWith('resource-1', 2, true, 'automatic'))
})

it('creates a vehicle as a vehicle', async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add venue or vehicle' }))
  await userEvent.click(screen.getByRole('radio', { name: 'Vehicle' }))
  await userEvent.type(screen.getByLabelText('Key'), 'gospel-van')
  await userEvent.type(screen.getByLabelText('Name'), 'Gospel van')
  expect(screen.queryByLabelText('Organization unit')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Create venue or vehicle' }))
  await waitFor(() => expect(operationsApi.createOperationsResource).toHaveBeenCalledWith(expect.objectContaining({ kind: 'vehicle' }), expect.any(String)))
})

it('saves a designated audience and a selected member without changing approval policy', async () => {
  const policy = {resourceId:'resource-1',enabled:false,approvalMode:'manual',audience:'members',nonmemberLimit:2,designatedMemberIds:[],version:3}
  operationsApi.getResourceReservationSettings.mockImplementation(async (_id, _signal, search) => search
    ? {...policy,candidates:[{id:'member-1',displayName:'Mary'}]} : policy)
  operationsApi.updateResourceReservationSettings.mockResolvedValue({...policy,audience:'designated',version:4,designatedMemberIds:['member-1'],designatedMembers:[{id:'member-1',displayName:'Mary'}]})
  render(<RouterProvider router={createMemoryRouter([{path:'*',element:<ResourceListPage />}])}/>)
  await userEvent.click(await screen.findByRole('button',{name:'Configure Sanctuary'}))
  await userEvent.click(await screen.findByLabelText('Designated members'))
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
  render(<RouterProvider router={createMemoryRouter([{path:'*',element:<ResourceListPage/>}])}/>)
  await userEvent.click(await screen.findByRole('button',{name:'Configure Classroom'}))
  expect(await screen.findByLabelText('Everyone, including visitors')).toBeDisabled()
  await userEvent.click(screen.getByRole('button',{name:'Make public to allow visitor bookings'}))
  await waitFor(() => expect(screen.getByLabelText('Everyone, including visitors')).toBeEnabled())
  expect(operationsApi.updateOperationsResource).toHaveBeenCalledWith(item.id,3,expect.objectContaining({visibility:'public',description:item.description,locationContentId:item.locationContentId}))
  expect(operationsApi.updateResourceReservationSettings).not.toHaveBeenCalled()
})

it('keeps separate weekly rules for a resource, shows Taipei weekdays across midnight, and cancels only the selected series', async () => {
  const user = userEvent.setup()
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  await user.click(await screen.findByRole('button', { name: 'Configure Sanctuary' }))
  const form = await screen.findByRole('form', { name: 'Unavailable periods' })
  const addRule = async (reason: string, start: string, end: string) => {
    await user.click(within(form).getByRole('radio', { name: 'Weekly' }))
    const starts = within(form).getByLabelText('First occurrence starts')
    expect(starts).toHaveAccessibleDescription(/Taipei time.*every week until cancelled/)
    await user.type(within(form).getByLabelText('Reason for blocking bookings'), reason)
    fireEvent.change(starts, { target: { value: start } })
    fireEvent.change(within(form).getByLabelText('First occurrence ends'), { target: { value: end } })
    await user.click(within(form).getByRole('button', { name: 'Add unavailable period' }))
    await screen.findByRole('button', { name: `Cancel weekly series ${reason}` })
  }
  await addRule('Overnight', '2026-12-05T23:30', '2026-12-06T01:00')
  await addRule('Afternoon', '2026-12-06T14:00', '2026-12-06T17:00')
  const overnight = screen.getByRole('button', { name: 'Cancel weekly series Overnight' })
  expect(overnight).toHaveAccessibleDescription(/Weekly.*Saturday.*23:30.*Sunday.*01:00.*First occurrence Dec 5, 2026.*Asia\/Taipei/)
  expect(operationsApi.createResourceMaintenanceBlock).toHaveBeenCalledWith({
    resourceId: 'resource-1', reason: 'Overnight', startsAt: '2026-12-05T15:30:00.000Z', endsAt: '2026-12-05T17:00:00.000Z', recurrence: 'weekly',
  }, expect.any(String))
  const first = await operationsApi.createResourceMaintenanceBlock.mock.results[0].value
  operationsApi.cancelResourceMaintenanceBlock.mockResolvedValueOnce({...first, status: 'cancelled', version: 2})
  await user.click(overnight)
  expect(operationsApi.cancelResourceMaintenanceBlock).toHaveBeenCalledWith(first.id, 1)
  expect(screen.getByText('Cancelled')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Cancel weekly series Afternoon' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Cancel Floor repair' })).toBeInTheDocument()
})

it('rejects a zero-length or 24-hour weekly interval and keeps a valid multi-day one-time interval', async () => {
  const user = userEvent.setup()
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <ResourceListPage /> }])} />)
  await user.click(await screen.findByRole('button', { name: 'Configure Sanctuary' }))
  await user.click(await screen.findByRole('radio', { name: 'Weekly' }))
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
  await user.type(screen.getByLabelText('Reason for blocking bookings'), 'Cleaning')
  fireEvent.change(screen.getByLabelText('First occurrence starts'), { target: { value: '2026-12-05T10:00' } })
  const ends = screen.getByLabelText('First occurrence ends')
  const submit = screen.getByRole('button', { name: 'Add unavailable period' })
  for (const value of ['2026-12-05T10:00', '2026-12-06T10:00']) {
    fireEvent.change(ends, { target: { value } })
    await user.click(submit)
    expect(ends).toHaveFocus()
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
  render(<RouterProvider router={createMemoryRouter([{path:'*',element:<ResourceListPage/>}])}/>)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', {name:'Configure Sanctuary'}))
  await user.click(await screen.findByText('Open one occurrence'))
  const date = screen.getByLabelText('Date to open (Taipei time)')
  expect(date).toHaveValue('2099-01-04')
  ;(date as HTMLInputElement).value = '2099-01-18' // A native picker can commit its visible value immediately before submit.
  const apply = screen.getByRole('button',{name:'Open this occurrence'})
  await user.click(apply)
  expect(operationsApi.releaseMaintenanceOccurrence).toHaveBeenCalledWith('weekly',1,'2099-01-18')
  expect(apply).toBeDisabled()
  expect(screen.getByRole('alert')).toHaveTextContent('This item changed')
  await user.click(screen.getByRole('button',{name:'Reload'}))
  expect(operationsApi.getResourceMaintenanceBlock).toHaveBeenCalledWith('weekly')
  expect(screen.getByText(/Dates already opened.*2099-01-11/)).toBeInTheDocument()
  expect(date).toHaveValue('2099-01-18')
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
  render(<RouterProvider router={createMemoryRouter([{path:'*',element:<ResourceListPage/>}])}/>)
  await userEvent.click(await screen.findByRole('button',{name:'Configure Sanctuary'}))
  expect(await screen.findByLabelText('Reservations enabled')).toBeEnabled()
  expect(screen.queryByRole('button',{name:'Configure Other venue'})).not.toBeInTheDocument()
  expect(screen.queryByRole('button',{name:'Add venue or vehicle'})).not.toBeInTheDocument()
})

it('requires a fresh audience choice when replacing a restricted booking church', async () => {
  operationsApi.getResourceReservationSettings.mockResolvedValue({resourceId:'resource-1', enabled:true, version:3, audience:'church_members', bookingChurchId:'a', approvalMode:'manual', churchOptions:[{id:'a',name:'First Church'},{id:'b',name:'Second Church'}]})
  render(<RouterProvider router={createMemoryRouter([{path:'*',element:<ResourceListPage/>}])}/>)
  await userEvent.click(await screen.findByRole('button',{name:'Configure Sanctuary'}))
  expect(await screen.findByRole('radio',{name:'Active members of First Church'})).toBeChecked()
  await userEvent.selectOptions(screen.getByLabelText('Church (optional)'), 'b')
  const save = screen.getByRole('button',{name:'Save booking settings'})
  expect(save).toBeDisabled()
  expect(screen.getByRole('radio',{name:'Active members of Second Church'})).not.toBeChecked()
  await userEvent.click(screen.getByRole('radio',{name:'Active members of Second Church'}))
  await userEvent.click(save)
  expect(operationsApi.updateResourceReservationSettings).toHaveBeenCalledWith('resource-1',3,true,'manual',{bookingChurchId:'b',audience:'church_members'})
})
