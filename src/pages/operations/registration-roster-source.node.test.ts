import { OperationsApiError } from '@hallelujahhomechurch/operations-client'
import { expect, it, vi } from 'vitest'
import { createRegistrationRosterSource } from './registration-roster-source'

const uuid = () => crypto.randomUUID()
function fixture() {
  const scope = { event: uuid(), version: uuid() }
  const template = { id: uuid(), message: '合成提醒', channel: 'inbox' as const, scheduledAt: Date.now() + 3600000 }
  const access = { read: true, finance: true, notify: true, template, sessionVersion: uuid() }
  const input = { ...scope, search: '甲', page: 1, pageSize: 1, status: 'outstanding' as const }
  const page = { total: 3, selectionVersion: uuid(), asOf: new Date().toISOString(), rows: [{ id: uuid(), label: '甲', balance: 30 }] }
  const receipt = { previewId: uuid(), count: 2, expiresAt: new Date(Date.now() + 120000).toISOString(), queued: false }
  const review = { previewId: receipt.previewId, expiresAt: receipt.expiresAt, labels: ['甲', '甲'] }
  const client = {
    queryRegistrationRoster: vi.fn().mockResolvedValue(page),
    previewRegistrationNotice: vi.fn().mockResolvedValue(receipt),
    reviewRegistrationNoticeRecipients: vi.fn().mockResolvedValue(review),
    confirmRegistrationNotice: vi.fn().mockResolvedValue({ ...receipt, queued: true }),
  }
  const draft = { ...scope, template, selection: page.selectionVersion, operation: uuid() }
  const submit = { ...draft, preview: receipt.previewId, operation: uuid() }
  const source = createRegistrationRosterSource(client, scope, () => access)
  const controller = new AbortController()
  const signal = new AbortController().signal
  return { client, access, page, input, draft, scope, submit, receipt, review, source, controller, signal,
    load: () => source.query(input, controller.signal) }
}
it('binds a complete authorized selection across pages, allocates a new context on changed filters and hides balances by default', async () => {
  const f = fixture()
  expect(await f.load()).toMatchObject({ total: 3, selection: f.draft.selection, rows: [{ balance: 30 }] })
  await f.source.query({ ...f.input, page: 2 }, f.signal)
  await f.source.query({ ...f.input, search: '乙' }, f.signal)
  f.access.finance = false
  f.access.notify = false
  const safe = await f.source.query({ ...f.input, status: 'all' }, f.signal)
  expect(safe.selection).toBeUndefined()
  expect(safe.rows[0].balance).toBeNull()
  const contexts = f.client.queryRegistrationRoster.mock.calls.map(call => call[1].contextVersion)
  expect(contexts[0]).toBe(contexts[1])
  expect(new Set(contexts).size).toBe(3)
  expect(await f.source.preview(f.draft, f.signal)).toBe('forbidden')
  expect(f.client.previewRegistrationNotice).not.toHaveBeenCalled()
})
it('uses the immutable template and same operation for preview and review, and only retries confirmation with the original key', async () => {
  const f = fixture()
  await f.load()
  expect(await f.source.preview(f.draft, f.signal)).toMatchObject({ id: f.receipt.previewId, count: 2, recipients: ['甲', '甲'] })
  const body = { search: '甲', eventVersion: f.scope.version, contextVersion: f.client.queryRegistrationRoster.mock.calls[0][1].contextVersion,
    contentVersion: f.draft.template.id, purpose: 'outstanding', channel: 'inbox', selectionVersion: f.draft.selection,
    scheduledAt: new Date(f.draft.template.scheduledAt).toISOString(), operationId: f.draft.operation }
  expect(f.client.previewRegistrationNotice).toHaveBeenCalledWith(f.scope.event, body, expect.any(AbortSignal))
  expect(f.client.reviewRegistrationNoticeRecipients).toHaveBeenCalledWith(f.scope.event, f.receipt.previewId, body, expect.any(AbortSignal))
  f.client.confirmRegistrationNotice.mockRejectedValueOnce(new Error('unknown'))
  await expect(f.source.confirm(f.submit, f.signal)).rejects.toThrow()
  expect(await f.source.confirm({ ...f.submit, operation: uuid() }, f.signal)).toBe('stale')
  expect(await f.source.confirm(f.submit, f.signal)).toBe('queued')
  expect(await f.source.confirm(f.submit, f.signal)).toBe('stale')
  expect(f.client.confirmRegistrationNotice).toHaveBeenCalledTimes(2)
  for (const call of f.client.confirmRegistrationNotice.mock.calls)
    expect(call[2]).toEqual({ ...body, operationId: f.submit.operation })
})
it.each(['aborted', 'changed', 'version', 'template', 'denied', 'identity', 'empty'])('does not preview after %s', async condition => {
  const f = fixture()
  if (condition === 'empty') Object.assign(f.page, { total: 0, rows: [] })
  await f.load()
  if (condition === 'aborted') f.controller.abort()
  if (condition === 'changed') await f.source.query({ ...f.input, status: 'settled' }, f.signal)
  if (condition === 'version') f.draft.version = uuid()
  if (condition === 'template') f.draft.template.message = '另一份'
  if (condition === 'denied') f.access.notify = false
  if (condition === 'identity') f.access.sessionVersion = uuid()
  expect(['forbidden', 'stale']).toContain(await f.source.preview(f.draft, f.signal))
  expect(f.client.previewRegistrationNotice).not.toHaveBeenCalled()
})
it.each(['id', 'expiry', 'labels', 'blank', 'count', 'queued', 'expired'])('rejects invalid preview %s', async condition => {
  const f = fixture()
  await f.load()
  if (condition === 'id') f.review.previewId = uuid()
  if (condition === 'expiry') f.review.expiresAt = new Date().toISOString()
  if (condition === 'labels') f.review.labels = ['甲']
  if (condition === 'blank') f.review.labels[0] = ' '
  if (condition === 'count') f.receipt.count = 4
  if (condition === 'queued') f.receipt.queued = true
  if (condition === 'expired') f.receipt.expiresAt = f.review.expiresAt = new Date(0).toISOString()
  expect(await f.source.preview(f.draft, f.signal)).toBe('stale')
  expect(await f.source.confirm(f.submit, f.signal)).toBe('stale')
  expect(f.client.confirmRegistrationNotice).not.toHaveBeenCalled()
})
it.each([401, 403, 409, 410])('invalidates a reviewed selection after %s', async code => {
  const f = fixture()
  await f.load()
  await f.source.preview(f.draft, f.signal)
  f.client.confirmRegistrationNotice.mockRejectedValueOnce(new OperationsApiError(code))
  expect(await f.source.confirm(f.submit, f.signal)).toBe(code < 409 ? 'forbidden' : 'stale')
  expect(await f.source.confirm(f.submit, f.signal)).toBe('stale')
  expect(f.client.confirmRegistrationNotice).toHaveBeenCalledTimes(1)
})
it('rejects a stale page before requesting private recipient labels', async () => {
  const f = fixture()
  await f.load()
  f.client.previewRegistrationNotice.mockImplementation(async () => {
    f.controller.abort()
    return f.receipt
  })
  expect(await f.source.preview(f.draft, f.signal)).toBe('stale')
  expect(f.client.reviewRegistrationNoticeRecipients).not.toHaveBeenCalled()
})
it('cannot access finance or notice operations without the corresponding live grant', async () => {
  const f = fixture()
  f.access.finance = false
  await expect(f.load()).rejects.toMatchObject({ status: 403 })
  f.access.read = false
  await expect(f.source.query({ ...f.input, status: 'all' }, f.signal)).rejects.toMatchObject({ status: 403 })
  expect(f.client.queryRegistrationRoster).not.toHaveBeenCalled()
  f.access.finance = f.access.read = true
  await f.load()
  await f.source.preview(f.draft, f.signal)
  f.access.notify = false
  expect(await f.source.confirm(f.submit, f.signal)).toBe('forbidden')
  expect(f.client.confirmRegistrationNotice).not.toHaveBeenCalled()
})
it('blocks concurrent submissions and does not claim success for a mismatched receipt', async () => {
  const f = fixture()
  await f.load()
  await f.source.preview(f.draft, f.signal)
  f.client.confirmRegistrationNotice.mockResolvedValueOnce({ ...f.receipt, queued: true, count: 1 })
  const first = f.source.confirm(f.submit, f.signal)
  const second = f.source.confirm(f.submit, f.signal)
  await expect(first).rejects.toThrow('Unverified')
  expect(await second).toBe('stale')
  expect(f.client.confirmRegistrationNotice).toHaveBeenCalledTimes(1)
  expect(await f.source.confirm(f.submit, f.signal)).toBe('queued')
})
it('requires a fresh query after a live grant is revoked and restored', async () => {
  const f = fixture()
  await f.load()
  await f.source.preview(f.draft, f.signal)
  f.access.notify = false
  expect(await f.source.confirm(f.submit, f.signal)).toBe('forbidden')
  f.access.notify = true
  expect(await f.source.confirm(f.submit, f.signal)).toBe('stale')
  expect(f.client.confirmRegistrationNotice).not.toHaveBeenCalled()
})
