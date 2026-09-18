import { ToastProvider } from '@hallelujahhomechurch/ui'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, type DSRRequest } from '../lib/api'
import { MockAdminApi } from '../lib/mock-api'
import { LocaleProvider } from '../preferences/locale-context'
import { DataRequestsPage } from './DataRequestsPage'

const api = {
  listDSRRequests: vi.fn(), getDSRRequest: vi.fn(), approveDSRRequest: vi.fn(), rejectDSRRequest: vi.fn(),
  retryDSRExecution: vi.fn(), resolveDSRExecution: vi.fn(),
}
let permissions = ['dsr:read', 'dsr:manage']
let dsrEnabled = true

vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({ api, profile: { id: 'admin-1', email: 'admin@example.test', permissions }, capabilities: { dsr: { enabled: dsrEnabled } } }),
}))

const request: DSRRequest = {
  id: '019c-request-1', request_type: 'correction', status: 'in_review', identity_verified_at: '2026-09-02T01:00:00Z',
  submitted_at: '2026-09-02T01:00:00Z', version: 7,
  executions: [{ owner: 'website_manual', action: 'correct', status: 'manual', attempt_count: 0, result_summary: { reason_codes: ['DSR_WEBSITE_MANUAL_REVIEW_REQUIRED'] } }],
  events: [{ actor_type: 'subject', action: 'submitted', created_at: '2026-09-02T01:00:00Z' }],
}

const retryableRequest: DSRRequest = {
  ...request, id: '019c-request-retry', request_type: 'access_export', status: 'action_required',
  executions: [{ owner: 'engagement', action: 'export', status: 'failed', attempt_count: 2, result_summary: {}, last_error_code: 'DSR_OWNER_ACTION_REQUIRED' }],
}

const resolvableRequest: DSRRequest = {
  ...request, id: '019c-request-resolve', status: 'processing',
}

beforeEach(() => {
  vi.clearAllMocks()
  permissions = ['dsr:read', 'dsr:manage']
  dsrEnabled = true
  api.listDSRRequests.mockResolvedValue({ requests: [request], page: 1, per_page: 20 })
  api.getDSRRequest.mockResolvedValue(request)
  api.approveDSRRequest.mockResolvedValue({ ...request, status: 'processing', version: 8 })
  api.rejectDSRRequest.mockResolvedValue({ ...request, status: 'rejected', version: 8 })
  api.retryDSRExecution.mockResolvedValue({ ...request, status: 'processing', version: 8 })
  api.resolveDSRExecution.mockResolvedValue({ resolved: true, request_completed: false })
})

