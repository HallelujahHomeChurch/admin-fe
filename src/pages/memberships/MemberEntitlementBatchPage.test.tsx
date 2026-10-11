import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { useAuth } from '../../auth/auth-context'
import { useLocale } from '../../preferences/locale-context'
import { MemberEntitlementBatchPage } from './MemberEntitlementBatchPage'
import type { EntitlementBatch, EntitlementBatchOptions } from '../../lib/operations-api'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: vi.fn(() => ({ locale: 'en' })) }))
const operationsApi = {
  getEntitlementBatchOptions: vi.fn(), previewEntitlementBatch: vi.fn(), getEntitlementBatch: vi.fn(),
  listEntitlementBatchItems: vi.fn(), confirmEntitlementBatch: vi.fn(), executeEntitlementBatch: vi.fn(), listMembers: vi.fn(),
  createEntitlementAssignment: vi.fn(),
}
const code = 'video.meeting-recordings.access'
const options: EntitlementBatchOptions = { global: true, entitlementCodes: [code], audienceKinds: ['all', 'church', 'members'], units: [{ id: 'church', name: 'Main Church', kind: 'church', entitlementCodes: [code] }] }
function batch(status: EntitlementBatch['status'] = 'preview', pending = 101): EntitlementBatch {
  return { id: 'batch-1', version: 1, entitlementCode: code, source: 'manual_assignment', audience: { kind: 'all' }, excludedMemberIds: [], status,
    counts: { total: 101, pending, granted: 101 - pending, alreadyGranted: 0, excluded: 0, ineligible: 0, skippedChanged: 0, failed: 0 },
    createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1800000).toISOString(), executeUntil: new Date(Date.now() + 86400000).toISOString() }
}
function mount(path = '/memberships/entitlements/batch') { return render(<MemoryRouter initialEntries={[path]}><MemberEntitlementBatchPage /></MemoryRouter>) }
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(useLocale).mockReturnValue({ locale: 'en' } as never)
  operationsApi.getEntitlementBatchOptions.mockResolvedValue(options)
  operationsApi.previewEntitlementBatch.mockResolvedValue(batch())
  operationsApi.getEntitlementBatch.mockResolvedValue(batch('confirmed'))
  operationsApi.listEntitlementBatchItems.mockResolvedValue({ items: [{ id: 'item-1', memberId: 'member-1', displayName: 'Alice', status: 'pending' }], nextCursor: 'next-50' })
  operationsApi.confirmEntitlementBatch.mockResolvedValue(batch('confirmed'))
  operationsApi.executeEntitlementBatch.mockResolvedValueOnce(batch('confirmed', 51)).mockResolvedValueOnce(batch('confirmed', 1)).mockResolvedValue(batch('completed', 0))
  operationsApi.listMembers.mockResolvedValue([{ id: 'member-1', account: { displayName: 'Alice' } }])
  vi.mocked(useAuth).mockReturnValue({ operationsApi, profile: { id: 'actor', permissions: ['memberships:read'] } } as never)
})
it('does not infer grant capability from roster permission', async () => {
  operationsApi.getEntitlementBatchOptions.mockRejectedValue(new OperationsApiError(403, 'forbidden'))
  mount()
  expect(await screen.findByRole('alert')).toHaveTextContent(/permission/i)
  expect(screen.queryByRole('button', { name: 'Preview' })).not.toBeInTheDocument()
  expect(operationsApi.listMembers).not.toHaveBeenCalled()
})
it('uses the backend all audience and fixed snapshot, then runs 101 pending members in sequence', async () => {
  const user = userEvent.setup(); mount()
  await screen.findByRole('button', { name: 'Preview' })
  await user.click(screen.getByRole('button', { name: /Audience/ }))
  await user.click(screen.getByRole('option', { name: 'All active members' }))
  await user.click(screen.getByRole('button', { name: 'Preview' }))
  expect(operationsApi.previewEntitlementBatch).toHaveBeenCalledWith({ entitlementCode: code, audience: { kind: 'all' }, excludedMemberIds: [] }, expect.any(String))
  expect(operationsApi.listMembers).not.toHaveBeenCalled()
  await user.click(await screen.findByRole('button', { name: 'Confirm batch' }))
  expect((await screen.findAllByText(/future members/i)).length).toBeGreaterThan(0)
  await user.click(screen.getByRole('button', { name: 'Confirm and grant' }))
  await waitFor(() => expect(operationsApi.executeEntitlementBatch).toHaveBeenCalledTimes(3))
  expect(operationsApi.executeEntitlementBatch.mock.calls).toEqual([['batch-1'], ['batch-1'], ['batch-1']])
  expect(operationsApi.createEntitlementAssignment).not.toHaveBeenCalled()
  expect(await screen.findByText('Completed')).toBeInTheDocument()
})
it('resumes existing batch history without recreating assignments or audience', async () => {
  operationsApi.getEntitlementBatch.mockResolvedValue(batch('completed', 0))
  operationsApi.listEntitlementBatchItems.mockResolvedValue({ items: [{ id: 'i', memberId: 'm', displayName: 'Previously granted', status: 'already_granted' }] })
  mount('/memberships/entitlements/batch?batchId=batch-1')
  expect(await screen.findByText('Completed')).toBeInTheDocument()
  expect(screen.getByText(/history.*current access/i)).toBeInTheDocument()
  expect(operationsApi.previewEntitlementBatch).not.toHaveBeenCalled()
  expect(operationsApi.createEntitlementAssignment).not.toHaveBeenCalled()
})
it('stops on permission loss and removes batch member data', async () => {
  operationsApi.executeEntitlementBatch.mockReset().mockRejectedValue(new OperationsApiError(403, 'forbidden'))
  mount('/memberships/entitlements/batch?batchId=batch-1')
  const user = userEvent.setup(); await user.click(await screen.findByRole('button', { name: 'Continue pending' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/permission/i)
  expect(screen.queryByText('Alice')).not.toBeInTheDocument()
  expect(operationsApi.executeEntitlementBatch).toHaveBeenCalledTimes(1)
})
it('reads the same batch after unknown execute result and waits for explicit continuation', async () => {
  operationsApi.executeEntitlementBatch.mockReset().mockRejectedValue(new TypeError('response lost'))
  mount('/memberships/entitlements/batch?batchId=batch-1')
  const user = userEvent.setup(); await user.click(await screen.findByRole('button', { name: 'Continue pending' }))
  await waitFor(() => expect(operationsApi.getEntitlementBatch).toHaveBeenCalledTimes(2))
  expect(operationsApi.executeEntitlementBatch).toHaveBeenCalledTimes(1)
  expect(await screen.findByRole('alert')).toHaveTextContent(/same batch/i)
})

it('keeps explicit selections and exclusions across candidate pages and invalidates the old preview', async () => {
  const user = userEvent.setup(); mount()
  await user.type(await screen.findByRole('textbox', { name: 'Find members' }), 'member')
  await user.click(await screen.findByRole('button', { name: 'Select' }))
  await user.click(screen.getByRole('button', { name: 'Exclude' }))
  operationsApi.listMembers.mockResolvedValue([{ id: 'member-2', account: { displayName: 'Bob' } }])
  await user.clear(screen.getByRole('textbox', { name: 'Find members' }))
  await user.type(screen.getByRole('textbox', { name: 'Find members' }), 'other')
  await screen.findByText('Bob')
  await user.click(screen.getByRole('button', { name: 'Select' }))
  await user.click(screen.getByRole('button', { name: 'Preview' }))
  expect(operationsApi.previewEntitlementBatch).toHaveBeenCalledWith({ entitlementCode: code, audience: { kind: 'members', memberIds: ['member-1', 'member-2'] }, excludedMemberIds: ['member-1'] }, expect.any(String))
  await screen.findByRole('button', { name: 'Confirm batch' })
  await user.click(screen.getByRole('button', { name: 'Remove Bob' }))
  expect(screen.queryByRole('button', { name: 'Confirm batch' })).not.toBeInTheDocument()
})
it('retains the preview key after response loss and locks conditions until the retry resolves', async () => {
  operationsApi.previewEntitlementBatch.mockRejectedValueOnce(new TypeError('response lost')).mockResolvedValue(batch())
  const user = userEvent.setup(); mount()
  await user.click(await screen.findByRole('button', { name: /Audience/ }))
  await user.click(screen.getByRole('option', { name: 'All active members' }))
  await user.click(screen.getByRole('button', { name: 'Preview' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/same preview/i)
  expect(screen.getByRole('button', { name: /Audience/ })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Preview' }))
  await screen.findByRole('button', { name: 'Confirm batch' })
  expect(operationsApi.previewEntitlementBatch.mock.calls[0]).toEqual(operationsApi.previewEntitlementBatch.mock.calls[1])
})
it('does not confirm an expired preview', async () => {
  operationsApi.getEntitlementBatch.mockResolvedValue({ ...batch(), expiresAt: '2020-01-01T00:00:00Z' })
  mount('/memberships/entitlements/batch?batchId=batch-1')
  expect(await screen.findByRole('button', { name: 'Confirm batch' })).toBeDisabled()
  expect(operationsApi.confirmEntitlementBatch).not.toHaveBeenCalled()
})
it('does not create another preview or execute again after confirm response loss', async () => {
  operationsApi.getEntitlementBatch.mockResolvedValueOnce(batch()).mockResolvedValue(batch('confirmed'))
  operationsApi.confirmEntitlementBatch.mockRejectedValue(new TypeError('lost confirmation'))
  const user = userEvent.setup(); mount('/memberships/entitlements/batch?batchId=batch-1')
  await user.click(await screen.findByRole('button', { name: 'Confirm batch' }))
  await user.click(screen.getByRole('button', { name: 'Confirm and grant' }))
  await screen.findByRole('button', { name: 'Continue pending' })
  expect(operationsApi.confirmEntitlementBatch).toHaveBeenCalledTimes(1)
  expect(operationsApi.executeEntitlementBatch).not.toHaveBeenCalled()
  expect(operationsApi.previewEntitlementBatch).not.toHaveBeenCalled()
})
it('does not execute another chunk after unmount', async () => {
  let resolve: (value: EntitlementBatch) => void = () => {}
  operationsApi.executeEntitlementBatch.mockReset().mockReturnValue(new Promise<EntitlementBatch>(done => { resolve = done }))
  const user = userEvent.setup(); const view = mount('/memberships/entitlements/batch?batchId=batch-1')
  await user.click(await screen.findByRole('button', { name: 'Continue pending' }))
  view.unmount(); resolve(batch('confirmed', 51))
  await Promise.resolve(); await Promise.resolve()
  expect(operationsApi.executeEntitlementBatch).toHaveBeenCalledTimes(1)
})

it('blocks replacement preview if both execute response and recovery read are unknown', async () => {
  operationsApi.executeEntitlementBatch.mockReset().mockRejectedValue(new TypeError('response lost'))
  operationsApi.getEntitlementBatch.mockResolvedValueOnce(batch('confirmed')).mockRejectedValue(new TypeError('read lost'))
  const user = userEvent.setup(); mount('/memberships/entitlements/batch?batchId=batch-1')
  await user.click(await screen.findByRole('button', { name: 'Continue pending' }))
  await waitFor(() => expect(operationsApi.getEntitlementBatch).toHaveBeenCalledTimes(2))
  expect(screen.getByRole('button', { name: 'New preview' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Continue pending' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Refresh batch' })).not.toBeDisabled()
})
it('uses scoped unit policy options and never shows all-member mode to a responsible person', async () => {
  operationsApi.getEntitlementBatchOptions.mockResolvedValue({ global: false, entitlementCodes: [code, 'bulletin.general.en.access'], audienceKinds: ['members'], units: [{ id: 'family', kind: 'family', name: 'Family', entitlementCodes: [code] }] })
  const user = userEvent.setup(); mount()
  await user.click(await screen.findByRole('button', { name: /Management scope/ }))
  await user.click(screen.getByRole('option', { name: 'Family' }))
  await user.click(screen.getByRole('button', { name: /Feature/ }))
  expect(screen.queryByRole('option', { name: /General bulletin/ })).not.toBeInTheDocument()
  await user.click(screen.getByRole('option', { name: 'Meeting recordings' }))
  await user.type(screen.getByRole('textbox', { name: 'Find members' }), 'Alice')
  await user.click(await screen.findByRole('button', { name: 'Select' }))
  await user.click(screen.getByRole('button', { name: 'Preview' }))
  expect(operationsApi.previewEntitlementBatch).toHaveBeenCalledWith({ entitlementCode: code, audience: { kind: 'members', memberIds: ['member-1'], unitId: 'family' }, excludedMemberIds: [] }, expect.any(String))
  expect(operationsApi.listMembers).toHaveBeenCalledWith(expect.objectContaining({ orgUnitId: 'family' }))
})
it('paginates the saved snapshot using the backend cursor', async () => {
  mount('/memberships/entitlements/batch?batchId=batch-1')
  const user = userEvent.setup(); await screen.findByText('Alice')
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(operationsApi.listEntitlementBatchItems).toHaveBeenCalledWith('batch-1', 'next-50')
})
it('blocks double-click execution while one chunk is pending', async () => {
  operationsApi.executeEntitlementBatch.mockReset().mockReturnValue(new Promise(() => {}))
  const user = userEvent.setup(); mount('/memberships/entitlements/batch?batchId=batch-1')
  await user.dblClick(await screen.findByRole('button', { name: 'Continue pending' }))
  expect(operationsApi.executeEntitlementBatch).toHaveBeenCalledTimes(1)
})
it('stops on rate limiting and cools down rather than replacing or immediately retrying the job', async () => {
  operationsApi.executeEntitlementBatch.mockReset().mockRejectedValue(new OperationsApiError(429, 'rate_limited'))
  const user = userEvent.setup(); mount('/memberships/entitlements/batch?batchId=batch-1')
  await user.click(await screen.findByRole('button', { name: 'Continue pending' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/30 seconds/)
  expect(screen.getByRole('button', { name: 'Continue pending' })).toBeDisabled()
  expect(operationsApi.executeEntitlementBatch).toHaveBeenCalledTimes(1)
})

it('recovers a known preview ID by reading it when item loading fails', async () => {
  operationsApi.listEntitlementBatchItems.mockRejectedValueOnce(new TypeError('items unavailable')).mockResolvedValue({ items: [] })
  operationsApi.getEntitlementBatch.mockResolvedValue(batch())
  const user = userEvent.setup(); mount()
  await user.click(await screen.findByRole('button', { name: /Audience/ }))
  await user.click(screen.getByRole('option', { name: 'All active members' }))
  await user.click(screen.getByRole('button', { name: 'Preview' }))
  await waitFor(() => expect(operationsApi.getEntitlementBatch).toHaveBeenCalledWith('batch-1'))
  expect(operationsApi.previewEntitlementBatch).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button', { name: /Audience/ })).not.toBeDisabled()
})

it('retains selected individuals across actual candidate pagination without using the page as audience', async () => {
  operationsApi.listMembers.mockResolvedValueOnce(Array.from({ length: 50 }, (_, index) => ({ id: `member-${index + 1}`, account: { displayName: index === 0 ? 'Alice' : `Other ${index}` } }))).mockResolvedValue([{ id: 'member-51', account: { displayName: 'Bob' } }])
  const user = userEvent.setup(); mount()
  await user.type(await screen.findByRole('textbox', { name: 'Find members' }), 'member')
  await screen.findByText('Alice')
  await user.click(within(screen.getByText('Alice').closest('tr')!).getByRole('button', { name: 'Select' }))
  await user.click(screen.getByRole('button', { name: 'Next' }))
  await screen.findByText('Bob')
  await user.click(screen.getByRole('button', { name: 'Select' }))
  await user.click(screen.getByRole('button', { name: 'Preview' }))
  expect(operationsApi.previewEntitlementBatch).toHaveBeenCalledWith({ entitlementCode: code, audience: { kind: 'members', memberIds: ['member-1', 'member-51'] }, excludedMemberIds: [] }, expect.any(String))
})
it('keeps confirmation retry on the same version and key after an unknown response with no committed confirmation', async () => {
  operationsApi.getEntitlementBatch.mockResolvedValue(batch())
  operationsApi.confirmEntitlementBatch.mockRejectedValueOnce(new TypeError('lost')).mockResolvedValue(batch('confirmed'))
  const user = userEvent.setup(); mount('/memberships/entitlements/batch?batchId=batch-1')
  await user.click(await screen.findByRole('button', { name: 'Confirm batch' }))
  await user.click(screen.getByRole('button', { name: 'Confirm and grant' }))
  await waitFor(() => expect(operationsApi.getEntitlementBatch).toHaveBeenCalledTimes(2))
  await user.click(screen.getByRole('button', { name: 'Confirm batch' }))
  await user.click(screen.getByRole('button', { name: 'Confirm and grant' }))
  expect(operationsApi.confirmEntitlementBatch.mock.calls[0]).toEqual(operationsApi.confirmEntitlementBatch.mock.calls[1])
})
it('blocks confirmation after a version conflict until a fresh preview is explicitly created', async () => {
  operationsApi.getEntitlementBatch.mockResolvedValueOnce(batch()).mockResolvedValue({ ...batch(), version: 2 })
  operationsApi.confirmEntitlementBatch.mockRejectedValue(new OperationsApiError(409, 'version_conflict'))
  const user = userEvent.setup(); mount('/memberships/entitlements/batch?batchId=batch-1')
  await user.click(await screen.findByRole('button', { name: 'Confirm batch' }))
  await user.click(screen.getByRole('button', { name: 'Confirm and grant' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/changed or expired/i)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm batch' })).toBeDisabled())
  expect(operationsApi.executeEntitlementBatch).not.toHaveBeenCalled()
})

it('restores the server-saved selectors when a preview is reopened by batch ID', async () => {
  operationsApi.getEntitlementBatch.mockResolvedValue({ ...batch(), audience: { kind: 'members', memberIds: ['member-1'] }, excludedMemberIds: ['member-2'] })
  mount('/memberships/entitlements/batch?batchId=batch-1')
  await screen.findByRole('button', { name: 'Confirm batch' })
  expect(screen.getByText('Selected members (1)')).toBeInTheDocument()
  expect(screen.getByText('Excluded members (1)')).toBeInTheDocument()
})

it('shows three pages for a saved 101-member cohort even before loading later cursors', async () => {
  mount('/memberships/entitlements/batch?batchId=batch-1')
  await screen.findByText('Alice')
  expect(screen.getByText('1 / 3')).toBeInTheDocument()
})

function navigable() {
  const router = createMemoryRouter([{ path: '/memberships/entitlements/batch', element: <MemberEntitlementBatchPage /> }], { initialEntries: ['/memberships/entitlements/batch?batchId=batch-1'] })
  const view = render(<RouterProvider router={router} />)
  return { router, view }
}
it('clears the previous batch while a different URL batch is loading and fails closed if that read fails', async () => {
  let rejectB: (cause: unknown) => void = () => {}
  operationsApi.getEntitlementBatch.mockResolvedValueOnce(batch('confirmed')).mockReturnValueOnce(new Promise((_resolve, reject) => { rejectB = reject }))
  const { router } = navigable(); await screen.findByText('Alice')
  await act(async () => { await router.navigate('/memberships/entitlements/batch?batchId=batch-2') })
  expect(screen.queryByText('Alice')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Continue pending' })).not.toBeInTheDocument()
  await act(async () => { rejectB(new TypeError('B unavailable')) })
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.queryByText('Alice')).not.toBeInTheDocument()
  expect(operationsApi.executeEntitlementBatch).not.toHaveBeenCalled()
})
it('ignores an out-of-order previous URL batch read', async () => {
  let resolveA: (value: EntitlementBatch) => void = () => {}
  operationsApi.getEntitlementBatch.mockReturnValueOnce(new Promise(resolve => { resolveA = resolve })).mockResolvedValue({ ...batch('completed', 0), id: 'batch-2' })
  operationsApi.listEntitlementBatchItems.mockImplementation(async (id: string) => ({ items: [{ id, displayName: id === 'batch-2' ? 'Bob' : 'Alice', memberId: id, status: 'pending' }] }))
  const { router } = navigable()
  await waitFor(() => expect(operationsApi.getEntitlementBatch).toHaveBeenCalledWith('batch-1'))
  await act(async () => { await router.navigate('/memberships/entitlements/batch?batchId=batch-2') })
  await screen.findByText('Bob')
  await act(async () => { resolveA(batch('confirmed')) })
  expect(screen.getByText('Bob')).toBeInTheDocument()
  expect(screen.queryByText('Alice')).not.toBeInTheDocument()
})
it('stops previous batch chunk continuation after the URL batch changes', async () => {
  let resolveChunk: (value: EntitlementBatch) => void = () => {}
  operationsApi.getEntitlementBatch.mockResolvedValueOnce(batch('confirmed')).mockResolvedValue({ ...batch('completed', 0), id: 'batch-2' })
  operationsApi.executeEntitlementBatch.mockReset().mockReturnValueOnce(new Promise(resolve => { resolveChunk = resolve })).mockResolvedValue(batch('completed', 0))
  operationsApi.listEntitlementBatchItems.mockImplementation(async (id: string) => ({ items: [{ id, displayName: id === 'batch-2' ? 'Bob' : 'Alice', memberId: id, status: 'pending' }] }))
  const user = userEvent.setup(); const { router } = navigable()
  await user.click(await screen.findByRole('button', { name: 'Continue pending' }))
  await act(async () => { await router.navigate('/memberships/entitlements/batch?batchId=batch-2') })
  await screen.findByText('Bob')
  await act(async () => { resolveChunk(batch('confirmed', 51)) })
  expect(screen.getByText('Bob')).toBeInTheDocument()
  expect(operationsApi.executeEntitlementBatch).toHaveBeenCalledTimes(1)
})
it('blocks the canonical 412 confirmation mismatch until a fresh preview', async () => {
  operationsApi.getEntitlementBatch.mockResolvedValueOnce(batch()).mockResolvedValue({ ...batch(), version: 2 })
  operationsApi.confirmEntitlementBatch.mockRejectedValue(new OperationsApiError(412, 'version_mismatch'))
  const user = userEvent.setup(); mount('/memberships/entitlements/batch?batchId=batch-1')
  await user.click(await screen.findByRole('button', { name: 'Confirm batch' }))
  await user.click(screen.getByRole('button', { name: 'Confirm and grant' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/changed or expired/i)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm batch' })).toBeDisabled())
})
it('keeps the exact uncertain preview input and key when locale changes', async () => {
  operationsApi.getEntitlementBatchOptions.mockResolvedValue({ ...options, entitlementCodes: ['bulletin.general.en.access', code] })
  operationsApi.previewEntitlementBatch.mockRejectedValueOnce(new TypeError('lost')).mockResolvedValue(batch())
  const user = userEvent.setup(); const view = mount()
  await user.click(await screen.findByRole('button', { name: /Audience/ }))
  await user.click(screen.getByRole('option', { name: 'All active members' }))
  await user.click(screen.getByRole('button', { name: /Feature/ }))
  await user.click(screen.getByRole('option', { name: 'Meeting recordings' }))
  await user.click(screen.getByRole('button', { name: 'Preview' }))
  await screen.findByRole('alert')
  vi.mocked(useLocale).mockReturnValue({ locale: 'zh-Hant' } as never)
  view.rerender(<MemoryRouter><MemberEntitlementBatchPage /></MemoryRouter>)
  await user.click(screen.getByRole('button', { name: '預覽' }))
  await screen.findByRole('button', { name: '確認批次' })
  expect(operationsApi.getEntitlementBatchOptions).toHaveBeenCalledTimes(1)
  expect(operationsApi.previewEntitlementBatch.mock.calls[1]).toEqual(operationsApi.previewEntitlementBatch.mock.calls[0])
})

it.each([false, true])('filters church exclusions to the selected active church (global=%s)', async global => {
  operationsApi.getEntitlementBatchOptions.mockResolvedValue({ ...options, global })
  const user = userEvent.setup(); mount('/memberships/entitlements/batch?churchId=church')
  await user.type(await screen.findByRole('textbox', { name: 'Find members' }), 'Alice')
  await user.click(await screen.findByRole('button', { name: 'Exclude' }))
  expect(operationsApi.listMembers).toHaveBeenLastCalledWith({ q: 'Alice', page: 1, limit: 50, churchId: 'church', status: 'active', signal: expect.any(AbortSignal) })
  await user.click(screen.getByRole('button', { name: 'Preview' }))
  expect(operationsApi.previewEntitlementBatch).toHaveBeenCalledWith({ entitlementCode: code, audience: { kind: 'church', churchOrgUnitId: 'church' }, excludedMemberIds: ['member-1'] }, expect.any(String))
})
it('uses church membership for scoped individual selection and exclusions', async () => {
  operationsApi.getEntitlementBatchOptions.mockResolvedValue({ ...options, global: false })
  const user = userEvent.setup(); mount()
  await user.click(await screen.findByRole('button', { name: /Management scope/ }))
  await user.click(screen.getByRole('option', { name: 'Main Church' }))
  await user.click(screen.getByRole('button', { name: /Feature/ }))
  await user.click(screen.getByRole('option', { name: 'Meeting recordings' }))
  await user.type(screen.getByRole('textbox', { name: 'Find members' }), 'Alice')
  await user.click(await screen.findByRole('button', { name: 'Select' }))
  await user.click(screen.getByRole('button', { name: 'Exclude' }))
  expect(operationsApi.listMembers).toHaveBeenLastCalledWith({ q: 'Alice', page: 1, limit: 50, churchId: 'church', signal: expect.any(AbortSignal) })
  await user.click(screen.getByRole('button', { name: 'Preview' }))
  expect(operationsApi.previewEntitlementBatch).toHaveBeenCalledWith({ entitlementCode: code, audience: { kind: 'members', unitId: 'church', memberIds: ['member-1'] }, excludedMemberIds: ['member-1'] }, expect.any(String))
})
it('keeps a delegated descendant unit selectable with its organization roster filter', async () => {
  operationsApi.getEntitlementBatchOptions.mockResolvedValue({ global: false, entitlementCodes: [code], audienceKinds: ['members'], units: [
    { id: 'family', kind: 'family', name: 'Family', entitlementCodes: [code] },
    { id: 'group', kind: 'group', name: 'Child group', entitlementCodes: [code] },
  ] })
  const user = userEvent.setup(); mount()
  await user.click(await screen.findByRole('button', { name: /Management scope/ }))
  await user.click(screen.getByRole('option', { name: 'Child group' }))
  await user.click(screen.getByRole('button', { name: /Feature/ }))
  await user.click(screen.getByRole('option', { name: 'Meeting recordings' }))
  await user.type(screen.getByRole('textbox', { name: 'Find members' }), 'Alice')
  await user.click(await screen.findByRole('button', { name: 'Select' }))
  expect(operationsApi.listMembers).toHaveBeenLastCalledWith({ q: 'Alice', page: 1, limit: 50, orgUnitId: 'group', signal: expect.any(AbortSignal) })
  await user.click(screen.getByRole('button', { name: 'Preview' }))
  expect(operationsApi.previewEntitlementBatch).toHaveBeenCalledWith({ entitlementCode: code, audience: { kind: 'members', unitId: 'group', memberIds: ['member-1'] }, excludedMemberIds: [] }, expect.any(String))
})
it('waits for a selected church before searching church exclusions', async () => {
  const user = userEvent.setup(); mount()
  await user.click(await screen.findByRole('button', { name: /Audience/ }))
  await user.click(screen.getByRole('option', { name: 'Active members of a church' }))
  await user.type(screen.getByRole('textbox', { name: 'Find members' }), 'Alice')
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 250)) })
  expect(operationsApi.listMembers).not.toHaveBeenCalled()
})
