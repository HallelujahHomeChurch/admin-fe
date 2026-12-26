import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useLocale } from '../../preferences/locale-context'
import { MeetingEditorPage } from './MeetingEditorPage'
import { useAuth } from '../../auth/auth-context'
import { CmsApiError } from '../../lib/cms-api'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({
  useLocale: vi.fn(() => ({ locale:'en', messages: new Proxy({}, { get: (_target, key) => String(key) }) })),
}))

const meeting = {
  id: 'meeting-1', key: 'sunday', name: 'Sunday Service', description: 'Weekly worship', churchUnitId: 'unit-1', venueResourceId: 'venue-1', timezone: 'Asia/Taipei',
  schedule: { type: 'weekly' as const, daysOfWeek: [0], startTime: '10:00' }, durationMinutes: 90, visibility: 'public' as const, status: 'active' as const, version: 3,
  nextOccurrence: { startsAt: '2026-09-13T02:00:00Z' }, collectionIds: ['collection-1'], overrides: [{ meetingId: 'meeting-1', occurrenceDate: '2026-09-06', cancelled: true, reason: 'Typhoon', version: 1 }],
}
const api = {
  getMeeting: vi.fn(), getOperationOptions: vi.fn(), listChurchUnits: vi.fn(), listOperationsResources: vi.fn(), listPublicMeetings: vi.fn(),
  createMeeting: vi.fn(), updateMeeting: vi.fn(), replaceMeetingCollectionBindings: vi.fn(),
  putMeetingOccurrenceOverride: vi.fn(), deleteMeetingOccurrenceOverride: vi.fn(), setMeetingStatus: vi.fn(),
  createChurchUnit: vi.fn(), createOperationsResource: vi.fn(),
}

