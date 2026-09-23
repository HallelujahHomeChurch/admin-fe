import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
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

const mount = (entry = '/') => render(<MemoryRouter initialEntries={[entry]}><AuditLogPage /></MemoryRouter>)

it('filters audit events and requests only the provider contract', async () => {
  mount()
  await screen.findByText('role.assignment.created')

  await userEvent.type(screen.getByLabelText('Action'), 'membership.approved')
  await userEvent.click(screen.getByLabelText('Outcome'))
  await userEvent.click(await screen.findByRole('option', { name: 'denied' }))
  await userEvent.click(screen.getByRole('button', { name: 'Apply filters' }))

  await waitFor(() => expect(auditApi.listEvents).toHaveBeenLastCalledWith(expect.objectContaining({
    action: 'membership.approved', outcome: 'denied', limit: 50,
  })))
  expect(auditApi.listEvents.mock.calls.at(-1)![0]).not.toHaveProperty('includeSensitive')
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
})

it('uses the opaque cursor returned by audit-log', async () => {
  mount()
  await screen.findByText('role.assignment.created')
  await userEvent.click(screen.getByRole('button', { name: 'Next page' }))
  await waitFor(() => expect(auditApi.listEvents).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'next-page' })))
})

it('restores sorting from the URL and serializes it to audit-log', async () => {
  mount('/?sort=actor&direction=asc')

  await waitFor(() => expect(auditApi.listEvents).toHaveBeenCalledWith(expect.objectContaining({ sort: 'actor', direction: 'asc' })))
  expect(screen.getByRole('columnheader', { name: /Actor/ })).toHaveAttribute('aria-sort', 'ascending')
})
