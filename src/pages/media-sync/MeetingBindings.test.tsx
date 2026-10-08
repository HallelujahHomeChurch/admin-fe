import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { MeetingBindings } from './MeetingBindings'
import { useAuth } from '../../auth/auth-context'
vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ messages: new Proxy({}, { get: (_, key) => String(key) }) }) }))
const meeting = { id: 'm1', name: 'Sunday', version: 3, collectionIds: ['other'], status: 'active', nextOccurrence: { startsAt: '2026-10-11T02:00:00Z', endsAt: '2026-10-11T04:00:00Z', status: 'scheduled' } }
const api = { listMeetings: vi.fn(), getMeeting: vi.fn(), replaceMeetingCollectionBindings: vi.fn() }
beforeEach(() => {
  vi.resetAllMocks()
  api.listMeetings.mockResolvedValue([meeting])
  api.getMeeting.mockResolvedValue(meeting)
  api.replaceMeetingCollectionBindings.mockResolvedValue({ ...meeting, version: 4, collectionIds: ['other', 'current'] })
  vi.mocked(useAuth).mockReturnValue({ operationsApi: api, profile: { permissions: ['operations:meetings:write'] }, operationsAccess: { status: 'unavailable' } } as never)
})
it('adds and removes only the current collection using a fresh version', async () => {
  render(<MemoryRouter><MeetingBindings collectionId="current" /></MemoryRouter>)
  await userEvent.click(await screen.findByRole('button', { name: 'meetings: meetings' }))
  await userEvent.click(await screen.findByRole('option', { name: 'Sunday' }))
  await waitFor(() => expect(api.replaceMeetingCollectionBindings).toHaveBeenCalledWith('m1', 3, ['other', 'current']))
  expect(await screen.findByRole('button', { name: 'remove Sunday' })).toBeInTheDocument()
  expect(screen.getByText(/mediaSyncQuickWindow/)).toBeInTheDocument()
  api.getMeeting.mockResolvedValue({ ...meeting, version: 5, collectionIds: ['other', 'new-other', 'current'] })
  api.replaceMeetingCollectionBindings.mockResolvedValue({ ...meeting, version: 6, collectionIds: ['other', 'new-other'] })
  await userEvent.click(screen.getByRole('button', { name: 'remove Sunday' }))
  await waitFor(() => expect(api.replaceMeetingCollectionBindings).toHaveBeenLastCalledWith('m1', 5, ['other', 'new-other']))
})
it('keeps confirmed selection and reports a version conflict', async () => {
  api.replaceMeetingCollectionBindings.mockRejectedValue({ status: 412 })
  render(<MemoryRouter><MeetingBindings collectionId="current" /></MemoryRouter>)
  await userEvent.click(await screen.findByRole('button', { name: 'meetings: meetings' }))
  await userEvent.click(await screen.findByRole('option', { name: 'Sunday' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('meetingVersionConflict')
  expect(screen.queryByRole('button', { name: 'remove Sunday' })).not.toBeInTheDocument()
})
it('does not allow binding edits without meeting write access', async () => {
  vi.mocked(useAuth).mockReturnValue({ operationsApi: api, profile: { permissions: [] }, operationsAccess: { status: 'unavailable' } } as never)
  render(<MemoryRouter><MeetingBindings collectionId="current" /></MemoryRouter>)
  await userEvent.click(await screen.findByRole('button', { name: 'meetings: meetings' }))
  expect(await screen.findByRole('option', { name: 'Sunday' })).toHaveAttribute('aria-disabled', 'true')
})
it('limits scoped managers to their unit and descendants', async () => {
  vi.mocked(useAuth).mockReturnValue({ operationsApi: api, profile: { permissions: ['operations:meetings:read'] }, operationsAccess: { status: 'available', snapshot: { orgRoles: [{ role: 'meeting_manager', orgUnit: { id: 'unit-a' } }] } } } as never)
  api.listMeetings.mockResolvedValue([{...meeting, churchUnitId:'unit-b'}, {...meeting,id:'m2',name:'Child',churchUnitId:'child-a'}])
  api.getMeeting.mockImplementation(async (id: string) => ({...meeting, id, name: id === 'm1' ? 'Sunday' : 'Child', churchUnitId: id === 'm1' ? 'unit-b' : 'child-a'}))
  Object.assign(api, { getOperationOptions: vi.fn().mockResolvedValue({orgUnits:[{id:'unit-a'}, {id:'unit-b'}, {id:'child-a',parentId:'unit-a'}]}) })
  render(<MemoryRouter><MeetingBindings collectionId="current" /></MemoryRouter>)
  await userEvent.click(await screen.findByRole('button', { name: 'meetings: meetings' }))
  expect(await screen.findByRole('option', {name:'Sunday'})).toHaveAttribute('aria-disabled', 'true')
  expect(screen.getByRole('option', {name:'Child'})).not.toHaveAttribute('aria-disabled', 'true')
})

it('searches a dropdown, keeps compact name-only chips and shows one folder window', async () => {
  const later = { ...meeting, id: 'm2', name: 'Evening', collectionIds: ['current'], nextOccurrence: { ...meeting.nextOccurrence, startsAt: '2026-10-11T12:00:00Z', endsAt: '2026-10-11T14:00:00Z' } }
  api.listMeetings.mockResolvedValue([meeting, later])
  api.getMeeting.mockImplementation(async (id: string) => id === 'm2' ? later : { ...meeting, collectionIds: ['current'] })
  render(<MemoryRouter><MeetingBindings collectionId="current" /></MemoryRouter>)
  const remove = await screen.findByRole('button', { name: 'remove Sunday' })
  expect(remove.closest('li')).toHaveTextContent(/^Sunday$/)
  expect(screen.getAllByText(/mediaSyncQuickWindow/)).toHaveLength(1)
  expect(screen.getByText(/mediaSyncQuickWindow/)).toHaveTextContent(new Date(meeting.nextOccurrence.startsAt).toLocaleString())
  expect(screen.getByText(/mediaSyncQuickWindow/)).not.toHaveTextContent(new Date(later.nextOccurrence.startsAt).toLocaleString())
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'meetings: meetings' }))
  await userEvent.type(screen.getByRole('searchbox', { name: 'meetings' }), 'Even')
  expect(screen.getByRole('option', { name: 'Evening' })).toHaveAttribute('aria-disabled', 'true')
  expect(screen.queryByRole('option', { name: 'Sunday' })).not.toBeInTheDocument()
})

it('does not use unlinked, paused or cancelled meetings for the folder hint', async () => {
  const items = [
    { ...meeting, id: 'unlinked' },
    { ...meeting, id: 'paused', status: 'paused', collectionIds: ['current'] },
    { ...meeting, id: 'cancelled', collectionIds: ['current'], nextOccurrence: { ...meeting.nextOccurrence, status: 'cancelled' } },
  ]
  api.listMeetings.mockResolvedValue(items)
  api.getMeeting.mockImplementation(async (id: string) => items.find((item) => item.id === id))
  render(<MemoryRouter><MeetingBindings collectionId="current" /></MemoryRouter>)
  expect(await screen.findByText(/mediaSyncQuickWindow/)).toHaveTextContent('mediaSyncQuickWindow: —')
})
