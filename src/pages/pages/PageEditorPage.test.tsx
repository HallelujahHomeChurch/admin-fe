import { ToastProvider } from '@hallelujahhomechurch/ui'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import { CmsApiError, type ContentItem } from '../../lib/cms-api'
import { LocaleProvider } from '../../preferences/locale-context'
import { PageEditorPage } from './PageEditorPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))

const locales = ['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko'] as const
const homeContent = {
  schemaVersion: 1 as const,
  template: 'home.v1' as const,
  data: {
    heroTitle: 'Hero', heroSubtitle: 'Subtitle', newsTitle: 'News', moreNews: 'More news', weeklyTitle: 'Weekly', downloadWeekly: 'Download weekly',
    videosTitle: 'Videos', videosSubtitle: 'Video subtitle', watchMore: 'Watch more', aboutTitle: 'About', aboutBody: 'About body', aboutCta: 'Read more',
    locationsTitle: 'Locations', mapLink: 'Open map',
  },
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
    history: { scripture: [{ lines: ['Line one', 'Line two'], cite: 'Citation' }], imageAlt: 'History image', intro: 'History intro', title: 'History title' },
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
    translations: locales.map((locale) => ({ locale, title: bodyJson.data.heroTitle, bodyJson: structuredClone(bodyJson) })),
    createdBy: 'admin', updatedBy: 'admin', createdAt: '2026-08-28T00:00:00Z', updatedAt: '2026-08-28T00:00:00Z',
    ...overrides,
  } as unknown as ContentItem
}

const api = {
  getContent: vi.fn(), updatePage: vi.fn(), publishContent: vi.fn(), unpublishContent: vi.fn(),
  listContentRevisions: vi.fn(), restoreContentRevision: vi.fn(),
}

function renderEditor(item: ContentItem, permissions = ['cms:read', 'cms:write', 'cms:publish']) {
  api.getContent.mockResolvedValue(structuredClone(item))
  api.updatePage.mockResolvedValue({ ...structuredClone(item), version: item.version + 1, status: 'draft' })
  api.publishContent.mockResolvedValue({ ...structuredClone(item), version: item.version + 1, status: 'published', isPublished: true })
  api.unpublishContent.mockResolvedValue({ ...structuredClone(item), version: item.version + 1, status: 'unpublished', isPublished: false })
  api.listContentRevisions.mockResolvedValue([{ version: 2, snapshot: item, createdBy: 'admin', createdAt: item.updatedAt }])
  api.restoreContentRevision.mockResolvedValue({ ...structuredClone(item), version: item.version + 1, status: 'draft' })
  vi.mocked(useAuth).mockReturnValue({ cmsApi: api, profile: { permissions } } as never)
  const router = createMemoryRouter([
    { path: '/content/pages/:contentId', element: <LocaleProvider><ToastProvider dismissLabel="Close"><PageEditorPage /></ToastProvider></LocaleProvider> },
    { path: '/content/pages', element: <h1>Page list</h1> },
  ], { initialEntries: [`/content/pages/${item.id}`] })
  render(<RouterProvider router={router} />)
  return router
}

describe('PageEditorPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    document.cookie = 'hhc_admin_locale=en; Path=/'
  })

  it('renders five locale tabs and only the fourteen Home editorial fields', async () => {
    renderEditor(pageItem('home'))

    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument()
    expect(screen.getAllByRole('tab')).toHaveLength(5)
    expect(screen.getByLabelText('Hero title')).toHaveValue('Hero')
    expect(screen.getByLabelText('Map link')).toHaveValue('Open map')
    expect(screen.getAllByRole('textbox')).toHaveLength(14)
    expect(screen.queryByRole('button', { name: /translate/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /create/i })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    expect(screen.getByLabelText('Hero title')).toHaveValue('Hero')
  })

  it('preserves the fixed About section order and edits scripture lines and citations', async () => {
    renderEditor(pageItem('about'))

    const headings = await screen.findAllByLabelText('Section title')
    expect(headings.map((field) => (field as HTMLInputElement).value)).toEqual(['First title', 'Second title', 'Third title', 'Fourth title'])
    expect(screen.getByLabelText('Scripture lines')).toHaveValue('Line one\nLine two')
    expect(screen.getByLabelText('Scripture citation')).toHaveValue('Citation')
    expect(screen.queryByText(/drag/i)).not.toBeInTheDocument()
  })

  it('adds paragraphs and confirms removal of a nonempty legal section without corrupting siblings', async () => {
    renderEditor(pageItem('privacy-policy'))

    const sections = await screen.findAllByRole('group', { name: /Legal section/ })
    expect(sections).toHaveLength(2)
    const addParagraph = within(sections[0]).getByRole('button', { name: 'Add paragraph' })
    addParagraph.focus()
    await userEvent.keyboard('{Enter}')
    expect(within(sections[0]).getByLabelText('Paragraph 3')).toBeInTheDocument()

    const removeParagraph = within(sections[0]).getByRole('button', { name: 'Remove paragraph 1' })
    removeParagraph.focus()
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(within(sections[0]).getByLabelText('Paragraph 1')).toHaveFocus())
    expect(within(sections[0]).getByLabelText('Paragraph 1')).toHaveValue('Second paragraph')

    const removeSection = within(sections[0]).getByRole('button', { name: 'Remove section' })
    removeSection.focus()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('alertdialog', { name: 'Remove this nonempty section?' })).toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('alertdialog', { name: 'Remove this nonempty section?' })).getByRole('button', { name: 'Remove' }))
    expect(screen.getAllByRole('group', { name: /Legal section/ })).toHaveLength(1)
    expect(screen.getByLabelText('Section title')).toHaveValue('Second section')
    await waitFor(() => expect(screen.getByRole('group', { name: 'Legal section 1' })).toHaveFocus())

    await userEvent.click(screen.getByRole('button', { name: 'Remove section' }))
    await userEvent.click(within(screen.getByRole('alertdialog', { name: 'Remove this nonempty section?' })).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add section' })).toHaveFocus())
  })

  it('does not let an aborted stale page response replace a failed current page load', async () => {
    const home = deferred<ContentItem>()
    const about = deferred<ContentItem>()
    api.getContent.mockImplementation((_module, id) => id === 'page-home' ? home.promise : about.promise)
    vi.mocked(useAuth).mockReturnValue({ cmsApi: api, profile: { permissions: ['cms:read', 'cms:write', 'cms:publish'] } } as never)
    const router = createMemoryRouter([
      { path: '/content/pages/:contentId', element: <LocaleProvider><ToastProvider dismissLabel="Close"><PageEditorPage /></ToastProvider></LocaleProvider> },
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
    await userEvent.click(await screen.findByRole('button', { name: 'Add section' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Every legal section title and paragraph is required.')
    expect(api.updatePage).not.toHaveBeenCalled()
  })

  it('saves, publishes, unpublishes, and restores with the latest aggregate version', async () => {
    const item = pageItem('home')
    renderEditor(item)

    await userEvent.type(await screen.findByLabelText('Hero title'), ' updated')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.updatePage).toHaveBeenCalledWith(item.id, 3, expect.objectContaining({ pageKey: 'home', pageTemplate: 'home.v1', routePath: '/' })))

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
    const router = renderEditor(pageItem('home'), ['cms:read'])
    expect(await screen.findByLabelText('Hero title')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument()
    cleanup()

    const writableRouter = renderEditor(pageItem('home'), ['cms:read', 'cms:write'])
    api.updatePage.mockRejectedValue(new CmsApiError(422, 'validation_failed', 'Hero title is required.'))
    const field = await screen.findByLabelText('Hero title')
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
