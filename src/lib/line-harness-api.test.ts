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

describe('Projector access management', () => {
  it('loads and updates only the selected group with its current revision', async () => {
    const fetcher = vi.fn(async () => Response.json({ enabled: true, revision: '2', members: [{ actor: 'U' + 'a'.repeat(32), label: 'Fixture', allowed: true }] }))
    const api = createLineHarnessApi({ getAccessToken: () => 'access', refreshAccessToken: async () => null, fetcher })
    const group = '11111111-1111-4111-8111-111111111111'
    const settings = await api.projectorSettings(group)
    await api.configureProjectors(group, { revision: settings.revision, actor: settings.members[0].actor, allowed: false })
    expect(fetcher).toHaveBeenLastCalledWith(`/api/line/harness/admin/groups/${group}/projectors`, expect.objectContaining({ method: 'PUT', credentials: 'omit', body: JSON.stringify({ revision: '2', actor: 'U' + 'a'.repeat(32), allowed: false }) }))
  })
})

describe('LINE file downloads', () => {
  const file = {
    id: '00000000-0000-4000-8000-000000000000',
    groupId: 'group',
    groupName: null,
    name: 'f.pdf',
    collectionId: 'team-folder_1',
    itemId: 'Legacy-item_2',
    receivedAt: '2026-11-01T00:00:00Z',
    expiresAt: '2099-01-01T00:00:00Z',
    status: 'available' as const,
    reason: null,
    revision: 'r',
    canRetry: false,
    canRemove: false,
  }
  it('uses only the same-origin authenticated reader route and rechecks the source deadline before exposing bytes', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('ok', {
          headers: { 'X-HHC-Source-Expires-At': file.expiresAt },
        }),
      )
      .mockResolvedValueOnce(
        new Response('expired', {
          headers: { 'X-HHC-Source-Expires-At': '2000-01-01T00:00:00Z' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
    const api = createLineHarnessApi({
      fetcher,
      getAccessToken: () => 'reader',
      refreshAccessToken: async () => null,
    })
    const signal = new AbortController().signal
    expect((await api.download(file, signal)).size).toBe(2)
    expect(fetcher).toHaveBeenCalledWith(
      `/api/assets/collections/${file.collectionId}/items/${file.itemId}/content`,
      expect.objectContaining({
        headers: { Authorization: 'Bearer reader', Accept: '*/*' },
        redirect: 'error',
        cache: 'no-store',
        credentials: 'omit',
        signal,
      }),
    )
    await expect(api.download(file, signal)).rejects.toThrow('deadline')
    await expect(api.download(file, signal)).rejects.toMatchObject({
      status: 404,
    })
    await expect(
      api.download({ ...file, itemId: null }, signal),
    ).rejects.toThrow('reference')
    await expect(api.download({ ...file, itemId: '../escape' }, signal)).rejects.toThrow('reference')
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
})
