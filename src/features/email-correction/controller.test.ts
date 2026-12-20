import { afterEach, expect, it, vi } from 'vitest'
import { AdminApi } from '../../lib/api'
import { AdminCorrectionController, type CorrectionClient } from './controller'
import { canReviewEmailCorrection } from '../../lib/access-control'
import type { EmailCorrectionRequest } from '@hallelujahhomechurch/account-client'
const row: EmailCorrectionRequest = { id: 'request', kind: 'email_change', status: 'pending_approval', requestVersion: 3, expiresAt: '2026-10-23T00:00:00Z', serverTime: '2026-10-16T00:00:00Z', allowedActions: ['approve'], applicantId: 'applicant', currentEmail: 'old@example.test', newEmail: 'new@example.test', verifiedAt: '2026-10-16T00:00:00Z' }
function setup(overrides: Partial<CorrectionClient> = {}, checkIdentity = async () => true) { return new AdminCorrectionController({ capability: async () => ({ dataRequests: { emailCorrection: { enabled: true } } }), adminRequest: async () => row, adminList: async () => ({ items: [row], serverTime: row.serverTime }), approve: async () => ({ ...row, status: 'completed', requestVersion: 4, allowedActions: [], approvedBy: 'someone', completedAt: row.serverTime }), ...overrides } as CorrectionClient, 'reviewer', checkIdentity) }
it('only accepts active verified human profile with exact highest permission', () => {
  expect(canReviewEmailCorrection({ id: 'id', email: 'email', permissions: ['*'], is_active: true, is_email_verified: true })).toBe(true)
  expect(canReviewEmailCorrection({ id: 'id', email: 'email', permissions: ['users:write'], is_active: true, is_email_verified: true })).toBe(false)
  expect(canReviewEmailCorrection({ id: 'id', email: 'email', permissions: ['*'] })).toBe(false)
})
it('reconciles approval response loss by exact request and never repeats approval after completion', async () => {
  let approved = 0
  const c = setup({ approve: async () => { approved++; throw new TypeError('lost') }, adminRequest: async () => approved ? { ...row, status: 'completed', requestVersion: 4, allowedActions: [], approvedBy: 'someone', completedAt: row.serverTime } : row })
  await c.load('request'); await c.approve(); await c.approve()
  expect(approved).toBe(1); expect(c.getSnapshot().view).toBe('completed')
})
it('does not make a failed queue read empty or discard known detail on 503', async () => {
  let fail = false
  const c = setup({ adminRequest: async () => { if (fail) throw { status: 503 }; return row } })
  await c.load('request'); fail = true; await c.load('request')
  expect(c.getSnapshot()).toMatchObject({ view: 'detail', error: 'unavailable' })
  const empty = setup({ adminList: async () => { throw { status: 503 } } }); await empty.load()
  expect(empty.getSnapshot().view).toBe('error')
})
it('removes approval after revocation and blocks own approval', async () => {
  const c = setup({ approve: async () => { throw { status: 403, code: 'ACC_CORRECTION_FORBIDDEN' } } })
  await c.load('request'); await c.approve(); expect(c.getSnapshot().view).toBe('forbidden')
  let writes = 0
  const self = setup({ adminRequest: async () => ({ ...row, applicantId: 'reviewer' }), approve: async () => { writes++; return row } })
  await self.load('request'); await self.approve(); expect(writes).toBe(0)
})
it('does not approve when disabled even if a stale row advertises approval', async () => {
  let writes = 0
  const c = setup({ capability: async () => ({ dataRequests: { emailCorrection: { enabled: false } } }), approve: async () => { writes++; return row } })
  await c.load('request'); await c.approve(); expect(writes).toBe(0)
})

