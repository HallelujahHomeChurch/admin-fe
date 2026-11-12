import { describe, it, expect, vi } from 'vitest'
import { createLineHarnessApi } from './line-harness-api'
describe('Harness management transport', () => {
  it('uses bearer identity without forwarding actor fields or cookies', async () => {
    const fetcher = vi.fn(async () => Response.json({ state: 'draft' }))
    const api = createLineHarnessApi({
      getAccessToken: () => 'access',
      refreshAccessToken: async () => null,
      fetcher,
    })
    const id = '11111111-1111-4111-8111-111111111111'
    await api.configure(id, { sharing: false, expectedRevision: 1 })
    expect(fetcher).toHaveBeenCalledWith(
      `/api/line/harness/admin/setups/${id}`,
      expect.objectContaining({
        method: 'PUT',
        credentials: 'omit',
        body: '{"sharing":false,"expectedRevision":1}',
        headers: {
          Authorization: 'Bearer access',
          'Content-Type': 'application/json',
        },
      }),
    )
  })
  it('never retries an uncertain mutation and retains the explicit operation for recovery', async () => {
    const fetcher = vi.fn(async () => new Response('', { status: 503 }))
    const api = createLineHarnessApi({
      getAccessToken: () => 'access',
      refreshAccessToken: async () => null,
      fetcher,
    })
    await expect(
      api.confirm('11111111-1111-4111-8111-111111111111', 'confirmation'),
    ).rejects.toMatchObject({ status: 503 })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
