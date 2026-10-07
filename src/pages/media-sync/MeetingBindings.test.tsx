import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { MeetingBindings } from './MeetingBindings'
import { useAuth } from '../../auth/auth-context'
vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ messages: new Proxy({}, { get: (_, key) => String(key) }) }) }))
const meeting = { id: 'm1', name: 'Sunday', version: 3, collectionIds: ['other'], nextOccurrence: { startsAt: '2026-10-11T02:00:00Z' } }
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
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Sunday' }))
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
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Sunday' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('meetingVersionConflict')
  expect(screen.getByRole('checkbox', { name: 'Sunday' })).not.toBeChecked()
})
it('does not allow binding edits without meeting write access', async () => {
  vi.mocked(useAuth).mockReturnValue({ operationsApi: api, profile: { permissions: [] }, operationsAccess: { status: 'unavailable' } } as never)
  render(<MemoryRouter><MeetingBindings collectionId="current" /></MemoryRouter>)
  expect(await screen.findByRole('checkbox', { name: 'Sunday' })).toBeDisabled()
})
it('limits scoped managers to their unit and descendants', async () => {
  vi.mocked(useAuth).mockReturnValue({ operationsApi: api, profile: { permissions: ['operations:meetings:read'] }, operationsAccess: { status: 'available', snapshot: { orgRoles: [{ role: 'meeting_manager', orgUnit: { id: 'unit-a' } }] } } } as never)
  api.listMeetings.mockResolvedValue([{...meeting, churchUnitId:'unit-b'}, {...meeting,id:'m2',name:'Child',churchUnitId:'child-a'}])
  api.getMeeting.mockImplementation(async (id: string) => ({...meeting, id, name: id === 'm1' ? 'Sunday' : 'Child', churchUnitId: id === 'm1' ? 'unit-b' : 'child-a'}))
  Object.assign(api, { getOperationOptions: vi.fn().mockResolvedValue({orgUnits:[{id:'unit-a'}, {id:'unit-b'}, {id:'child-a',parentId:'unit-a'}]}) })
  render(<MemoryRouter><MeetingBindings collectionId="current" /></MemoryRouter>)
  expect(await screen.findByRole('checkbox', {name:'Sunday'})).toBeDisabled()
  expect(screen.getByRole('checkbox', {name:'Child'})).not.toBeDisabled()
})
