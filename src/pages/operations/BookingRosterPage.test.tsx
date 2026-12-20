import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { MockCmsApi, resetMockCmsApi } from '../../lib/mock-cms-api'
import { mockBatchMembers } from '../../lib/mock-entitlement-batches'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { BookingRosterPage } from './BookingRosterPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en', messages: {
  edit: 'Edit', back: 'Back', cancel: 'Cancel', discardChangesTitle: 'Discard changes?', unsavedChangesDescription: 'Unsaved changes',
  discardChanges: 'Discard changes', keepEditing: 'Keep editing',
} }) }))

const api = new MockCmsApi()
const driver = mockBatchMembers[0]
const extra = mockBatchMembers[1]
const vans = async () => Promise.all(['A', 'B', 'C'].map(key => api.createOperationsResource({
  key, name: 'Van ' + key, kind: 'vehicle', visibility: 'internal', timezone: 'Asia/Taipei', initialBookingPolicy: 'designated_vehicle',
})))

beforeEach(() => {
  resetMockCmsApi()
  vi.restoreAllMocks()
  vi.mocked(useAuth).mockReturnValue({ operationsApi: api, profile: { permissions: ['operations:resources:write'] } } as never)
})

const listPath = '/operations/resources/rosters'
function mount(initial = listPath) {
  const router = createMemoryRouter([
    { path: listPath, element: <BookingRosterPage /> },
    { path: listPath + '/:rosterId', element: <BookingRosterPage /> },
  ], { initialEntries: [initial] })
  render(<RouterProvider router={router} />)
  return router
}

