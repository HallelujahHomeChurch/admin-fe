import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import type { AuditEvent } from '../lib/audit-api'
import { AuditLogPage } from './AuditLogPage'

const auditApi = { listEvents: vi.fn(), getEvent: vi.fn() }

vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({ auditApi }),
}))

vi.mock('../preferences/locale-context', () => ({
  useLocale: () => ({ locale: 'en' }),
}))

const event: AuditEvent = {
  schemaVersion: 1,
  eventId: '018f47d2-e5d1-4f3f-8f18-6c8e32621f71',
  occurredAt: '2026-09-16T04:30:00Z',
  requestId: 'request-1',
  sourceService: 'account-api',
  actorType: 'user',
  actorId: 'admin-1',
  actorDisplayName: 'Admin User',
  actorAvailable: true,
  action: 'role.assignment.created',
  category: 'authorization',
  resourceOwnerService: 'account-api',
  resourceType: 'role',
  resourceId: 'role-1',
  outcome: 'success',
  severity: 'info',
  metadataClassification: 'internal',
  retentionClass: 'security',
  metadata: { roleId: 'role-1' },
}

beforeEach(() => {
  vi.clearAllMocks()
  auditApi.listEvents.mockResolvedValue({ events: [event], nextCursor: 'next-page' })
  auditApi.getEvent.mockResolvedValue(event)
})

const mount = (entry = '/') => render(<MemoryRouter initialEntries={[entry]}><AuditLogPage /><LocationProbe /></MemoryRouter>)

it('identifies a service principal by its UUID instead of an unknown system service', async () => {
  auditApi.listEvents.mockResolvedValue({ events: [{ ...event, actorType: 'service', actorId: '018f47d2-e5d1-4f3f-8f18-6c8e32621f72', actorDisplayName: undefined }] })
  mount()
  expect(await screen.findByText('Service account · 018f47d2-e5d1-4f3f-8f18-6c8e32621f72')).toBeInTheDocument()
})

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{location.search}</output>
}

it('uses the shared header query and applies the compact filters', async () => {
  mount('/?q=membership&outcome=denied')
  await screen.findByText('role.assignment.created')

  await userEvent.click(screen.getByRole('button', { name: 'Apply' }))

  await waitFor(() => expect(auditApi.listEvents).toHaveBeenLastCalledWith(expect.objectContaining({
    q: 'membership', outcome: 'denied', limit: 50,
  })))
  expect(auditApi.listEvents.mock.calls.at(-1)![0]).not.toHaveProperty('includeSensitive')
  expect(screen.getByTestId('location')).toHaveTextContent('outcome=denied')
})

it('initializes filters from the URL', async () => {
  mount('/?from=2026-09-01&to=2026-09-10&q=role.updated&outcome=failure')

  expect(document.querySelector('input[value="2026-09-01"]')).toBeInTheDocument()
  expect(document.querySelector('input[value="2026-09-10"]')).toBeInTheDocument()
  expect(screen.getByLabelText('Outcome')).toHaveTextContent('failure')
  await waitFor(() => expect(auditApi.listEvents).toHaveBeenCalledWith(expect.objectContaining({ q: 'role.updated', outcome: 'failure' })))
})

it('shows human-readable actor, resource, and source labels without raw identifiers', async () => {
  mount()
  await screen.findByText('role.assignment.created')

  expect(screen.getByText('Admin User')).toBeInTheDocument()
  expect(screen.getByText('Role')).toBeInTheDocument()
  expect(screen.getByText('Account')).toBeInTheDocument()
  expect(screen.queryByText('admin-1')).not.toBeInTheDocument()
  expect(screen.queryByText('role-1')).not.toBeInTheDocument()
})

it('loads redacted detail only when the operator asks for it', async () => {
  mount()
  const row = (await screen.findByText('role.assignment.created')).closest('tr')!
  expect(auditApi.getEvent).not.toHaveBeenCalled()

  await userEvent.click(within(row).getByRole('button', { name: 'View details' }))

  expect(auditApi.getEvent).toHaveBeenCalledWith(event.eventId)
  const dialog = await screen.findByRole('dialog', { name: 'Audit event details' })
  expect(within(dialog).getByText('request-1')).toBeInTheDocument()
  expect(within(dialog).getByText(/"roleId": "role-1"/)).toBeInTheDocument()
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog', { name: 'Audit event details' })).not.toBeInTheDocument()
  expect(within(row).getByRole('button', { name: 'View details' })).toHaveFocus()
})

it('uses the opaque cursor returned by audit-log', async () => {
  mount()
  await screen.findByText('role.assignment.created')
  expect(document.querySelectorAll('.hhc-data-table-frame')).toHaveLength(1)
  await userEvent.click(screen.getByRole('button', { name: 'Next' }))
  await waitFor(() => expect(auditApi.listEvents).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'next-page' })))
  expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled()
})

it('restores sorting from the URL and serializes it to audit-log', async () => {
  mount('/?sort=actor&direction=asc')

  await waitFor(() => expect(auditApi.listEvents).toHaveBeenCalledWith(expect.objectContaining({ sort: 'actor', direction: 'asc' })))
  expect(screen.getByRole('columnheader', { name: /Actor/ })).toHaveAttribute('aria-sort', 'ascending')
})

it('ignores a stale response after the sort changes', async () => {
  let resolveFirst!: (value: { events: AuditEvent[]; nextCursor?: string }) => void
  auditApi.listEvents
    .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve }))
    .mockResolvedValueOnce({ events: [{ ...event, eventId: 'new-event', action: 'new.result' }] })
  mount()

  await userEvent.click(screen.getByRole('button', { name: /Actor/ }))
  expect(await screen.findByText('new.result')).toBeInTheDocument()
  resolveFirst({ events: [{ ...event, eventId: 'old-event', action: 'old.result' }] })

  await waitFor(() => expect(screen.queryByText('old.result')).not.toBeInTheDocument())
  expect(screen.getByText('new.result')).toBeInTheDocument()
})

it('excludes empty state on failure and retries the failed read', async () => {
  auditApi.listEvents.mockRejectedValueOnce(new Error('offline'))
  mount()
  await screen.findByRole('alert')
  expect(screen.queryByText('No audit events in this range.')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', {name:'Reload'}))
  expect(await screen.findByText(event.action)).toBeVisible()
})

it('ignores a late detail response for the previous selection', async () => {
  const second = {...event, eventId:'second', requestId:'request-2'}
  let resolve!: (value: AuditEvent) => void
  auditApi.listEvents.mockResolvedValue({events: [event,second]})
  auditApi.getEvent.mockReturnValueOnce(new Promise<AuditEvent>(done => {resolve = done})).mockResolvedValueOnce(second)
  mount()
  const buttons = await screen.findAllByRole('button', {name:'View details'})
  await userEvent.click(buttons[0])
  await userEvent.click(buttons[1])
  const dialog = await screen.findByRole('dialog')
  expect(dialog).toHaveTextContent('request-2')
  resolve(event)
  await Promise.resolve()
  expect(dialog).toHaveTextContent('request-2')
})
