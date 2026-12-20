import { ToastProvider } from '@hallelujahhomechurch/ui'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useRef } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { CmsApiError, type AssetStatus, type ContentItem } from '../../lib/cms-api'
import { createCroppedBannerBlob } from '../../lib/banner-crop'
import { LocaleProvider, useLocale } from '../../preferences/locale-context'
import { PageEditorPage } from './PageEditorPage'

function LocaleSwitch() { const { setLocale } = useLocale(); return <button onClick={() => setLocale('zh-Hant')}>Change UI language</button> }

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))
vi.mock('../../lib/banner-crop', async (importActual) => ({
  ...await importActual<typeof import('../../lib/banner-crop')>(),
  createCroppedBannerBlob: vi.fn().mockResolvedValue(new Blob(['jpeg'], { type: 'image/jpeg' })),
}))
vi.mock('react-easy-crop', () => ({
  default: function MockCropper({ aspect, onCropComplete }: { aspect: number; onCropComplete: (area: unknown, pixels: { x: number; y: number; width: number; height: number }) => void }) {
    const complete = useRef(onCropComplete)
    useEffect(() => complete.current({}, { x: 0, y: 0, width: 1900, height: 700 }), [])
    return <div data-aspect={aspect} data-testid="banner-cropper" />
  },
}))

const locales = ['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko'] as const
const homeContent = {
  schemaVersion: 2 as const,
  template: 'home.v2' as const,
  data: {
    heroTitle: 'Hero', heroSubtitle: 'Subtitle', kingdomJoyDescription: 'Kingdom Joy description', aboutDescription: 'About description',
  },
}
const legacyHomeContent = {
  schemaVersion: 1 as const,
  template: 'home.v1' as const,
  data: { heroTitle: 'Hero', heroSubtitle: 'Subtitle', newsTitle: 'News', moreNews: 'More news', weeklyTitle: 'Weekly', downloadWeekly: 'Download bulletin', videosTitle: 'Videos', videosSubtitle: 'Video subtitle', watchMore: 'Watch more', aboutTitle: 'About', aboutBody: 'About body', aboutCta: 'Read more', locationsTitle: 'Locations', mapLink: 'Open map' },
}
const aboutContent = {
  schemaVersion: 1 as const,
  template: 'about.v1' as const,
  data: {
    heroTitle: 'About hero', heroSubtitle: 'About subtitle',
    vision: {
      intro: 'Vision intro', imageAlt: 'Vision image', actionsImageAlt: 'Actions image',
      sections: [
        { eyebrow: 'First eyebrow', title: 'First title', body: 'First body' },
        { eyebrow: 'Second eyebrow', title: 'Second title', body: 'Second body' },
        { eyebrow: 'Third eyebrow', title: 'Third title', cards: [{ title: 'Card one', body: 'Card body' }] },
        { eyebrow: 'Fourth eyebrow', title: 'Fourth title', cards: [{ title: 'Card two', body: 'Card body two' }] },
      ],
    },
    history: { scripture: [{ lines: ['Listen to me, you islands'], cite: 'Isaiah 49:1' }, { lines: ['I will also make you a light'], cite: 'Isaiah 49:6' }], imageAlt: 'History image', intro: 'History intro', title: 'History title' },
  },
}
const legalContent = {
  schemaVersion: 1 as const,
  template: 'legal.v1' as const,
  data: {
    heroTitle: 'Privacy policy', heroSubtitle: 'Legal subtitle', updatedAtLabel: 'Updated', updatedAt: '2026-08-28', intro: 'Legal intro',
    sections: [
      { title: 'First section', body: ['First paragraph', 'Second paragraph'] },
      { title: 'Second section', body: ['Third paragraph'] },
    ],
  },
}

function pageItem(pageKey: 'home' | 'about' | 'privacy-policy' = 'home', overrides: Partial<ContentItem> = {}): ContentItem {
  const bodyJson = pageKey === 'home' ? homeContent : pageKey === 'about' ? aboutContent : legalContent
  return {
    id: `page-${pageKey}`, module: 'pages', status: 'draft', version: 3, isPublished: false, detailLayout: 'top',
    pageKey, pageTemplate: bodyJson.template, routePath: pageKey === 'home' ? '/' : `/${pageKey}`, indexable: true,
    ...(pageKey === 'home' ? {
      bannerAssetId: 'banner-1',
      links: { churchYoutube: 'https://youtube.com/@hhc', churchFacebook: 'https://facebook.com/hhc', musicYoutube: 'https://youtube.com/@music' },
      locations: [{ key: 'taipei', mapHref: 'https://maps.example.com/taipei', sortOrder: 10, translations: locales.map((locale) => ({ locale, name: `Taipei ${locale}`, address: `Address ${locale}` })) }],
    } : {}),
    translations: locales.map((locale) => ({ locale, title: bodyJson.data.heroTitle, bodyJson: structuredClone(bodyJson) })),
    createdBy: 'admin', updatedBy: 'admin', createdAt: '2026-08-28T00:00:00Z', updatedAt: '2026-08-28T00:00:00Z',
    ...overrides,
  } as unknown as ContentItem
}

