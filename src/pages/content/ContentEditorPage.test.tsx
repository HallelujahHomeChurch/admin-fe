import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@hallelujahhomechurch/ui'
import type { ReactNode } from 'react'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { CmsApiError, type ContentWriteInput } from '../../lib/cms-api'
import { LocaleProvider } from '../../preferences/locale-context'
import { ContentEditorPage } from './ContentEditorPage'
import { ContentModulePage } from './ContentModulePage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))

const item = {
  id: 'news-1',
  module: 'news' as const,
  status: 'draft' as const,
  version: 1,
  isPublished: false,
  slug: 'summer-gathering',
  displayDate: '2026-07-13',
  featured: true,
  detailLayout: 'left' as const,
  translations: [{ locale: 'zh-Hant' as const, title: 'Summer gathering', summary: 'Summary', body: 'Body', imageAlt: 'Cover' }],
  createdBy: 'admin',
  updatedBy: 'admin',
  createdAt: '2026-07-13T00:00:00Z',
  updatedAt: '2026-07-13T00:00:00Z',
}

const locationItem = {
  id: 'location-1',
  module: 'locations' as const,
  status: 'draft' as const,
  version: 1,
  isPublished: false,
  locationKey: 'taipei',
  mapHref: 'https://maps.app.goo.gl/fDus6nVswbuhSEAd8',
  sortOrder: 10,
  translations: [
    { locale: 'zh-Hant' as const, title: '台北哈利路亞家教會', body: '台北地址' },
    { locale: 'zh-Hans' as const, title: '台北哈利路亚家教会', body: '台北地址' },
    { locale: 'en' as const, title: 'Taipei Hallelujah Home Church', body: 'Taipei address' },
    { locale: 'ja' as const, title: '台北ハレルヤ・ホームチャーチ', body: 'Taipei address' },
    { locale: 'ko' as const, title: '타이베이 할렐루야 가정교회', body: 'Taipei address' },
  ],
  createdBy: 'admin',
  updatedBy: 'admin',
  createdAt: '2026-07-13T00:00:00Z',
  updatedAt: '2026-07-13T00:00:00Z',
}

const cmsApi = {
  listContent: vi.fn(),
  getContent: vi.fn(),
  createContent: vi.fn(),
  updateContent: vi.fn(),
  createLocation: vi.fn(),
  updateLocation: vi.fn(),
  publishContent: vi.fn(),
  unpublishContent: vi.fn(),
  deleteContent: vi.fn(),
  listContentRevisions: vi.fn(),
  restoreContentRevision: vi.fn(),
  createNewsCoverUpload: vi.fn(),
  completeNewsCoverUpload: vi.fn(),
  getNewsCoverStatus: vi.fn(),
  retryNewsCoverScan: vi.fn(),
  uploadFile: vi.fn(),
  previewContentTranslation: vi.fn(),
}

function Providers({ children }: { children: ReactNode }) {
  return <LocaleProvider><ToastProvider dismissLabel="Close">{children}</ToastProvider></LocaleProvider>
}