it('retains exact detail after actual transport recovery without replaying approval', async () => {
  let token = 'old-token'; let writes = 0; const reads: Array<[string, string | null]> = []
  const transport = new AdminApi({ baseUrl: '/api/account/v1', getAccessToken: () => token, setAccessToken: value => { token = value ?? '' }, refreshAfterUnauthorized: async () => 'fresh-token', fetcher: async (url, options) => {
    let result: unknown = row; let status = 200
    if (String(url).endsWith('/csrf-token')) result = { csrf_token: 'csrf' }
    else if (options?.method === 'POST') { writes++; result = { errorCode: 'ACC_AUTH_TOKEN_INVALID' }; status = 401 }
    else reads.push([String(url), new Headers(options?.headers).get('authorization')])
    return new Response(JSON.stringify(result), { status })
  } })
  const c = setup({ approve: transport.dataRequests.approve, adminRequest: transport.dataRequests.adminRequest })
  await c.load('request'); await c.approve()
  expect(writes).toBe(1); expect(token).toBe('fresh-token')
  expect(reads).toEqual([['/api/account/v1/admin/data-requests/requests/request', 'Bearer old-token'], ['/api/account/v1/admin/data-requests/requests/request', 'Bearer old-token'], ['/api/account/v1/admin/data-requests/requests/request', 'Bearer fresh-token']])
  expect(c.getSnapshot()).toMatchObject({ view: 'detail', request: { id: 'request' } }); expect(c.getSnapshot().signInRequired).not.toBe(true)
  c.dispose()
})
it('requires login after an unrecoverable approval 401', async () => {
  const c = setup({ approve: async () => { throw { status: 401 } } })
  await c.load('request'); await c.approve()
  expect(c.getSnapshot()).toMatchObject({ view: 'forbidden', signInRequired: true }); expect(c.getSnapshot().request).toBeUndefined(); c.dispose()
})

afterEach(() => vi.useRealTimers())
it('exposes and enforces the server retry deadline while keeping known detail', async () => {
  vi.useFakeTimers(); let calls = 0
  const c = setup({ adminRequest: async () => { calls++; if (calls > 1) throw { status: 429, retryAfter: '45' }; return row } })
  await c.load('request'); await c.load('request'); await c.load('request')
  expect(calls).toBe(2)
  expect(c.getSnapshot()).toMatchObject({ view: 'detail', retryAt: Date.now() + 45000 })
  await vi.advanceTimersByTimeAsync(45000); await c.load('request'); expect(calls).toBe(3); c.dispose()
})

it('distinguishes pending capability from an explicit feature pause', async () => {
  const controller = setup({ adminList: async () => { throw {status:403, code:'ACC_CORRECTION_DISABLED'} } })
  expect(controller.getSnapshot().enabled).toBeUndefined()
  await controller.load()
  expect(controller.getSnapshot()).toMatchObject({view:'paused', enabled:false, busy:false})
  expect(controller.getSnapshot().error).toBeUndefined()
})

function batch(first: number, nextCursor?: string) {
  return {
    items: Array.from({ length: 20 }, (_, i) => ({ ...row, id: String(first + i), applicantId: 'user-' + (first + i) })),
    serverTime: row.serverTime, nextCursor,
  }
}

it('commits history on success only, retries the same batch, and allows overlap after deletions', async () => {
  const adminList = vi.fn()
    .mockResolvedValueOnce(batch(1, 'second'))
    .mockRejectedValueOnce({ status: 503 })
    .mockResolvedValueOnce(batch(21))
    .mockResolvedValueOnce(batch(11, 'new-next'))
    .mockResolvedValueOnce(batch(31))
  const c = setup({ adminList })
  await c.load()
  expect(c.getSnapshot().requests?.[0]).not.toHaveProperty('currentEmail')
  expect(c.getSnapshot().requests?.[0]).not.toHaveProperty('newEmail')
  await c.switchBatch('next')
  expect(c.getSnapshot()).toMatchObject({ error: 'switch', hasPrevious: false, hasMore: true })
  expect(c.getSnapshot().requests?.[0].id).toBe('1')
  await c.switchBatch('retry')
  expect(c.getSnapshot().requests?.[0].id).toBe('21')
  await c.switchBatch('previous')
  expect(c.getSnapshot().requests?.map(r => r.id)).toEqual(batch(11).items.map(r => r.id))
  await c.switchBatch('next')
  expect(adminList.mock.calls.map(([input]) => input.cursor)).toEqual([undefined, 'second', 'second', undefined, 'new-next'])
})

