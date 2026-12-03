import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import type { BookingPolicy, ReservationSettings } from '../../lib/operations-api'
import { BookingAudienceFields } from './BookingAudienceFields'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))

const lookup = vi.fn()
const rosterSettings: ReservationSettings = {
  resourceId: 'van', approvalMode: 'manual', enabled: true, audience: 'designated', version: 7,
  bookingRosterIds: ['drivers'], bookingRosters: [{ id: 'drivers', name: 'Van drivers' }],
  designatedMemberIds: ['unknown-id'],
}

function mount(settings = rosterSettings, change = vi.fn()) {
  function Editor() {
    const [draft, setDraft] = useState<BookingPolicy>({})
    return <BookingAudienceFields settings={settings} isPublic={false} disabled={false} draft={draft}
      onChange={next => { setDraft(next); change(next) }} />
  }
  render(<MemoryRouter><Editor /></MemoryRouter>)
}

function authorize(permissions: string[]) {
  vi.mocked(useAuth).mockReturnValue({ profile: { permissions }, operationsApi: { getResourceReservationSettings: lookup } } as never)
}

beforeEach(() => {
  lookup.mockReset()
  authorize(['operations:resources:write'])
})

it('keeps linked rosters separate from individual designations and retains unknown IDs', async () => {
  const user = userEvent.setup()
  const change = vi.fn()
  mount(rosterSettings, change)
  const shared = screen.getByRole('region', { name: 'Shared rosters' })
  const individual = screen.getByRole('region', { name: 'Individually designated members 1 member' })
  expect(within(shared).getByRole('link', { name: 'Van drivers' })).toHaveAttribute('href', '/operations/resources/rosters/drivers')
  expect(within(shared).queryByRole('button')).toBeNull()
  expect(within(individual).getByText('unknown-id')).toBeVisible()
  await user.click(within(individual).getByRole('button', { name: 'Remove unknown-id' }))
  expect(change).toHaveBeenCalledExactlyOnceWith({ designatedMemberIds: [] })
  expect(screen.getByRole('region', { name: 'Individually designated members 0 members' })).toHaveTextContent('No members designated individually')
  expect(within(shared).getByText('Van drivers')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Add member' })).toHaveFocus()
})

it('shows roster names without management links for a scoped manager', () => {
  authorize(['operations:resources:read'])
  mount({ ...rosterSettings, bookingRosterIds: ['drivers', 'unknown-roster-id'] })
  expect(screen.getByText('Van drivers')).toBeVisible()
  expect(screen.getByText('unknown-roster-id')).toBeVisible()
  expect(screen.queryByRole('link')).toBeNull()
})

it('queries only this resource after two characters and retries the same search', async () => {
  const user = userEvent.setup()
  const change = vi.fn()
  const match = { id: 'member-2', displayName: 'A long member display name' }
  lookup.mockRejectedValueOnce(new Error('temporarily unavailable')).mockResolvedValue({ candidates: [match] })
  mount({ ...rosterSettings, bookingRosterIds: [], bookingRosters: [] }, change)
  expect(screen.getByText(/No shared rosters apply/)).toBeVisible()
  expect(screen.queryByRole('searchbox')).toBeNull()
  const toggle = screen.getByRole('button', { name: 'Add member' })
  toggle.focus()
  await user.keyboard('{Enter}')
  const search = screen.getByRole('searchbox')
  expect(search).toHaveFocus()
  await user.type(search, 'A')
  expect(lookup).not.toHaveBeenCalled()
  await user.type(search, 'l')
  expect(await screen.findByRole('alert')).toHaveTextContent('Member search failed')
  await user.click(screen.getByRole('button', { name: 'Retry search' }))
  const add = await screen.findByRole('button', { name: 'Add ' + match.displayName })
  expect(lookup).toHaveBeenCalledTimes(2)
  expect(lookup).toHaveBeenLastCalledWith('van', expect.any(AbortSignal), 'Al')
  add.focus()
  await user.keyboard('{Enter}')
  expect(search).toHaveFocus()
  expect(screen.getByText('All matching members have already been added.')).toBeVisible()
  expect(change).toHaveBeenCalledExactlyOnceWith({ designatedMemberIds: ['unknown-id', 'member-2'] })
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('searchbox')).toBeNull()
  expect(toggle).toHaveFocus()
})

it('aborts a pending search when closed and ignores its late response on reopening', async () => {
  const user = userEvent.setup()
  let finish!: (value: { candidates: { id: string; displayName: string }[] }) => void
  lookup.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  lookup.mockResolvedValue({ candidates: [] })
  mount()
  await user.click(screen.getByRole('button', { name: 'Add member' }))
  await user.type(screen.getByRole('searchbox'), 'Ol')
  await waitFor(() => expect(lookup).toHaveBeenCalledTimes(1))
  const signal = lookup.mock.calls[0][1]
  await user.keyboard('{Escape}')
  expect(signal.aborted).toBe(true)
  await user.click(screen.getByRole('button', { name: 'Add member' }))
  await user.type(screen.getByRole('searchbox'), 'No')
  expect(await screen.findByText('No matching members')).toBeVisible()
  finish({ candidates: [{ id: 'old-id', displayName: 'Old result' }] })
  await waitFor(() => expect(screen.queryByText('Old result')).toBeNull())
})

it('supports clearing the optional church and choosing a replacement booking audience', async () => {
  const user = userEvent.setup()
  const change = vi.fn()
  mount({ ...rosterSettings, audience: 'church_members', bookingChurchId: 'a', churchOptions: [{ id: 'a', name: 'Main' }] }, change)
  expect(screen.getByRole('radio', { name: 'Active members of Main' })).toBeChecked()
  await user.click(screen.getByRole('button', { name: /Church \(optional\)/ }))
  await user.click(screen.getByRole('option', { name: 'None' }))
  expect(change).toHaveBeenLastCalledWith({ bookingChurchId: '' })
  expect(screen.queryByRole('radio', { name: 'Active members of Main' })).toBeNull()
  await user.click(screen.getByRole('radio', { name: 'Designated members' }))
  expect(change).toHaveBeenLastCalledWith({ bookingChurchId: '', audience: 'designated' })
})
