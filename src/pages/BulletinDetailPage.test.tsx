import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@hallelujahhomechurch/ui'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../auth/auth-context'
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
}

function Providers({ children }: { children: ReactNode }) {
  return <LocaleProvider><ToastProvider dismissLabel="Close">{children}</ToastProvider></LocaleProvider>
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

  it('loads one issue and exposes all locale upload rows', async () => {
    render(
      <Providers>
        <MemoryRouter initialEntries={['/content/bulletins/issue-1']}>
          <Routes><Route path="/content/bulletins/:issueId" element={<BulletinDetailPage />} /></Routes>
        </MemoryRouter>
      </Providers>,
    )

    expect(await screen.findByRole('heading', { name: 'Issue 1732' })).toBeInTheDocument()
    expect(cmsApi.getBulletin).toHaveBeenCalledWith('issue-1', expect.any(AbortSignal))
    expect(screen.getByText('Traditional Chinese')).toBeInTheDocument()
    expect(screen.getByText('Simplified Chinese')).toBeInTheDocument()
    expect(screen.getByText('English')).toBeInTheDocument()
    expect(screen.getByText('weekly.pdf')).toBeInTheDocument()
    expect(await screen.findByText('Security scan complete')).toHaveClass('hhc-status-badge--success')
    expect(cmsApi.getBulletinAssetStatus).toHaveBeenCalledWith('issue-1', 'asset-1', expect.any(AbortSignal))
    expect(screen.getAllByText('Not uploaded')).toHaveLength(2)

    const localeRow = screen.getByText('Traditional Chinese').closest('.cms-locale-row')
    expect(localeRow).not.toBeNull()
    expect(within(localeRow as HTMLElement).getByText('Draft')).toBeInTheDocument()
    expect(within(localeRow as HTMLElement).getByText('weekly.pdf').closest('.cms-file-meta')).not.toBeNull()
    expect(localeRow?.querySelector('.cms-locale-main')).not.toBeNull()
  })

  it('renders published bulletin metadata as read-only values', async () => {
    cmsApi.getBulletin.mockResolvedValue({
      ...issue,
      status: 'published',
      versions: [{ ...issue.versions[0], status: 'published' }],
    })
    render(
      <Providers>
        <MemoryRouter initialEntries={['/content/bulletins/issue-1']}>
          <Routes><Route path="/content/bulletins/:issueId" element={<BulletinDetailPage />} /></Routes>
        </MemoryRouter>
      </Providers>,
    )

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
    render(
      <Providers>
        <MemoryRouter initialEntries={['/content/bulletins/issue-1']}>
          <Routes><Route path="/content/bulletins/:issueId" element={<BulletinDetailPage />} /></Routes>
        </MemoryRouter>
      </Providers>,
    )

    expect(await screen.findByText('Security scan failed')).toBeInTheDocument()
    expect(screen.queryByText('asset scan status failed')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(cmsApi.retryBulletinAssetScan).toHaveBeenCalledWith('issue-1', 'asset-1')
    await waitFor(() => expect(cmsApi.getBulletinAssetStatus).toHaveBeenCalledTimes(2))
  })

  it('replaces an existing PDF without leaving the upload dialog open', async () => {
    render(
      <Providers>
        <MemoryRouter initialEntries={['/content/bulletins/issue-1']}>
          <Routes><Route path="/content/bulletins/:issueId" element={<BulletinDetailPage />} /></Routes>
        </MemoryRouter>
      </Providers>,
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Upload PDF for Traditional Chinese' }))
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
    render(
      <Providers>
        <MemoryRouter initialEntries={['/content/bulletins/issue-1']}>
          <Routes><Route path="/content/bulletins/:issueId" element={<BulletinDetailPage />} /></Routes>
        </MemoryRouter>
      </Providers>,
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Upload PDF for Traditional Chinese' }))
    await userEvent.upload(screen.getByLabelText('PDF file'), new File(['replacement'], 'replacement.pdf', { type: 'application/pdf' }))
    await userEvent.click(screen.getByRole('button', { name: 'Upload and attach' }))

    await waitFor(() => expect(cmsApi.completeBulletinUpload).toHaveBeenCalledTimes(2))
    expect(cmsApi.uploadFile).toHaveBeenCalledTimes(1)
    expect(cmsApi.completeBulletinUpload.mock.calls[1][2]).toBe(3)
  })

  it('deletes the loaded issue with explicit confirmation', async () => {
    cmsApi.deleteBulletin.mockResolvedValue(undefined)
    render(
      <Providers>
        <MemoryRouter initialEntries={['/content/bulletins/issue-1']}>
          <Routes><Route path="/content/bulletins/:issueId" element={<BulletinDetailPage />} /></Routes>
        </MemoryRouter>
      </Providers>,
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(cmsApi.deleteBulletin).toHaveBeenCalledWith('issue-1', 2))
  })

  it('publishes with subscriber notification selected by default', async () => {
    cmsApi.publishBulletin.mockResolvedValue(issue)
    render(
      <Providers>
        <MemoryRouter initialEntries={['/content/bulletins/issue-1']}>
          <Routes><Route path="/content/bulletins/:issueId" element={<BulletinDetailPage />} /></Routes>
        </MemoryRouter>
      </Providers>,
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Publish Traditional Chinese' }))
    expect(screen.getByRole('switch', { name: 'Notify subscribers' })).toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }))

    await waitFor(() => expect(cmsApi.publishBulletin).toHaveBeenCalledWith('issue-1', 2, 'zh-Hant', { notifySubscribers: true }))
    expect(await screen.findByText('Publishing started. A notification will be queued after the bulletin is public.')).toBeInTheDocument()
  })

  it('does not offer another notification after one is already queued', async () => {
    cmsApi.getBulletin.mockResolvedValue({ ...issue, notificationStatus: 'queued' })
    cmsApi.publishBulletin.mockResolvedValue(issue)
    render(
      <Providers>
        <MemoryRouter initialEntries={['/content/bulletins/issue-1']}>
          <Routes><Route path="/content/bulletins/:issueId" element={<BulletinDetailPage />} /></Routes>
        </MemoryRouter>
      </Providers>,
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Publish Traditional Chinese' }))
    expect(screen.queryByRole('switch', { name: 'Notify subscribers' })).not.toBeInTheDocument()
    expect(screen.getByText('Subscribers were already notified for this issue.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }))

    await waitFor(() => expect(cmsApi.publishBulletin).toHaveBeenCalledWith('issue-1', 2, 'zh-Hant', { notifySubscribers: false }))
  })

  it('publishes without notification when the editor turns it off', async () => {
    cmsApi.publishBulletin.mockResolvedValue(issue)
    render(
      <Providers>
        <MemoryRouter initialEntries={['/content/bulletins/issue-1']}>
          <Routes><Route path="/content/bulletins/:issueId" element={<BulletinDetailPage />} /></Routes>
        </MemoryRouter>
      </Providers>,
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Publish Traditional Chinese' }))
    await userEvent.click(screen.getByRole('switch', { name: 'Notify subscribers' }))
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }))

    await waitFor(() => expect(cmsApi.publishBulletin).toHaveBeenCalledWith('issue-1', 2, 'zh-Hant', { notifySubscribers: false }))
  })

  it('offers notification retry after a previous failure', async () => {
    cmsApi.getBulletin.mockResolvedValue({ ...issue, notificationStatus: 'failed' })
    render(
      <Providers>
        <MemoryRouter initialEntries={['/content/bulletins/issue-1']}>
          <Routes><Route path="/content/bulletins/:issueId" element={<BulletinDetailPage />} /></Routes>
        </MemoryRouter>
      </Providers>,
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Publish Traditional Chinese' }))
    expect(screen.getByRole('switch', { name: 'Notify subscribers' })).toBeChecked()
    expect(screen.getByText('The last notification could not be queued. Try again after this publication.')).toBeInTheDocument()
  })
})
