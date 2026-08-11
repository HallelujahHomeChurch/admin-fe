import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@hallelujahhomechurch/ui'
import type { ReactNode } from 'react'
import { createMemoryRouter, Link, MemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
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

const cmsApi = {
  listContent: vi.fn(),
  getContent: vi.fn(),
  createContent: vi.fn(),
  updateContent: vi.fn(),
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
}

function Providers({ children }: { children: ReactNode }) {
  return <LocaleProvider><ToastProvider dismissLabel="Close">{children}</ToastProvider></LocaleProvider>
}

describe('typed content routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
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
    expect(screen.getByRole('heading', { name: 'Content' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'News images' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Image left' })).toBeChecked()
    const editorHeader = screen.getByRole('heading', { name: 'Summer gathering' }).closest('header')
    expect(editorHeader).not.toBeNull()
    expect(within(editorHeader!).getByRole('button', { name: 'Save draft' })).toBeInTheDocument()
    expect(document.querySelector('.content-field input[type="date"]')).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Display date' })).toHaveClass('hhc-date-picker__group')
    expect(screen.queryByLabelText('Slug')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Summary')).not.toBeInTheDocument()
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

  it('deletes a translation only after confirmation and can restore it before save', async () => {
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
    await userEvent.click(screen.getByRole('button', { name: 'Remove 日本語 translation' }))
    expect(screen.getByRole('alertdialog', { name: 'Remove 日本語 translation?' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove translation' }))
    expect(screen.getByRole('button', { name: 'Restore 日本語 translation' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Restore 日本語 translation' }))
    expect(screen.getByLabelText('Title')).toHaveValue('夏の集い')

    await userEvent.click(screen.getByRole('button', { name: 'Remove 日本語 translation' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove translation' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith(
      'news',
      'news-1',
      1,
      expect.objectContaining({ deleteLocales: ['ja'] }),
    ))
  })

  it('keeps explicit deletion available after clearing every persisted locale field', async () => {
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
    await userEvent.click(screen.getByRole('button', { name: 'Remove 日本語 translation' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove translation' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateContent).toHaveBeenCalledWith(
      'news',
      'news-1',
      1,
      expect.objectContaining({ deleteLocales: ['ja'] }),
    ))
  })

  it('reports completion against all five content locales', async () => {
    render(<Providers><MemoryRouter initialEntries={['/content/news']}><ContentModulePage module="news" /></MemoryRouter></Providers>)

    expect(await screen.findByText('1/5')).toBeInTheDocument()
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

  it('confirms before route navigation discards unsaved changes', async () => {
    const router = createMemoryRouter([
      {
        path: '/content/news/:contentId',
        element: <Providers><Link to="/content/news">News list</Link><ContentEditorPage module="news" /></Providers>,
      },
      { path: '/content/news', element: <h1>News directory</h1> },
    ], { initialEntries: ['/content/news/news-1'] })
    render(<RouterProvider router={router} />)

    await userEvent.type(await screen.findByLabelText('Body'), ' updated')
    await userEvent.click(screen.getByRole('link', { name: 'News list' }))
    expect(await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'News directory' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    await userEvent.click(screen.getByRole('link', { name: 'News list' }))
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
})