describe('DataRequestsPage', () => {
  it('hides DSR when capability is false even with permission', () => {
    dsrEnabled = false
    renderPage()
    expect(screen.queryByRole('heading', { name: 'Data requests' })).not.toBeInTheDocument()
    expect(api.listDSRRequests).not.toHaveBeenCalled()
  })

  it('allows dsr read users to filter and inspect but not mutate', async () => {
    permissions = ['dsr:read']
    renderPage()
    await userEvent.click(await screen.findByLabelText('Request status'))
    await userEvent.click(await screen.findByRole('option', { name: 'In review' }))
    await waitFor(() => expect(api.listDSRRequests).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'in_review' })))
    await userEvent.click(screen.getByRole('button', { name: /019c-request-1/ }))
    expect(await screen.findByRole('heading', { name: 'Request details' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('uses shared selectors for filters and request decisions', async () => {
    renderPage()
    const statusFilter = await screen.findByLabelText('Request status')
    expect(statusFilter).toHaveClass('hhc-select__trigger')
    expect(screen.getByLabelText('Request type')).toHaveClass('hhc-select__trigger')

    await openRequest()
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }))
    const dialog = await screen.findByRole('dialog', { name: 'Reject request' })
    expect(within(dialog).getByLabelText('Reason')).toHaveClass('hhc-select__trigger')
  })

  it.each([
    [{ ...request, request_type: 'correction' as const, status: 'submitted' as const }, true, true],
    [request, true, true],
    [{ ...request, request_type: 'erasure' as const }, true, true],
    [{ ...request, request_type: 'erasure' as const, status: 'submitted' as const }, false, true],
    [{ ...request, request_type: 'access_export' as const, status: 'submitted' as const }, false, true],
    [{ ...request, status: 'processing' as const }, false, false],
  ])('derives approve and reject controls from request type and state', async (fixture, approve, reject) => {
    api.getDSRRequest.mockResolvedValue(fixture)
    renderPage()
    await openRequest()
    expect(screen.queryByRole('button', { name: 'Approve' }) !== null).toBe(approve)
    expect(screen.queryByRole('button', { name: 'Reject' }) !== null).toBe(reject)
  })

  it.each([
    [retryableRequest, true],
    [{ ...retryableRequest, status: 'processing' as const }, false],
    [{ ...retryableRequest, executions: [{ ...retryableRequest.executions![0], status: 'running' as const }] }, false],
  ])('shows retry only for a failed execution on an action-required request', async (fixture, visible) => {
    api.getDSRRequest.mockResolvedValue(fixture)
    renderPage()
    await openRequest()
    expect(screen.queryByRole('button', { name: 'Retry' }) !== null).toBe(visible)
  })

  it.each([
    [resolvableRequest, true],
    [{ ...resolvableRequest, status: 'action_required' as const }, false],
    [{ ...resolvableRequest, executions: [{ ...resolvableRequest.executions![0], status: 'running' as const }] }, false],
  ])('shows resolve only for a manual execution on a processing request', async (fixture, visible) => {
    api.getDSRRequest.mockResolvedValue(fixture)
    renderPage()
    await openRequest()
    expect(screen.queryByRole('button', { name: 'Resolve' }) !== null).toBe(visible)
  })

  it('targets one owner with its action and expected attempt', async () => {
    api.getDSRRequest.mockResolvedValueOnce(retryableRequest)
    renderPage()
    await openRequest()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(api.retryDSRExecution).toHaveBeenCalledWith('019c-request-retry', 'engagement', 7)

    api.getDSRRequest.mockResolvedValueOnce(resolvableRequest)
    await userEvent.click(screen.getByRole('button', { name: /019c-request-1/ }))
    await screen.findByRole('button', { name: 'Resolve' })
    await userEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    const dialog = await screen.findByRole('dialog', { name: 'Resolve owner execution' })
    await userEvent.click(within(dialog).getByLabelText('Outcome'))
    await userEvent.click(await screen.findByRole('option', { name: 'Not applicable' }))
    await userEvent.click(within(dialog).getByLabelText('Reason'))
    await userEvent.click(await screen.findByRole('option', { name: 'Out of scope' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Resolve owner execution' }))

    expect(api.resolveDSRExecution).toHaveBeenCalledWith('019c-request-resolve', 'website_manual', {
      version: 7, action: 'correct', expectedAttempt: 0, status: 'not_applicable', reasonCodes: ['DSR_REQUEST_OUT_OF_SCOPE'],
    })
  })

  it('records a completed website export review with its exact reason code', async () => {
    const exportRequest: DSRRequest = {
      ...resolvableRequest,
      request_type: 'access_export',
      executions: [{ ...resolvableRequest.executions![0], action: 'export' }],
    }
    api.listDSRRequests.mockResolvedValue({ requests: [exportRequest], page: 1, per_page: 20 })
    api.getDSRRequest.mockResolvedValue(exportRequest)
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: /019c-request-resolve/ }))
    await screen.findByRole('heading', { name: 'Request details' })
    await userEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    const dialog = await screen.findByRole('dialog', { name: 'Resolve owner execution' })
    expect(within(dialog).getByLabelText('Reason')).toHaveTextContent('Website data review completed')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Resolve owner execution' }))

    expect(api.resolveDSRExecution).toHaveBeenCalledWith('019c-request-resolve', 'website_manual', {
      version: 7, action: 'export', expectedAttempt: 0, status: 'succeeded', reasonCodes: ['DSR_WEBSITE_MANUAL_CHECK_COMPLETED'],
    })
  })

  it('sends optimistic version and structured reason code', async () => {
    renderPage()
    await openRequest()
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }))
    const dialog = await screen.findByRole('dialog', { name: 'Reject request' })
    await userEvent.click(within(dialog).getByLabelText('Reason'))
    await userEvent.click(await screen.findByRole('option', { name: 'Invalid request' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reject request' }))
    expect(api.rejectDSRRequest).toHaveBeenCalledWith('019c-request-1', 7, 'DSR_REQUEST_INVALID')
  })

  it('requires destructive confirmation before erasure approval', async () => {
    api.getDSRRequest.mockResolvedValue({ ...request, request_type: 'erasure' })
    renderPage()
    await openRequest()
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(api.approveDSRRequest).not.toHaveBeenCalled()
    const dialog = await screen.findByRole('alertdialog', { name: 'Approve erasure request?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve erasure' }))
    expect(api.approveDSRRequest).toHaveBeenCalledWith('019c-request-1', 7)
  })

  it('does not render arbitrary free text notes', async () => {
    renderPage()
    await openRequest()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByText(/notes/i)).not.toBeInTheDocument()
  })

  it('reloads persisted mock state after an action', async () => {
    const mock = new MockAdminApi()
    api.listDSRRequests.mockImplementation((params) => mock.listDSRRequests(params))
    api.getDSRRequest.mockImplementation((id) => mock.getDSRRequest(id))
    api.approveDSRRequest.mockImplementation((id, version) => mock.approveDSRRequest(id, version))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: /019c0000-0000-7000-8000-000000000001/ }))
    await screen.findByRole('heading', { name: 'Request details' })

    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Approve this request?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve request' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Resolve' })).toBeInTheDocument()
  })

  it('reloads the request after an optimistic conflict', async () => {
    api.approveDSRRequest.mockRejectedValue(new ApiError(409, 'changed', 'ACC_DSR_CONFLICT'))
    renderPage()
    await openRequest()
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Approve this request?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve request' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('This request changed. The latest details were loaded.')
    expect(api.getDSRRequest).toHaveBeenCalledTimes(2)
    expect(api.listDSRRequests).toHaveBeenCalledTimes(2)
  })

  it('returns to the prior page when an inferred next page is empty', async () => {
    api.listDSRRequests
      .mockResolvedValueOnce({ requests: [], page: 2, per_page: 20 })
      .mockResolvedValueOnce({ requests: [request], page: 1, per_page: 20 })
    renderPage('/data-requests?page=2')

    expect(await screen.findByRole('button', { name: /019c-request-1/ })).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/data-requests')
  })

  it('labels queue cells for the mobile card fallback', async () => {
    renderPage()
    const row = (await screen.findByRole('button', { name: /019c-request-1/ })).closest('tr')!
    expect(within(row).getAllByRole('cell').map((cell) => cell.getAttribute('data-label'))).toEqual([
      'Request type', 'Status', 'Submitted',
    ])
  })
})

function renderPage(entry = '/data-requests') {
  return render(<MemoryRouter initialEntries={[entry]}><LocaleProvider><ToastProvider dismissLabel="Close"><DataRequestsPage /><LocationProbe /></ToastProvider></LocaleProvider></MemoryRouter>)
}

function LocationProbe() { const location = useLocation(); return <span data-testid="location">{location.pathname}{location.search}</span> }

async function openRequest() {
  await userEvent.click(await screen.findByRole('button', { name: /019c-request-1/ }))
  await screen.findByRole('heading', { name: 'Request details' })
}
