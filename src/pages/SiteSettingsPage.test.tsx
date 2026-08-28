import { ToastProvider } from '@hallelujahhomechurch/ui'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../auth/auth-context'
import { CmsApiError, type SiteSettings } from '../lib/cms-api'
import { LocaleProvider } from '../preferences/locale-context'
import { SiteSettingsPage } from './SiteSettingsPage'

vi.mock('../auth/auth-context', () => ({ useAuth: vi.fn() }))

const locales = ['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko'] as const
const settings: SiteSettings = {
  id: 'default', status: 'published', version: 3, createdBy: 'admin', updatedBy: 'admin', publishedBy: 'admin',
  createdAt: '2026-08-28T00:00:00Z', updatedAt: '2026-08-28T00:00:00Z', publishedAt: '2026-08-28T00:00:00Z',
  links: { churchYoutube: 'https://www.youtube.com/@HHC', churchFacebook: 'https://www.facebook.com/HHC', musicYoutube: 'https://www.youtube.com/@HHCMusic' },
  locales: locales.map((locale) => ({
    locale,
    siteName: `Site ${locale}`,
    englishName: 'Hallelujah Home Church',
    copyrightHolder: `Copyright ${locale}`,
    allRightsReserved: `Rights ${locale}`,
    seoTitleSuffix: `SEO ${locale}`,
    seoDescriptionFallback: `Description ${locale}`,
    header: [
      { key: 'about', label: `About ${locale}`, href: '/{locale}/about', visible: true },
      { key: 'news', label: `News ${locale}`, href: '/{locale}/news', visible: true },
      { key: 'literature-ministry', label: `Literature ${locale}`, href: '/{locale}/literature-ministry', visible: false },
    ],
    legal: [
      { key: 'privacy-policy', label: `Privacy ${locale}`, href: '/{locale}/privacy-policy', visible: true },
      { key: 'terms-of-use', label: `Terms ${locale}`, href: '/{locale}/terms-of-use', visible: true },
    ],
  })) as SiteSettings['locales'],
}

const api = {
  getSiteSettings: vi.fn(), saveSiteSettings: vi.fn(), publishSiteSettings: vi.fn(), unpublishSiteSettings: vi.fn(),
  listSiteSettingsRevisions: vi.fn(), restoreSiteSettingsRevision: vi.fn(),
}

function renderPage(permissions = ['cms:read', 'cms:write', 'cms:publish']) {
  vi.mocked(useAuth).mockReturnValue({ cmsApi: api, profile: { permissions } } as never)
  const router = createMemoryRouter([
    { path: '/site-settings', element: <LocaleProvider><ToastProvider dismissLabel="Close"><SiteSettingsPage /></ToastProvider></LocaleProvider> },
    { path: '/content/news', element: <h1>News list</h1> },
  ], { initialEntries: ['/site-settings'] })
  render(<RouterProvider router={router} />)
  return router
}

describe('SiteSettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.cookie = 'hhc_admin_locale=en; Path=/'
    api.getSiteSettings.mockResolvedValue(structuredClone(settings))
    api.saveSiteSettings.mockResolvedValue({ ...structuredClone(settings), version: 4, status: 'draft' })
    api.publishSiteSettings.mockResolvedValue({ ...structuredClone(settings), version: 4, status: 'published' })
    api.unpublishSiteSettings.mockResolvedValue({ ...structuredClone(settings), version: 4, status: 'unpublished' })
    api.listSiteSettingsRevisions.mockResolvedValue([{ revision: 3, revisionType: 'published', snapshot: settings, createdBy: 'admin', createdAt: settings.updatedAt }])
    api.restoreSiteSettingsRevision.mockResolvedValue({ ...structuredClone(settings), version: 4, status: 'draft' })
  })

  it('renders all five locale tabs and the fixed layout fields', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Site settings' })).toBeInTheDocument()
    expect(screen.getAllByRole('tab')).toHaveLength(5)
    expect(screen.getByRole('tab', { name: '繁體中文' })).toBeInTheDocument()
    expect(screen.getByLabelText('Site name')).toHaveValue('Site zh-Hant')
    expect(screen.getByLabelText('English name')).toHaveValue('Hallelujah Home Church')
    expect(screen.getByLabelText('SEO title suffix')).toHaveValue('SEO zh-Hant')
    expect(screen.getByLabelText('SEO description fallback')).toHaveValue('Description zh-Hant')
    expect(screen.getByRole('group', { name: 'Header navigation' }).querySelectorAll('[data-fixed-row]')).toHaveLength(3)
    expect(screen.getByRole('group', { name: 'Legal navigation' }).querySelectorAll('[data-fixed-row]')).toHaveLength(2)
    expect(screen.getByLabelText('Show Literature')).not.toBeChecked()
    expect(screen.getByLabelText('Church YouTube URL')).toHaveValue(settings.links.churchYoutube)
    expect(screen.getByLabelText('Church Facebook URL')).toHaveValue(settings.links.churchFacebook)
    expect(screen.getByLabelText('Music YouTube URL')).toHaveValue(settings.links.musicYoutube)

    await userEvent.click(screen.getByRole('tab', { name: '日本語' }))
    expect(screen.getByLabelText('Site name')).toHaveValue('Site ja')
  })

  it('separates read, write, and publish permissions', async () => {
    renderPage(['cms:read'])
    expect(await screen.findByRole('button', { name: 'Save draft' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Publish changes' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeDisabled()
    expect(screen.getByLabelText('Site name')).toBeDisabled()
    cleanup()

    renderPage(['cms:read', 'cms:write'])
    const siteName = await screen.findByLabelText('Site name')
    expect(siteName).toBeEnabled()
    await userEvent.type(siteName, ' updated')
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Publish changes' })).toBeDisabled()
  })

  it('saves, publishes, unpublishes, and restores with the current aggregate version', async () => {
    renderPage()
    await userEvent.type(await screen.findByLabelText('Site name'), ' updated')
    await userEvent.click(screen.getByLabelText('Show Literature'))
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(api.saveSiteSettings).toHaveBeenCalledWith(3, expect.objectContaining({
      locales: expect.arrayContaining([expect.objectContaining({ locale: 'zh-Hant', header: expect.arrayContaining([expect.objectContaining({ key: 'literature-ministry', visible: true })]) })]),
      links: settings.links,
    })))

    await userEvent.click(screen.getByRole('button', { name: 'Publish changes' }))
    await userEvent.click(screen.getByRole('button', { name: 'Publish changes' }))
    await waitFor(() => expect(api.publishSiteSettings).toHaveBeenCalledWith(4))

    await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Unpublish the live site layout?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Unpublish' }))
    await waitFor(() => expect(api.unpublishSiteSettings).toHaveBeenCalledWith(4))

    await userEvent.click(screen.getByRole('button', { name: 'Revisions' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Restore revision 3' }))
    await waitFor(() => expect(api.restoreSiteSettingsRevision).toHaveBeenCalledWith(3, 4))
  })

  it('guards navigation while local changes are dirty', async () => {
    const router = renderPage()
    await userEvent.type(await screen.findByLabelText('Site name'), ' dirty')

    await router.navigate('/content/news')
    expect(await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(router.state.location.pathname).toBe('/site-settings')
  })

  it('shows server validation details without replacing the draft', async () => {
    api.saveSiteSettings.mockRejectedValue(new CmsApiError(422, 'validation_failed', 'English name is required.'))
    renderPage()
    const field = await screen.findByLabelText('Site name')
    await userEvent.type(field, ' dirty')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('English name is required.')
    expect(field).toHaveValue('Site zh-Hant dirty')
  })
})
