import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import type { DSRAttachment, DSRRequest } from '../lib/api'
import { DSRAttachmentsPanel } from './DSRAttachmentsPanel'

const request: DSRRequest = { id: 'case-1', request_type: 'access_export', status: 'processing', version: 7, submitted_at: '2026-09-01T00:00:00Z', identity_verified_at: '2026-09-01T00:00:00Z', executions: [{ owner: 'website_manual', action: 'export', status: 'manual', attempt_count: 0, result_summary: {} }] }
const attachment: DSRAttachment = { id: 'attachment-1', request_id: 'case-1', owner: 'website_manual', uploader_id: 'uploader-1', checksum: 'abc123', size_bytes: 100, status: 'uploaded', scan_status: 'clean', review_scope: '', created_at: '2026-09-01T00:00:00Z', expires_at: '2099-09-01T00:00:00Z' }
const api = { listDSRAttachments: vi.fn(), uploadDSRAttachment: vi.fn(), approveDSRAttachment: vi.fn(), discardDSRAttachment: vi.fn() }
const mutate = vi.fn(async (action: () => Promise<unknown>) => { await action(); return true })
beforeEach(() => { vi.clearAllMocks(); api.listDSRAttachments.mockResolvedValue([]); api.uploadDSRAttachment.mockResolvedValue(attachment); api.approveDSRAttachment.mockResolvedValue({ ...attachment, status: 'approved' }) })
function mount(canManage = true, value = request) { return render(<DSRAttachmentsPanel api={api} canManage={canManage} request={value} locale="en" mutate={mutate} />) }

it('uploads a ZIP with the selected case version and rejects oversize files', async () => {
  mount()
  const input = await screen.findByLabelText('Supplementary ZIP')
  const oversized = new File(['zip'], 'records.zip', { type: 'application/zip' })
  Object.defineProperty(oversized, 'size', { value: 10 * 1024 * 1024 + 1 })
  fireEvent.change(input, { target: { files: [oversized] } })
  expect(screen.getByRole('alert')).toHaveTextContent('Choose a ZIP no larger than 10 MiB.')
  expect(screen.getByRole('button', { name: 'Upload ZIP' })).toBeDisabled()
  const file = new File(['zip'], 'records.zip', { type: 'application/zip' })
  fireEvent.change(input, { target: { files: [file] } })
  await userEvent.click(screen.getByRole('button', { name: 'Upload ZIP' }))
  expect(api.uploadDSRAttachment).toHaveBeenCalledWith('case-1', 7, file)
})

it('requires a clean scan, checked scope and original-file review before approval', async () => {
  api.listDSRAttachments.mockResolvedValue([attachment])
  mount()
  expect(await screen.findByText('abc123')).toBeInTheDocument()
  expect(screen.getByText('uploader-1')).toBeInTheDocument()
  const approve = screen.getByRole('button', { name: 'Approve for export' })
  expect(approve).toBeDisabled()
  await userEvent.type(screen.getByLabelText('Records and scope checked'), 'Website notes for this applicant')
  expect(approve).toBeDisabled()
  await userEvent.click(screen.getByRole('checkbox', { name: /reviewed the original ZIP/ }))
  await userEvent.click(approve)
  expect(api.approveDSRAttachment).toHaveBeenCalledWith('case-1', 'attachment-1', 7, 'Website notes for this applicant')
})

it.each(['pending', 'infected', undefined])('never approves a ZIP with scan state %s', async (scan_status) => {
  api.listDSRAttachments.mockResolvedValue([{ ...attachment, scan_status }])
  mount()
  await screen.findByText('abc123')
  await userEvent.type(screen.getByLabelText('Records and scope checked'), 'Reviewed')
  await userEvent.click(screen.getByRole('checkbox', { name: /reviewed the original ZIP/ }))
  expect(screen.getByRole('button', { name: 'Approve for export' })).toBeDisabled()
  expect(api.approveDSRAttachment).not.toHaveBeenCalled()
})

it('keeps attachments read-only for readers and closed cases', async () => {
  api.listDSRAttachments.mockResolvedValue([attachment])
  const view = mount(false)
  await screen.findByText('abc123')
  expect(screen.queryByLabelText('Supplementary ZIP')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Approve for export' })).not.toBeInTheDocument()
  view.unmount()
  mount(true, { ...request, status: 'completed' })
  await screen.findByText('abc123')
  expect(screen.queryByLabelText('Supplementary ZIP')).not.toBeInTheDocument()
})

it('discards only the selected attachment using the latest request version', async () => {
  api.listDSRAttachments.mockResolvedValue([attachment])
  mount(true, { ...request, version: 9 })
  await userEvent.click(await screen.findByRole('button', { name: 'Discard attachment' }))
  expect(api.discardDSRAttachment).toHaveBeenCalledWith('case-1', 'attachment-1', 9)
  await waitFor(() => expect(api.listDSRAttachments).toHaveBeenCalledTimes(2))
})

it('shows the selectable exact delivery evidence path only for an approved valid clean ZIP', async () => {
 api.listDSRAttachments.mockResolvedValue([{ ...attachment, status: 'approved' }])
 const view = mount()
 const evidence = await screen.findByLabelText('Private evidence reference')
 expect(evidence).toHaveValue('supplements/attachment-1.zip')
 expect(evidence).toHaveAttribute('readonly')
 fireEvent.focus(evidence)
 expect((evidence as HTMLInputElement).selectionEnd).toBe('supplements/attachment-1.zip'.length)
 view.unmount()
 api.listDSRAttachments.mockResolvedValue([{ ...attachment, status: 'approved', scan_status: 'infected' }])
 mount()
 await screen.findByText('abc123')
 expect(screen.queryByLabelText('Private evidence reference')).not.toBeInTheDocument()
})
