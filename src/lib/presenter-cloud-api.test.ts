import { describe, expect, it, vi } from 'vitest'

import { PresenterCloudApi, parsePresenterCloudQuota } from './presenter-cloud-api'

describe('PresenterCloudApi', () => {
  it('accepts only safe integer byte values', () => {
    expect(parsePresenterCloudQuota({ activeBytes: 1, trashBytes: 2, protectedBytes: 3, usedBytes: 6, quotaBytes: 100, overrideBytes: null })).toEqual({
      activeBytes: 1, trashBytes: 2, protectedBytes: 3, usedBytes: 6, quotaBytes: 100, overrideBytes: null,
    })
    expect(() => parsePresenterCloudQuota({ activeBytes: -1, trashBytes: 2, protectedBytes: 3, usedBytes: 6, quotaBytes: 100, overrideBytes: null })).toThrow()
    expect(() => parsePresenterCloudQuota({ activeBytes: 1, trashBytes: 2, protectedBytes: 3, usedBytes: 6.5, quotaBytes: 100, overrideBytes: null })).toThrow()
  })

  it('refreshes once and sends integer quota bytes', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(Response.json({ activeBytes: 1, trashBytes: 2, protectedBytes: 3, usedBytes: 6, quotaBytes: 128849018880, overrideBytes: 128849018880 }))
    const refreshAccessToken = vi.fn().mockResolvedValue('fresh')
    const api = new PresenterCloudApi({ baseUrl: '', fetcher, getAccessToken: () => 'old', refreshAccessToken })

    await expect(api.setUserQuota('018f0000-0000-7000-8000-000000000001', 128849018880)).resolves.toMatchObject({ quotaBytes: 128849018880 })
    expect(refreshAccessToken).toHaveBeenCalledWith('old')
    expect(fetcher).toHaveBeenLastCalledWith('/api/assets/admin/presenter-cloud/users/018f0000-0000-7000-8000-000000000001/quota', expect.objectContaining({
      method: 'PATCH', headers: expect.objectContaining({ Authorization: 'Bearer fresh' }), body: JSON.stringify({ quotaBytes: 128849018880 }),
    }))
  })

  it('forwards cancellation when loading a user quota', async () => {
    const controller = new AbortController()
    const fetcher = vi.fn().mockResolvedValue(
      Response.json({ activeBytes: 1, trashBytes: 2, protectedBytes: 3, usedBytes: 6, quotaBytes: 100, overrideBytes: null }),
    )
    const api = new PresenterCloudApi({ baseUrl: '', fetcher, getAccessToken: () => 'token', refreshAccessToken: vi.fn() })
    await api.getUserQuota('018f0000-0000-7000-8000-000000000001', controller.signal)
    expect(fetcher).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ signal: controller.signal }))
  })
})
