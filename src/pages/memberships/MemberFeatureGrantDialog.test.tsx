import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { useAuth } from '../../auth/auth-context'
import type { EntitlementBatch, EntitlementBatchOptions } from '../../lib/operations-api'
import { MemberFeatureGrantRedirect } from './MemberFeatureGrantRedirect'
import { MemberFeatureGrantAction } from './MemberFeatureGrantAction'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../preferences/locale-context', () => ({ useLocale: () => ({ locale: 'en' }) }))
const operationsApi = { getEntitlementBatchOptions: vi.fn(), previewEntitlementBatch: vi.fn(), confirmEntitlementBatch: vi.fn(), getEntitlementBatch: vi.fn(), listEntitlementBatchCandidates: vi.fn(), listEntitlementBatchItems: vi.fn(), executeEntitlementBatch: vi.fn() }
const code = 'video.meeting-recordings.access'
const options: EntitlementBatchOptions = { global: true, entitlementCodes: [code], audienceKinds: ['all', 'church', 'members'], units: [{ id: 'church', name: 'Main Church', kind: 'church', entitlementCodes: [code] }] }
function batch(status: EntitlementBatch['status'] = 'preview', pending = 5): EntitlementBatch { return { id: '10000000-0000-4000-8000-000000000001', version: 7, status, entitlementCode: code, source: 'manual_assignment', audience: { kind: 'all' }, excludedMemberIds: [], counts: { total: 10, pending, granted: 5 - pending, alreadyGranted: 5, ineligible: 0, excluded: 0, failed: 0, skippedChanged: 0 }, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1800000).toISOString() } }
function mount(churchId?: string) { return render(<MemoryRouter><MemberFeatureGrantAction churchId={churchId} /></MemoryRouter>) }
async function open() { await userEvent.click(await screen.findByRole('button', { name: 'Grant feature' })) }
async function choose(label: string, option: string) { await userEvent.click(screen.getByRole('button', { name: new RegExp(`${label}$`) })); await userEvent.click(screen.getByRole('option', { name: option })) }
async function all() { await choose('Feature', 'Meeting recordings'); await choose('Scope', 'All eligible members') }
beforeEach(() => { vi.resetAllMocks(); localStorage.clear(); operationsApi.getEntitlementBatchOptions.mockResolvedValue(options); operationsApi.previewEntitlementBatch.mockResolvedValue(batch()); operationsApi.confirmEntitlementBatch.mockResolvedValue(batch('confirmed')); operationsApi.getEntitlementBatch.mockResolvedValue(batch('confirmed')); operationsApi.listEntitlementBatchCandidates.mockResolvedValue({ items: [] }); vi.mocked(useAuth).mockReturnValue({ operationsApi, profile: { id: 'actor', permissions: [] } } as never) })
it('requires choices, shows only the new count, and confirms that exact snapshot once without items or execute', async () => {
  mount(); await open(); expect(screen.getByRole('dialog', { name: 'Grant feature' })).toBeInTheDocument(); expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled(); expect(operationsApi.previewEntitlementBatch).not.toHaveBeenCalled()
  await all(); await screen.findByText('New grants: 5'); expect(screen.queryByRole('button', { name: /preview/i })).not.toBeInTheDocument(); expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  await userEvent.dblClick(screen.getByRole('button', { name: 'Confirm' })); await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(operationsApi.confirmEntitlementBatch).toHaveBeenCalledTimes(1); expect(operationsApi.confirmEntitlementBatch).toHaveBeenCalledWith(batch().id, 7, `entitlement-batch-confirm-${batch().id}-7`)
  expect(screen.getByRole('status')).toHaveTextContent('Granting access'); expect(operationsApi.executeEntitlementBatch).not.toHaveBeenCalled(); expect(operationsApi.listEntitlementBatchItems).not.toHaveBeenCalled()
})
it('cancels without confirming and prevents zero new grants', async () => { operationsApi.previewEntitlementBatch.mockResolvedValue(batch('preview', 0)); mount(); await open(); await all(); await screen.findByText('New grants: 0'); expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled(); await userEvent.click(screen.getAllByRole('button', { name: 'Cancel' }).at(-1)!); expect(operationsApi.confirmEntitlementBatch).not.toHaveBeenCalled() })
it('invalidates the count immediately and ignores a late old snapshot', async () => {
  let resolve: (value: EntitlementBatch) => void = () => {}; operationsApi.previewEntitlementBatch.mockReturnValueOnce(new Promise(done => { resolve = done })).mockResolvedValue({ ...batch(), id: '10000000-0000-4000-8000-000000000002', counts: { ...batch().counts, pending: 3 } })
  mount(); await open(); await all(); await waitFor(() => expect(operationsApi.previewEntitlementBatch).toHaveBeenCalledTimes(1)); await choose('Scope', 'Members of a church'); expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled(); await choose('Church', 'Main Church'); await screen.findByText('New grants: 3'); await act(async () => resolve(batch())); expect(screen.queryByText('New grants: 5')).not.toBeInTheDocument()
})
it('uses qualified candidates only for selected members, retaining authorized name/email and cursors', async () => {
  operationsApi.listEntitlementBatchCandidates.mockResolvedValueOnce({ items: [{ id: 'one', account: { displayName: 'Alex', email: 'alex@example.test' } }], nextCursor: 'opaque' }).mockResolvedValue({ items: [{ id: 'two', account: { displayName: 'Alex' } }] })
  mount(); await open(); await choose('Feature', 'Meeting recordings'); await choose('Scope', 'Selected members'); const search = screen.getByRole('textbox', { name: 'Find members' }); fireEvent.change(search, { target: { value: ' 𠮷 ' } }); await act(async () => { await new Promise(done => setTimeout(done, 250)) }); expect(operationsApi.listEntitlementBatchCandidates).not.toHaveBeenCalled(); fireEvent.change(search, { target: { value: ' 𠮷𠮷 ' } }); await screen.findByText('alex@example.test'); await userEvent.click(screen.getByRole('button', { name: 'Select' })); await screen.findByText('New grants: 5'); expect(operationsApi.previewEntitlementBatch).toHaveBeenLastCalledWith(expect.objectContaining({ audience: { kind: 'members', memberIds: ['one'] } }), expect.any(String)); await userEvent.click(screen.getByRole('button', { name: 'Next' })); await screen.findByText('Email unavailable'); expect(operationsApi.listEntitlementBatchCandidates).toHaveBeenLastCalledWith(expect.objectContaining({ q: '𠮷𠮷', cursor: 'opaque', limit: 50, audienceKind: 'members' })); expect(screen.getByRole('button', { name: /Remove Alex.*alex@example.test/ })).toBeInTheDocument()
})
it('clears the picker on authority loss and does not submit a late count', async () => { operationsApi.previewEntitlementBatch.mockRejectedValue(new OperationsApiError(403, 'forbidden')); mount(); await open(); await all(); await screen.findByRole('alert'); expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); expect(screen.queryByRole('button', { name: 'Grant feature' })).not.toBeInTheDocument(); expect(operationsApi.confirmEntitlementBatch).not.toHaveBeenCalled() })
it('retains only opaque actor-scoped IDs, recovers the same ambiguous confirmation, and preserves other jobs', async () => {
  const otherId = '20000000-0000-4000-8000-000000000002'; localStorage.setItem('hhc:feature-grants:actor', JSON.stringify([otherId])); operationsApi.confirmEntitlementBatch.mockRejectedValueOnce(new TypeError('lost')).mockResolvedValue(batch('confirmed')); operationsApi.getEntitlementBatch.mockImplementation(async (id: string) => id === otherId ? { ...batch('confirmed'), id } : batch())
  const view = mount(); await open(); await all(); await screen.findByText('New grants: 5'); await userEvent.click(screen.getByRole('button', { name: 'Confirm' })); await waitFor(() => expect(operationsApi.confirmEntitlementBatch).toHaveBeenCalledTimes(1)); expect(JSON.parse(localStorage.getItem('hhc:feature-grants:actor')!)).toEqual([otherId, batch().id]); view.unmount(); mount(); await waitFor(() => expect(operationsApi.confirmEntitlementBatch).toHaveBeenCalledTimes(2)); expect(operationsApi.confirmEntitlementBatch.mock.calls[1]).toEqual(operationsApi.confirmEntitlementBatch.mock.calls[0]); expect(operationsApi.previewEntitlementBatch).toHaveBeenCalledTimes(1)
})
it('starts a church entry in its authorized church scope and refuses an unauthorized church', async () => { operationsApi.getEntitlementBatchOptions.mockResolvedValue({ ...options, global: false, audienceKinds: ['church', 'members'] }); const view = mount('church'); await open(); expect(screen.getByRole('button', { name: /Scope$/ })).toHaveTextContent('Members of a church'); expect(screen.getByRole('button', { name: /Church$/ })).toHaveTextContent('Main Church'); view.unmount(); mount('other'); await act(async () => {}); expect(screen.queryByRole('button', { name: 'Grant feature' })).not.toBeInTheDocument() })