it('reviews and saves all three vans with one request, then removes a driver without touching individually designated members', async () => {
  const user = userEvent.setup()
  const resources = await vans()
  const [first] = resources
  await api.updateResourceReservationSettings(first.id, 1, true, 'automatic', { designatedMemberIds: [extra.id] })
  const create = vi.spyOn(api, 'createBookingRoster')
  const update = vi.spyOn(api, 'updateBookingRoster')
  mount()
  await user.click(await screen.findByRole('link', { name: 'Create roster' }))
  await user.type(await screen.findByRole('textbox', { name: 'Roster name' }), 'Van drivers')
  const search = screen.getByRole('searchbox', { name: /member/i })
  await user.type(search, driver.account.displayName)
  await user.click(await screen.findByRole('button', { name: 'Add Demo member 1' }))
  const group = screen.getByRole('group', { name: 'Venues and vehicles covered' })
  for (const checkbox of within(group).getAllByRole('checkbox',{name:/Van [ABC]/})) {
    checkbox.focus()
    await user.keyboard('[Space]')
    expect(checkbox).toBeChecked()
  }
  await user.click(screen.getByRole('button', { name: 'Review changes' }))
  expect(screen.getByRole('heading', { name: 'Review booking access changes' })).toHaveFocus()
  expect(create).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Confirm and save roster' }))
  expect(create).toHaveBeenCalledExactlyOnceWith({ name: 'Van drivers', memberIds: [driver.id], resourceIds: resources.map(item => item.id) }, expect.any(String))
  await user.click(await screen.findByRole('link', { name: 'Edit Van drivers' }))
  await user.click(await screen.findByRole('button', { name: 'Remove Demo member 1' }))
  await user.click(screen.getByRole('button', { name: 'Review changes' }))
  expect(screen.getByRole('heading', { name: 'Members removed from this roster' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Confirm and save roster' }))
  expect(update).toHaveBeenCalledTimes(1)
  const { items: [roster] } = await api.listBookingRosters()
  expect(roster.memberCount).toBe(0)
  for (const resource of resources) {
    const settings = await api.getResourceReservationSettings(resource.id)
    expect(settings.bookingRosters).toEqual([{ id: roster.id, name: 'Van drivers' }])
    expect(settings.designatedMemberIds).toEqual(resource.id === first.id ? [extra.id] : [])
  }
})

it('keeps the same key after a failed create and requires reload after a stale update', async () => {
  const user = userEvent.setup()
  const commit = api.createBookingRoster.bind(api)
  const create = vi.spyOn(api, 'createBookingRoster').mockImplementationOnce(async (input, key) => {
    await commit(input, key)
    throw new Error('Response lost after commit')
  })
  mount()
  await user.click(await screen.findByRole('link', { name: 'Create roster' }))
  await user.type(await screen.findByRole('textbox', { name: 'Roster name' }), 'Drivers')
  await user.click(screen.getByRole('button', { name: 'Review changes' }))
  const confirm = screen.getByRole('button', { name: 'Confirm and save roster' })
  await user.click(confirm)
  expect(await screen.findByRole('alert')).toHaveTextContent('couldn’t confirm the save')
  expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled()
  await user.click(confirm)
  expect(create.mock.calls[1]).toEqual(create.mock.calls[0])
  expect((await api.listBookingRosters()).items).toHaveLength(1)
  await user.click(await screen.findByRole('link', { name: 'Edit Drivers' }))
  const input = await screen.findByRole('textbox', { name: 'Roster name' })
  await user.type(input, ' B')
  await user.click(screen.getByRole('button', { name: 'Review changes' }))
  vi.spyOn(api, 'updateBookingRoster').mockRejectedValueOnce(new OperationsApiError(412, 'version_mismatch'))
  await user.click(screen.getByRole('button', { name: 'Confirm and save roster' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Reload')
  expect(screen.getByRole('button', { name: 'Confirm and save roster' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Reload' }))
  await user.click(await screen.findByRole('button', { name: 'Discard changes' }))
  expect(await screen.findByRole('textbox', { name: 'Roster name' })).toHaveValue('Drivers')
})

it('preserves a paused link until explicitly detached and lists it in the impact review', async () => {
  const user = userEvent.setup()
  const [first] = await vans()
  const roster = await api.createBookingRoster({ name: 'Drivers', memberIds: [], resourceIds: [first.id] }, 'setup')
  await api.updateResourceReservationSettings(first.id, 1, true, 'manual', { audience: 'members' })
  mount()
  await user.click(await screen.findByRole('link', { name: 'Edit Drivers' }))
  const paused = await screen.findByRole('checkbox', { name: 'Van A (Paused)' })
  expect(paused).toBeChecked()
  await user.click(paused)
  await user.click(screen.getByRole('button', { name: 'Review changes' }))
  expect(screen.getByRole('heading', { name: 'No longer covered' })).toBeVisible()
  expect((await api.getBookingRoster(roster.id)).resourceIds).toEqual([first.id])
  await user.click(screen.getByRole('button', { name: 'Confirm and save roster' }))
  expect((await api.getBookingRoster(roster.id)).resourceIds).toEqual([])
})

it('retains an existing member without a display name on rename and allows explicit removal by ID', async () => {
  const user = userEvent.setup()
  const roster = await api.createBookingRoster({ name: 'Drivers', memberIds: [driver.id] }, 'setup')
  const read = api.getBookingRoster.bind(api)
  vi.spyOn(api, 'getBookingRoster').mockImplementation(async id => {
    const detail = await read(id)
    return { ...detail, members: [] }
  })
  mount()
  await user.click(await screen.findByRole('link', { name: 'Edit Drivers' }))
  const input = await screen.findByRole('textbox', { name: 'Roster name' })
  expect(screen.getByRole('button', { name: 'Remove ' + driver.id })).toBeVisible()
  await user.type(input, ' A')
  await user.click(screen.getByRole('button', { name: 'Review changes' }))
  expect(screen.getByText(driver.id)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Confirm and save roster' }))
  expect((await read(roster.id)).memberIds).toEqual([driver.id])
  await user.click(await screen.findByRole('link', { name: 'Edit Drivers A' }))
  await user.click(await screen.findByRole('button', { name: 'Remove ' + driver.id }))
  await user.click(screen.getByRole('button', { name: 'Review changes' }))
  expect(screen.getByRole('heading', { name: 'Members removed from this roster' })).toBeVisible()
  expect(screen.getByText(driver.id)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Confirm and save roster' }))
  expect((await read(roster.id)).memberIds).toEqual([])
})

it('opens a filtered row in its own editor and preserves the list search when discarding a change', async () => {
  const user = userEvent.setup()
  await api.createBookingRoster({ name: 'Welcomers', memberIds: [] }, 'welcome')
  const roster = await api.createBookingRoster({ name: 'Van drivers', memberIds: [driver.id] }, 'drivers')
  const router = mount(listPath + '?q=DRIVER')
  const directory = await screen.findByRole('list', { name: 'Shared rosters' })
  const edit = await within(directory).findByRole('link', { name: 'Edit Van drivers' })
  expect(within(directory).queryByText('Welcomers')).toBeNull()
  expect(screen.getByRole('link', { name: 'Create roster' })).toHaveAttribute('href', listPath + '/new?q=DRIVER')
  await user.click(screen.getByRole('button', { name: 'Sort by roster name' }))
  await user.click(edit)
  expect(router.state.location.pathname).toBe(listPath + '/' + roster.id)
  await user.type(await screen.findByRole('textbox', { name: 'Roster name' }), ' A')
  await user.click(screen.getByRole('button', { name: 'Back' }))
  await user.click(await screen.findByRole('button', { name: 'Keep editing' }))
  expect(screen.getByRole('textbox', { name: 'Roster name' })).toHaveValue('Van drivers A')
  await user.click(screen.getByRole('button', { name: 'Back' }))
  await user.click(await screen.findByRole('button', { name: 'Discard changes' }))
  await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe(listPath + '?q=DRIVER&sort=name&direction=asc'))
  await waitFor(() => expect(screen.getByRole('link', { name: 'Edit Van drivers' })).toBeVisible())
  expect(router.state.historyAction).toBe('POP')
})

it('loads a roster directly by URL without opening the list first', async () => {
  const roster = await api.createBookingRoster({ name: 'Direct access', memberIds: [] }, 'direct')
  mount(listPath + '/' + roster.id)
  expect(await screen.findByRole('textbox', { name: 'Roster name' })).toHaveValue('Direct access')
  expect(screen.getByRole('link', { name: 'Edit Direct access' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('list', { name: 'Shared rosters' })).toBeVisible()
})

it('keeps a draft when filtering the directory and guards switching to another roster', async () => {
  const user = userEvent.setup()
  const first = await api.createBookingRoster({ name: 'Drivers', memberIds: [] }, 'first')
  const second = await api.createBookingRoster({ name: 'Welcomers', memberIds: [] }, 'second')
  const router = mount(listPath + '/' + first.id)
  await user.type(await screen.findByRole('textbox', { name: 'Roster name' }), ' A')
  await user.type(screen.getByRole('searchbox', { name: 'Search rosters' }), 'wel')
  expect(screen.queryByRole('link', { name: 'Edit Drivers' })).toBeNull()
  expect(screen.getByRole('textbox', { name: 'Roster name' })).toHaveValue('Drivers A')
  await user.click(screen.getByRole('link', { name: 'Edit Welcomers' }))
  await user.click(await screen.findByRole('button', { name: 'Discard changes' }))
  expect(router.state.location.pathname + router.state.location.search).toBe(listPath + '/' + second.id + '?q=wel')
  expect(await screen.findByRole('textbox', { name: 'Roster name' })).toHaveValue('Welcomers')
})

it('opens a blank create editor from its bookmark', async () => {
  mount(listPath + '/new')
  expect(await screen.findByRole('textbox', { name: 'Roster name' })).toHaveValue('')
  expect(screen.getByRole('button', { name: 'Review changes' })).toBeDisabled()
})

it('keeps other rosters reachable when a bookmarked roster cannot be loaded', async () => {
  const user = userEvent.setup()
  await api.createBookingRoster({ name: 'Welcomers', memberIds: [] }, 'fallback')
  mount(listPath + '/missing')
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load')
  expect(screen.queryByRole('textbox', { name: 'Roster name' })).toBeNull()
  await user.click(screen.getByRole('link', { name: 'Edit Welcomers' }))
  expect(await screen.findByRole('textbox', { name: 'Roster name' })).toHaveValue('Welcomers')
})
