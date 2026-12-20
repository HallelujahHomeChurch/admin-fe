import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AdminApi } from '../lib/api'
import { AdminCorrectionController } from '../features/email-correction/controller'
import { emailCorrectionMessages } from '../features/email-correction/messages'
import { DataRequestsPage, type DataRequestsPageProps } from './DataRequestsPage'
const request = { id: 'request-1', applicantName: 'Grace Chen', applicantId: 'person-1', currentEmail: 'old@example.test', newEmail: 'new@example.test', verifiedAt: '2026-10-16T09:30:00Z', expiresAt: '2026-10-23T08:30:00Z', approvedBy: 'Peace Lin', completedAt: '2026-10-16T10:00:00Z' }
const props: DataRequestsPageProps = { locale: 'en', view: 'detail', enabled: true, canApprove: true, request, requests: [request], onAction: () => {} }
describe('Admin email correction presentation', () => {
  it('uses table semantics and opens a separate detail without approving from the list', async () => {
    const action = vi.fn()
    render(<DataRequestsPage {...props} view="list" onAction={action} />)
    expect(screen.getByRole('table')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Approve email change' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: /View request/ }))
    expect(action).toHaveBeenCalledWith('view', request.id)
  })
  it('shows full emails and one approval action without a second dialog', async () => {
    const action = vi.fn()
    render(<DataRequestsPage {...props} onAction={action} />)
    expect(screen.getByText(request.currentEmail)).toBeVisible()
    expect(screen.getByText(request.newEmail)).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Approve email change' }))
    expect(action).toHaveBeenCalledWith('approve', request.id)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  it.each([{ self: true }, { enabled: false }, { view: 'completed' as const }, { view: 'forbidden' as const }, { view: 'checking' as const }])('does not expose approval for %j', state => {
    render(<DataRequestsPage {...props} {...state} />)
    expect(screen.queryByRole('button', { name: 'Approve email change' })).not.toBeInTheDocument()
  })
  it.each(['detail', 'completed'] as const)('labels the immutable original email accurately in %s', view => {
    render(<DataRequestsPage {...props} view={view} />)
    expect(screen.getByText('Original email').nextElementSibling).toHaveTextContent(request.currentEmail)
    expect(screen.queryByText('Current email')).not.toBeInTheDocument()
  })
  it('keeps a failed read distinct from an empty queue', () => {
    render(<DataRequestsPage {...props} view="error" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Unable to load requests')
    expect(screen.queryByText('There are no requests awaiting approval.')).not.toBeInTheDocument()
  })
  it('retains details on 503 and blocks approval until a successful refresh', () => {
    render(<DataRequestsPage {...props} error="unavailable" />)
    expect(screen.getByText(request.newEmail)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Approve email change' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible()
  })
  it.each(['cancelled', 'expired', 'superseded', 'invalidated'] as const)('shows only minimal terminal information for %s', view => {
    render(<DataRequestsPage {...props} view={view} />)
    expect(screen.queryByText(request.newEmail)).not.toBeInTheDocument()
    expect(screen.queryByText(request.applicantName)).not.toBeInTheDocument()
  })
})

afterEach(() => vi.useRealTimers())
it('shows the server retry time and disables retry until that deadline', async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-16T00:00:00Z'))
  render(<DataRequestsPage {...props}  error="unavailable" retryAt={Date.now() + 45000} />)
  expect(screen.getByText(/^Try again after /)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Retry' })).toBeDisabled()
  await act(() => vi.advanceTimersByTimeAsync(44999))
  expect(screen.getByRole('button', { name: 'Retry' })).toBeDisabled()
  await act(() => vi.advanceTimersByTimeAsync(1))
  expect(screen.getByRole('button', { name: 'Retry' })).not.toBeDisabled()
  expect(screen.queryByText(/^Try again after /)).not.toBeInTheDocument()
})

it.each(['zh-Hant', 'zh-Hans', 'en'] as const)('renders scrubbed completed and pending wire bodies through AdminApi/controller in %s', async locale => {
  for (const status of ['completed', 'pending_approval'] as const) {
    const terminal = status === 'completed'
    const wire = { id: '019a0000-0000-7000-8000-000000000001', kind: 'email_change', status, requestVersion: 3, expiresAt: request.expiresAt, serverTime: request.completedAt, allowedActions: terminal ? [] : ['approve'], applicantId: request.applicantId, applicantName: request.applicantName, verifiedAt: request.verifiedAt,
      ...(terminal ? { approvedBy: request.approvedBy, completedAt: request.completedAt } : { currentEmail: request.currentEmail, newEmail: request.newEmail }) }
    const api = new AdminApi({ baseUrl: '/api/account/v1', fetcher: async url => Response.json(String(url).endsWith('/oauth-providers') ? { dataRequests: { emailCorrection: { enabled: true } } } : wire) })
    const controller = new AdminCorrectionController(api.dataRequests, 'reviewer')
    try {
      await controller.load(wire.id)
      expect(controller.getSnapshot().view).toBe(terminal ? 'completed' : 'detail')
      const rendered = render(<DataRequestsPage {...controller.getSnapshot()} locale={locale} onAction={() => {}} />)
      const t = emailCorrectionMessages[locale]
      expect(screen.getByText(request.applicantName)).toBeVisible()
      expect(screen.getByText(request.applicantId)).toBeVisible()
      expect(screen.getByText(t.verifiedAt).nextElementSibling?.querySelector('time')).toHaveAttribute('dateTime', request.verifiedAt)
      if (terminal) {
        expect(screen.queryByText(t.originalEmail)).not.toBeInTheDocument()
        expect(screen.queryByText(t.newEmail)).not.toBeInTheDocument()
        expect(screen.getByText(t.completed)).toBeVisible()
        expect(screen.getByText(request.approvedBy)).toBeVisible()
        expect(screen.getByText(t.completedAt).nextElementSibling?.querySelector('time')).toHaveAttribute('dateTime', request.completedAt)
      } else {
        expect(screen.getByText(t.originalEmail).nextElementSibling).toHaveTextContent(request.currentEmail)
        expect(screen.getByText(t.newEmail).nextElementSibling).toHaveTextContent(request.newEmail)
        expect(screen.getByRole('button', { name: t.approve })).toBeVisible()
      }
      rendered.unmount()
    } finally { controller.dispose() }
  }
})

it('does not report a disabled service while loading or repeat an initial error', () => {
  const t = emailCorrectionMessages.en
  const {rerender} = render(<DataRequestsPage {...props} view="loading" enabled={false} />)
  expect(screen.queryByText(t.paused)).not.toBeInTheDocument()
  rerender(<DataRequestsPage {...props} view="error" enabled={false} error="unavailable" />)
  expect(screen.getAllByRole('alert')).toHaveLength(1)
  expect(screen.getAllByRole('button', {name: t.retry})).toHaveLength(1)
  expect(screen.queryByText(t.paused)).not.toBeInTheDocument()
})

it.each(['zh-Hant', 'zh-Hans', 'en'] as const)('localizes batch controls and read-only exceptions in %s', locale => {
  const t = emailCorrectionMessages[locale]
  const { rerender } = render(<DataRequestsPage {...props} locale={locale} view="list" hasMore error="switch" />)
  expect(screen.getByRole('navigation', { name: t.batch })).toHaveTextContent(t.next)
  expect(screen.getByRole('button', { name: t.previous })).toBeDisabled()
  expect(screen.getByRole('alert')).toHaveTextContent(t.switchError)
  rerender(<DataRequestsPage {...props} locale={locale} enabled={false} />)
  expect(screen.getByText(t.paused)).toBeVisible()
  expect(screen.queryByRole('button', { name: t.approve })).toBeNull()
  rerender(<DataRequestsPage {...props} locale={locale} view="unknown" />)
  expect(screen.getByRole('alert')).toHaveTextContent(t.unknown)
  expect(screen.getByRole('button', { name: t.recheck })).toBeVisible()
  expect(screen.getByRole('button', { name: t.backList })).toBeVisible()
  expect(screen.queryByText(request.newEmail)).toBeNull()
})