it('bounds empty batch recovery and resets only for a confirmed invalid cursor', async () => {
  const empty = { items: [], serverTime: row.serverTime }
  const adminList = vi.fn()
    .mockResolvedValueOnce(batch(1, 'second'))
    .mockResolvedValueOnce(batch(21, 'third'))
    .mockResolvedValueOnce(batch(41, 'fourth'))
    .mockResolvedValueOnce(empty).mockResolvedValueOnce(empty).mockResolvedValueOnce(batch(1, 'new'))
    .mockRejectedValueOnce({ status: 400, code: 'OTHER' })
    .mockRejectedValueOnce({ status: 400, code: 'ACC_CORRECTION_INVALID' })
    .mockResolvedValueOnce(empty)
  const c = setup({ adminList })
  await c.load()
  await c.switchBatch('next')
  await c.switchBatch('next')
  await c.switchBatch('next')
  expect(c.getSnapshot()).toMatchObject({ view: 'list', hasPrevious: false })
  await c.switchBatch('next')
  expect(c.getSnapshot()).toMatchObject({ view: 'list', error: 'switch' })
  await c.switchBatch('retry')
  expect(c.getSnapshot()).toMatchObject({ view: 'empty', notice: 'reset' })
  expect(adminList.mock.calls.map(([input]) => input.cursor)).toEqual([
    undefined, 'second', 'third', 'fourth', 'third', undefined, 'new', 'new', undefined,
  ])
})

it('ignores a stale read and its cleanup while a new request is still pending', async () => {
  let finishA!: (value: EmailCorrectionRequest) => void
  let finishB!: (value: EmailCorrectionRequest) => void
  const adminRequest = vi.fn()
    .mockImplementationOnce(() => new Promise(resolve => { finishA = resolve }))
    .mockImplementationOnce(() => new Promise(resolve => { finishB = resolve }))
  const c = setup({ adminRequest })
  const first = c.load('a')
  await vi.waitFor(() => expect(adminRequest).toHaveBeenCalledTimes(1))
  const second = c.load('b')
  await vi.waitFor(() => expect(adminRequest).toHaveBeenCalledTimes(2))
  finishA({ ...row, id: 'a' })
  await first
  expect(c.getSnapshot()).toMatchObject({ routeId: 'b', view: 'loading', busy: true })
  finishB({ ...row, id: 'b' })
  await second
  expect(c.getSnapshot()).toMatchObject({ request: { id: 'b' }, busy: false })
})

it.each([{ applicantId: ' ' }, { currentEmail: undefined }, { newEmail: ' ' }, { allowedActions: [] }, { id: 'different' }])(
  'never submits without matching approval evidence %j', async invalid => {
    const approve = vi.fn()
    const c = setup({ adminRequest: async () => ({ ...row, ...invalid }), approve })
    await c.load(row.id)
    await c.approve()
    expect(approve).not.toHaveBeenCalled()
    expect(c.getSnapshot().canApprove).not.toBe(true)
  },
)

it('requires a new review when the version or emails changed, including clicks captured before revalidation', async () => {
  const revised = { ...row, requestVersion: 4, newEmail: 'revised@example.test' }
  const approve = vi.fn().mockResolvedValue({ ...revised, requestVersion: 5, status: 'completed', approvedBy: 'other', completedAt: row.serverTime })
  const c = setup({ adminRequest: vi.fn().mockResolvedValueOnce(row).mockResolvedValue(revised), approve })
  await c.load(row.id)
  const displayed = c.getSnapshot().request
  await c.approve(displayed)
  await c.approve(displayed)
  expect(approve).not.toHaveBeenCalled()
  expect(c.getSnapshot()).toMatchObject({ notice: 'changed', request: { newEmail: revised.newEmail } })
  await c.approve()
  expect(approve).toHaveBeenCalledWith(row.id, { requestVersion: 4 }, expect.any(AbortSignal))
  expect(c.getSnapshot()).toMatchObject({ view: 'completed', request: { approvedBy: 'other' } })
  expect(c.getSnapshot().request).not.toHaveProperty('newEmail')
})

