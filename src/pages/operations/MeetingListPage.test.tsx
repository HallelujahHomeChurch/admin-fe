import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { MeetingListPage } from './MeetingListPage'
import { useAuth } from '../../auth/auth-context'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({
  useLocale: () => ({ locale: 'en', messages: new Proxy({}, { get: (_target, key) => String(key) }) }),
}))

const api = {
  listMeetings: vi.fn(),
  getOperationOptions: vi.fn(),
  listChurchUnits: vi.fn(),
  listOperationsResources: vi.fn(),
  listPublicMeetings: vi.fn(),
}

describe('MeetingListPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    api.listMeetings.mockResolvedValue([
      { id: 'meeting-weekly', key: 'sunday', name: 'Sunday Service', churchUnitId: 'unit-1', venueResourceId: 'venue-1', timezone: 'Asia/Taipei', schedule: { type: 'weekly', daysOfWeek: [0, 3], startTime: '10:00' }, durationMinutes: 90, visibility: 'public', status: 'active', version: 2, nextOccurrence: { startsAt: '2026-09-06T02:00:00Z' } },
      { id: 'meeting-once', key: 'special', name: 'Special Gathering', churchUnitId: 'unit-1', venueResourceId: 'venue-1', timezone: 'Asia/Taipei', schedule: { type: 'once', startsAt: '2026-09-12T11:00:00Z' }, durationMinutes: 60, visibility: 'internal', status: 'archived', version: 1 },
    ])
    api.getOperationOptions.mockResolvedValue({
      orgUnits: [{ id: 'unit-1', kind: 'church', name: 'Main Church', status: 'active', version: 1 }],
      resources: [{ id: 'venue-1', key: 'sanctuary', name: 'Sanctuary', kind: 'venue', churchUnitId: 'unit-1', timezone: 'Asia/Taipei', visibility: 'public', reservationEnabled: false, status: 'active', version: 1 }],
    })
    api.listPublicMeetings.mockResolvedValue([{ key: 'sunday', name: 'Sunday Service', timezone: 'Asia/Taipei', schedule: { type: 'weekly', daysOfWeek: [0, 3], startTime: '10:00' }, durationMinutes: 90, nextOccurrence: { occurrenceId: 'occurrence-1', meetingKey: 'sunday', startsAt: '2026-09-06T02:00:00Z', endsAt: '2026-09-06T03:30:00Z', status: 'scheduled' } }])
    vi.mocked(useAuth).mockReturnValue({ operationsApi: api, profile: { permissions: ['operations:meetings:write'] } } as never)
  })

  it('keeps meeting links available to readers without suggesting write actions', async () => {
    vi.mocked(useAuth).mockReturnValue({operationsApi:api,profile:{permissions:['operations:meetings:read']},operationsAccess:{status:'unavailable'}} as never)
    renderPage()
    expect(await screen.findByRole('link', {name:/View Sunday Service/})).toBeVisible()
    expect(screen.queryByRole('link', {name:'createMeeting'})).not.toBeInTheDocument()
  })

  it('shows schedule, ownership, next occurrence, status, and edit actions', async () => {
    renderPage()

    const table = await screen.findByRole('table')
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'meetingName↕', 'churchUnit↕', 'venue↕', 'meetingSchedule↕', 'nextOccurrence↕', 'visibility↕', 'status↕', 'edit',
    ])
    const rows = within(table).getAllByRole('row')
    expect(rows[1]).toHaveTextContent('Sunday Service')
    expect(rows[1]).toHaveTextContent('weeklySchedule')
    expect(rows[1]).toHaveTextContent('Main Church')
    expect(rows[1]).toHaveTextContent('Sanctuary')
    expect(rows[1]).toHaveTextContent('2026')
    expect(rows[2]).toHaveTextContent('Special Gathering')
    expect(rows[2]).toHaveTextContent('oneTimeSchedule')
    expect(within(rows[1]).getByRole('link', { name: 'edit Sunday Service' })).toHaveAttribute('href', '/operations/meetings/meeting-weekly')
    expect(screen.getByRole('link', { name: 'createMeeting' })).toHaveAttribute('href', '/operations/meetings/new')
    expect(api.listChurchUnits).not.toHaveBeenCalled()
    expect(api.listOperationsResources).not.toHaveBeenCalled()
  })

  it('shows the authoritative internal occurrence without reading public meetings', async () => {
    api.listMeetings.mockResolvedValue([{ id: 'private', key: 'private', name: 'Internal Meeting', churchUnitId: 'unit-1', venueResourceId: 'venue-1', timezone: 'Asia/Taipei', schedule: { type: 'weekly', daysOfWeek: [0], startTime: '10:00' }, durationMinutes: 90, visibility: 'internal', status: 'active', version: 1, nextOccurrence: { startsAt: '2026-09-13T02:00:00Z' } }])
    renderPage()
    const row = await screen.findByRole('row', {name: /Internal Meeting/})
    expect(row).toHaveTextContent(new Date('2026-09-13T02:00:00Z').toLocaleString())
    expect(api.listPublicMeetings).not.toHaveBeenCalled()
  })

  it('reloads archived records from the server and keeps focus on the filter', async () => {
    renderPage()
    const filter = await screen.findByRole('checkbox', { name: 'showArchivedMeetings' })

    await userEvent.click(filter)

    await waitFor(() => expect(api.listMeetings).toHaveBeenLastCalledWith(expect.objectContaining({ includeArchived: true })))
    expect(filter).toHaveFocus()
  })
})

function renderPage() {
  const router = createMemoryRouter([{ path: '/operations/meetings', element: <MeetingListPage /> }], { initialEntries: ['/operations/meetings'] })
  return render(<RouterProvider router={router} />)
}