function childItem(module: 'history' | 'videos', overrides: Partial<ContentItem> = {}): ContentItem {
  return {
    id: `${module}-child`, module, status: 'draft', version: 1, isPublished: false, detailLayout: 'top',
    ...(module === 'history' ? { eventDate: '1990' } : { youtubeVideoId: 'K3ckFWeSQ-k', homeEligible: true }),
    translations: locales.map((locale) => ({ locale, title: `${module} ${locale}`, body: '' })),
    createdBy: 'admin', updatedBy: 'admin', createdAt: '2026-08-28T00:00:00Z', updatedAt: '2026-08-28T00:00:00Z',
    ...overrides,
  } as ContentItem
}

// Legal fields render as source/target rows, so each locale has one group per row.
function localeFields(locale: string, label: string) {
  return screen.getAllByRole('group', { name: locale }).flatMap((group) => within(group).queryAllByLabelText(label))
}

const api = {
  getContent: vi.fn(), updatePage: vi.fn(), publishContent: vi.fn(), unpublishContent: vi.fn(), previewContentTranslation: vi.fn(),
  listContent: vi.fn(),
  listContentRevisions: vi.fn(), restoreContentRevision: vi.fn(),
  createHomeBannerUpload: vi.fn(), completeHomeBannerUpload: vi.fn(), getHomeBannerStatus: vi.fn(), retryHomeBannerScan: vi.fn(), uploadFile: vi.fn(),
}

function renderEditor(item: ContentItem, permissions = ['cms:pages:read', 'cms:pages:write', 'cms:pages:publish'], bannerStatus: AssetStatus = { id: 'banner-1', uploadStatus: 'completed', scanStatus: 'clean', processingStatus: 'not_required', retryable: false }, groupItems: ContentItem[] = [], polledItem?: ContentItem) {
  api.getContent.mockResolvedValueOnce(structuredClone(item)).mockResolvedValue(structuredClone(polledItem ?? item))
  api.updatePage.mockResolvedValue({ ...structuredClone(item), version: item.version + 1, status: 'draft' })
  api.publishContent.mockResolvedValue({ ...structuredClone(item), version: item.version + 1, status: 'published', isPublished: true })
  api.unpublishContent.mockResolvedValue({ ...structuredClone(item), version: item.version + 1, status: 'unpublished', isPublished: false })
  api.previewContentTranslation.mockResolvedValue({ sourceVersion: item.version, targetLocale: 'zh-Hans', translation: { 'sections.0.body.0': '已翻譯段落' } })
  api.listContentRevisions.mockResolvedValue([{ version: 2, snapshot: item, createdBy: 'admin', createdAt: item.updatedAt }])
  api.listContent.mockResolvedValue({ data: groupItems, meta: { page: 1, pageSize: 100, total: groupItems.length } })
  api.restoreContentRevision.mockResolvedValue({ ...structuredClone(item), version: item.version + 1, status: 'draft' })
  api.createHomeBannerUpload.mockResolvedValue({ asset: { id: 'banner-2' }, uploadTarget: { url: 'mock://upload', method: 'PUT', headers: {}, expiresAt: '2026-08-29T00:00:00Z' } })
  api.completeHomeBannerUpload.mockResolvedValue({ ...structuredClone(item), bannerAssetId: 'banner-2', version: item.version + 1, status: 'draft' })
  api.getHomeBannerStatus.mockResolvedValue(bannerStatus)
  vi.mocked(useAuth).mockReturnValue({ cmsApi: api, profile: { permissions } } as never)
  const router = createMemoryRouter([
    { path: '/content/pages/:pageId', element: <LocaleProvider><LocaleSwitch /><ToastProvider dismissLabel="Close"><PageEditorPage /></ToastProvider></LocaleProvider> },
    { path: '/content/pages', element: <h1>Page list</h1> },
  ], { initialEntries: [`/content/pages/${item.id}`] })
  render(<RouterProvider router={router} />)
  return router
}

