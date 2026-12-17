import { describe, expect, it, vi } from 'vitest'
import { propose } from './core'
import { contentTools } from './content'
import type { Context } from './types'

const signal = new AbortController().signal
const tool = (id: string) => contentTools.find((t) => t.id === id)!
const news = {
  id: 'n-1',
  module: 'news',
  kind: 'general',
  version: 4,
  displayDate: '2026-12-12',
  status: 'draft',
  isPublished: false,
  coverAssetId: 'cover',
  slug: 'sample',
  translations: [
    { locale: 'zh-Hant', title: '測試聚會', body: '歡迎參加', summaryStatus: 'ready', summary: '摘要' },
  ],
}
const pdf = {
  issueId: 'b-1',
  id: 'pdf',
  series: 'general',
  locale: 'zh-Hant',
  title: '測試週報',
  subtitle: '',
  status: 'draft',
  version: 4,
  pdfAssetId: 'asset',
}
const issue = {
  id: 'b-1',
  issueDate: '2026-12-13',
  issueNumber: 1820,
  version: 7,
  status: 'draft',
  versions: [pdf],
}
const asset = {
  id: 'asset',
  uploadStatus: 'completed',
  scanStatus: 'failed',
  processingStatus: 'pending',
  retryable: true,
}
const page = {
  ...news,
  module: 'pages',
  id: 'p-1',
  pageKey: 'about',
  pageTemplate: 'about.v1',
  translations: ['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko'].map((locale) => ({ locale, title: '測試頁面' })),
}
function fixture(permissions = ['*']) {
  const api = {
    createContent: vi.fn().mockResolvedValue(news),
    updateContent: vi.fn().mockResolvedValue({ ...news, version: 5 }),
    previewContentTranslation: vi.fn().mockResolvedValue({
      sourceLocale: 'zh-Hant',
      sourceVersion: 4,
      targetLocale: 'en',
      translation: { title: 'Meeting', body: 'Welcome' },
    }),
    getContent: vi.fn().mockResolvedValue(news),
    listContent: vi.fn().mockResolvedValue({ data: [news, { ...news, id: 'n-2' }], meta: { total: 2 } }),
    publishContent: vi.fn().mockResolvedValue({ ...news, status: 'publishing' }),
    unpublishContent: vi.fn().mockResolvedValue({ ...news, status: 'unpublishing' }),
    getHomeBannerStatus: vi
      .fn()
      .mockResolvedValue({ ...asset, id: 'banner', scanStatus: 'clean', processingStatus: 'not_required' }),
    getNewsCoverStatus: vi
      .fn()
      .mockResolvedValue({ ...asset, id: 'cover', scanStatus: 'clean', processingStatus: 'ready' }),
    getBulletin: vi.fn().mockResolvedValue(issue),
    listBulletins: vi.fn().mockResolvedValue({ data: [issue] }),
    getBulletinAssetStatus: vi.fn().mockResolvedValue(asset),
    retryBulletinAssetScan: vi.fn().mockResolvedValue({ ...asset, scanStatus: 'pending' }),
    updateBulletinVersion: vi.fn().mockResolvedValue(issue),
  }
  return { api, ctx: { profile: { permissions }, cmsApi: api } as unknown as Context }
}