describe('MeetingEditorPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()

    api.getMeeting.mockResolvedValue(structuredClone(meeting))
    api.getOperationOptions.mockResolvedValue({
      orgUnits: [{ id: 'unit-1', kind: 'church', name: 'Main Church', status: 'active', version: 1 }],
      resources: [{ id: 'venue-1', key: 'sanctuary', name: 'Sanctuary', kind: 'venue', timezone: 'Asia/Taipei', visibility: 'public', reservationEnabled: false, status: 'active', version: 1 }],
    })
    api.listPublicMeetings.mockResolvedValue([{ key: 'sunday', name: 'Sunday Service', timezone: 'Asia/Taipei', schedule: meeting.schedule, durationMinutes: 90, nextOccurrence: { occurrenceId: 'occurrence-1', meetingKey: 'sunday', startsAt: '2026-09-13T02:00:00Z', endsAt: '2026-09-13T03:30:00Z', status: 'scheduled' } }])
    api.updateMeeting.mockResolvedValue({ ...meeting, version: 4 })
    api.replaceMeetingCollectionBindings.mockResolvedValue({ ...meeting, version: 5 })
    api.putMeetingOccurrenceOverride.mockResolvedValue({ meetingId: meeting.id, occurrenceDate: '2026-09-13', cancelled: true, version: 1 })
    api.deleteMeetingOccurrenceOverride.mockResolvedValue({ ...meeting, version: 4 })
    api.setMeetingStatus.mockResolvedValue({ ...meeting, status: 'paused', version: 4 })
    api.createChurchUnit.mockResolvedValue({ id: 'unit-2', key: 'branch', name: 'Branch Church', status: 'active', version: 1 })
    api.createOperationsResource.mockResolvedValue({ id: 'venue-2', key: 'hall', name: 'Hall', kind: 'venue', timezone: 'Asia/Taipei', visibility: 'public', reservationEnabled: false, status: 'active', version: 1 })
    vi.mocked(useAuth).mockReturnValue({ operationsApi: api, operationsAccess: { status: 'available', snapshot: { orgRoles: [], responsibilities: [] } }, profile: { permissions: ['operations:meetings:read', 'operations:meetings:write'] } } as never)
  })

  it('edits meeting fields without reading or replacing media bindings', async () => {
    renderEditor()

    expect(await screen.findByRole('heading', { name: 'Sunday Service' })).toBeInTheDocument()
    expect(screen.getByLabelText('meetingKey')).toHaveValue('sunday')
    expect(screen.getByLabelText('meetingScheduleType')).toHaveClass('hhc-select__trigger')
    expect(screen.getByLabelText('meetingScheduleType')).toHaveTextContent('weeklySchedule')
    expect(screen.getByLabelText('meetingStartTime')).toHaveAttribute('type', 'time')
    expect(screen.getByLabelText('meetingTimezone')).toHaveValue('Asia/Taipei')
    expect(screen.getByLabelText('weekdaySunday')).toBeChecked()
    expect(screen.queryByText('lineMediaCollections')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'createChurchUnit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'createVenue' })).not.toBeInTheDocument()
    expect(api.listPublicMeetings).not.toHaveBeenCalled()
    expect(api.listChurchUnits).not.toHaveBeenCalled()
    expect(api.listOperationsResources).not.toHaveBeenCalled()
    for (const hidden of ['cron', 'RRULE', 'queue', 'scanner', 'replica', 'lease', 'polling']) expect(screen.queryByText(hidden, { exact: false })).not.toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText('meetingName'))
    await userEvent.type(screen.getByLabelText('meetingName'), 'Updated Service')
    await userEvent.click(screen.getByRole('button', { name: 'saveMeeting' }))

    await waitFor(() => expect(api.updateMeeting).toHaveBeenCalledWith('meeting-1', 3, expect.objectContaining({ name: 'Updated Service' })))
    expect(api.replaceMeetingCollectionBindings).not.toHaveBeenCalled()
  })

  it('changes, cancels, and restores one occurrence', async () => {
    renderEditor()
    await screen.findByRole('heading', { name: 'Sunday Service' })

    await userEvent.click(screen.getByRole('button', { name: 'changeOccurrence' }))
    const dialog = screen.getByRole('dialog', { name: 'changeOccurrence' })
    expect(within(dialog).getByRole('button', {name:/occurrenceDate/})).toBeInTheDocument()
    expect(within(dialog).getByLabelText('occurrenceStartsAt')).toHaveAttribute('type', 'datetime-local')
    expect(within(dialog).getByLabelText('End time')).toHaveValue('2026-09-13T11:30')
    expect(within(dialog).getByLabelText('occurrenceVenue')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('occurrenceReason')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'cancelOccurrence' }))
    await waitFor(() => expect(api.putMeetingOccurrenceOverride).toHaveBeenCalledWith('meeting-1', '2026-09-13', 3, expect.objectContaining({ cancelled: true })))

    await userEvent.click(screen.getByRole('button', { name: 'changeOccurrence' }))
    const changeDialog = screen.getByRole('dialog', { name: 'changeOccurrence' })
    await userEvent.click(within(changeDialog).getByRole('button',{name:/occurrenceDate/}))
    await userEvent.click(await screen.findByRole('button',{name:/September 20, 2026/}))
    await userEvent.type(within(changeDialog).getByLabelText('occurrenceReason'), 'Guest service')
    await userEvent.click(within(changeDialog).getByRole('button', { name: 'saveOccurrence' }))
    await waitFor(() => expect(api.putMeetingOccurrenceOverride).toHaveBeenCalledWith('meeting-1', '2026-09-20', 3, { cancelled: false, reason: 'Guest service' }))

    await userEvent.click(screen.getByRole('button', { name: 'restoreOccurrence 2026-09-06' }))
    await waitFor(() => expect(api.deleteMeetingOccurrenceOverride).toHaveBeenCalledWith('meeting-1', '2026-09-06', 3))
  })

  it('previews three places in Taipei time and preserves a rejected single-occurrence edit', async () => {
    const rooms = [{id:'venue-1',name:'Hall'},{id:'class',name:'Classroom'},{id:'dance',name:'Dance room'}].map(item => ({...item,kind:'venue'}))
    api.getOperationOptions.mockResolvedValue({orgUnits:[],resources:rooms})
    api.getMeeting.mockResolvedValue({...meeting,additionalVenueResourceIds:['class','dance']})
    api.putMeetingOccurrenceOverride.mockRejectedValueOnce({status:409,resourceId:'dance',startsAt:'2026-09-13T06:00:00Z',endsAt:'2026-09-13T07:30:00Z'})
    renderEditor()
    await userEvent.click(await screen.findByRole('button',{name:'changeOccurrence'}))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('occurrenceStartsAt'),{target:{value:'2026-09-13T14:00'}})
    expect(within(dialog).getAllByText(/Hall · Classroom · Dance room/)).toHaveLength(2)
    const filter = within(dialog).getByRole('searchbox')
    await userEvent.type(filter, 'class{Enter}')
    expect(within(dialog).queryByRole('checkbox',{name:'Dance room'})).toBeNull()
    await userEvent.click(within(dialog).getByRole('button',{name:'clearSearch'}))
    expect(within(dialog).getByRole('checkbox',{name:'Dance room'})).toBeChecked()
    expect(api.putMeetingOccurrenceOverride).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button',{name:'saveOccurrence'}))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Dance room 2026-09-13 14:00')
    await userEvent.click(within(dialog).getByRole('checkbox',{name:'Dance room'}))
    await userEvent.click(within(dialog).getByRole('button',{name:'saveOccurrence'}))
    expect(api.putMeetingOccurrenceOverride).toHaveBeenLastCalledWith(meeting.id,'2026-09-13',3,{cancelled:false,startsAt:'2026-09-13T06:00:00.000Z',additionalVenueResourceIds:['class']})
    expect(api.updateMeeting).not.toHaveBeenCalled()
  })

  it('edits a moved occurrence by its original civil date after it crosses midnight', async () => {
    const moved = {occurrenceDate:'2026-09-13',startsAt:'2026-09-13T16:30:00Z'}
    api.getMeeting.mockResolvedValue({...meeting,nextOccurrence:moved,overrides:[{...moved,cancelled:false,meetingId:meeting.id,version:1}]})
    renderEditor()
    await userEvent.click(await screen.findByRole('button',{name:'changeOccurrence'}))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('occurrenceStartsAt')).toHaveValue('2026-09-14T00:30')
    expect(within(dialog).getByLabelText('End time')).toHaveValue('2026-09-14T02:00')
    fireEvent.change(within(dialog).getByLabelText('End time'),{target:{value:'2026-09-14T01:00'}})
    await userEvent.click(within(dialog).getByRole('button',{name:'saveOccurrence'}))
    expect(api.putMeetingOccurrenceOverride).toHaveBeenCalledWith(meeting.id,'2026-09-13',3,expect.objectContaining({durationMinutes:30}))
  })

  it('offers a focused reload after an optimistic version conflict', async () => {
    api.updateMeeting.mockRejectedValueOnce(new CmsApiError(412, 'version_mismatch', 'conflict'))
    renderEditor()
    await screen.findByRole('heading', { name: 'Sunday Service' })

    await userEvent.clear(screen.getByLabelText('meetingName'))
    await userEvent.type(screen.getByLabelText('meetingName'), 'Concurrent change')
    await userEvent.click(screen.getByRole('button', { name: 'saveMeeting' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('meetingVersionConflict')
    await userEvent.click(within(alert).getByRole('button', { name: 'reloadMeeting' }))
    await userEvent.click(screen.getByRole('button', { name: 'discardChanges' }))
    await waitFor(() => expect(api.getMeeting).toHaveBeenCalledTimes(2))
    expect(screen.getByLabelText('meetingName')).toHaveFocus()
  })

  it('switches to a one-time schedule and exposes reversible status actions', async () => {
    renderEditor()
    await screen.findByRole('heading', { name: 'Sunday Service' })

    await userEvent.click(screen.getByLabelText('meetingScheduleType'))
    await userEvent.click(await screen.findByRole('option', { name: 'oneTimeSchedule' }))
    expect(screen.getByLabelText('meetingStartsAt')).toHaveAttribute('type', 'datetime-local')
    await userEvent.type(screen.getByLabelText('meetingStartsAt'), '2026-09-12T19:00')
    await userEvent.click(screen.getByRole('button', { name: 'pauseMeeting' }))

    await waitFor(() => expect(api.setMeetingStatus).toHaveBeenCalledWith('meeting-1', 3, 'pause'))
    expect(screen.getByRole('button', { name: 'archiveMeeting' })).toBeInTheDocument()
  })

  it('creates church units and venues in compact focused dialogs', async () => {
    vi.mocked(useAuth).mockReturnValue({ operationsApi: api, operationsAccess: { status: 'available', snapshot: { orgRoles: [], responsibilities: [] } }, profile: { permissions: ['operations:meetings:read', 'operations:meetings:write', 'operations:resources:write', 'memberships:manage'] } } as never)
    renderEditor()
    await screen.findByRole('heading', { name: 'Sunday Service' })

    await userEvent.click(screen.getByRole('button', { name: 'createChurchUnit' }))
    let dialog = screen.getByRole('dialog', { name: 'createChurchUnit' })
    api.getMeeting.mockResolvedValue({...meeting,version:9})
    const unitName = within(dialog).getByLabelText('name')
    expect(unitName).toHaveFocus()
    await userEvent.type(unitName, 'Branch Church')
    await userEvent.click(within(dialog).getByRole('button', { name: 'create' }))
    await waitFor(() => expect(api.createChurchUnit).toHaveBeenCalledWith({ kind: 'church', name: 'Branch Church' }, expect.any(String)))

    await userEvent.click(screen.getByRole('button', { name: 'createVenue' }))
    dialog = screen.getByRole('dialog', { name: 'createVenue' })
    expect(within(dialog).queryByLabelText('churchUnit')).not.toBeInTheDocument()
    expect(dialog).toHaveTextContent('visibility · publicVisibility')
    const venueKey = within(dialog).getByText('stableKey').closest('label')!.querySelector('input')!
    expect(venueKey).toHaveFocus()
    await userEvent.type(venueKey, 'hall')
    await userEvent.type(within(dialog).getByText('name').closest('label')!.querySelector('input')!, 'Hall')
    await userEvent.click(within(dialog).getByRole('button', { name: 'create' }))
    await waitFor(() => expect(api.createOperationsResource).toHaveBeenCalledWith({ key: 'hall', name: 'Hall', kind: 'venue', timezone: 'Asia/Taipei', visibility: 'public' }, expect.any(String)))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(api.getMeeting).toHaveBeenCalledTimes(1)
    api.updateMeeting.mockRejectedValueOnce(new CmsApiError(412,'version_mismatch','conflict'))
    await userEvent.click(screen.getByRole('button', { name: 'saveMeeting' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('meetingVersionConflict')
    await waitFor(() => expect(api.updateMeeting).toHaveBeenCalledWith(meeting.id, 3, expect.objectContaining({ churchUnitId: 'unit-2', venueResourceId: 'venue-2' })))
  })
  it('rechecks options after ambiguous creation without replaying the write or refreshing the parent', async () => {
    vi.mocked(useAuth).mockReturnValue({ operationsApi: api, profile: {permissions:['operations:meetings:write','memberships:manage']} } as never)
    renderEditor()
    await userEvent.type(await screen.findByLabelText('meetingName'), ' draft')
    expect(screen.queryByRole('button',{name:'createVenue'})).toBeNull()
    await userEvent.click(screen.getByRole('button',{name:'createChurchUnit'}))
    const form = within(screen.getByRole('dialog'))
    await userEvent.type(form.getByLabelText('name'), 'Branch')
    api.createChurchUnit.mockRejectedValueOnce(new Error())
    await userEvent.click(form.getByRole('button',{name:'create'}))
    expect(await form.findByRole('alert')).toHaveTextContent(/not confirmed/)
    expect(form.getByLabelText('name')).toHaveValue('Branch')
    api.getOperationOptions.mockRejectedValueOnce(new Error())
    await userEvent.click(form.getByRole('button',{name:'Refresh options'}))
    expect(await form.findByRole('alert')).toHaveTextContent(/Unable to load/)
    await userEvent.click(form.getByRole('button',{name:'Refresh options'}))
    await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.createChurchUnit).toHaveBeenCalledTimes(1)
    expect(api.getMeeting).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('meetingName')).toHaveValue('Sunday Service draft')
  })
it('protects meeting edits until the original value is restored', async () => {
  renderEditor()
  const name = await screen.findByLabelText('meetingName')
  await userEvent.type(name, ' draft')
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
  await userEvent.clear(name)
  await userEvent.type(name, 'Sunday Service')
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
})

it('blocks leaving a meeting draft and preserves it when navigation is cancelled', async () => {
  renderEditor()
  await userEvent.type(await screen.findByLabelText('meetingName'), ' draft')
  await userEvent.click(screen.getByRole('link', { name: 'back' }))
  await userEvent.click(screen.getByRole('button', { name: 'keepEditing' }))
  expect(screen.getByLabelText('meetingName')).toHaveValue('Sunday Service draft')
  await userEvent.click(screen.getByRole('link', { name: 'back' }))
  await userEvent.click(screen.getByRole('button', { name: 'discardChanges' }))
  expect(await screen.findByRole('heading', { name: 'meetingList' })).toBeInTheDocument()
})

it('preserves a meeting draft when locale error copy changes', async () => {
  const view = renderEditor()
  await userEvent.type(await screen.findByLabelText('meetingName'), ' draft')
  vi.mocked(useLocale).mockReturnValue({ locale:'en', messages: new Proxy({}, { get: (_target, key) => key === 'loadMeetingError' ? 'Translated error' : String(key) }) } as never)
  view.rerender(<RouterProvider router={view.router} />)
  await userEvent.type(screen.getByLabelText('meetingName'), '!')
  await waitFor(() => expect(screen.getByLabelText('meetingName')).toHaveValue('Sunday Service draft!'))
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
  expect(api.getMeeting).toHaveBeenCalledTimes(1)
})

})

function renderEditor() {
  const router = createMemoryRouter([
    { path: '/operations/meetings/:meetingId', element: <MeetingEditorPage /> },
    { path: '/operations/meetings', element: <h1>meetingList</h1> },
  ], { initialEntries: ['/operations/meetings/meeting-1'] })
  return { ...render(<RouterProvider router={router} />), router }
}