describe('PageEditorPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(createCroppedBannerBlob).mockResolvedValue(new Blob(['jpeg'], { type: 'image/jpeg' }))
    Object.defineProperties(URL, { createObjectURL: { configurable: true, value: vi.fn(() => 'blob:banner') }, revokeObjectURL: { configurable: true, value: vi.fn() } })
    document.cookie = 'hhc_admin_locale=en; Path=/'
  })

  it('preserves an edited page draft when the UI language changes', async () => {
    renderEditor(pageItem('home'))
    const title = (await screen.findAllByDisplayValue('Hero'))[0]
    await userEvent.type(title, ' draft')
    await userEvent.click(screen.getByRole('button', { name: 'Change UI language' }))
    expect(await screen.findByDisplayValue('Hero draft')).toBeInTheDocument()
    expect(api.getContent).toHaveBeenCalledTimes(1)
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
  })

  it('edits Traditional Chinese beside one selected translation without duplicating shared Home settings', async () => {
    const item = pageItem('home')
    for (const translation of item.translations) {
      if (translation.bodyJson && 'template' in translation.bodyJson && translation.bodyJson.template === 'home.v2') translation.bodyJson.data.heroTitle = `Hero ${translation.locale}`
    }
    renderEditor(item)

    const editorHeader = (await screen.findByRole('heading', { name: 'Home' })).closest('header')!
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['簡中', 'EN', '日本語', '한국어'])
    expect(within(editorHeader).queryByText('繁中')).not.toBeInTheDocument()
    expect(within(editorHeader).queryByText('+')).not.toBeInTheDocument()
    expect(screen.getAllByRole('group', { name: '繁中' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('group', { name: '簡中' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Banner', 'Kingdom Joy', 'About', 'Locations', 'External links'])
    expect(screen.getAllByLabelText('Hero title').map((field) => (field as HTMLInputElement).value)).toEqual(['Hero zh-Hant', 'Hero zh-Hans'])
    expect(screen.getAllByLabelText('Hero subtitle')).toHaveLength(2)
    expect(screen.getAllByLabelText('Description')).toHaveLength(4)
    expect(screen.getByLabelText('Stable key')).toHaveValue('taipei')
    expect(screen.getAllByLabelText('Location name').map((field) => (field as HTMLInputElement).value)).toEqual(['Taipei zh-Hant', 'Taipei zh-Hans'])
    expect(screen.getByLabelText('Church YouTube URL')).toHaveValue('https://youtube.com/@hhc')
    expect(screen.getAllByLabelText('Replace Banner image')).toHaveLength(1)
    for (const removed of ['News title', 'More news', 'Weekly title', 'Download bulletin', 'Videos title', 'Videos subtitle', 'Watch more', 'About title', 'About body', 'About CTA', 'Locations title', 'Map link', 'Banner alt', 'Meeting time', 'SEO title']) expect(screen.queryByLabelText(removed)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /translate/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /create/i })).toHaveAttribute('href', '/content/pages/page-home/videos/new')

    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    expect(screen.getAllByLabelText('Hero title').map((field) => (field as HTMLInputElement).value)).toEqual(['Hero zh-Hant', 'Hero ja'])
    expect(screen.getAllByLabelText('Location name').map((field) => (field as HTMLInputElement).value)).toEqual(['Taipei zh-Hant', 'Taipei ja'])

    const [sourceTitle, targetTitle] = screen.getAllByLabelText('Hero title')
    await userEvent.clear(sourceTitle)
    await userEvent.type(sourceTitle, '繁中首頁')
    await userEvent.clear(targetTitle)
    await userEvent.type(targetTitle, 'ホーム')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.updatePage).toHaveBeenCalledWith(item.id, item.version, expect.objectContaining({ translations: expect.arrayContaining([
      expect.objectContaining({ locale: 'zh-Hant', bodyJson: expect.objectContaining({ data: expect.objectContaining({ heroTitle: '繁中首頁' }) }) }),
      expect.objectContaining({ locale: 'ja', bodyJson: expect.objectContaining({ data: expect.objectContaining({ heroTitle: 'ホーム' }) }) }),
    ]) })))
  })

  it('embeds Videos only in Home, History only in About, and no collection in Legal pages', async () => {
    renderEditor(pageItem('home'), undefined, undefined, [childItem('videos')])
    expect(await screen.findByRole('link', { name: 'videos zh-Hant' })).toHaveAttribute('href', '/content/pages/page-home/videos/videos-child')
    cleanup()

    renderEditor(pageItem('about'), undefined, undefined, [childItem('history')])
    expect(await screen.findByRole('link', { name: 'history zh-Hant' })).toHaveAttribute('href', '/content/pages/page-about/history/history-child')
    cleanup()

    renderEditor(pageItem('privacy-policy'))
    await screen.findByRole('heading', { name: 'Privacy policy' })
    expect(screen.queryByRole('link', { name: /zh-Hant/ })).not.toBeInTheDocument()
  })

  it('blocks group publication for missing locales and reports exact confirmation counts', async () => {
    const missing = childItem('videos', { translations: [{ locale: 'zh-Hant', title: 'Missing locales' }] })
    renderEditor(pageItem('home'), undefined, undefined, [missing])
    expect(await screen.findByRole('button', { name: 'Publish' })).toBeDisabled()
    cleanup()

    renderEditor(pageItem('home'), undefined, undefined, [
      childItem('videos', { id: 'addition' }),
      childItem('videos', { id: 'change', status: 'draft', isPublished: true, publishedVersion: 1 }),
      childItem('videos', { id: 'removal', status: 'pending_removal', isPublished: true, publishedVersion: 1 }),
      childItem('videos', { id: 'unpublished', status: 'unpublished' }),
    ])
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Home will publish 1 additions, 1 changes, and 1 removals.')
    const listCalls = api.listContent.mock.calls.length
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(api.listContent.mock.calls.length).toBeGreaterThan(listCalls))
  })

  it('refreshes the group table and summary when async Page publication completes', async () => {
    const publishing = pageItem('home', { status: 'publishing', isPublished: true })
    renderEditor(publishing, undefined, undefined, [childItem('videos')], { ...publishing, status: 'published' })

    const title = await screen.findByRole('heading', { name: 'Home' })
    await waitFor(() => expect(within(title.parentElement!).getByText('Published')).toBeInTheDocument())
    await waitFor(() => expect(api.listContent.mock.calls.length).toBeGreaterThanOrEqual(3))
  })

  it('shows a clickable empty Banner dropzone, the published Banner, and the uploaded crop immediately', async () => {
    const empty = pageItem('home', { bannerAssetId: undefined })
    renderEditor(empty, ['cms:pages:read', 'cms:pages:write', 'cms:pages:publish'])

    expect(await screen.findByLabelText('Upload Banner image')).toBeInTheDocument()
    expect(screen.getByText('Click to upload')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Banner preview' })).not.toBeInTheDocument()
    cleanup()

    const item = pageItem('home')
    renderEditor(item, ['cms:pages:read', 'cms:pages:write', 'cms:pages:publish'])
    expect(await screen.findByRole('img', { name: 'Banner preview' })).toHaveAttribute('src', 'https://www.alive.org.tw/assets/banner-1')

    await userEvent.upload(screen.getByLabelText('Replace Banner image'), new File(['source'], 'banner.webp', { type: 'image/webp' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Apply crop' }))
    await waitFor(() => expect(screen.getByRole('img', { name: 'Banner preview' })).toHaveAttribute('src', 'blob:banner'))

    api.restoreContentRevision.mockResolvedValue({ ...structuredClone(item), bannerAssetId: 'restored-banner', version: item.version + 2 })
    await userEvent.click(screen.getByRole('button', { name: 'Revisions' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Restore revision 2' }))
    await waitFor(() => expect(api.restoreContentRevision).toHaveBeenCalled())
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.getByRole('img', { name: 'Banner preview' })).toHaveAttribute('src', 'https://www.alive.org.tw/assets/restored-banner'))

    cleanup()
    renderEditor(pageItem('home', { status: 'published', isPublished: true }))
    expect(await screen.findByRole('img', { name: 'Banner preview' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }))
    await userEvent.click(within(screen.getByRole('alertdialog', { name: 'Unpublish the live content?' })).getByRole('button', { name: 'Unpublish' }))
    await waitFor(() => expect(screen.getByRole('img', { name: 'Banner preview' })).toHaveAttribute('src', 'https://www.alive.org.tw/assets/banner-1'))
  })

  it('uses the stable public asset route without the unavailable admin-host page projection', async () => {
    renderEditor(pageItem('home'))

    const preview = await screen.findByRole('img', { name: 'Banner preview' })
    expect(preview).toHaveAttribute('src', 'https://www.alive.org.tw/assets/banner-1')
    fireEvent.error(preview)
    expect(screen.getByText('Click to upload')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Publish' }))
    await userEvent.click(within(screen.getByRole('alertdialog', { name: 'Publish this content?' })).getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(screen.getByRole('img', { name: 'Banner preview' })).toHaveAttribute('src', 'https://www.alive.org.tw/assets/banner-1'))
  })

  it('edits Locations in the demo master-detail workspace', async () => {
    const item = pageItem('home')
    const first = item.locations![0]
    item.locations = [first, {
      key: 'zhongli', mapHref: 'https://maps.example.com/zhongli', sortOrder: 20,
      translations: locales.map((locale) => ({ locale, name: `Zhongli ${locale}`, address: `Zhongli address ${locale}` })),
    }]
    renderEditor(item)

    const list = await screen.findByRole('region', { name: 'Location list' })
    const editor = screen.getByRole('region', { name: 'Edit location' })
    expect(within(list).getAllByRole('button').map((button) => button.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('Taipei zh-Hant'), expect.stringContaining('Zhongli zh-Hant')]))
    expect(within(editor).getAllByLabelText('Location name').map((field) => (field as HTMLInputElement).value)).toEqual(['Taipei zh-Hant', 'Taipei zh-Hans'])

    await userEvent.click(within(list).getByRole('button', { name: /Zhongli zh-Hant/ }))
    expect(within(editor).getAllByLabelText('Location name').map((field) => (field as HTMLInputElement).value)).toEqual(['Zhongli zh-Hant', 'Zhongli zh-Hans'])
    expect(within(editor).getByLabelText('Stable key')).toHaveValue('zhongli')

    const removeLocation = within(editor).getByRole('button', { name: 'Remove location' })
    expect(removeLocation).toHaveTextContent('Remove')
    await userEvent.click(removeLocation)
    await waitFor(() => expect(within(list).getByRole('button', { name: /Taipei zh-Hant/ })).toHaveFocus())
  })

  it('keeps a legacy Home v1 read-only until the migration is applied', async () => {
    const item = pageItem('home', {
      pageTemplate: 'home.v1',
      translations: locales.map((locale) => ({ locale, title: legacyHomeContent.data.heroTitle, bodyJson: { ...structuredClone(legacyHomeContent), data: { ...legacyHomeContent.data, heroTitle: `Hero ${locale}` } } })),
    })
    renderEditor(item)

    expect(await screen.findByRole('status')).toHaveTextContent('Migration pending')
    expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Hero title')).toHaveValue('Hero zh-Hant')
    expect(screen.getByLabelText('Hero title')).toBeDisabled()
  })

  it('keeps About fixed, hides image controls, and round-trips hidden payload while editing scripture', async () => {
    renderEditor(pageItem('about'))

    const headings = await screen.findAllByLabelText('Section title')
    expect(headings.map((field) => (field as HTMLInputElement).value)).toEqual(['First title', 'First title', 'Second title', 'Second title', 'Third title', 'Third title', 'Fourth title', 'Fourth title'])
    expect(screen.getAllByLabelText('Scripture lines')).toHaveLength(4)
    expect(screen.getAllByLabelText('Scripture citation').map((field) => (field as HTMLInputElement).value)).toEqual(['Isaiah 49:1', 'Isaiah 49:6', 'Isaiah 49:1', 'Isaiah 49:6'])
    expect(screen.queryByLabelText('Vision image description')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Actions image description')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('History image description')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /add|remove/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/drag/i)).not.toBeInTheDocument()

    await userEvent.type(screen.getAllByLabelText('Vision intro')[1], ' updated')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.updatePage).toHaveBeenCalledWith('page-about', 3, expect.objectContaining({ translations: expect.arrayContaining([expect.objectContaining({ bodyJson: expect.objectContaining({ data: expect.objectContaining({ vision: expect.objectContaining({ imageAlt: 'Vision image', actionsImageAlt: 'Actions image' }), history: expect.objectContaining({ imageAlt: 'History image' }) }) }) })]) })))
  })

  it('keeps differently sized About cards and scripture visible in both languages', async () => {
    const item = pageItem('about')
    const source = item.translations.find((translation) => translation.locale === 'zh-Hant')!.bodyJson!
    const target = item.translations.find((translation) => translation.locale === 'zh-Hans')!.bodyJson!
    if (!('template' in source) || !('template' in target) || source.template !== 'about.v1' || target.template !== 'about.v1') throw new Error('Expected About content.')
    source.data.vision.sections[2].cards = source.data.vision.sections[2].cards.slice(0, 1)
    target.data.vision.sections[2].cards.push({ title: 'Second target card', body: 'Second target body' })
    source.data.vision.sections[3].cards.push({ title: 'Second source card', body: 'Second source body' })
    target.data.history.scripture = target.data.history.scripture.slice(0, 1)

    renderEditor(item)

    expect(await screen.findAllByLabelText('Card title')).toHaveLength(6)
    expect(screen.getAllByLabelText('Scripture lines')).toHaveLength(3)
    expect(screen.getByDisplayValue('Second target card')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Second source card')).toBeInTheDocument()
  })

  it('pairs every Legal source field with its translation so structure controls never offset the target column', async () => {
    renderEditor(pageItem('privacy-policy'))

    const sources = await screen.findAllByRole('group', { name: '繁中' })
    const targets = screen.getAllByRole('group', { name: '簡中' })
    expect(sources).toHaveLength(targets.length)
    sources.forEach((source, index) => expect(source.parentElement).toBe(targets[index].parentElement))
    for (const name of [/^Remove/, 'Add paragraph', 'Add section']) {
      for (const button of screen.getAllByRole('button', { name })) expect(button.closest('[aria-label="繁中"], [aria-label="簡中"]')).toBeNull()
    }
    const [sourceParagraph, targetParagraph] = within(screen.getAllByRole('group', { name: /Legal section/ })[0]).getAllByLabelText('Paragraph 2')
    expect(sourceParagraph.closest('.translation-field-pair')).toBe(targetParagraph.closest('.translation-field-pair'))
  })

  it('keeps a stale Legal translation structure visible, aligned and editable', async () => {
    const item = pageItem('privacy-policy')
    const target = item.translations.find((t) => t.locale === 'zh-Hans')!.bodyJson!
    if (!('template' in target) || target.template !== 'legal.v1') throw new Error('Expected legal content')
    target.data.sections[0].body = ['Only target paragraph']
    target.data.sections.push({ title: 'Removed clause', body: ['Obsolete translation'] })
    renderEditor(item)

    await screen.findAllByRole('group', { name: '繁中' })
    const sections = screen.getAllByRole('group', { name: /Legal section/ })
    expect(sections).toHaveLength(3)
    expect(within(sections[2]).getAllByLabelText('Section title').map((field) => (field as HTMLInputElement).value)).toEqual(['', 'Removed clause'])
    expect(screen.getByDisplayValue('Obsolete translation')).toBeInTheDocument()
    const [sourceParagraph, targetParagraph] = within(sections[0]).getAllByLabelText('Paragraph 2')
    expect(sourceParagraph).toHaveValue('Second paragraph')
    expect(targetParagraph).toHaveValue('')
    expect(sourceParagraph.closest('.translation-field-pair')).toBe(targetParagraph.closest('.translation-field-pair'))

    await userEvent.type(targetParagraph, 'New target paragraph')
    expect(targetParagraph).toHaveValue('New target paragraph')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.updatePage).toHaveBeenCalled())
    const saved = api.updatePage.mock.calls[0][2]
    expect(saved.translations.find((t: { locale: string }) => t.locale === 'zh-Hans').bodyJson.data.sections).toEqual([
      { title: 'First section', body: ['Only target paragraph', 'New target paragraph'] },
      { title: 'Second section', body: ['Third paragraph'] },
      { title: 'Removed clause', body: ['Obsolete translation'] },
    ])
    expect(saved.translations.find((t: { locale: string }) => t.locale === 'zh-Hant').bodyJson).toEqual(legalContent)
  })

  it('adds paragraphs and confirms removal of a nonempty legal section without corrupting siblings', async () => {
    renderEditor(pageItem('privacy-policy'))

    await screen.findAllByRole('group', { name: '繁中' })
    const ids = [...document.querySelectorAll<HTMLElement>('[id]')].map((element) => element.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(localeFields('繁中', 'Page title')[0]).toHaveValue('Privacy policy')
    expect(screen.getByRole('heading', { name: 'Page information' })).toBeInTheDocument()
    const sections = screen.getAllByRole('group', { name: /Legal section/ })
    expect(sections).toHaveLength(2)
    expect(within(sections[0]).getAllByLabelText('Section title').map((field) => (field as HTMLInputElement).value)).toEqual(['First section', 'First section'])
    expect(within(sections[0]).getByText('Paragraph 1')).toBeInTheDocument()
    const addParagraph = within(sections[0]).getByRole('button', { name: 'Add paragraph' })
    addParagraph.focus()
    await userEvent.keyboard('{Enter}')
    expect(within(sections[0]).getAllByLabelText('Paragraph 3')).toHaveLength(2)
    await waitFor(() => expect(within(sections[0]).getAllByLabelText('Paragraph 3')[0]).toHaveFocus())

    const removeParagraph = within(sections[0]).getByRole('button', { name: 'Remove paragraph 1' })
    expect(removeParagraph).toHaveTextContent('Remove')
    removeParagraph.focus()
    await userEvent.keyboard('{Enter}')
    expect(within(sections[0]).getAllByLabelText('Paragraph 1').map((field) => (field as HTMLTextAreaElement).value)).toEqual(['Second paragraph', 'Second paragraph'])

    const removeSection = within(sections[0]).getByRole('button', { name: 'Remove section' })
    expect(removeSection).toHaveTextContent('Remove')
    removeSection.focus()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('alertdialog', { name: 'Remove this nonempty section?' })).toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('alertdialog', { name: 'Remove this nonempty section?' })).getByRole('button', { name: 'Remove' }))
    expect(screen.getAllByRole('group', { name: /Legal section/ })).toHaveLength(1)
    expect(screen.getAllByLabelText('Section title').map((field) => (field as HTMLInputElement).value)).toEqual(['Second section', 'Second section'])
    expect(screen.getByRole('link', { name: 'Second section' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove section' }))
    await userEvent.click(within(screen.getByRole('alertdialog', { name: 'Remove this nonempty section?' })).getByRole('button', { name: 'Remove' }))
    expect(screen.getByRole('button', { name: 'Add section' })).toBeInTheDocument()
  })

  it('updates the Legal outline immediately when a section is renamed', async () => {
    renderEditor(pageItem('privacy-policy'))
    await screen.findAllByRole('group', { name: '繁中' })
    const title = localeFields('繁中', 'Section title')[0]
    await userEvent.clear(title)
    await userEvent.type(title, 'New privacy section')
    await userEvent.click(screen.getByRole('link', { name: 'New privacy section' }))
    expect(screen.getByRole('link', { name: 'New privacy section' })).toHaveAttribute('aria-current', 'location')
    expect(document.getElementById('legal-section-0')).toHaveFocus()
    expect(screen.getByRole('link', { name: 'New privacy section' })).toHaveAttribute('href', '#legal-section-0')
  })

  it('uses reduced-motion scrolling and tracks the selected outline item', async () => {
    const scrollIntoView = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView })
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: true })) })
    renderEditor(pageItem('home'))

    const link = await screen.findByRole('link', { name: 'Locations' })
    await userEvent.click(link)
    expect(link).toHaveAttribute('aria-current', 'location')
    expect(document.getElementById('home-locations')).toContainElement(document.activeElement as HTMLElement)
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' })
  })

  it('does not let an aborted stale page response replace a failed current page load', async () => {
    const home = deferred<ContentItem>()
    const about = deferred<ContentItem>()
    api.getContent.mockImplementation((_module, id) => id === 'page-home' ? home.promise : about.promise)
    vi.mocked(useAuth).mockReturnValue({ cmsApi: api, profile: { permissions: ['cms:pages:read', 'cms:pages:write', 'cms:pages:publish'] } } as never)
    const router = createMemoryRouter([
      { path: '/content/pages/:pageId', element: <LocaleProvider><LocaleSwitch /><ToastProvider dismissLabel="Close"><PageEditorPage /></ToastProvider></LocaleProvider> },
    ], { initialEntries: ['/content/pages/page-home'] })
    render(<RouterProvider router={router} />)
    await waitFor(() => expect(api.getContent).toHaveBeenCalledWith('pages', 'page-home', expect.any(AbortSignal)))

    await router.navigate('/content/pages/page-about')
    await waitFor(() => expect(api.getContent).toHaveBeenCalledWith('pages', 'page-about', expect.any(AbortSignal)))
    about.reject(new Error('About unavailable'))
    expect(await screen.findByRole('alert')).toHaveTextContent('About unavailable')
    home.resolve(pageItem('home'))

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Home' })).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument()
    expect(api.updatePage).not.toHaveBeenCalled()
    expect(api.publishContent).not.toHaveBeenCalled()
  })

  it('blocks saving empty legal section titles and paragraphs', async () => {
    renderEditor(pageItem('privacy-policy'))
    await screen.findAllByRole('group', { name: '繁中' })
    await userEvent.click(screen.getByRole('button', { name: 'Add section' }))
    expect(screen.getAllByRole('button', { name: 'Add section' })).toHaveLength(1)
    const sections = screen.getAllByRole('group', { name: /Legal section/ })
    expect(sections).toHaveLength(3)
    expect(within(sections[2]).getAllByLabelText('Section title').map((field) => (field as HTMLInputElement).value)).toEqual(['', ''])
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Every legal section title and paragraph is required.')
    expect(api.updatePage).not.toHaveBeenCalled()
  })

  it('translates a saved legal page, replaces stale target structure and waits for an explicit save', async () => {
    const item = pageItem('privacy-policy')
    const target = item.translations.find((t) => t.locale === 'zh-Hans')!.bodyJson!
    if (!('template' in target) || target.template !== 'legal.v1') throw new Error('Expected legal content')
    target.data.sections.push({ title: 'Removed clause', body: ['Obsolete translation'] })
    renderEditor(item)
    await screen.findAllByRole('group', { name: '繁中' })
    api.previewContentTranslation.mockResolvedValue({ sourceVersion: item.version, targetLocale: 'zh-Hans', translation: {
      heroTitle: '隐私权', heroSubtitle: '法律说明', updatedAtLabel: '更新日期', updatedAt: '2026-08-28', intro: '简介',
      'sections.0.title': '第一节', 'sections.0.body.0': '已翻译段落', 'sections.0.body.1': '第二段',
      'sections.1.title': '第二节', 'sections.1.body.0': '第三段',
    } })

    expect(screen.getByRole('button', { name: 'Translate' })).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Translate' }))

    await waitFor(() => expect(api.previewContentTranslation).toHaveBeenCalledWith('pages', item.id, item.version, 'zh-Hans', true, {
      heroTitle: 'Privacy policy', heroSubtitle: 'Legal subtitle', updatedAtLabel: 'Updated', updatedAt: '2026-08-28', intro: 'Legal intro',
      'sections.0.title': 'First section', 'sections.0.body.0': 'First paragraph', 'sections.0.body.1': 'Second paragraph',
      'sections.1.title': 'Second section', 'sections.1.body.0': 'Third paragraph',
    }))
    await waitFor(() => expect(localeFields('簡中', 'Paragraph 1')[0]).toHaveValue('已翻译段落'))
    expect(screen.getAllByRole('group', { name: /Legal section/ })).toHaveLength(2)
    expect(screen.queryByDisplayValue('Obsolete translation')).not.toBeInTheDocument()
    expect(localeFields('繁中', 'Paragraph 1')[0]).toHaveValue('First paragraph')
    expect(api.updatePage).not.toHaveBeenCalled()
    expect(api.publishContent).not.toHaveBeenCalled()
    expect(await screen.findByText('簡中 · AI-generated preview · Not saved')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Translate' }))
    await waitFor(() => expect(api.previewContentTranslation).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('button', { name: 'Translate' })).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.updatePage).toHaveBeenCalled())
    const saved = api.updatePage.mock.calls[0][2]
    expect(saved.translations.find((t: {locale: string}) => t.locale === 'zh-Hant').bodyJson).toEqual(legalContent)
    expect(saved.translations.find((t: {locale: string}) => t.locale === 'en').bodyJson).toEqual(legalContent)
  })

  it.each([
    [429, 'translation_rate_limited', 'Too many translation requests. Try again later.'],
    [504, 'translation_timeout', 'Translation timed out. Try again.'],
  ])('explains failed translation %s and allows immediate retry without changing the target', async (status, code, message) => {
    renderEditor(pageItem('privacy-policy'))
    await screen.findAllByRole('group', { name: '繁中' })
    api.previewContentTranslation.mockRejectedValue(new CmsApiError(status, code, 'Translation preview unavailable.'))
    await userEvent.click(screen.getByRole('button', { name: 'Translate' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('button', { name: 'Translate' })).toBeEnabled()
    expect(localeFields('簡中', 'Paragraph 1')[0]).toHaveValue('First paragraph')
    expect(api.updatePage).not.toHaveBeenCalled()
    expect(api.publishContent).not.toHaveBeenCalled()
  })

  it('keeps the existing translation after an incomplete or stale preview', async () => {
    const item = pageItem('privacy-policy')
    renderEditor(item)
    await screen.findAllByRole('group', { name: '繁中' })
    await userEvent.click(screen.getByRole('button', { name: 'Translate' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('incomplete')
    expect(localeFields('簡中', 'Paragraph 1')[0]).toHaveValue('First paragraph')
    expect(api.updatePage).not.toHaveBeenCalled()
    api.previewContentTranslation.mockResolvedValue({ sourceVersion: item.version - 1, targetLocale: 'zh-Hans', translation: {} })
    await userEvent.click(screen.getByRole('button', { name: 'Translate' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('source'))
    expect(localeFields('簡中', 'Paragraph 1')[0]).toHaveValue('First paragraph')
  })

  it('does not offer translation writes to a read-only viewer', async () => {
    renderEditor(pageItem('privacy-policy'), ['cms:pages:read'])
    expect(await screen.findByRole('button', { name: 'Translate' })).toBeDisabled()
    expect(api.previewContentTranslation).not.toHaveBeenCalled()
  })

  it('locks edits and publication while translating and preserves corrections on failure', async () => {
    renderEditor(pageItem('privacy-policy'))
    await screen.findAllByRole('group', { name: '繁中' })
    const paragraph = localeFields('繁中', 'Paragraph 1')[0]
    fireEvent.change(paragraph, { target: { value: 'Unsaved source correction' } })
    let rejectPreview!: (error: Error) => void
    api.previewContentTranslation.mockReturnValue(new Promise((_resolve, reject) => { rejectPreview = reject }))
    await userEvent.click(screen.getByRole('button', { name: 'Translate' }))
    expect(screen.getByRole('button', { name: 'Generating translations' })).toBeDisabled()
    expect(paragraph).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled()
    rejectPreview(new Error('Translation service unavailable'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Translation service unavailable')
    expect(paragraph).toBeEnabled()
    expect(paragraph).toHaveValue('Unsaved source correction')
    expect(api.updatePage).not.toHaveBeenCalled()
    expect(api.publishContent).not.toHaveBeenCalled()
  })

  it('validates, crops, uploads, retries status, and preserves dirty Home fields across the returned version', async () => {
    const item = pageItem('home')
    renderEditor(item, ['cms:pages:read', 'cms:pages:write', 'cms:pages:publish'])
    const input = await screen.findByLabelText('Replace Banner image')

    await userEvent.upload(input, new File(['gif'], 'banner.gif', { type: 'image/gif' }), { applyAccept: false })
    expect(await screen.findByRole('alert')).toHaveTextContent('JPG, PNG, or WebP')
    expect(screen.queryByTestId('banner-cropper')).not.toBeInTheDocument()
    expect(api.createHomeBannerUpload).not.toHaveBeenCalled()

    await userEvent.upload(input, new File(['source'], 'banner.png', { type: 'image/png' }))
    expect(await screen.findByTestId('banner-cropper')).toHaveAttribute('data-aspect', String(19 / 7))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.createHomeBannerUpload).not.toHaveBeenCalled()

    await userEvent.type(screen.getAllByLabelText('Hero title')[0], ' dirty')
    await userEvent.clear(screen.getByLabelText('Church YouTube URL'))
    await userEvent.type(screen.getByLabelText('Church YouTube URL'), 'https://youtube.com/@changed')
    await userEvent.upload(input, new File(['source'], 'banner.webp', { type: 'image/webp' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Apply crop' }))

    await waitFor(() => expect(api.createHomeBannerUpload).toHaveBeenCalledWith(item.id, expect.objectContaining({ usage: 'home_banner', mimeType: 'image/jpeg', sizeBytes: 4 }), expect.any(String)))
    expect(api.uploadFile).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(api.completeHomeBannerUpload).toHaveBeenCalledWith(item.id, 'banner-2', 3, expect.objectContaining({ mimeType: 'image/jpeg', sizeBytes: 4, checksumSha256: expect.stringMatching(/^[a-f0-9]{64}$/) })))
    expect(screen.getAllByLabelText('Hero title')[0]).toHaveValue('Hero dirty')
    expect(screen.getByLabelText('Church YouTube URL')).toHaveValue('https://youtube.com/@changed')

    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.updatePage).toHaveBeenCalledWith(item.id, 4, expect.objectContaining({ links: expect.objectContaining({ churchYoutube: 'https://youtube.com/@changed' }) })))
  })

  it('disables publish without a Banner and retries a failed owned Banner scan', async () => {
    const item = pageItem('home', { bannerAssetId: undefined })
    renderEditor(item, ['cms:pages:read', 'cms:pages:write', 'cms:pages:publish'])
    expect(await screen.findByRole('button', { name: 'Publish' })).toBeDisabled()
    cleanup()

    api.retryHomeBannerScan.mockResolvedValue({ id: 'banner-1', uploadStatus: 'completed', scanStatus: 'pending', processingStatus: 'not_required', retryable: false })
    renderEditor(pageItem('home'), ['cms:pages:read', 'cms:pages:write', 'cms:pages:publish'], { id: 'banner-1', uploadStatus: 'completed', scanStatus: 'failed', processingStatus: 'not_required', retryable: true })
    expect(await screen.findByRole('button', { name: 'Publish' })).toBeDisabled()
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(api.retryHomeBannerScan).toHaveBeenCalledWith('page-home', 'banner-1')
    cleanup()

    renderEditor(pageItem('home'), ['cms:pages:read', 'cms:pages:write', 'cms:pages:publish'], { id: 'banner-1', uploadStatus: 'completed', scanStatus: 'pending', processingStatus: 'not_required', retryable: false })
    expect(await screen.findByRole('button', { name: 'Publish' })).toBeDisabled()
  })

  it('saves, publishes, unpublishes, and restores with the latest aggregate version', async () => {
    const item = pageItem('home')
    renderEditor(item)

    await userEvent.type((await screen.findAllByLabelText('Hero title'))[0], ' updated')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.updatePage).toHaveBeenCalledWith(item.id, 3, expect.objectContaining({ pageKey: 'home', pageTemplate: 'home.v2', routePath: '/' })))

    await userEvent.click(screen.getByRole('button', { name: 'Publish' }))
    await userEvent.click(within(screen.getByRole('alertdialog', { name: 'Publish this content?' })).getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(api.publishContent).toHaveBeenCalledWith('pages', item.id, 4))

    await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }))
    await userEvent.click(within(screen.getByRole('alertdialog', { name: 'Unpublish the live content?' })).getByRole('button', { name: 'Unpublish' }))
    await waitFor(() => expect(api.unpublishContent).toHaveBeenCalledWith('pages', item.id, 4))

    await userEvent.click(screen.getByRole('button', { name: 'Revisions' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Restore revision 2' }))
    await waitFor(() => expect(api.restoreContentRevision).toHaveBeenCalledWith('pages', item.id, 2, 4))
  })

  it('enforces permissions, preserves dirty input on server validation, and guards navigation', async () => {
    const router = renderEditor(pageItem('home'), ['cms:pages:read'])
    for (const field of await screen.findAllByLabelText('Hero title')) expect(field).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument()
    cleanup()

    const writableRouter = renderEditor(pageItem('home'), ['cms:pages:read', 'cms:pages:write'])
    api.updatePage.mockRejectedValue(new CmsApiError(422, 'validation_failed', 'Hero title is required.'))
    const field = (await screen.findAllByLabelText('Hero title'))[0]
    await userEvent.type(field, ' dirty')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Hero title is required.')
    expect(field).toHaveValue('Hero dirty')

    await writableRouter.navigate('/content/pages')
    expect(await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(writableRouter.state.location.pathname).toBe('/content/pages/page-home')
    expect(router.state.location.pathname).toBe('/content/pages/page-home')
  })
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => { resolve = resolvePromise; reject = rejectPromise })
  return { promise, resolve, reject }
}
