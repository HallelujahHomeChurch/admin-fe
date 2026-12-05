import { describe, expect, it, vi } from 'vitest'

import { CmsApi, CmsApiError } from './cms-api'

describe('CmsApi', () => {
  it('requires a versioned retention acknowledgment and preserves the field on reads', async () => {
    const saved = {id:'r1', permanentRetention:true, expiresAt:null, version:4}
    const data = (value: unknown) => new Response(JSON.stringify({data:value}), {headers:{'Content-Type':'application/json'}})
    const fetcher = vi.fn().mockResolvedValueOnce(data(saved)).mockResolvedValueOnce(data(saved))
      .mockResolvedValueOnce(data([saved])).mockResolvedValueOnce(data({id:'r1', version:5}))
    const api = new CmsApi({baseUrl:'https://admin.example.test/api',fetcher,getAccessToken:()=>null})
    await expect(api.setRecordingPermanentRetention('r1', 3, true)).resolves.toEqual(saved)
    const request = fetcher.mock.calls[0][0] as Request
    expect(request.method).toBe('PATCH')
    expect(request.headers.get('If-Match')).toBe('"3"')
    expect(await request.json()).toEqual({permanentRetention:true})
    await expect(api.getRecording('r1')).resolves.toMatchObject(saved)
    await expect(api.listRecordings()).resolves.toMatchObject([saved])
    await expect(api.setRecordingPermanentRetention('r1', 4, false)).rejects.toThrow('not acknowledged')
  })

  it.each([
    ['5', 5],
    ['Sun, 18 Oct 2026 00:00:05 GMT', 5],
    ['Sun, 18 Oct 2026 00:00:00 GMT', 0],
    ['invalid', undefined],
    [null, undefined],
  ])('preserves a recording DELETE 429 Retry-After %s without automatically retrying', async (header, expected) => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-18T00:00:00Z'))
    try {
      const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({error:'Too Many Requests'}), {
        status:429, headers:header === null ? {} : {'Retry-After':header},
      }))
      const api = new CmsApi({baseUrl:'https://admin.alive.org.tw/api',fetcher,getAccessToken:()=>'token'})
      const failure = await api.deleteRecording('recording-1', 7).catch((error:unknown) => error)
      expect(failure).toBeInstanceOf(CmsApiError)
      expect(failure).toMatchObject({status:429})
      expect((failure as {retryAfterSeconds?:number}).retryAfterSeconds).toBe(expected)
      expect(fetcher).toHaveBeenCalledTimes(1)
      expect((fetcher.mock.calls[0][0] as Request).headers.get('If-Match')).toBe('"7"')
    } finally { clock.mockRestore() }
  })

  it('forwards explicit PDF-only intent and Online CAS through the typed client',async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{id:'workflow',status:'waiting_asset_scan'},meta:{},error:null}),{status:200}))
    const api=new CmsApi({baseUrl:'https://admin.example.test/api',fetcher,getAccessToken:()=>null})
    await api.publishBulletin('issue-1',3,{series:'general',locale:'zh-Hant'},{notifySubscribers:false,onlinePublication:'pdf_only',onlineVersion:7})
    const request=fetcher.mock.calls[0][0] as Request
    expect(request.headers.get('If-Match')).toBe('"3"')
    expect(await request.json()).toEqual({series:'general',locale:'zh-Hant',notifySubscribers:false,onlinePublication:'pdf_only',onlineVersion:7})
  })

  it('normalizes an empty content revision response to an empty list', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: null, meta: {}, error: null }), { status: 200 }))
    const api = new CmsApi({ baseUrl: 'https://www.alive.org.tw/api', fetcher, getAccessToken: () => 'access-token' })

    await expect(api.listContentRevisions('pages', 'page-home')).resolves.toEqual([])
  })

  it('updates a fixed page with the typed page wrapper and optimistic version', async () => {
    const item = { id: 'page-home', module: 'pages', status: 'draft', version: 4, detailLayout: 'top', translations: [], isPublished: false, createdBy: 'admin', updatedBy: 'admin', createdAt: '', updatedAt: '' }
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: item, meta: {}, error: null }), { status: 200 }))
    const api = new CmsApi({ baseUrl: 'https://www.alive.org.tw/api', fetcher, getAccessToken: () => 'access-token' })

    await api.updatePage('page-home', 3, {
      pageKey: 'home', pageTemplate: 'home.v1', routePath: '/', indexable: true,
      translations: [{ locale: 'en', bodyJson: { schemaVersion: 1, template: 'home.v1', data: { heroTitle: '', heroSubtitle: '', newsTitle: '', moreNews: '', weeklyTitle: '', downloadWeekly: '', videosTitle: '', videosSubtitle: '', watchMore: '', aboutTitle: '', aboutBody: '', aboutCta: '', locationsTitle: '', mapLink: '' } } }],
    })

    const request = fetcher.mock.calls[0][0] as Request
    expect(request.url).toBe('https://www.alive.org.tw/api/admin/content/pages/page-home')
    expect(request.method).toBe('PUT')
    expect(request.headers.get('If-Match')).toBe('"3"')
    expect(await request.clone().json()).toMatchObject({ pageKey: 'home', pageTemplate: 'home.v1', routePath: '/' })
  })

  it('uses the released typed Home Banner upload lifecycle', async () => {
    const status = { id: 'banner-1', uploadStatus: 'completed', scanStatus: 'clean', processingStatus: 'not_required', retryable: false }
    const item = { id: 'page-home', module: 'pages', status: 'draft', version: 4, detailLayout: 'top', translations: [], isPublished: false, createdBy: 'admin', updatedBy: 'admin', createdAt: '', updatedAt: '', pageKey: 'home', pageTemplate: 'home.v2', routePath: '/' }
    const fetcher = vi.fn().mockImplementation(async (input: Request) => {
      const data = input.url.endsWith('/upload-sessions') ? { asset: { id: 'banner-1' }, uploadTarget: { url: 'https://upload.example.com', method: 'PUT', headers: {}, expiresAt: '' } } : input.url.endsWith('/complete') ? item : status
      return new Response(JSON.stringify({ data, meta: {}, error: null }), { status: 200 })
    })
    const api = new CmsApi({ baseUrl: 'https://www.alive.org.tw/api', fetcher, getAccessToken: () => 'access-token' })

    await api.createHomeBannerUpload('page-home', { usage: 'home_banner', fileName: 'home-banner.jpg', mimeType: 'image/jpeg', sizeBytes: 42 }, 'upload-key')
    await api.getHomeBannerStatus('page-home', 'banner-1')
    await api.retryHomeBannerScan('page-home', 'banner-1')
    await api.completeHomeBannerUpload('page-home', 'banner-1', 3, { mimeType: 'image/jpeg', sizeBytes: 42, checksumSha256: 'a'.repeat(64) })

    expect(fetcher.mock.calls.map(([input]) => {
      const request = input as Request
      return [request.url, request.method, request.headers.get('If-Match'), request.headers.get('Idempotency-Key')]
    })).toEqual([
      ['https://www.alive.org.tw/api/admin/content/pages/page-home/upload-sessions', 'POST', null, 'upload-key'],
      ['https://www.alive.org.tw/api/admin/content/pages/page-home/assets/banner-1', 'GET', null, null],
      ['https://www.alive.org.tw/api/admin/content/pages/page-home/assets/banner-1/scan/retry', 'POST', null, null],
      ['https://www.alive.org.tw/api/admin/content/pages/page-home/assets/banner-1/complete', 'POST', '"3"', null],
    ])
  })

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

  it('loads global bulletin investigations with cursor pagination', async () => {
    const controller = new AbortController()
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: {items: [{id: 'job-1', requestedIssue: {issueId: 'issue-1', issueDate: '2026-08-24'}, resolvedLocale: 'zh-Hant', resolvedRevision: 1, status: 'completed', createdAt: '2026-08-24T01:00:00Z', submittedBy: {id: 'admin-1', available: true}}]},
      meta: {nextCursor: 'job-1'},
      error: null,
    }), {status: 200}))
    const api = new CmsApi({baseUrl: 'https://www.alive.org.tw/api', fetcher, getAccessToken: () => 'access-token'})

    const page = await api.listBulletinWatermarkInvestigations({cursor: 'job-2', limit: 25, signal: controller.signal})

    expect(page).toMatchObject({items: [expect.objectContaining({id: 'job-1'})], nextCursor: 'job-1'})
    const request = fetcher.mock.calls[0][0] as Request
    expect(request.url).toBe('https://www.alive.org.tw/api/admin/bulletin-watermark-investigations?cursor=job-2&limit=25')
    controller.abort()
    expect(request.signal.aborted).toBe(true)
  })

  it('sends optimistic concurrency and idempotency headers', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: { id: 'issue-1', issueDate: '2026-07-13', status: 'draft', version: 2, versions: [] },
      meta: {},
      error: null,
    }), { status: 200 }))
    const api = new CmsApi({ baseUrl: '/api', fetcher, getAccessToken: () => 'token' })

    await api.completeBulletinUpload('issue-1', 'asset-1', 1, {
      series: 'general', locale: 'zh-Hant', title: '週報', subtitle: '', fileName: 'weekly.pdf', mimeType: 'application/pdf', sizeBytes: 128, checksumSha256: 'a'.repeat(64),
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

		await expect(api.publishBulletin('issue-1', 2, {series: 'general', locale: 'zh-Hant'})).rejects.toMatchObject({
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
    expect(refreshAccessToken).toHaveBeenCalledWith('expired')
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

    await api.listCampaigns(2, 20, 'August update', undefined, undefined, 'name', 'asc')
    await api.listCampaignSchedules()

    const campaignRequest = fetcher.mock.calls[0][0] as Request
    expect(campaignRequest.url).toBe('https://www.alive.org.tw/api/admin/campaigns?page=2&perPage=20&q=August+update&sort=name&direction=asc')
    expect(campaignRequest.headers.get('Authorization')).toBe('Bearer access-token')
    const scheduleRequest = fetcher.mock.calls[1][0] as Request
    expect(scheduleRequest.url).toBe('https://www.alive.org.tw/api/admin/campaign-schedules')
    expect(scheduleRequest.headers.get('Authorization')).toBe('Bearer access-token')
  })

  it('filters bulletin notification campaigns by exact issue UUID', async () => {
    const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{items:[],page:1,perPage:20,total:0}}),{status:200}))
    const api=new CmsApi({baseUrl:'https://admin.alive.org.tw/api',fetcher,getAccessToken:()=> 'token'})
    await api.listCampaigns(1,20,'',undefined,'00000000-0000-4000-8000-000000000001')
    expect((fetcher.mock.calls[0][0] as Request).url).toBe('https://admin.alive.org.tw/api/admin/campaigns?page=1&perPage=20&bulletinIssueId=00000000-0000-4000-8000-000000000001')
  })

  it('loads server-paginated logical notification summaries', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { items: [], page: 2, perPage: 20, total: 0 } }), { status: 200 }))
    const api = new CmsApi({ baseUrl: 'https://admin.alive.org.tw/api', fetcher, getAccessToken: () => 'token' })

    await api.listNotificationSummaries(2, 20, 'weekly', undefined, 'deliveryResult', 'desc')

    expect((fetcher.mock.calls[0][0] as Request).url).toBe('https://admin.alive.org.tw/api/admin/notification-summaries?page=2&perPage=20&q=weekly&sort=deliveryResult&direction=desc')
  })

  it('uses the exact bulletin preview and atomic notification submission contracts', async () => {
    const preview = { name: 'Weekly bulletin 1740', series: 'general', hasPreviousNotification: false, notifications: [] }
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: preview, meta: {}, error: null }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { issueId: 'issue-1', series: 'general', notificationGeneration: 1 }, meta: {}, error: null }), { status: 202 }))
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
    const api = new CmsApi({ baseUrl: 'https://www.alive.org.tw/api', fetcher, getAccessToken: () => 'access-token' })

    await api.previewBulletinNotification('issue-1', 'general')
    await api.submitBulletinNotification('issue-1', 'general', 'key-bulletin')
    await api.submitCustomNotifications({ name: 'Reminder', notifications: [{ channel: 'email', audienceType: 'newsletter', translations: { en: { subject: 'Reminder', body: 'Body' } } }] }, 'key-custom')

    const [previewRequest, bulletinRequest, customRequest] = fetcher.mock.calls.map(([input]) => input as Request)
    expect(previewRequest.url).toBe('https://www.alive.org.tw/api/admin/bulletins/issue-1/notification-preview?series=general')
    expect(bulletinRequest.url).toBe('https://www.alive.org.tw/api/admin/bulletins/issue-1/notifications?series=general')
    expect(bulletinRequest.headers.get('Idempotency-Key')).toBe('key-bulletin')
    expect(customRequest.url).toBe('https://www.alive.org.tw/api/admin/campaign-submissions')
    expect(customRequest.headers.get('Idempotency-Key')).toBe('key-custom')
    expect(await customRequest.json()).toMatchObject({ name: 'Reminder', notifications: [{ channel: 'email', audienceType: 'newsletter' }] })
  })

  it('loads campaign delivery results and retries only failed deliveries', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { items: [], page: 2, perPage: 50, total: 0, summary: { total: 0, sent: 0, failed: 0, suppressed: 0, pending: 0, processing: 0, submitted: 0 } } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: 'campaign-1', status: 'queued' } }), { status: 200 }))
    const api = new CmsApi({ baseUrl: 'https://www.alive.org.tw/api', fetcher, getAccessToken: () => 'access-token' })

    await api.listCampaignDeliveries('campaign-1', 2, 50, 'status', 'asc')
    await api.retryFailedCampaignDeliveries('campaign-1')

    expect((fetcher.mock.calls[0][0] as Request).url).toBe('https://www.alive.org.tw/api/admin/campaigns/campaign-1/deliveries?page=2&perPage=50&sort=status&direction=asc')
    expect((fetcher.mock.calls[1][0] as Request).method).toBe('POST')
  })

  it('sends campaign channel and audience fields without rewriting the contract', async () => {
    const campaign = {
      name: 'Office reminder',
      channel: 'web_push' as const,
      audienceType: 'role' as const,
      roleId: 'role-office',
      userIds: [],
      translations: { 'zh-Hant': { subject: '聚會提醒', body: '今晚七點聚會。', actionUrl: '/zh-Hant/news' } },
    }
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: 'campaign-1', ...campaign, status: 'draft', recipientCount: 0, createdBy: 'admin-1', createdAt: '', updatedAt: '' } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: 'schedule-1', ...campaign, scheduleType: 'cron', runAt: null, cronExpression: '0 9 * * 2', timezone: 'Asia/Taipei', enabled: true, createdBy: 'admin-1', createdAt: '', updatedAt: '' } }), { status: 200 }))
    const api = new CmsApi({ baseUrl: 'https://www.alive.org.tw/api', fetcher, getAccessToken: () => 'access-token' })

    await api.createCampaign(campaign)
    await api.createCampaignSchedule({ ...campaign, scheduleType: 'cron', runAt: null, cronExpression: '0 9 * * 2', timezone: 'Asia/Taipei' })

    expect(await (fetcher.mock.calls[0][0] as Request).json()).toEqual(campaign)
    expect(await (fetcher.mock.calls[1][0] as Request).json()).toMatchObject({
      channel: 'web_push',
      audienceType: 'role',
      roleId: 'role-office',
      cronExpression: '0 9 * * 2',
    })
  })

  it('preserves campaign and schedule targeting in update payloads', async () => {
    const campaign = {
      name: 'Office reminder',
      channel: 'web_push' as const,
      audienceType: 'users' as const,
      roleId: '',
      userIds: ['user-1'],
      translations: { en: { subject: 'Reminder', body: 'Meeting at nine.', actionUrl: '/en/news' } },
    }
    const schedule = {
      ...campaign,
      scheduleType: 'cron' as const,
      runAt: null,
      cronExpression: '0 9 * * 2',
      timezone: 'Asia/Taipei',
      enabled: true,
    }
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: 'campaign-1', ...campaign } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: 'schedule-1', ...schedule } }), { status: 200 }))
    const api = new CmsApi({ baseUrl: 'https://www.alive.org.tw/api', fetcher, getAccessToken: () => 'access-token' })

    await api.updateCampaign('campaign-1', campaign)
    await api.updateCampaignSchedule('schedule-1', schedule)

    const campaignRequest = fetcher.mock.calls[0][0] as Request
    const scheduleRequest = fetcher.mock.calls[1][0] as Request
    expect(campaignRequest.method).toBe('PUT')
    expect(await campaignRequest.json()).toEqual(campaign)
    expect(scheduleRequest.method).toBe('PUT')
    expect(await scheduleRequest.json()).toEqual(schedule)
  })

  it.each([0, 600])('accepts translation cooldown %s with exact optimistic headers and bodies', async (retryAfterSeconds) => {
    const preview = { sourceLocale: 'zh-Hant', targetLocale: 'ja', sourceVersion: 12, translation: { title: '題名', body: '本文', imageAlt: '画像' }, retryAfterSeconds }
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: preview, meta: {}, error: null }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { ...preview, targetLocale: 'en' }, meta: {}, error: null }), { status: 200 }))
    const api = new CmsApi({ baseUrl: 'https://www.alive.org.tw/api', fetcher, getAccessToken: () => 'access-token' })

    await expect(api.previewContentTranslation('news', 'content-1', 12, 'ja', false)).resolves.toEqual(preview)
    let request = fetcher.mock.calls[0][0] as Request
    expect(request.url).toBe('https://www.alive.org.tw/api/admin/content/news/content-1/translation-previews/ja')
    expect(request.method).toBe('POST')
    expect(request.headers.get('If-Match')).toBe('"12"')
    expect(request.headers.get('Authorization')).toBe('Bearer access-token')
    expect(await request.json()).toEqual({ sourceLocale: 'zh-Hant', replaceExisting: false })

    await api.previewBulletinTranslation('issue-1', 12, 'en', true)
    request = fetcher.mock.calls[1][0] as Request
    expect(request.url).toBe('https://www.alive.org.tw/api/admin/bulletins/issue-1/translation-previews/en')
    expect(request.headers.get('If-Match')).toBe('"12"')
    expect(await request.json()).toEqual({ sourceLocale: 'zh-Hant', replaceExisting: true })
  })

  it('requests campaign and schedule translation previews with exact optimistic contracts', async () => {
    const data = { sourceLocale: 'zh-Hant', targetLocale: 'ja', sourceVersion: 7, translation: { subject: '題名', body: '本文' } }
    const fetcher = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ data, meta: {}, error: null }), { status: 200 }))
    const api = new CmsApi({ baseUrl: 'https://www.alive.org.tw/api', fetcher, getAccessToken: () => 'access-token' })

    await api.previewCampaignTranslation('campaign-1', 7, 'ja', false)
    await api.previewCampaignScheduleTranslation('schedule-1', 7, 'ja', true)

    const campaign = fetcher.mock.calls[0][0] as Request
    const schedule = fetcher.mock.calls[1][0] as Request
    expect(campaign.url).toBe('https://www.alive.org.tw/api/admin/campaigns/campaign-1/translation-previews/ja')
    expect(schedule.url).toBe('https://www.alive.org.tw/api/admin/campaign-schedules/schedule-1/translation-previews/ja')
    expect(campaign.headers.get('If-Match')).toBe('"7"')
    expect(await campaign.json()).toEqual({ sourceLocale: 'zh-Hant', replaceExisting: false })
    expect(await schedule.json()).toEqual({ sourceLocale: 'zh-Hant', replaceExisting: true })
  })

  it.each(['ja', 'ko'] as const)('rejects unsupported %s bulletin preview before making a request', async (locale) => {
    const fetcher = vi.fn()
    const api = new CmsApi({ baseUrl: 'https://www.alive.org.tw/api', fetcher, getAccessToken: () => 'access-token' })

    // @ts-expect-error Japanese and Korean are content locales, not bulletin preview targets.
    const error = await api.previewBulletinTranslation('issue-1', 12, locale, false).catch((cause: unknown) => cause)

    expect(error).toEqual(expect.objectContaining({ status: 400, code: 'invalid_translation_request' }))
    expect(fetcher).not.toHaveBeenCalled()
  })

  it.each([
    [409, 'translation_exists'],
    [412, 'version_mismatch'],
    [422, 'translation_content_filtered'],
    [429, 'translation_rate_limited'],
    [502, 'translation_provider_error'],
    [503, 'translation_disabled'],
    [504, 'translation_timeout'],
  ])('keeps translation error status/code but never exposes the provider body (%s)', async (status, code) => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: null,
      meta: {},
      error: { code, message: 'sensitive provider response' },
    }), { status }))
    const api = new CmsApi({ baseUrl: '/api', fetcher, getAccessToken: () => 'token' })

    const error = await api.previewContentTranslation('news', 'content-1', 2, 'ja', false).catch((cause: unknown) => cause)

    expect(error).toMatchObject({ status, code })
    expect(String(error)).not.toContain('sensitive provider response')
  })

  it('preserves only a valid integer Retry-After on translation rate limits', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'translation_rate_limited' } }), { status: 429, headers: { 'Retry-After': '73' } }))
    const api = new CmsApi({ baseUrl: '/api', fetcher, getAccessToken: () => 'token' })

    const error = await api.previewContentTranslation('news', 'content-1', 2, 'ja', true).catch((cause: unknown) => cause)

    expect(error).toMatchObject({ status: 429, code: 'translation_rate_limited', retryAfterSeconds: 73 })
  })
})