it('redirects legacy entry into the dialog without exposing a management page', async () => {
  render(<MemoryRouter initialEntries={['/memberships/entitlements/batch?churchId=church']}><Routes><Route path="/memberships/entitlements/batch" element={<MemberFeatureGrantRedirect />} /><Route path="/memberships" element={<MemberFeatureGrantAction />} /></Routes></MemoryRouter>)
  expect(await screen.findByRole('dialog', { name: 'Grant feature' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Church$/ })).toHaveTextContent('Main Church')
  expect(operationsApi.listEntitlementBatchItems).not.toHaveBeenCalled()
})
it('legacy preview bookmarks recover status only and never authorize confirmation', async () => {
  operationsApi.getEntitlementBatch.mockResolvedValue(batch())
  render(<MemoryRouter initialEntries={[`/memberships?grantJob=${batch().id}`]}><MemberFeatureGrantAction /></MemoryRouter>)
  expect(await screen.findByRole('status')).toHaveTextContent('could not be granted')
  expect(operationsApi.confirmEntitlementBatch).not.toHaveBeenCalled()
  expect(localStorage.getItem('hhc:feature-grants:actor')).toBeNull()
})
it('does not recover another actor’s pending IDs and clears this actor’s IDs on 403', async () => {
  localStorage.setItem('hhc:feature-grants:other', JSON.stringify([batch().id]))
  const view = mount(); await screen.findByRole('button', { name: 'Grant feature' }); expect(operationsApi.getEntitlementBatch).not.toHaveBeenCalled(); view.unmount()
  localStorage.setItem('hhc:feature-grants:actor', JSON.stringify([batch().id]))
  operationsApi.getEntitlementBatch.mockRejectedValue(new OperationsApiError(403, 'forbidden')); mount()
  expect(await screen.findByRole('alert')).toHaveTextContent('permission')
  expect(localStorage.getItem('hhc:feature-grants:actor')).toBeNull()
  expect(localStorage.getItem('hhc:feature-grants:other')).not.toBeNull()
})
it('supports Escape without granting', async () => {
  mount(); await open(); await all(); await screen.findByText('New grants: 5')
  await userEvent.keyboard('{Escape}'); await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(operationsApi.confirmEntitlementBatch).not.toHaveBeenCalled()
})
it('reports a terminal stopped execution as incomplete and removes its pending ID', async () => {
  localStorage.setItem('hhc:feature-grants:actor', JSON.stringify([batch().id]))
  operationsApi.getEntitlementBatch.mockResolvedValue({ ...batch('confirmed'), executionState: 'stopped', executionReason: 'actor_ineligible' })
  mount(); expect(await screen.findByRole('status')).toHaveTextContent('could not be granted')
  expect(localStorage.getItem('hhc:feature-grants:actor')).toBeNull()
  expect(operationsApi.confirmEntitlementBatch).not.toHaveBeenCalled()
})
it('blocks another intent until an uncertain restored request is resolved, independently of other processing jobs', async () => {
  const otherId = '20000000-0000-4000-8000-000000000002'
  localStorage.setItem('hhc:feature-grants:actor', JSON.stringify([batch().id, otherId]))
  operationsApi.getEntitlementBatch.mockImplementation(async (id: string) => { if (id === batch().id) throw new TypeError('offline'); return { ...batch('confirmed'), id } })
  mount(); expect(await screen.findByRole('button', { name: 'Grant feature' })).toBeDisabled()
  expect(operationsApi.confirmEntitlementBatch).not.toHaveBeenCalled()
})
it('treats completed receipts with changed or failed grants as incomplete', async () => {
  localStorage.setItem('hhc:feature-grants:actor', JSON.stringify([batch().id]))
  operationsApi.getEntitlementBatch.mockResolvedValue({ ...batch('completed', 0), counts: { ...batch('completed', 0).counts, skippedChanged: 1 } })
  mount(); expect(await screen.findByRole('status')).toHaveTextContent('could not be granted')
  expect(localStorage.getItem('hhc:feature-grants:actor')).toBeNull()
})

