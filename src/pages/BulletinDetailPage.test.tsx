import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@hallelujahhomechurch/ui'
import type { ReactNode } from 'react'
import { createMemoryRouter, Link, MemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../auth/auth-context'
import { CmsApiError, type BulletinIssue } from '../lib/cms-api'
import { LocaleProvider } from '../preferences/locale-context'
import { BulletinDetailPage } from './BulletinDetailPage'
import { CmsPage } from './CmsPage'

vi.mock('../auth/auth-context', () => ({ useAuth: vi.fn() }))

const issue = {
  id: 'issue-1',
  issueNumber: 1732,
  issueDate: '2026-07-13',
  status: 'draft' as const,
  notificationStatus: 'not_requested' as const,
  version: 2,
  createdAt: '2026-07-13T00:00:00Z',
  updatedAt: '2026-07-13T00:00:00Z',
  createdBy: 'admin',
  updatedBy: 'admin',
  versions: [{
    id: 'version-1',
    issueId: 'issue-1',
    locale: 'zh-Hant' as const,
    title: '2026-07-13 週報',
    subtitle: '',
    pdfAssetId: 'asset-1',
    pdfFileName: 'weekly.pdf',
    status: 'draft' as const,
    version: 1,
    createdAt: '2026-07-13T00:00:00Z',
    updatedAt: '2026-07-13T00:00:00Z',
  }],
}

const cmsApi = {
  listBulletins: vi.fn(),
  getBulletin: vi.fn(),
  getBulletinAssetStatus: vi.fn(),
  retryBulletinAssetScan: vi.fn(),
  createBulletin: vi.fn(),
  updateBulletin: vi.fn(),
  createBulletinUpload: vi.fn(),
  uploadFile: vi.fn(),
  completeBulletinUpload: vi.fn(),
  publishBulletin: vi.fn(),
  unpublishBulletin: vi.fn(),
  deleteBulletin: vi.fn(),
  updateBulletinVersion: vi.fn(),
  deleteBulletinVersion: vi.fn(),
  listBulletinRevisions: vi.fn(),
  restoreBulletinRevision: vi.fn(),
  previewBulletinTranslation: vi.fn(),
}

function Providers({ children }: { children: ReactNode }) {
  return <LocaleProvider><ToastProvider dismissLabel="Close">{children}</ToastProvider></LocaleProvider>
}

function renderDetail() {
  const router = createMemoryRouter([
    { path: '/content/bulletins/:issueId', element: <Providers><Link to="/other">Other navigation</Link><BulletinDetailPage /></Providers> },
    { path: '/content/bulletins', element: <h1>Bulletin list</h1> },
    { path: '/other', element: <h1>Other page</h1> },
  ], { initialEntries: ['/content/bulletins/issue-1'] })
  render(<RouterProvider router={router} />)
  return router
}

describe('weekly bulletin routes', () => {
  beforeEach(() => {
    for (const method of Object.values(cmsApi)) method.mockReset()
    cmsApi.listBulletins.mockResolvedValue({ data: [issue], meta: { page: 1, pageSize: 20, total: 1 } })
    cmsApi.getBulletin.mockResolvedValue(issue)
    cmsApi.getBulletinAssetStatus.mockResolvedValue({ id: 'asset-1', uploadStatus: 'completed', scanStatus: 'clean', processingStatus: 'not_required', retryable: false })
    cmsApi.createBulletinUpload.mockResolvedValue({ asset: { id: 'asset-2' }, uploadTarget: { url: 'https://upload.example.test/file', method: 'PUT', headers: {}, expiresAt: '2026-07-13T01:00:00Z' } })
    cmsApi.uploadFile.mockResolvedValue(undefined)
    cmsApi.completeBulletinUpload.mockResolvedValue({ ...issue, version: 3, versions: [{ ...issue.versions[0], pdfAssetId: 'asset-2', pdfFileName: 'replacement.pdf', version: 2 }] })
    vi.mocked(useAuth).mockReturnValue({
      cmsApi,
      profile: { permissions: ['cms:read', 'cms:write', 'cms:publish', 'assets:write'] },
    } as never)
  })

  it('renders a full-width list with a manage link', async () => {
    render(<Providers><MemoryRouter initialEntries={['/content/bulletins?status=draft&page_size=50']}><CmsPage /></MemoryRouter></Providers>)

    const link = await screen.findByRole('link', { name: /view bulletin 2026-07-13/i })
    expect(link).toHaveAttribute('href', '/content/bulletins/issue-1')
    expect(cmsApi.listBulletins).toHaveBeenCalledWith(expect.objectContaining({ status: 'draft', pageSize: 50 }))
    expect(screen.queryByText('No PDF attached')).not.toBeInTheDocument()
  })

  it('does not offer whole-issue deletion for legacy bulletin data from the list', async () => {
    const legacyVersion = { ...issue.versions[0], id: 'version-ja', locale: 'ja', title: 'Legacy Japanese' }
    cmsApi.listBulletins.mockResolvedValue({ data: [{ ...issue, versions: [...issue.versions, legacyVersion] }], meta: { page: 1, pageSize: 20, total: 1 } })

    render(<Providers><MemoryRouter initialEntries={['/content/bulletins']}><CmsPage /></MemoryRouter></Providers>)

    expect(await screen.findByRole('link', { name: /view bulletin 2026-07-13/i })).toBeInTheDocument()
    expect(screen.getByText('Legacy edition data')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  })

  it('loads one issue and exposes exactly the three weekly-paper editions in canonical order', async () => {
    renderDetail()

    expect(await screen.findByRole('heading', { name: 'Issue 1732' })).toBeInTheDocument()
    expect(cmsApi.getBulletin).toHaveBeenCalledWith('issue-1', expect.any(AbortSignal))
    expect(screen.getAllByRole('button', { name: /^Upload PDF for|^Replace .* PDF/ }).map((button) => button.getAttribute('aria-label'))).toEqual([
      'Upload PDF for 繁體中文',
      'Upload PDF for 简体中文',
      'Upload PDF for English',
    ])
    expect(screen.queryByText('日本語')).not.toBeInTheDocument()
    expect(screen.queryByText('한국어')).not.toBeInTheDocument()
    expect(screen.getByText('weekly.pdf')).toBeInTheDocument()
    expect(await screen.findByText('Security scan complete')).toHaveClass('hhc-status-badge--success')
    expect(cmsApi.getBulletinAssetStatus).toHaveBeenCalledWith('issue-1', 'asset-1', expect.any(AbortSignal))
    expect(screen.getAllByText('Not uploaded')).toHaveLength(2)

    const localeRow = screen.getByText('繁體中文').closest('.cms-locale-row')
    expect(localeRow).not.toBeNull()
    expect(within(localeRow as HTMLElement).getByText('Draft')).toBeInTheDocument()
    expect(within(localeRow as HTMLElement).getByText('weekly.pdf').closest('.cms-file-meta')).not.toBeNull()
    expect(localeRow?.querySelector('.cms-locale-main')).not.toBeNull()
  })

  it('warns about unexpected legacy editions without exposing or mutating them', async () => {
    const legacyVersion = { ...issue.versions[0], id: 'version-ja', locale: 'ja', title: 'Legacy Japanese', pdfAssetId: 'asset-ja', pdfFileName: 'legacy-ja.pdf' }
    const legacyIssue = { ...issue, versions: [...issue.versions, legacyVersion] } as unknown as BulletinIssue
    cmsApi.getBulletin.mockResolvedValue(legacyIssue)
    cmsApi.updateBulletin.mockResolvedValue({ ...legacyIssue, issueNumber: 1800, version: 3 })
    renderDetail()

    expect(await screen.findByRole('alert')).toHaveTextContent('This issue contains unsupported legacy PDF editions. They are read-only here; use the data inventory remediation process.')
    expect(screen.queryByText('日本語')).not.toBeInTheDocument()
    expect(screen.queryByDisplayValue('Legacy Japanese')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    await userEvent.clear(screen.getByRole('textbox', { name: 'Issue number' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Issue number' }), '1800')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(cmsApi.updateBulletin).toHaveBeenCalledWith('issue-1', 2, 1800, '2026-07-13'))
    expect(cmsApi.updateBulletinVersion).not.toHaveBeenCalled()
    expect(cmsApi.deleteBulletinVersion).not.toHaveBeenCalled()
    expect(cmsApi.createBulletinUpload).not.toHaveBeenCalled()
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })

  it('previews only missing Simplified Chinese and English editions and prefills upload metadata', async () => {
    cmsApi.previewBulletinTranslation.mockImplementation(async (_id, version, locale) => ({
      sourceLocale: 'zh-Hant',
      targetLocale: locale,
      sourceVersion: version,
      translation: { title: `AI ${locale} title`, subtitle: `AI ${locale} subtitle`, body: 'must not be applied' },
    }))
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Generate all missing translations' }))
    await waitFor(() => expect(cmsApi.previewBulletinTranslation).toHaveBeenCalledTimes(2))
    expect(cmsApi.previewBulletinTranslation.mock.calls.map((call) => call[2])).toEqual(['zh-Hans', 'en'])
    expect(cmsApi.previewBulletinTranslation.mock.calls.every((call) => call[3] === false)).toBe(true)
    expect(cmsApi.updateBulletinVersion).not.toHaveBeenCalled()
    expect(cmsApi.completeBulletinUpload).not.toHaveBeenCalled()
    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Publish 繁體中文' })).toBeDisabled()

    const simplifiedRow = screen.getByText('简体中文').closest('.cms-locale-row') as HTMLElement
    expect(within(simplifiedRow).getByDisplayValue('AI zh-Hans title')).toBeInTheDocument()
    expect(within(simplifiedRow).getByText('AI-generated preview · Not saved')).toBeInTheDocument()
    await userEvent.click(within(simplifiedRow).getByRole('button', { name: 'Upload PDF for 简体中文' }))
    const uploadDialog = screen.getByRole('dialog')
    expect(within(uploadDialog).getByLabelText('Title')).toHaveValue('AI zh-Hans title')
    expect(within(uploadDialog).getByLabelText('Subtitle')).toHaveValue('AI zh-Hans subtitle')
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Bulletin list' })).not.toBeInTheDocument()
  })

  it('blocks sidebar-style SPA navigation while a local preview is dirty', async () => {
    cmsApi.previewBulletinTranslation.mockImplementation(async (_id, version, locale) => ({ sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: `AI ${locale}`, subtitle: '' } }))
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Generate all missing translations' }))
    await userEvent.click(screen.getByRole('link', { name: 'Other navigation' }))

    expect(await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Other page' })).not.toBeInTheDocument()
  })

  it('preserves sibling local previews after attaching one locale PDF', async () => {
    cmsApi.previewBulletinTranslation.mockImplementation(async (_id, version, locale) => ({ sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: `AI ${locale} title`, subtitle: `AI ${locale} subtitle` } }))
    cmsApi.completeBulletinUpload.mockResolvedValue({
      ...issue,
      version: 3,
      versions: [...issue.versions, { ...issue.versions[0], id: 'version-zh-Hans', locale: 'zh-Hans', title: 'AI zh-Hans title', subtitle: 'AI zh-Hans subtitle', pdfAssetId: 'asset-2', pdfFileName: 'simplified.pdf' }],
    })
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Generate all missing translations' }))
    const simplifiedRow = screen.getByText('简体中文').closest('.cms-locale-row') as HTMLElement
    await userEvent.click(within(simplifiedRow).getByRole('button', { name: 'Upload PDF for 简体中文' }))
    await userEvent.upload(within(screen.getByRole('dialog')).getByLabelText('PDF file'), new File(['pdf'], 'simplified.pdf', { type: 'application/pdf' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Upload and attach' }))

    await waitFor(() => expect(cmsApi.completeBulletinUpload).toHaveBeenCalled())
    const englishRow = screen.getByText('English').closest('.cms-locale-row') as HTMLElement
    expect(within(englishRow).getByDisplayValue('AI en title')).toBeInTheDocument()
    expect(within(englishRow).getByText('AI-generated preview · Not saved')).toBeInTheDocument()
  })

  it('preserves dirty metadata, existing-locale replacement, and sibling previews while replacing another PDF', async () => {
    const englishVersion = { ...issue.versions[0], id: 'version-en', locale: 'en' as const, title: 'Manual English', subtitle: '' }
    const bilingualIssue = { ...issue, versions: [...issue.versions, englishVersion] }
    cmsApi.getBulletin.mockResolvedValue(bilingualIssue)
    cmsApi.previewBulletinTranslation.mockImplementation(async (_id, version, locale) => ({ sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: locale === 'en' ? 'Replacement English' : `AI ${locale}`, subtitle: '' } }))
    cmsApi.completeBulletinUpload.mockResolvedValue({ ...bilingualIssue, version: 3, versions: [{ ...issue.versions[0], pdfAssetId: 'asset-2', pdfFileName: 'replacement.pdf' }, englishVersion] })
    renderDetail()

    const englishRow = (await screen.findByText('English')).closest('.cms-locale-row') as HTMLElement
    await userEvent.click(within(englishRow).getByRole('button', { name: 'Replace English preview' }))
    await userEvent.click(screen.getByRole('button', { name: 'Replace preview' }))
    await userEvent.click(screen.getByRole('button', { name: 'Generate all missing translations' }))
    await userEvent.clear(screen.getByRole('textbox', { name: 'Issue number' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Issue number' }), '1800')
    const sourceRow = screen.getByText('繁體中文').closest('.cms-locale-row') as HTMLElement
    await userEvent.click(within(sourceRow).getByRole('button', { name: 'Upload PDF for 繁體中文' }))
    await userEvent.upload(within(screen.getByRole('dialog')).getByLabelText('PDF file'), new File(['pdf'], 'replacement.pdf', { type: 'application/pdf' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Upload and attach' }))
    await waitFor(() => expect(cmsApi.completeBulletinUpload).toHaveBeenCalled())

    expect(screen.getByRole('textbox', { name: 'Issue number' })).toHaveValue('1800')
    expect(within(englishRow).getByDisplayValue('Replacement English')).toBeInTheDocument()
    const simplifiedRow = screen.getByText('简体中文').closest('.cms-locale-row') as HTMLElement
    expect(within(simplifiedRow).getByDisplayValue('AI zh-Hans')).toBeInTheDocument()
  })

  it('preserves dirty metadata and sibling previews when deleting one bulletin locale', async () => {
    cmsApi.previewBulletinTranslation.mockImplementation(async (_id, version, locale) => ({ sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: `AI ${locale}`, subtitle: '' } }))
    cmsApi.deleteBulletinVersion.mockResolvedValue({ ...issue, version: 3, versions: [] })
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Generate all missing translations' }))
    await userEvent.clear(screen.getByRole('textbox', { name: 'Issue number' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Issue number' }), '1800')
    const sourceRow = screen.getByText('繁體中文').closest('.cms-locale-row') as HTMLElement
    await userEvent.click(within(sourceRow).getByRole('button', { name: 'Remove' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(cmsApi.deleteBulletinVersion).toHaveBeenCalled())

    expect(screen.getByRole('textbox', { name: 'Issue number' })).toHaveValue('1800')
    const englishRow = screen.getByText('English').closest('.cms-locale-row') as HTMLElement
    expect(within(englishRow).getByDisplayValue('AI en')).toBeInTheDocument()
  })

  it('disables bulletin revision restore while local metadata is dirty', async () => {
    cmsApi.listBulletinRevisions.mockResolvedValue([{ version: 2, snapshot: issue, createdAt: issue.updatedAt, createdBy: issue.updatedBy }])
    renderDetail()

    await userEvent.clear(await screen.findByRole('textbox', { name: 'Issue number' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Issue number' }), '1800')
    await userEvent.click(screen.getByRole('button', { name: 'Revisions' }))
    const restore = await screen.findByRole('button', { name: 'Restore' })
    expect(restore).toBeDisabled()
    fireEvent.click(restore)
    expect(cmsApi.restoreBulletinRevision).not.toHaveBeenCalled()
  })

  it('keeps legacy revision snapshots read-only when the current issue has only supported editions', async () => {
    const legacyVersion = { ...issue.versions[0], id: 'version-ko', locale: 'ko', title: 'Legacy Korean' }
    cmsApi.listBulletinRevisions.mockResolvedValue([{
      version: 1,
      snapshot: { ...issue, version: 1, versions: [...issue.versions, legacyVersion] },
      createdAt: issue.updatedAt,
      createdBy: issue.updatedBy,
    }])
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Revisions' }))
    const legacyWarning = await screen.findByText('Legacy edition data')
    const revisionRow = legacyWarning.closest('.revision-row') as HTMLElement
    const restore = within(revisionRow).getByRole('button', { name: 'Restore' })

    expect(restore).toBeDisabled()
    fireEvent.click(restore)
    expect(cmsApi.restoreBulletinRevision).not.toHaveBeenCalled()
  })

  it('requires discard confirmation before generic error Retry reloads dirty bulletin metadata', async () => {
    cmsApi.updateBulletin.mockRejectedValue(new Error('save failed'))
    renderDetail()

    await userEvent.clear(await screen.findByRole('textbox', { name: 'Issue number' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Issue number' }), '1800')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }))

    expect(screen.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    expect(cmsApi.getBulletin).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(cmsApi.getBulletin).toHaveBeenCalledTimes(2))
  })

  it('hides every bulletin translation control from read-only staff', async () => {
    cmsApi.getBulletin.mockResolvedValue({ ...issue, versions: [...issue.versions, { ...issue.versions[0], id: 'version-en', locale: 'en', title: 'English' }] })
    vi.mocked(useAuth).mockReturnValue({ cmsApi, profile: { permissions: ['cms:read'] } } as never)
    renderDetail()

    await screen.findByRole('heading', { name: 'Issue 1732' })
    expect(screen.queryByRole('button', { name: 'Generate all missing translations' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Replace English preview' })).not.toBeInTheDocument()
    expect(cmsApi.previewBulletinTranslation).not.toHaveBeenCalled()
  })

  it('disables batch and replacement translation controls while publishing', async () => {
    const englishVersion = { ...issue.versions[0], id: 'version-en', locale: 'en' as const, title: 'Manual English' }
    cmsApi.getBulletin.mockResolvedValue({ ...issue, status: 'publishing', versions: [...issue.versions, englishVersion] })
    renderDetail()

    const batch = await screen.findByRole('button', { name: 'Generate all missing translations' })
    const replace = screen.getByRole('button', { name: 'Replace English preview' })
    expect(batch).toBeDisabled()
    expect(replace).toBeDisabled()
    fireEvent.click(batch)
    fireEvent.click(replace)
    expect(cmsApi.previewBulletinTranslation).not.toHaveBeenCalled()
  })

  it('disables translation retry and handler invocation while unpublishing', async () => {
    const pendingIssue: BulletinIssue = { ...issue }
    cmsApi.getBulletin.mockResolvedValue(pendingIssue)
    cmsApi.previewBulletinTranslation.mockRejectedValue(new CmsApiError(502, 'translation_provider_error', ''))
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Generate all missing translations' }))
    const retry = await screen.findByRole('button', { name: 'Retry 简体中文 preview' })
    await waitFor(() => expect(cmsApi.previewBulletinTranslation).toHaveBeenCalledTimes(2))
    pendingIssue.status = 'unpublishing'
    fireEvent.change(screen.getByRole('textbox', { name: 'Issue number' }), { target: { value: '1800' } })

    expect(retry).toBeDisabled()
    fireEvent.click(retry)
    expect(cmsApi.previewBulletinTranslation).toHaveBeenCalledTimes(2)
  })

  it('requires discard confirmation before stale-source reload when another locale preview succeeded', async () => {
    cmsApi.previewBulletinTranslation.mockImplementation(async (_id, version, locale) => {
      if (locale === 'en') throw new CmsApiError(412, 'version_mismatch', '')
      return { sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: `AI ${locale}`, subtitle: '' } }
    })
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Generate all missing translations' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Reload content' }))

    expect(screen.getByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    expect(cmsApi.getBulletin).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(cmsApi.getBulletin).toHaveBeenCalledTimes(2))
  })

  it('retries a failed bulletin batch target with its original non-replacement mode', async () => {
    let simplifiedAttempts = 0
    cmsApi.previewBulletinTranslation.mockImplementation(async (_id, version, locale) => {
      if (locale === 'zh-Hans' && simplifiedAttempts++ === 0) throw new CmsApiError(502, 'translation_provider_error', '')
      return { sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: `AI ${locale}`, subtitle: '' } }
    })
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Generate all missing translations' }))
    const row = screen.getByText('简体中文').closest('.cms-locale-row') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Retry 简体中文 preview' }))

    await waitFor(() => expect(cmsApi.previewBulletinTranslation).toHaveBeenLastCalledWith('issue-1', 2, 'zh-Hans', false))
  })

  it('confirms a bulletin replacement preview and persists it only through Save Draft', async () => {
    const englishVersion = { ...issue.versions[0], id: 'version-en', locale: 'en' as const, title: 'Manual English', subtitle: 'Manual subtitle' }
    const bilingualIssue = { ...issue, versions: [...issue.versions, englishVersion] }
    cmsApi.getBulletin.mockResolvedValue(bilingualIssue)
    cmsApi.previewBulletinTranslation.mockResolvedValue({ sourceLocale: 'zh-Hant', targetLocale: 'en', sourceVersion: 2, translation: { title: 'Replacement bulletin', subtitle: 'Replacement subtitle' } })
    cmsApi.updateBulletinVersion.mockResolvedValue({ ...bilingualIssue, version: 3, versions: [...issue.versions, { ...englishVersion, title: 'Replacement bulletin', subtitle: 'Replacement subtitle' }] })
    renderDetail()

    const row = (await screen.findByText('English')).closest('.cms-locale-row') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Replace English preview' }))
    expect(cmsApi.previewBulletinTranslation).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Replace preview' }))
    await waitFor(() => expect(cmsApi.previewBulletinTranslation).toHaveBeenCalledWith('issue-1', 2, 'en', true))
    expect(cmsApi.updateBulletinVersion).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.updateBulletinVersion).toHaveBeenCalledWith('issue-1', 'en', 2, 'Replacement bulletin', 'Replacement subtitle'))
  })

  it('keeps generated missing-locale previews after saving metadata and an existing locale', async () => {
    const englishVersion = { ...issue.versions[0], id: 'version-en', locale: 'en' as const, title: 'Manual English', subtitle: '' }
    const bilingualIssue = { ...issue, versions: [...issue.versions, englishVersion] }
    cmsApi.getBulletin.mockResolvedValue(bilingualIssue)
    cmsApi.previewBulletinTranslation.mockImplementation(async (_id, version, locale) => ({ sourceLocale: 'zh-Hant', targetLocale: locale, sourceVersion: version, translation: { title: `AI ${locale}`, subtitle: '' } }))
    cmsApi.updateBulletin.mockResolvedValue({ ...bilingualIssue, issueNumber: 1800, version: 3 })
    cmsApi.updateBulletinVersion.mockResolvedValue({ ...bilingualIssue, issueNumber: 1800, version: 4, versions: [...issue.versions, { ...englishVersion, title: 'Saved English' }] })
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Generate all missing translations' }))
    await waitFor(() => expect(cmsApi.previewBulletinTranslation).toHaveBeenCalledTimes(1))
    await userEvent.clear(screen.getByRole('textbox', { name: 'Issue number' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Issue number' }), '1800')
    const englishRow = screen.getByText('English').closest('.cms-locale-row') as HTMLElement
    await userEvent.clear(within(englishRow).getByLabelText('Title'))
    await userEvent.type(within(englishRow).getByLabelText('Title'), 'Edited English')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(cmsApi.updateBulletinVersion).toHaveBeenCalledWith('issue-1', 'en', 3, 'Edited English', ''))

    expect(screen.getByRole('textbox', { name: 'Issue number' })).toHaveValue('1800')
    expect(within(englishRow).getByDisplayValue('Saved English')).toBeInTheDocument()
    const simplifiedRow = screen.getByText('简体中文').closest('.cms-locale-row') as HTMLElement
    expect(within(simplifiedRow).getByDisplayValue('AI zh-Hans')).toBeInTheDocument()
    expect(within(simplifiedRow).getByText('AI-generated preview · Not saved')).toBeInTheDocument()
  })

  it('renders published bulletin metadata as read-only values', async () => {
    cmsApi.getBulletin.mockResolvedValue({
      ...issue,
      status: 'published',
      versions: [{ ...issue.versions[0], status: 'published' }],
    })
    renderDetail()

    const summary = await screen.findByText('1732')
    expect(summary.closest('.bulletin-basic-summary')).not.toBeNull()
    expect(screen.queryByRole('spinbutton', { name: 'Issue number' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Issue date' })).not.toBeInTheDocument()
  })

  it('offers retry only for a retryable failed scan', async () => {
    cmsApi.getBulletin.mockResolvedValue({
      ...issue,
      versions: [{ ...issue.versions[0], workflowStatus: 'failed', workflowError: 'asset scan status failed' }],
    })
    cmsApi.getBulletinAssetStatus.mockResolvedValue({ id: 'asset-1', uploadStatus: 'completed', scanStatus: 'failed', processingStatus: 'not_required', retryable: true })
    cmsApi.retryBulletinAssetScan.mockResolvedValue({ id: 'asset-1', uploadStatus: 'completed', scanStatus: 'pending', processingStatus: 'not_required', retryable: false })
    renderDetail()

    expect(await screen.findByText('Security scan failed')).toBeInTheDocument()
    expect(screen.queryByText('asset scan status failed')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(cmsApi.retryBulletinAssetScan).toHaveBeenCalledWith('issue-1', 'asset-1')
    await waitFor(() => expect(cmsApi.getBulletinAssetStatus).toHaveBeenCalledTimes(2))
  })

  it('replaces an existing PDF without leaving the upload dialog open', async () => {
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Upload PDF for 繁體中文' }))
    const file = new File(['replacement'], 'replacement.pdf', { type: 'application/pdf' })
    await userEvent.upload(screen.getByLabelText('PDF file'), file)
    await userEvent.click(screen.getByRole('button', { name: 'Upload and attach' }))

    await waitFor(() => expect(cmsApi.completeBulletinUpload).toHaveBeenCalled())
    expect(cmsApi.createBulletinUpload).toHaveBeenCalledWith('issue-1', expect.objectContaining({ locale: 'zh-Hant', fileName: 'replacement.pdf' }), expect.any(String), expect.any(AbortSignal))
    expect(cmsApi.uploadFile).toHaveBeenCalledWith(expect.any(Object), file, expect.any(AbortSignal))
    expect(cmsApi.completeBulletinUpload).toHaveBeenCalledWith('issue-1', 'asset-2', 2, expect.objectContaining({ fileName: 'replacement.pdf' }), expect.any(AbortSignal))
    expect(screen.queryByRole('heading', { name: 'Upload weekly bulletin' })).not.toBeInTheDocument()
    expect(await screen.findByText('replacement.pdf')).toBeInTheDocument()
  })

  it('retries only the attach step after an optimistic version conflict', async () => {
    cmsApi.completeBulletinUpload
      .mockRejectedValueOnce({ status: 409 })
      .mockResolvedValueOnce({ ...issue, version: 4, versions: [{ ...issue.versions[0], pdfAssetId: 'asset-2', pdfFileName: 'replacement.pdf', version: 2 }] })
    cmsApi.getBulletin.mockResolvedValueOnce(issue).mockResolvedValueOnce({ ...issue, version: 3 })
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Upload PDF for 繁體中文' }))
    await userEvent.upload(screen.getByLabelText('PDF file'), new File(['replacement'], 'replacement.pdf', { type: 'application/pdf' }))
    await userEvent.click(screen.getByRole('button', { name: 'Upload and attach' }))

    await waitFor(() => expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(2))
    expect(cmsApi.uploadFile).toHaveBeenCalledTimes(1)
    expect(cmsApi.completeBulletinUpload.mock.calls[1][2]).toBe(3)
  })

  it('deletes the loaded issue with explicit confirmation', async () => {
    cmsApi.deleteBulletin.mockResolvedValue(undefined)
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(cmsApi.deleteBulletin).toHaveBeenCalledWith('issue-1', 2))
  })

  it('publishes with subscriber notification selected by default', async () => {
    cmsApi.publishBulletin.mockResolvedValue(issue)
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Publish 繁體中文' }))
    expect(screen.getByRole('switch', { name: 'Notify subscribers' })).toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }))

    await waitFor(() => expect(cmsApi.publishBulletin).toHaveBeenCalledWith('issue-1', 2, 'zh-Hant', { notifySubscribers: true }))
    expect(await screen.findByText('Publishing started. A notification will be queued after the bulletin is public.')).toBeInTheDocument()
  })

  it('guards the bulletin publish handler if metadata becomes dirty after the modal opens', async () => {
    renderDetail()

    const row = (await screen.findByText('繁體中文')).closest('.cms-locale-row') as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Publish 繁體中文' }))
    fireEvent.change(row.querySelector('input')!, { target: { value: 'Dirty after opening' } })
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' }))

    expect(cmsApi.publishBulletin).not.toHaveBeenCalled()
  })

  it('disables bulletin unpublish while published metadata is dirty', async () => {
    cmsApi.getBulletin.mockResolvedValue({ ...issue, status: 'published', versions: [{ ...issue.versions[0], status: 'published' }] })
    renderDetail()

    const row = (await screen.findByText('繁體中文')).closest('.cms-locale-row') as HTMLElement
    await userEvent.type(within(row).getAllByRole('textbox')[0], ' dirty')
    expect(within(row).getByRole('button', { name: 'Unpublish 繁體中文' })).toBeDisabled()
  })

  it('does not offer another notification after one is already queued', async () => {
    cmsApi.getBulletin.mockResolvedValue({ ...issue, notificationStatus: 'queued' })
    cmsApi.publishBulletin.mockResolvedValue(issue)
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Publish 繁體中文' }))
    expect(screen.queryByRole('switch', { name: 'Notify subscribers' })).not.toBeInTheDocument()
    expect(screen.getByText('Subscribers were already notified for this issue.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }))

    await waitFor(() => expect(cmsApi.publishBulletin).toHaveBeenCalledWith('issue-1', 2, 'zh-Hant', { notifySubscribers: false }))
  })

  it('publishes without notification when the editor turns it off', async () => {
    cmsApi.publishBulletin.mockResolvedValue(issue)
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Publish 繁體中文' }))
    await userEvent.click(screen.getByRole('switch', { name: 'Notify subscribers' }))
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }))

    await waitFor(() => expect(cmsApi.publishBulletin).toHaveBeenCalledWith('issue-1', 2, 'zh-Hant', { notifySubscribers: false }))
  })

  it('offers notification retry after a previous failure', async () => {
    cmsApi.getBulletin.mockResolvedValue({ ...issue, notificationStatus: 'failed' })
    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Publish 繁體中文' }))
    expect(screen.getByRole('switch', { name: 'Notify subscribers' })).toBeChecked()
    expect(screen.getByText('The last notification could not be queued. Try again after this publication.')).toBeInTheDocument()
  })
})
