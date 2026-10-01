import { describe, expect, it } from 'vitest'

import { MockAdminApi } from './mock-api'

describe('MockAdminApi DSR contract', () => {
  it('keeps a handoff pending until explicit acknowledgement without changing notes', async () => {
    const api = new MockAdminApi()
    const request = (await api.listDSRRequests()).requests[0]
    const staff = (await api.listDSRAssignees())[0]
    const assigned = await api.assignDSRRequest(request.id, request.version, staff.id)
    expect(assigned.follow_up_required).toBe(true)
    expect((await api.listDSRRequests({workState:'follow_up'})).requests.map(r => r.id)).toContain(request.id)
    const ack = await api.reviewDSRRequest(request.id, {version:assigned.version,acknowledge_follow_up:true,claim:false,internal_note:'',information_requested:''})
    expect(ack.follow_up_required).toBe(false)
    expect(ack.internal_note).toBe(request.internal_note)
    expect(ack.status).toBe(request.status)
    const same = await api.assignDSRRequest(request.id, ack.version, staff.id)
    expect(same.follow_up_required).toBe(false)
  })
  it('applies request type, status, page, and per-page filters', async () => {
    const api = new MockAdminApi()

    const filtered = await api.listDSRRequests({ requestType: 'correction', status: 'processing', page: 1, perPage: 1 })
    expect(filtered).toEqual(expect.objectContaining({
      requests: [expect.objectContaining({ id: '019c0000-0000-7000-8000-000000000004', request_type: 'correction', status: 'processing' })],
      page: 1,
      per_page: 1,
    }))

    const paged = await api.listDSRRequests({ page: 2, perPage: 2 })
    expect(paged.requests.map((request) => request.id)).toEqual([
      '019c0000-0000-7000-8000-000000000003',
      '019c0000-0000-7000-8000-000000000004',
    ])
  })

  it('persists approval and rejection transitions and rejects stale versions', async () => {
    const api = new MockAdminApi()
    const correctionID = '019c0000-0000-7000-8000-000000000001'
    const erasureID = '019c0000-0000-7000-8000-000000000002'

    await expect(api.approveDSRRequest(correctionID, 1)).resolves.toEqual(expect.objectContaining({ status: 'processing', version: 2 }))
    await expect(api.getDSRRequest(correctionID)).resolves.toEqual(expect.objectContaining({ status: 'processing', version: 2 }))
    expect((await api.getDSRRequest(erasureID)).events).toHaveLength(1)
    await expect(api.rejectDSRRequest(correctionID, 1, 'DSR_REQUEST_INVALID', 'Specify the exact record and contact support.')).rejects.toMatchObject({ status: 409, code: 'ACC_DSR_CONFLICT' })
    await expect(api.approveDSRRequest(erasureID, 1)).rejects.toMatchObject({ status: 409, code: 'ACC_DSR_CONFLICT' })

    await expect(api.rejectDSRRequest(erasureID, 1, 'DSR_IDENTITY_UNVERIFIED', 'Identity could not be verified; contact support to verify safely.')).resolves.toEqual(expect.objectContaining({ status: 'rejected', version: 2, rejected_reason_code: 'DSR_IDENTITY_UNVERIFIED' }))
    await expect(api.getDSRRequest(erasureID)).resolves.toEqual(expect.objectContaining({ status: 'rejected', version: 2 }))
  })

  it('retries only the exact failed owner and persists the execution transition', async () => {
    const api = new MockAdminApi()
    const requestID = '019c0000-0000-7000-8000-000000000003'

    await expect(api.retryDSRExecution(requestID, 'asset', 1)).rejects.toMatchObject({ status: 400, code: 'ACC_DSR_INVALID' })
    await expect(api.retryDSRExecution(requestID, 'engagement', 1)).resolves.toEqual(expect.objectContaining({ status: 'processing', version: 2 }))
    const detail = await api.getDSRRequest(requestID)
    const execution = detail.executions?.find((candidate) => candidate.owner === 'engagement')
    expect(execution).toEqual(expect.objectContaining({ status: 'pending', attempt_count: 2 }))
    expect(execution).not.toHaveProperty('last_error_code')
  })

  it('validates the resolve target and persists its result and request completion', async () => {
    const api = new MockAdminApi()
    const requestID = '019c0000-0000-7000-8000-000000000004'
    const input = { version: 1, action: 'correct' as const, expectedAttempt: 0, status: 'succeeded' as const, reasonCodes: ['DSR_CORRECTION_APPLIED'] }

    await expect(api.resolveDSRExecution(requestID, 'website_manual', { ...input, reasonCodes: ['not-structured'] })).rejects.toMatchObject({ status: 400, code: 'ACC_DSR_INVALID' })
    await expect(api.resolveDSRExecution(requestID, 'website_manual', { ...input, action: 'erase' })).rejects.toMatchObject({ status: 409, code: 'ACC_DSR_CONFLICT' })
    await expect(api.resolveDSRExecution(requestID, 'website_manual', input)).rejects.toMatchObject({ status: 400, code: 'ACC_DSR_INVALID' })
    const saved = await api.saveDSRChecklist(requestID, 'website_manual', 1, [{ key: 'website-content', coverage_state: 'complete', outcome: 'fulfilled', evidence_ref: 'Restricted synthetic correction proof' }])
    await expect(api.resolveDSRExecution(requestID, 'website_manual', { ...input, version: saved.version })).resolves.toEqual({ resolved: true, request_completed: true })
    await expect(api.getDSRRequest(requestID)).resolves.toEqual(expect.objectContaining({ status: 'completed', version: 3 }))
  })
})

it('does not change a case when its public refusal is missing', async () => {
 const api = new MockAdminApi()
 const id = '019c0000-0000-7000-8000-000000000001'
 const before = await api.getDSRRequest(id)
 await expect(api.rejectDSRRequest(id, before.version, 'DSR_REQUEST_INVALID', '')).rejects.toMatchObject({ status:400 })
 expect(await api.getDSRRequest(id)).toEqual(before)
})
