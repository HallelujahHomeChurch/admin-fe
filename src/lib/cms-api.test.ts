import { describe, expect, it, vi } from 'vitest'

import { CmsApi, CmsApiError } from './cms-api'

describe('CmsApi', () => {
  it('lists bulletin issues with bearer auth and pagination', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: [{ id: 'issue-1', issueDate: '2026-07-13', status: 'draft', version: 1, versions: [] }],
      meta: { page: 2, pageSize: 20, total: 41 },
      error: null,
    }), { status: 200 }))
    const api = new CmsApi({ baseUrl: 'https://www.alive.org.tw/api/', fetcher, getAccessToken: () => 'access-token' })

    const result = await api.listBulletins({ page: 2, pageSize: 20, status: 'draft' })

    expect(result.meta.total).toBe(41)
    const request = fetcher.mock.calls[0][0] as Request
    expect(request.url).toBe('https://www.alive.org.tw/api/admin/bulletins?page=2&pageSize=20&status=draft')
    expect(request.headers.get('Authorization')).toBe('Bearer access-token')
  })

  it('sends optimistic concurrency and idempotency headers', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: { id: 'issue-1', issueDate: '2026-07-13', status: 'draft', version: 2, versions: [] },
      meta: {},
      error: null,
    }), { status: 200 }))
    const api = new CmsApi({ baseUrl: '/api', fetcher, getAccessToken: () => 'token' })

    await api.completeBulletinUpload('issue-1', 'asset-1', 1, {
      locale: 'zh-Hant', title: '週報', subtitle: '', fileName: 'weekly.pdf', mimeType: 'application/pdf', sizeBytes: 128, checksumSha256: 'a'.repeat(64),
    })

    const request = fetcher.mock.calls[0][0] as Request
    expect(request.headers.get('If-Match')).toBe('"1"')
    expect(request.headers.get('Content-Type')).toBe('application/json')
  })

  it('surfaces the API error code', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: null,
      meta: {},
      error: { code: 'version_conflict', message: 'The resource changed.' },
    }), { status: 412 }))
    const api = new CmsApi({ baseUrl: '/api', fetcher, getAccessToken: () => 'token' })

		await expect(api.publishBulletin('issue-1', 2, 'zh-Hant')).rejects.toMatchObject({
      status: 412,
      code: 'version_conflict',
		} satisfies Partial<CmsApiError>)
  })

  it('refreshes and retries the CMS request once after a 401', async () => {
    let token = 'expired'
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [],
        meta: { page: 1, pageSize: 20, total: 0 },
        error: null,
      }), { status: 200 }))
    const refreshAccessToken = vi.fn(async () => {
      token = 'fresh'
      return token
    })
    const api = new CmsApi({
      baseUrl: 'https://www.alive.org.tw/api',
      fetcher,
      getAccessToken: () => token,
      refreshAccessToken,
    })

    await expect(api.listBulletins()).resolves.toMatchObject({ data: [] })
    expect(refreshAccessToken).toHaveBeenCalledOnce()
    const retry = fetcher.mock.calls[1][0] as Request
    expect(retry.headers.get('Authorization')).toBe('Bearer fresh')
  })

  it('does not attach account auth or refresh for a signed asset upload', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 401 }))
    const refreshAccessToken = vi.fn(async () => 'fresh')
    const api = new CmsApi({
      baseUrl: 'https://www.alive.org.tw/api',
      fetcher,
      getAccessToken: () => 'account-token',
      refreshAccessToken,
    })

    await expect(api.uploadFile({
      url: 'https://storage.example.test/upload',
      method: 'PUT',
      headers: { 'x-upload-token': 'signed' },
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }, new File(['pdf'], 'weekly.pdf', { type: 'application/pdf' }))).rejects.toMatchObject({
      status: 401,
    })

    expect(refreshAccessToken).not.toHaveBeenCalled()
    const request = fetcher.mock.calls[0][0] as Request
    expect(request.headers.get('Authorization')).toBeNull()
    expect(request.headers.get('x-upload-token')).toBe('signed')
  })

  it('manages newsletter campaigns and schedules through the admin proxy', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { items: [], page: 1, perPage: 20, total: 0 } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }))
    const api = new CmsApi({ baseUrl: 'https://www.alive.org.tw/api', fetcher, getAccessToken: () => 'access-token' })

    await api.listCampaigns()
    await api.listCampaignSchedules()

    const campaignRequest = fetcher.mock.calls[0][0] as Request
    expect(campaignRequest.url).toBe('https://www.alive.org.tw/api/admin/campaigns?page=1&perPage=20')
    expect(campaignRequest.headers.get('Authorization')).toBe('Bearer access-token')
    const scheduleRequest = fetcher.mock.calls[1][0] as Request
    expect(scheduleRequest.url).toBe('https://www.alive.org.tw/api/admin/campaign-schedules')
    expect(scheduleRequest.headers.get('Authorization')).toBe('Bearer access-token')
  })
})