it('reports a later independent successful grant after a completed incomplete group', async () => {
  localStorage.setItem('hhc:feature-grants:actor', JSON.stringify([batch().id]))
  operationsApi.getEntitlementBatch.mockResolvedValue({ ...batch('completed', 0), counts: { ...batch('completed', 0).counts, failed: 1 } })
  mount()
  expect(await screen.findByRole('status')).toHaveTextContent('could not be granted')
  expect(localStorage.getItem('hhc:feature-grants:actor')).toBeNull()
  const next = { ...batch(), id: '30000000-0000-4000-8000-000000000003' }
  operationsApi.previewEntitlementBatch.mockResolvedValue(next)
  operationsApi.confirmEntitlementBatch.mockResolvedValue({ ...next, status: 'completed', counts: batch('completed', 0).counts })
  await open(); await all(); await screen.findByText('New grants: 5')
  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByRole('status')).toHaveTextContent('Access granted.')
  expect(localStorage.getItem('hhc:feature-grants:actor')).toBeNull()
})

it('preserves an incomplete result when a successful grant joins a still-pending group', async () => {
  const pendingId = '20000000-0000-4000-8000-000000000002'
  localStorage.setItem('hhc:feature-grants:actor', JSON.stringify([batch().id, pendingId]))
  operationsApi.getEntitlementBatch.mockImplementation(async (id: string) => id === pendingId ? { ...batch('confirmed'), id } : { ...batch('completed', 0), counts: { ...batch('completed', 0).counts, skippedChanged: 1 } })
  mount()
  await waitFor(() => expect(localStorage.getItem('hhc:feature-grants:actor')).toBe(JSON.stringify([pendingId])))
  const next = { ...batch(), id: '30000000-0000-4000-8000-000000000003' }
  operationsApi.previewEntitlementBatch.mockResolvedValue(next)
  operationsApi.confirmEntitlementBatch.mockResolvedValue({ ...next, status: 'completed', counts: batch('completed', 0).counts })
  await open(); await all(); await screen.findByText('New grants: 5')
  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByRole('status')).toHaveTextContent('could not be granted')
  expect(localStorage.getItem('hhc:feature-grants:actor')).toBe(JSON.stringify([pendingId]))
})