describe('官網內容工具', () => {
  it.each(['cancel', 'change', 'revoke'])('blocks confirmation after %s', async (reason) => {
    const { ctx, api } = fixture()
    const profile = {
      id: 'operator',
      permissions: ['cms:staff-assistant:use', 'cms:news:read', 'cms:news:publish', 'campaigns:send'],
      is_active: true,
      is_email_verified: true,
    }
    const me = vi.fn().mockResolvedValue(profile)
    const actor = {
      ...ctx,
      profile,
      api: { me },
      getAccessToken: () => 'synthetic',
      status: 'authenticated',
      authorizationStatus: 'available',
      operationsAccess: { status: 'unavailable' },
    } as unknown as Context
    const controller = new AbortController()
    const publish = tool('news.publish')
    const review = await propose(
      actor,
      publish,
      await publish.fields(actor, controller.signal),
      { id: news.id },
      controller.signal,
    )
    expect(review.confirm).toBeDefined()
    if (reason === 'cancel') controller.abort()
    if (reason === 'change') api.getContent.mockResolvedValueOnce({ ...news, version: 5 })
    if (reason === 'revoke')
      me.mockResolvedValueOnce({ ...profile, permissions: profile.permissions.slice(0, -1) })
    await expect(review.confirm!()).rejects.toThrow()
    expect(api.publishContent).not.toHaveBeenCalled()
  })

  it('only writes a bilingual general draft on confirmation, with an operation key', async () => {
    const { ctx, api } = fixture()
    const values = { title: '測試聚會', body: '歡迎參加', date: '2026-12-12' }
    const create = tool('news.create')
    await expect(create.prepare(ctx, { ...values, date: '2026-02-30' }, signal)).rejects.toThrow()
    const preview = await create.prepare(ctx, values, signal)
    expect(preview.summary.join(' ')).toContain('欢迎参加')
    expect(api.createContent).not.toHaveBeenCalled()
    await preview.execute!()
    expect(api.createContent).toHaveBeenCalledWith(
      'news',
      expect.objectContaining({
        kind: 'general',
        displayDate: values.date,
        translations: [
          expect.objectContaining({ locale: 'zh-Hant', body: values.body }),
          expect.objectContaining({ locale: 'zh-Hans', body: '欢迎参加' }),
        ],
      }),
      expect.any(String),
    )
    expect(api.publishContent).not.toHaveBeenCalled()
  })

  it('requires both publish and delivery permissions and distinguishes identical titles', async () => {
    const send = tool('news.publish')
    const { ctx } = fixture(['cms:news:read', 'cms:news:publish', 'cms:news:write'])
    expect(send.allowed(ctx)).toBe(false)
    expect(tool('news.withdraw').allowed(ctx)).toBe(true)
    const { ctx: authorized } = fixture(['cms:news:read', 'cms:news:publish', 'campaigns:send'])
    expect(send.allowed(authorized)).toBe(true)
    const [select] = await send.fields(authorized, signal)
    expect(new Set(select.options?.map((option) => option.label)).size).toBe(2)
  })

  it('binds publication to the selected version and shows actual notification impact before sending', async () => {
    const { ctx, api } = fixture()
    const publish = tool('news.publish')
    const preview = await publish.prepare(ctx, { id: news.id }, signal)
    expect(preview.summary.join(' ')).toMatch(/電子報.*Web Push/)
    expect(preview.summary.join(' ')).toContain('歡迎參加')
    expect(api.publishContent).not.toHaveBeenCalled()
    api.getContent.mockResolvedValueOnce({ ...news, version: 5 })
    expect((await publish.prepare(ctx, { id: news.id }, signal)).fingerprint).not.toBe(preview.fingerprint)
    await preview.execute!()
    expect(api.publishContent).toHaveBeenCalledWith('news', news.id, 4, {
      channels: ['email', 'web_push'],
      requestId: expect.any(String),
      subject: '測試聚會',
      body: '哈利路亞家教會已發布最新內容，請至官網閱讀全文。',
    })
  })

  it('blocks wrong records, statements, pending work and unsafe covers', async () => {
    const { ctx, api } = fixture()
    for (const patch of [
      { id: 'n-2' },
      { kind: 'statement' },
      { status: 'publishing' },
      { version: 0 },
      { coverAssetId: '' },
    ]) {
      api.getContent.mockResolvedValueOnce({ ...news, ...patch })
      await expect(tool('news.publish').prepare(ctx, { id: news.id }, signal)).rejects.toThrow()
    }
    api.getNewsCoverStatus.mockResolvedValueOnce({ ...asset, id: 'cover' })
    await expect(tool('news.publish').prepare(ctx, { id: news.id }, signal)).rejects.toThrow()
    expect(api.publishContent).not.toHaveBeenCalled()
  })

  it('withdraws only a live item, without sending notifications', async () => {
    const { ctx, api } = fixture()
    const withdraw = tool('news.withdraw')
    await expect(withdraw.prepare(ctx, { id: news.id }, signal)).rejects.toThrow()
    api.getContent.mockResolvedValueOnce({ ...news, status: 'published', isPublished: true, publishedVersion: 3 })
    await (
      await withdraw.prepare(ctx, { id: news.id }, signal)
    ).execute!()
    expect(api.unpublishContent).toHaveBeenCalledWith('news', news.id, 4)
    expect(api.publishContent).not.toHaveBeenCalled()
  })

  it('converts saved traditional copy locally without overwriting any translation', async () => {
    const { ctx } = fixture()
    const preview = await tool('news.translate').prepare(ctx, { id: news.id }, signal)
    expect(preview.summary.join(' ')).toContain('欢迎参加')
    expect(preview.execute).toBeUndefined()
  })

  it('never requests a paid translation until confirmation and only returns a matching preview', async () => {
    const { ctx, api } = fixture()
    const translate = tool('news.foreign')
    const values = { id: news.id, target: 'en' }
    const preview = await translate.prepare(ctx, values, signal)
    expect(preview.summary.join(' ')).toContain('費用')
    expect(api.previewContentTranslation).not.toHaveBeenCalled()
    expect(await preview.execute!()).toContain('Welcome')
    expect(api.previewContentTranslation).toHaveBeenCalledWith('news', news.id, news.version, 'en', false)
    api.previewContentTranslation.mockResolvedValueOnce({ sourceVersion: 99, targetLocale: 'en', translation: {} })
    await expect((await translate.prepare(ctx, values, signal)).execute!()).rejects.toThrow()
    await expect(translate.prepare(ctx, { ...values, target: 'unknown' }, signal)).rejects.toThrow()
    expect(api.updateContent).not.toHaveBeenCalled()
  })

  it('updates only the selected general draft, preserving other locales and covers, and rejects structured content', async () => {
    const { ctx, api } = fixture()
    const values = { id: news.id, title: '新標題' }
    const update = tool('news.update')
    api.getContent.mockResolvedValueOnce({ ...news, translations: [{ ...news.translations[0], bodyJson: {} }] })
    await expect(update.prepare(ctx, values, signal)).rejects.toThrow()
    const other = { locale: 'ja', title: '既有譯文', body: '內容' }
    api.getContent.mockResolvedValueOnce({ ...news, translations: [...news.translations, other] })
    const preview = await update.prepare(ctx, values, signal)
    expect(api.updateContent).not.toHaveBeenCalled()
    await preview.execute!()
    expect(api.updateContent).toHaveBeenCalledWith(
      'news',
      news.id,
      4,
      expect.objectContaining({
        coverAssetId: 'cover',
        translations: [
          expect.objectContaining({ title: '新標題', body: '歡迎參加' }),
          expect.objectContaining(other),
        ],
      }),
    )
    expect(api.publishContent).not.toHaveBeenCalled()
  })

  it('checks every page child and invalidates previews on a child version change', async () => {
    const { ctx, api } = fixture()
    api.getContent.mockResolvedValue(page)
    const child = { ...page, id: 'child', module: 'history' }
    const publish = tool('pages.publish')
    api.listContent.mockResolvedValue({ data: [child], meta: { total: 1 } })
    const preview = await publish.prepare(ctx, { id: page.id }, signal)
    api.listContent.mockResolvedValue({ data: [{ ...child, version: 10 }], meta: { total: 1 } })
    expect((await publish.prepare(ctx, { id: page.id }, signal)).fingerprint).not.toBe(preview.fingerprint)
    api.listContent.mockResolvedValue({ data: [{ ...child, translations: [] }], meta: { total: 1 } })
    await expect(publish.prepare(ctx, { id: page.id }, signal)).rejects.toThrow()
    expect(api.publishContent).not.toHaveBeenCalled()
  })

  it('requires a verified banner for the current homepage, excludes legal pages and publishes without news notifications', async () => {
    const { ctx, api } = fixture()
    const publish = tool('pages.publish')
    const values = { id: page.id }
    const home = { ...page, pageKey: 'home', pageTemplate: 'home.v2', bannerAssetId: 'banner' }
    api.getContent.mockResolvedValueOnce({ ...page, pageKey: 'terms-of-use', pageTemplate: 'legal.v1' })
    await expect(publish.prepare(ctx, values, signal)).rejects.toThrow()
    api.getContent.mockResolvedValue(home)
    api.getHomeBannerStatus.mockResolvedValueOnce({ ...asset, id: 'banner' })
    await expect(publish.prepare(ctx, values, signal)).rejects.toThrow()
    api.listContent.mockResolvedValue({ data: [], meta: { total: 0 } })
    api.publishContent.mockResolvedValue({ ...home, status: 'publishing' })
    await (
      await publish.prepare(ctx, values, signal)
    ).execute!()
    expect(api.publishContent).toHaveBeenCalledWith('pages', page.id, page.version)
  })

  it('inspects a PDF without changing it and leaves automatically managed editions on the original page', async () => {
    const { ctx, api } = fixture(['cms:bulletins:read'])
    const inspect = tool('bulletins.inspect')
    const update = tool('bulletins.update')
    expect(inspect.allowed(ctx)).toBe(true)
    expect(update.allowed(ctx)).toBe(false)
    const preview = await inspect.prepare(ctx, { pdf: 'b-1:pdf' }, signal)
    expect(preview.execute).toBeUndefined()
    expect(preview.summary.join(' ')).toContain('掃描失敗')
    expect(api.retryBulletinAssetScan).not.toHaveBeenCalled()
    expect((await update.fields(ctx, signal))[0].options).toHaveLength(0)
    await expect(update.prepare(ctx, { pdf: 'b-1:pdf', title: '新標題' }, signal)).rejects.toThrow()
  })

  it('edits one draft PDF title, preserves the subtitle and prevents updates to published PDFs', async () => {
    const { ctx, api } = fixture()
    const edition = { ...pdf, series: 'children', subtitle: '原副標題' }
    const update = tool('bulletins.update')
    const values = { pdf: 'b-1:pdf', title: '新標題' }
    api.getBulletin.mockResolvedValueOnce({ ...issue, versions: [{ ...edition, status: 'published' }] })
    await expect(update.prepare(ctx, values, signal)).rejects.toThrow()
    api.getBulletin.mockResolvedValueOnce({ ...issue, versions: [edition] })
    const preview = await update.prepare(ctx, values, signal)
    expect(api.updateBulletinVersion).not.toHaveBeenCalled()
    api.updateBulletinVersion.mockResolvedValue({
      ...issue,
      version: 8,
      versions: [{ ...edition, title: values.title }],
    })
    await preview.execute!()
    expect(api.updateBulletinVersion).toHaveBeenCalledWith(
      issue.id,
      { series: 'children', locale: 'zh-Hant' },
      issue.version,
      values.title,
      edition.subtitle,
    )
  })

  it('rechecks PDF ownership, scan eligibility and binds retry to the exact asset', async () => {
    const { ctx, api } = fixture()
    const retry = tool('bulletins.retry')
    const [select] = await retry.fields(ctx, signal)
    const values = { pdf: select.options![0].value }
    api.getBulletinAssetStatus.mockResolvedValueOnce({ ...asset, retryable: false })
    await expect(retry.prepare(ctx, values, signal)).rejects.toThrow()
    api.getBulletin.mockResolvedValueOnce({ ...issue, versions: [{ ...pdf, issueId: 'other' }] })
    await expect(retry.prepare(ctx, values, signal)).rejects.toThrow()
    const preview = await retry.prepare(ctx, values, signal)
    expect(api.retryBulletinAssetScan).not.toHaveBeenCalled()
    await preview.execute!()
    expect(api.retryBulletinAssetScan).toHaveBeenCalledWith(issue.id, pdf.pdfAssetId)
  })
})