describe('typed content routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.cookie = 'hhc_admin_locale=en; Path=/'
    cmsApi.listContent.mockResolvedValue({ data: [item], meta: { page: 1, pageSize: 20, total: 1 } })
    cmsApi.getContent.mockResolvedValue(item)
    cmsApi.updateContent.mockResolvedValue({ ...item, version: 2 })
    cmsApi.getNewsCoverStatus.mockResolvedValue({ id: 'cover-1', uploadStatus: 'completed', scanStatus: 'clean', processingStatus: 'ready', retryable: false })
    vi.mocked(useAuth).mockReturnValue({
      cmsApi,
      profile: { permissions: ['cms:read', 'cms:write', 'cms:publish', 'assets:write'] },
    } as never)
  })

  it('renders a typed list with create and manage routes', async () => {
    render(<Providers><MemoryRouter initialEntries={['/content/news']}><ContentModulePage module="news" /></MemoryRouter></Providers>)

    expect(await screen.findByRole('link', { name: 'Create' })).toHaveAttribute('href', '/content/news/new')
    expect(screen.getByRole('link', { name: /summer gathering/i })).toHaveAttribute('href', '/content/news/news-1')
    const cells = screen.getByRole('row', { name: /summer gathering/i }).querySelectorAll('td')
    expect(cells[2]).toHaveTextContent('Draft')
    expect(cells[3]).toHaveTextContent('2026-07-13')
    expect(screen.queryByLabelText('Slug')).not.toBeInTheDocument()
  })

  it('loads an existing item and saves its draft', async () => {
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByDisplayValue('Summer gathering')).toBeInTheDocument()
    expect(cmsApi.getContent).toHaveBeenCalledWith('news', 'news-1', expect.any(AbortSignal))
    expect(screen.getByRole('heading', { name: 'Basic settings' })).toBeInTheDocument()
    const contentHeader = screen.getByRole('heading', { name: 'Content' }).parentElement!
    expect(contentHeader).toHaveClass('content-editor-section-header')
    expect(within(contentHeader).getByRole('button', { name: 'Translate all' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'News images' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Image left' })).toBeChecked()
    const editorHeader = screen.getByRole('heading', { name: 'Summer gathering' }).closest('header')
    expect(editorHeader).not.toBeNull()
    expect(within(editorHeader!).getByRole('button', { name: 'Save draft' })).toBeInTheDocument()
    expect(document.querySelector('.content-field input[type="date"]')).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Display date' })).toHaveClass('hhc-date-picker__group')
    expect(screen.queryByLabelText('Slug')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Summary')).toHaveValue('Summary')
    expect(screen.queryByLabelText('Feature on home')).not.toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('Body'))
    await userEvent.type(screen.getByLabelText('Body'), 'Updated body')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith(
      'news',
      'news-1',
      1,
      expect.objectContaining({ featured: false }),
    ))
  })

  it('edits the public author and localized search summary', async () => {
    cmsApi.getContent.mockResolvedValue({ ...item, authorName: '王牧師' })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByLabelText('Author')).toHaveValue('王牧師')
    expect(screen.getByLabelText('Author')).toHaveAttribute('maxlength', '200')
    expect(screen.getByLabelText('Summary')).toHaveValue('Summary')
    expect(screen.getByLabelText('Summary')).toHaveAttribute('maxlength', '500')
    expect(screen.getByText('7 / 500')).toBeInTheDocument()
    expect(screen.getByText(/Used by search engines and news lists/)).toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText('Author'))
    await userEvent.type(screen.getByLabelText('Author'), '編輯團隊')
    await userEvent.clear(screen.getByLabelText('Summary'))
    await userEvent.type(screen.getByLabelText('Summary'), 'Updated summary')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith(
      'news',
      'news-1',
      1,
      expect.objectContaining({
        authorName: '編輯團隊',
        translations: expect.arrayContaining([expect.objectContaining({ locale: 'zh-Hant', summary: 'Updated summary' })]),
      }),
    ))
  })

  it('retains Japanese and Korean translations when saving an unrelated change', async () => {
    cmsApi.getContent.mockResolvedValue({
      ...item,
      translations: [
        ...item.translations,
        { locale: 'ja', title: '夏の集い', summary: '案内', body: '本文そのまま', imageAlt: '表紙' },
        { locale: 'ko', title: '여름 모임', summary: '안내', body: '본문 그대로', imageAlt: '표지' },
      ],
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('tab', { name: '日本語' }))
    expect(screen.getByLabelText('Title')).toHaveValue('夏の集い')
    await userEvent.click(screen.getByRole('radio', { name: 'Image right' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith(
      'news',
      'news-1',
      1,
      expect.objectContaining({
        translations: expect.arrayContaining([
          { locale: 'ja', title: '夏の集い', summary: '案内', body: '本文そのまま', dateLabel: '', imageAlt: '表紙' },
          { locale: 'ko', title: '여름 모임', summary: '안내', body: '본문 그대로', dateLabel: '', imageAlt: '표지' },
        ]),
      }),
    ))
  })

  it('fills blank Simplified Chinese fields from Traditional Chinese on save without an AI request', async () => {
    cmsApi.getContent.mockResolvedValue({
      ...item,
      translations: [
        { locale: 'zh-Hant', title: '哈利路亞家教會', summary: '', body: '建立家庭祭壇。\nhttps://www.alive.org.tw', imageAlt: '聚會照片' },
        { locale: 'zh-Hans', title: '人工简体标题', summary: '', body: '', imageAlt: '' },
      ],
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await screen.findByDisplayValue('哈利路亞家教會')
    await userEvent.click(screen.getByRole('radio', { name: 'Image right' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith(
      'news',
      'news-1',
      1,
      expect.objectContaining({
        translations: expect.arrayContaining([expect.objectContaining({
          locale: 'zh-Hans',
          title: '人工简体标题',
          body: '建立家庭祭坛。\nhttps://www.alive.org.tw',
          imageAlt: '聚会照片',
        })]),
      }),
    ))
    expect(cmsApi.previewContentTranslation).not.toHaveBeenCalled()
  })

  it('derives deleteLocales after a persisted AI locale is fully cleared without removal controls', async () => {
    cmsApi.getContent.mockResolvedValue({
      ...item,
      translations: [...item.translations, { locale: 'ja', title: '夏の集い', body: '本文', imageAlt: '表紙' }],
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('tab', { name: '日本語' }))
    expect(screen.queryByRole('button', { name: /Remove .* translation|Restore .* translation/ })).not.toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('Title'))
    await userEvent.clear(screen.getByLabelText('Body'))
    await userEvent.clear(screen.getByLabelText('Image description'))
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith(
      'news',
      'news-1',
      1,
      expect.objectContaining({ deleteLocales: ['ja'] }),
    ))
  })

  it('keeps a partial persisted locale instead of deriving deletion', async () => {
    cmsApi.getContent.mockResolvedValue({
      ...item,
      translations: [...item.translations, { locale: 'ja', title: '夏の集い', body: '本文', imageAlt: '表紙' }],
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('tab', { name: '日本語' }))
    await userEvent.clear(screen.getByLabelText('Title'))
    await userEvent.clear(screen.getByLabelText('Body'))
    await userEvent.clear(screen.getByLabelText('Image description'))
    await userEvent.type(screen.getByLabelText('Title'), '手動タイトル')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalled())
    const saved = cmsApi.updateContent.mock.calls.at(-1)![3] as ContentWriteInput
    expect(saved.deleteLocales).toBeUndefined()
  })

  it('reports completion against all five content locales', async () => {
    render(<Providers><MemoryRouter initialEntries={['/content/news']}><ContentModulePage module="news" /></MemoryRouter></Providers>)

    expect(await screen.findByText('1/5')).toBeInTheDocument()
  })

  it('generates English, Japanese, and Korean previews without Simplified Chinese AI', async () => {
    cmsApi.previewContentTranslation.mockImplementation(async (_module, _id, version, locale) => {
      return {
        sourceLocale: 'zh-Hant',
        targetLocale: locale,
        sourceVersion: version,
        retryAfterSeconds: 600,
        translation: locale === 'ja'
          ? { title: 'AI 日本語', body: '本文', imageAlt: '画像', summary: 'must not be applied', dateLabel: 'must not be applied' }
          : { title: 'AI 한국어', body: '본문', imageAlt: '이미지' },
      }
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    await waitFor(() => expect(cmsApi.previewContentTranslation).toHaveBeenCalledTimes(3))
    expect(screen.getByRole('button', { name: 'Try again in 600 seconds' })).toBeDisabled()
    expect(cmsApi.previewContentTranslation.mock.calls.map((call) => call[3])).toEqual(['en', 'ja', 'ko'])
    expect(cmsApi.previewContentTranslation.mock.calls.every((call) => call[4] === false)).toBe(true)
    expect(cmsApi.updateContent).not.toHaveBeenCalled()
    expect(cmsApi.publishContent).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('tab', { name: '简体中文' }))
    expect(screen.getByLabelText('Title')).toHaveValue('Summer gathering')
    expect(screen.getByLabelText('Body')).toHaveValue('Body')

    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    expect(screen.getByLabelText('Title')).toHaveValue('AI 日本語')
    expect(screen.getByLabelText('Body')).toHaveValue('本文')
    expect(screen.getByLabelText('Image description')).toHaveValue('画像')
    expect(screen.getByText('AI-generated preview · Not saved')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalled())
    const saved = cmsApi.updateContent.mock.calls.at(-1)?.[3] as ContentWriteInput
    expect(saved.translations.find((translation) => translation.locale === 'ja')).toMatchObject({
      title: 'AI 日本語', body: '本文', imageAlt: '画像', summary: '', dateLabel: '',
    })
  })

  it('translates only the selected locale beside the translate-all action', async () => {
    document.cookie = 'hhc_admin_locale=zh-Hant; Path=/'
    const localizedItem = {
      ...item,
      translations: [
        ...item.translations,
        { locale: 'en' as const, title: 'Summer gathering', body: 'Body', imageAlt: 'Cover' },
        { locale: 'ja' as const, title: '夏の集い', body: '本文', imageAlt: '表紙' },
        { locale: 'ko' as const, title: '여름 모임', body: '본문', imageAlt: '표지' },
      ],
    }
    cmsApi.getContent.mockResolvedValue(localizedItem)
    cmsApi.previewContentTranslation.mockResolvedValue({
      sourceLocale: 'zh-Hant', targetLocale: 'ja', sourceVersion: 1, retryAfterSeconds: 600,
      translation: { title: '第432回福音食事会 - 璨恩のルーツ探し', body: '本文', imageAlt: '画像' },
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByRole('button', { name: '翻譯全部' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '翻譯繁體中文' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    await userEvent.click(screen.getByRole('button', { name: '翻譯日本語' }))

    expect(cmsApi.previewContentTranslation).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog', { name: '取代現有翻譯？' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '取代並產生' }))
    await waitFor(() => expect(cmsApi.previewContentTranslation).toHaveBeenCalledTimes(1))
    expect(cmsApi.previewContentTranslation).toHaveBeenCalledWith('news', 'news-1', 1, 'ja', true)
    expect(cmsApi.updateContent).not.toHaveBeenCalled()
    expect(cmsApi.publishContent).not.toHaveBeenCalled()
    expect(screen.getByLabelText('標題')).toHaveValue('第432回福音食事会 - 璨恩のルーツ探し')
    await userEvent.click(screen.getByRole('tab', { name: '한국어' }))
    expect(screen.getByRole('button', { name: '翻譯한국어' })).toBeInTheDocument()
  })

  it('confirms once before replacing all AI target locales', async () => {
    cmsApi.getContent.mockResolvedValue({ ...item, translations: [...item.translations, { locale: 'zh-Hans', title: '手工简体', body: '手工内容' }, { locale: 'en', title: 'Manual English', body: 'Manual body' }] })
    cmsApi.previewContentTranslation.mockResolvedValue({ sourceLocale: 'zh-Hant', targetLocale: 'en', sourceVersion: 1, translation: { title: 'Replacement', body: 'Replacement body', imageAlt: '' } })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    expect(cmsApi.previewContentTranslation).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog', { name: 'Replace existing translations?' })).toHaveTextContent('简体中文')
    expect(screen.getByRole('alertdialog', { name: 'Replace existing translations?' })).toHaveTextContent('English')
    await userEvent.click(screen.getByRole('button', { name: 'Replace and generate' }))

    await waitFor(() => expect(cmsApi.previewContentTranslation).toHaveBeenCalledTimes(3))
    expect(cmsApi.previewContentTranslation.mock.calls.map((call) => [call[3], call[4]])).toEqual([['en', true], ['ja', true], ['ko', true]])
    expect(cmsApi.updateContent).not.toHaveBeenCalled()
  })

  it('requires reload after a stale-source response', async () => {
    cmsApi.previewContentTranslation.mockImplementation(async (_module, _id, version, locale) => {
      if (locale === 'en') throw new CmsApiError(412, 'version_mismatch', 'sensitive provider body')
      return { sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: `AI ${locale}`, body: '', imageAlt: '' } }
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    expect(await screen.findByText('The saved Traditional Chinese source changed. Reload before generating again.')).toBeInTheDocument()
    expect(screen.queryByText('sensitive provider body')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Translate all' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Reload content' }))
    expect(screen.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    expect(cmsApi.getContent).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(cmsApi.getContent).toHaveBeenCalledTimes(2))
  })

  it('retries a failed batch target with its original non-replacement mode after manual typing', async () => {
    let japaneseAttempts = 0
    cmsApi.previewContentTranslation.mockImplementation(async (_module, _id, version, locale) => {
      if (locale === 'ja' && japaneseAttempts++ === 0) throw new CmsApiError(502, 'translation_provider_error', '')
      return { sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: `AI ${locale}`, body: '', imageAlt: '' } }
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    await userEvent.type(screen.getByLabelText('Title'), 'Manual draft')
    await userEvent.click(screen.getByRole('button', { name: 'Retry 日本語 preview' }))

    await waitFor(() => expect(cmsApi.previewContentTranslation).toHaveBeenLastCalledWith('news', 'news-1', 1, 'ja', false))
  })

  it('keeps successful siblings and does not offer retry for content-filtered copy', async () => {
    cmsApi.previewContentTranslation.mockImplementation(async (_module, _id, version, locale) => {
      if (locale === 'ja') throw new CmsApiError(422, 'translation_content_filtered', 'sensitive provider body')
      return { sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: `AI ${locale}`, body: '', imageAlt: '' } }
    })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    await waitFor(() => expect(cmsApi.previewContentTranslation).toHaveBeenCalledTimes(3))
    await userEvent.click(screen.getByRole('tab', { name: 'English' }))
    expect(screen.getByLabelText('Title')).toHaveValue('AI en')
    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    expect(screen.getByText('The AI safety filter rejected this content. Translate it manually or contact an administrator.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry 日本語 preview' })).not.toBeInTheDocument()
    expect(screen.queryByText('sensitive provider body')).not.toBeInTheDocument()
  })

  it('uses Retry-After to disable the section AI action with a localized countdown', async () => {
    const limited = Object.assign(new CmsApiError(429, 'translation_rate_limited', ''), { retryAfterSeconds: 73 })
    cmsApi.previewContentTranslation.mockRejectedValue(limited)
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    const countdown = await screen.findByRole('button', { name: 'Try again in 73 seconds' })
    expect(countdown).toBeDisabled()
  })

  it('guards the publish handler if the draft becomes dirty after confirmation opens', async () => {
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }))
    fireEvent.change(document.querySelector('input[aria-label="Title"]')!, { target: { value: 'Dirty after opening' } })
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Publish' }))

    expect(cmsApi.publishContent).not.toHaveBeenCalled()
  })

  it('disables unpublish while a published item has unsaved edits', async () => {
    cmsApi.getContent.mockResolvedValue({ ...item, status: 'published', isPublished: true })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.type(await screen.findByLabelText('Title'), ' dirty')
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeDisabled()
  })

  it('saves the selected news detail layout', async () => {
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('radio', { name: 'Image right' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith(
      'news',
      'news-1',
      1,
      expect.objectContaining({ detailLayout: 'right' }),
    ))
  })

  it('creates a draft on the new route', async () => {
    cmsApi.createContent.mockResolvedValue({ ...item, id: 'news-2' })
    const router = createMemoryRouter([{
      path: '/content/news/new',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/new'] })
    render(<RouterProvider router={router} />)

    expect(screen.getByText('Save the Traditional Chinese content before generating AI translations.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Translate all' })).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Title'), 'New story')
    await userEvent.type(screen.getByLabelText('Body'), 'Story body')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.createContent).toHaveBeenCalledWith(
      'news',
      expect.objectContaining({ featured: false }),
      expect.any(String),
    ))
  })

  it('offers separate optional detail and listing images', async () => {
    cmsApi.createNewsCoverUpload.mockResolvedValue({
      asset: { id: 'home-cover-1' },
      uploadTarget: { url: 'https://upload.example/home', method: 'PUT', headers: {}, expiresAt: '2026-08-03T00:00:00Z' },
    })
    cmsApi.completeNewsCoverUpload.mockResolvedValue({ ...item, version: 2, homeCoverAssetId: 'home-cover-1' })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByRole('heading', { name: 'News images' })).toBeInTheDocument()
    expect(screen.getByText('Shown on the news detail page. Optional.')).toBeInTheDocument()
    expect(screen.getByText('Used on the home page and news list. Falls back to the detail image.')).toBeInTheDocument()

    const file = new File(['image'], 'home.jpg', { type: 'image/jpeg' })
    await userEvent.upload(screen.getByLabelText('Home and list image'), file)

    await waitFor(() => expect(cmsApi.createNewsCoverUpload).toHaveBeenCalledWith(
      'news-1',
      expect.objectContaining({ usage: 'home', fileName: 'home.jpg' }),
      expect.any(String),
    ))
  })

  it('updates the cover baseline/version without discarding dirty fields or translation previews', async () => {
    cmsApi.previewContentTranslation.mockImplementation(async (_module, _id, version, locale) => ({ sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: `AI ${locale}`, body: `Body ${locale}`, imageAlt: '' } }))
    cmsApi.createNewsCoverUpload.mockResolvedValue({ asset: { id: 'cover-2' }, uploadTarget: { url: 'https://upload.example/cover', method: 'PUT', headers: {}, expiresAt: '2026-08-03T00:00:00Z' } })
    cmsApi.completeNewsCoverUpload.mockResolvedValue({ ...item, version: 2, coverAssetId: 'cover-2' })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Translate all' }))
    await userEvent.type(screen.getByLabelText('Body'), ' locally edited')
    await userEvent.upload(screen.getByLabelText('Detail image'), new File(['image'], 'detail.jpg', { type: 'image/jpeg' }))
    await waitFor(() => expect(cmsApi.completeNewsCoverUpload).toHaveBeenCalled())

    expect(screen.getByLabelText('Body')).toHaveValue('Body locally edited')
    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    expect(screen.getByLabelText('Title')).toHaveValue('AI ja')
    expect(screen.getByText('AI-generated preview · Not saved')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith('news', 'news-1', 2, expect.any(Object)))
  })

  it('disables revision restore while the content draft is dirty', async () => {
    cmsApi.listContentRevisions.mockResolvedValue([{ version: 1, snapshot: item, createdAt: item.updatedAt, createdBy: item.updatedBy }])
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.type(await screen.findByLabelText('Body'), ' dirty')
    await userEvent.click(screen.getByRole('button', { name: 'Revisions' }))
    const restore = await screen.findByRole('button', { name: 'Restore' })
    expect(restore).toBeDisabled()
    fireEvent.click(restore)
    expect(cmsApi.restoreContentRevision).not.toHaveBeenCalled()
  })

  it('requires discard confirmation before generic error Retry reloads a dirty content draft', async () => {
    cmsApi.updateContent.mockRejectedValue(new Error('save failed'))
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.type(await screen.findByLabelText('Body'), ' dirty')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }))

    expect(screen.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    expect(cmsApi.getContent).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(cmsApi.getContent).toHaveBeenCalledTimes(2))
  })

  it('stops on a failed cover scan and allows an authorized retry', async () => {
    cmsApi.getContent.mockResolvedValue({ ...item, coverAssetId: 'cover-1' })
    cmsApi.getNewsCoverStatus.mockResolvedValue({ id: 'cover-1', uploadStatus: 'completed', scanStatus: 'failed', processingStatus: 'pending', retryable: true })
    cmsApi.retryNewsCoverScan.mockResolvedValue({ id: 'cover-1', uploadStatus: 'completed', scanStatus: 'pending', processingStatus: 'pending', retryable: false })
    const router = createMemoryRouter([{
      path: '/content/news/:contentId',
      element: <Providers><ContentEditorPage module="news" /></Providers>,
    }], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(cmsApi.retryNewsCoverScan).toHaveBeenCalledWith('news-1', 'cover-1')
    await waitFor(() => expect(cmsApi.getNewsCoverStatus).toHaveBeenCalledTimes(2))
  })

  it('confirms once before the Back action discards unsaved changes', async () => {
    const router = createMemoryRouter([
      {
        path: '/content/news/:contentId',
        element: <Providers><ContentEditorPage module="news" /></Providers>,
      },
      { path: '/content/news', element: <h1>News directory</h1> },
    ], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.type(await screen.findByLabelText('Body'), ' updated')
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'News directory' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Discard changes' }))
    expect(await screen.findByRole('heading', { name: 'News directory' })).toBeInTheDocument()
  })

  it('edits one canonical history date and only localizes title and event', async () => {
    cmsApi.getContent.mockResolvedValue({
      ...item,
      id: 'history-1',
      module: 'history',
      eventDate: '2014-03',
      translations: [{ locale: 'zh-Hant', title: '按立國峰夫婦', body: '事件內容', dateLabel: '2014年3月1日' }],
    })
    const router = createMemoryRouter([{
      path: '/content/history/:contentId',
      element: <Providers><ContentEditorPage module="history" /></Providers>,
    }], { initialEntries: ['/content/history/history-1'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByLabelText('Date')).toHaveValue('2014-03')
    expect(screen.getByLabelText('Date')).toHaveAttribute('placeholder', 'YYYY / YYYY-MM / YYYY-MM-DD')
    expect(screen.queryByLabelText('Date label')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Event')).toHaveValue('事件內容')
  })

  it('accepts a YouTube URL or video ID field', async () => {
    cmsApi.getContent.mockResolvedValue({
      ...item,
      id: 'video-1',
      module: 'videos',
      youtubeVideoId: 'tjWbtS6407c',
      translations: [{ locale: 'zh-Hant', title: '江心對話' }],
    })
    const router = createMemoryRouter([{
      path: '/content/videos/:contentId',
      element: <Providers><ContentEditorPage module="videos" /></Providers>,
    }], { initialEntries: ['/content/videos/video-1'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByLabelText('YouTube link or video ID')).toHaveValue('tjWbtS6407c')
    expect(screen.getByTitle('Video preview')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/tjWbtS6407c')

    await userEvent.clear(screen.getByLabelText('YouTube link or video ID'))
    await userEvent.type(screen.getByLabelText('YouTube link or video ID'), 'https://youtu.be/BlBhGrxS9sI')
    expect(screen.getByTitle('Video preview')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/BlBhGrxS9sI')
  })

  it('edits all location fields through the typed location update', async () => {
    cmsApi.getContent.mockResolvedValue(locationItem)
    cmsApi.updateLocation.mockResolvedValue({ ...locationItem, version: 2 })
    const router = createMemoryRouter([{
      path: '/content/locations/:contentId',
      element: <Providers><ContentEditorPage module="locations" /></Providers>,
    }], { initialEntries: ['/content/locations/location-1'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByLabelText('Stable key')).toHaveValue('taipei')
    expect(screen.getByLabelText('Stable key')).toBeDisabled()
    expect(screen.getByLabelText('Map URL')).toHaveValue('https://maps.app.goo.gl/fDus6nVswbuhSEAd8')
    expect(screen.getByLabelText('Sort order')).toHaveValue(10)
    expect(screen.getAllByRole('tab')).toHaveLength(5)
    expect(screen.getByLabelText('Name')).toHaveValue('台北哈利路亞家教會')
    expect(screen.getByLabelText('Address')).toHaveValue('台北地址')

    await userEvent.click(screen.getByRole('tab', { name: 'English' }))
    expect(screen.getByLabelText('Name')).toHaveValue('Taipei Hallelujah Home Church')
    expect(screen.getByLabelText('Address')).toHaveValue('Taipei address')
    await userEvent.clear(screen.getByLabelText('Sort order'))
    await userEvent.type(screen.getByLabelText('Sort order'), '20')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateLocation).toHaveBeenCalledWith(
      'location-1',
      1,
      expect.objectContaining({ locationKey: 'taipei', sortOrder: 20, translations: locationItem.translations }),
    ))
    expect(cmsApi.updateContent).not.toHaveBeenCalled()
  })

  it('renders location list routes and location-specific columns', async () => {
    cmsApi.listContent.mockResolvedValue({ data: [locationItem], meta: { page: 1, pageSize: 20, total: 1 } })
    render(<Providers><MemoryRouter initialEntries={['/content/locations']}><ContentModulePage module="locations" /></MemoryRouter></Providers>)

    expect(await screen.findByRole('link', { name: 'Create' })).toHaveAttribute('href', '/content/locations/new')
    expect(screen.getByRole('link', { name: '台北哈利路亞家教會' })).toHaveAttribute('href', '/content/locations/location-1')
    const locationRow = screen.getByRole('row', { name: /台北哈利路亞家教會/ })
    expect(locationRow).toHaveTextContent('taipei')
    expect(screen.getByRole('link', { name: 'https://maps.app.goo.gl/fDus6nVswbuhSEAd8' })).toHaveAttribute('target', '_blank')
    expect(locationRow).toHaveTextContent('10')
    expect(screen.getByRole('columnheader', { name: 'Recently updated' })).toBeInTheDocument()
    expect(within(locationRow).getAllByRole('cell')).toHaveLength(screen.getAllByRole('columnheader').length)
  })

  it('spans every location column in the empty state', async () => {
    cmsApi.listContent.mockResolvedValue({ data: [], meta: { page: 1, pageSize: 20, total: 0 } })
    render(<Providers><MemoryRouter initialEntries={['/content/locations']}><ContentModulePage module="locations" /></MemoryRouter></Providers>)

    expect((await screen.findByText('No content yet.')).closest('td')).toHaveAttribute('colspan', '8')
  })

  it('validates location identity, map, order, and localized address before creating', async () => {
    cmsApi.createLocation.mockResolvedValue(locationItem)
    const router = createMemoryRouter([
      { path: '/content/locations/new', element: <Providers><ContentEditorPage module="locations" /></Providers> },
      { path: '/content/locations/:contentId', element: <h1>Created location</h1> },
    ], { initialEntries: ['/content/locations/new'] })
    render(<RouterProvider router={router} />)

    await userEvent.type(screen.getByLabelText('Stable key'), 'Taipei Main')
    await userEvent.type(screen.getByLabelText('Map URL'), 'https://maps.example.com/taipei')
    await userEvent.type(screen.getByLabelText('Name'), 'Taipei')
    await userEvent.type(screen.getByLabelText('Address'), 'Taipei address')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Use lowercase letters, numbers, and hyphens for the stable key.')

    await userEvent.clear(screen.getByLabelText('Stable key'))
    await userEvent.type(screen.getByLabelText('Stable key'), 'taipei')
    await userEvent.clear(screen.getByLabelText('Map URL'))
    await userEvent.type(screen.getByLabelText('Map URL'), 'http://maps.example.com/taipei')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a public HTTPS map URL.')

    await userEvent.clear(screen.getByLabelText('Map URL'))
    await userEvent.type(screen.getByLabelText('Map URL'), locationItem.mapHref)
    fireEvent.change(screen.getByLabelText('Sort order'), { target: { value: '-1' } })
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Sort order must be a non-negative whole number.')
    expect(cmsApi.createLocation).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Sort order'), { target: { value: '10' } })
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.createLocation).toHaveBeenCalledWith(expect.objectContaining({ locationKey: 'taipei', mapHref: locationItem.mapHref, sortOrder: 10 }), expect.any(String)))
  })

  it.each([
    ['localhost', 'https://localhost/taipei'],
    ['loopback IP', 'https://127.0.0.1/taipei'],
    ['private IP', 'https://10.0.0.1/taipei'],
    ['link-local IP', 'https://169.254.1.1/taipei'],
    ['internal host', 'https://maps.internal/taipei'],
    ['internal service', 'https://asset-api/taipei'],
    ['Azure Blob host', 'https://account.blob.core.windows.net/maps/taipei'],
    ['Azure storage host', 'https://account.dfs.core.windows.net/maps/taipei'],
    ['SAS query', 'https://maps.example.com/taipei?sv=2024&sig=secret'],
    ['/api path', 'https://maps.example.com/api'],
    ['/api descendant', 'https://maps.example.com/api/maps/taipei'],
    ['/priv path', 'https://maps.example.com/priv'],
    ['/priv descendant', 'https://maps.example.com/priv/maps/taipei'],
  ])('rejects a %s map URL before creating', async (_case, mapHref) => {
    const router = createMemoryRouter([
      { path: '/content/locations/new', element: <Providers><ContentEditorPage module="locations" /></Providers> },
    ], { initialEntries: ['/content/locations/new'] })
    render(<RouterProvider router={router} />)

    fireEvent.change(screen.getByLabelText('Stable key'), { target: { value: 'taipei' } })
    fireEvent.change(screen.getByLabelText('Map URL'), { target: { value: mapHref } })
    fireEvent.change(screen.getByLabelText('Sort order'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Taipei' } })
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'Taipei address' } })
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a public HTTPS map URL.')
    expect(cmsApi.createLocation).not.toHaveBeenCalled()
  })

  it('requires all five location names and addresses before publishing', async () => {
    cmsApi.getContent.mockResolvedValue({ ...locationItem, translations: locationItem.translations.slice(0, 1) })
    const router = createMemoryRouter([{
      path: '/content/locations/:contentId',
      element: <Providers><ContentEditorPage module="locations" /></Providers>,
    }], { initialEntries: ['/content/locations/location-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }))
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Publish' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Add a name and address for all five languages before publishing.')
    expect(cmsApi.publishContent).not.toHaveBeenCalled()
  })

  it('reuses location permission, revision restore, and publication guards', async () => {
    cmsApi.getContent.mockResolvedValue(locationItem)
    cmsApi.listContentRevisions.mockResolvedValue([{ version: 1, snapshot: locationItem, createdAt: locationItem.updatedAt, createdBy: locationItem.updatedBy }])
    cmsApi.restoreContentRevision.mockResolvedValue({ ...locationItem, version: 2 })
    cmsApi.publishContent.mockResolvedValue({ ...locationItem, version: 3, status: 'published', isPublished: true })
    const router = createMemoryRouter([{
      path: '/content/locations/:contentId',
      element: <Providers><ContentEditorPage module="locations" /></Providers>,
    }], { initialEntries: ['/content/locations/location-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Revisions' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Restore' }))
    await waitFor(() => expect(cmsApi.restoreContentRevision).toHaveBeenCalledWith('locations', 'location-1', 1, 1))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }))
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(cmsApi.publishContent).toHaveBeenCalledWith('locations', 'location-1', 2))
  })

  it('keeps locations read-only without write or publish permissions', async () => {
    cmsApi.getContent.mockResolvedValue(locationItem)
    vi.mocked(useAuth).mockReturnValue({ cmsApi, profile: { permissions: ['cms:read'] } } as never)
    const router = createMemoryRouter([{
      path: '/content/locations/:contentId',
      element: <Providers><ContentEditorPage module="locations" /></Providers>,
    }], { initialEntries: ['/content/locations/location-1'] })
    render(<RouterProvider router={router} />)

    expect(await screen.findByLabelText('Map URL')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Revisions' }))
    expect(screen.queryByRole('button', { name: 'Restore' })).not.toBeInTheDocument()
  })
})