it.each([409, 503, 200])('holds an uncertain %i write until readback without replaying it', async status => {
  const approve = status === 200 ? vi.fn().mockResolvedValue({ ...row, id: 'other', status: 'completed' }) : vi.fn().mockRejectedValue({ status })
  const adminRequest = vi.fn().mockResolvedValueOnce(row).mockResolvedValueOnce(row)
    .mockRejectedValueOnce({ status: 503 }).mockResolvedValueOnce(row)
    .mockResolvedValueOnce({ ...row, requestVersion: 4, status: 'completed', approvedBy: 'other', completedAt: row.serverTime })
  const c = setup({ adminRequest, approve })
  await c.load(row.id)
  await c.approve()
  expect(c.getSnapshot().view).toBe('unknown')
  await c.load(row.id)
  expect(c.getSnapshot().view).toBe('unknown')
  expect(c.getSnapshot().request).toBeUndefined()
  await c.approve()
  await c.load(row.id)
  expect(c.getSnapshot()).toMatchObject({ view: 'completed', request: { approvedBy: 'other' } })
  expect(approve).toHaveBeenCalledTimes(1)
  expect(adminRequest.mock.calls.every(([id]) => id === row.id)).toBe(true)
})

it('requires the same eligible reviewer after recovery before reading the original request', async () => {
  const adminRequest = vi.fn().mockResolvedValue(row)
  const c = setup({ adminRequest, approve: async () => { throw { status: 401, authRecovered: true } } }, async () => false)
  await c.load(row.id)
  await c.approve()
  expect(c.getSnapshot().view).toBe('forbidden')
  expect(adminRequest).toHaveBeenCalledTimes(2)
})

it('uses server time on delayed responses, at click and while hidden, without changing completed receipts', async () => {
  vi.useFakeTimers()
  const soon = { ...row, expiresAt: '2026-10-16T00:00:01Z' }
  const approve = vi.fn()
  const delayed = setup({ adminRequest: async () => { vi.advanceTimersByTime(1000); return soon } })
  await delayed.load(row.id)
  expect(delayed.getSnapshot().view).toBe('expired')
  expect(delayed.wakeAt()).toBe(Infinity)
  delayed.tick()
  expect(delayed.getSnapshot().view).toBe('expired')
  const c = setup({ adminRequest: async () => soon, approve })
  await c.load(row.id)
  vi.advanceTimersByTime(1000)
  await c.approve()
  expect(c.getSnapshot().view).toBe('expired')
  expect(approve).not.toHaveBeenCalled()
  const receipt = setup({ adminRequest: async () => ({ ...soon, status: 'completed', completedAt: row.serverTime, approvedBy: 'other' }) })
  await receipt.load(row.id)
  vi.advanceTimersByTime(1000)
  receipt.tick()
  expect(receipt.getSnapshot().view).toBe('completed')
  const adminList = vi.fn().mockResolvedValueOnce({ items: [soon], serverTime: soon.serverTime })
    .mockResolvedValueOnce({ items: [], serverTime: soon.expiresAt })
  const queue = setup({ adminList })
  await queue.load()
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  try {
    vi.advanceTimersByTime(1000)
    queue.tick()
    expect(queue.getSnapshot().requests).toEqual([])
    expect(queue.getSnapshot().view).toBe('loading')
    expect(adminList).toHaveBeenCalledTimes(1)
    visibility.mockReturnValue('visible')
    queue.tick()
    await vi.advanceTimersByTimeAsync(0)
    expect(queue.getSnapshot().view).toBe('empty')
  } finally { visibility.mockRestore() }
})

it('times out pending CSRF, reconciles the original request and never emits a late approval POST', async () => {
  vi.useFakeTimers()
  let finish!: (response: Response) => void
  const csrf = new Promise<Response>(resolve => { finish = resolve })
  const fetcher = vi.fn(async (_url: RequestInfo | URL, _options?: RequestInit) => csrf)
  const transport = new AdminApi({ baseUrl: '/api/account/v1', fetcher })
  const adminRequest = vi.fn().mockResolvedValue(row)
  const c = setup({ adminRequest, approve: transport.dataRequests.approve })
  await c.load(row.id)
  const approval = c.approve()
  await vi.advanceTimersByTimeAsync(29_999)
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false)
  await vi.advanceTimersByTimeAsync(1)
  await approval
  expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true)
  expect(c.getSnapshot().view).toBe('unknown')
  expect(adminRequest.mock.calls.map(([id]) => id)).toEqual([row.id, row.id, row.id])
  finish(Response.json({ csrf_token: 'late' }))
  await vi.advanceTimersByTimeAsync(0)
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(['/api/account/v1/csrf-token'])
})