it('filters scoped-family features and sends the same unit to candidate search and preview', async () => {
  operationsApi.getEntitlementBatchOptions.mockResolvedValue({ global: false, entitlementCodes: ['bulletin.general.zh-Hant.access', code], audienceKinds: ['members'], units: [{ id: 'family', kind: 'family', name: 'North Family', entitlementCodes: [code] }] })
  operationsApi.listEntitlementBatchCandidates.mockResolvedValue({ items: [{ id: 'one', account: { displayName: 'Alex', email: 'alex@example.test' } }] })
  mount(); await open(); await choose('Scope', 'Selected members'); await choose('Management scope', 'North Family')
  await userEvent.click(screen.getByRole('button', { name: /Feature$/ }))
  expect(screen.queryByRole('option', { name: 'General bulletin · Traditional Chinese' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('option', { name: 'Meeting recordings' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Find members' }), 'Alex')
  await screen.findByText('alex@example.test')
  expect(operationsApi.listEntitlementBatchCandidates).toHaveBeenLastCalledWith(expect.objectContaining({ entitlementCode: code, audienceKind: 'members', unitId: 'family' }))
  await userEvent.click(screen.getByRole('button', { name: 'Select' }))
  await screen.findByText('New grants: 5')
  expect(operationsApi.previewEntitlementBatch).toHaveBeenLastCalledWith({ entitlementCode: code, audience: { kind: 'members', memberIds: ['one'], unitId: 'family' }, excludedMemberIds: [] }, expect.any(String))
})