it.each([{ status: 409 }, { status: 503 }, { status: 401, authRecovered: true }])(
  'rechecks only the original ID after a late approval failure %j without replacing the new route', async error => {
    vi.useFakeTimers()
    let rejectWrite!: (reason: unknown) => void
    const approve = vi.fn(() => new Promise<EmailCorrectionRequest>((_, reject) => { rejectWrite = reject }))
    let finishRead!: (response: EmailCorrectionRequest) => void
    const adminRequest = vi.fn().mockResolvedValueOnce(row).mockResolvedValueOnce(row)
      .mockImplementationOnce(() => new Promise(resolve => { finishRead = resolve }))
      .mockResolvedValueOnce({ ...row, id: 'b', newEmail: 'b@example.test' })
    const checkIdentity = vi.fn(async () => true)
    const c = setup({ approve, adminRequest }, checkIdentity)
    await c.load(row.id)
    const pending = c.approve()
    await vi.advanceTimersByTimeAsync(0)
    await c.load('b')
    rejectWrite(error)
    await pending
    expect(checkIdentity).toHaveBeenCalledTimes(error.status === 401 ? 1 : 0)
    expect(adminRequest.mock.calls.map(([id]) => id)).toEqual([row.id, row.id, row.id, 'b'])
    const current = c.getSnapshot()
    expect(current).toMatchObject({ view: 'detail', busy: false, request: { id: 'b', newEmail: 'b@example.test' } })
    finishRead({ ...row, status: 'completed', approvedBy: 'other', completedAt: row.serverTime, requestVersion: 4 })
    await vi.advanceTimersByTimeAsync(0)
    expect(c.getSnapshot()).toBe(current)
    expect(approve).toHaveBeenCalledTimes(1)
  },
)

it('shares a late approval 429 deadline across further route changes, then loads only the latest ID', async () => {
  vi.useFakeTimers()
  let rejectWrite!: (reason: unknown) => void
  const approve = vi.fn(() => new Promise<EmailCorrectionRequest>((_, reject) => { rejectWrite = reject }))
  const adminRequest = vi.fn(async (id: string) => ({ ...row, id }))
  const c = setup({ approve, adminRequest })
  await c.load(row.id)
  const pending = c.approve()
  await vi.advanceTimersByTimeAsync(0)
  await c.load('b')
  rejectWrite({ status: 429, retryAfter: '45' })
  await pending
  const retryAt = Date.now() + 45_000
  expect(c.getSnapshot()).toMatchObject({ routeId: 'b', view: 'loading', retryAt, busy: false })
  await c.load('c')
  expect(c.getSnapshot()).toMatchObject({ routeId: 'c', view: 'loading', retryAt })
  await vi.advanceTimersByTimeAsync(44_999)
  c.tick()
  expect(adminRequest).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1)
  c.tick()
  await vi.advanceTimersByTimeAsync(0)
  expect(adminRequest.mock.calls.map(([id]) => id)).toEqual([row.id, row.id, 'c'])
  expect(c.getSnapshot()).toMatchObject({ request: { id: 'c' }, busy: false })
  expect(approve).toHaveBeenCalledTimes(1)
})

it('honors a late 429 during the pre-approval read without replacing the next detail', async () => {
  vi.useFakeTimers()
  let deny!: (reason: unknown) => void
  const adminRequest = vi.fn().mockResolvedValueOnce(row)
    .mockImplementationOnce(() => new Promise((_, reject) => { deny = reject }))
    .mockResolvedValueOnce({ ...row, id:'b' })
  const approve = vi.fn()
  const c = setup({ adminRequest, approve })
  await c.load(row.id)
  const pending = c.approve()
  await vi.advanceTimersByTimeAsync(0)
  await c.load('b')
  deny({ status:429, retryAfter:'45' })
  await pending
  expect(c.getSnapshot()).toMatchObject({ routeId:'b', retryAt:Date.now()+45000, request:{id:'b'} })
  await c.approve()
  expect(approve).not.toHaveBeenCalled()
  expect(adminRequest).toHaveBeenCalledTimes(3)
})
