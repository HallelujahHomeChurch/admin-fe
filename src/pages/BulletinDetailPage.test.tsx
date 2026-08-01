import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../auth/auth-context'
import { LocaleProvider } from '../preferences/locale-context'
import { BulletinDetailPage } from './BulletinDetailPage'
import { CmsPage } from './CmsPage'

vi.mock('../auth/auth-context', () => ({ useAuth: vi.fn() }))

const issue = {
  id: 'issue-1',
  issueDate: '2026-07-13',
  status: 'draft' as const,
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
  createBulletinUpload: vi.fn(),
  uploadFile: vi.fn(),
  completeBulletinUpload: vi.fn(),
  publishBulletin: vi.fn(),
  unpublishBulletin: vi.fn(),
  archiveBulletin: vi.fn(),
  restoreBulletin: vi.fn(),
}

describe('weekly bulletin routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    cmsApi.listBulletins.mockResolvedValue({ data: [issue], meta: { page: 1, pageSize: 20, total: 1 } })
    cmsApi.getBulletin.mockResolvedValue(issue)
    cmsApi.getBulletinAssetStatus.mockResolvedValue({ id: 'asset-1', uploadStatus: 'completed', scanStatus: 'clean', processingStatus: 'not_required', retryable: false })
    vi.mocked(useAuth).mockReturnValue({
      cmsApi,
      profile: { permissions: ['cms:read', 'cms:write', 'cms:publish', 'assets:write'] },
    } as never)
  })

  it('renders a full-width list with a manage link', async () => {
    render(<LocaleProvider><MemoryRouter initialEntries={['/content/bulletins?status=draft&page_size=50']}><CmsPage /></MemoryRouter></LocaleProvider>)

    const link = await screen.findByRole('link', { name: /view bulletin 2026-07-13/i })
    expect(link).toHaveAttribute('href', '/content/bulletins/issue-1')
    expect(cmsApi.listBulletins).toHaveBeenCalledWith(expect.objectContaining({ status: 'draft', pageSize: 50 }))
    expect(screen.queryByText('No PDF attached')).not.toBeInTheDocument()
  })

  it('loads one issue and exposes all locale upload rows', async () => {
    render(
      <LocaleProvider>
        <MemoryRouter initialEntries={['/content/bulletins/issue-1']}>
          <Routes><Route path="/content/bulletins/:issueId" element={<BulletinDetailPage />} /></Routes>
        </MemoryRouter>
      </LocaleProvider>,
    )

    expect(await screen.findByRole('heading', { name: '2026-07-13' })).toBeInTheDocument()
    expect(cmsApi.getBulletin).toHaveBeenCalledWith('issue-1', expect.any(AbortSignal))
    expect(screen.getByText('Traditional Chinese')).toBeInTheDocument()
    expect(screen.getByText('Simplified Chinese')).toBeInTheDocument()
    expect(screen.getByText('English')).toBeInTheDocument()
    expect(screen.getByText('weekly.pdf')).toBeInTheDocument()
    expect(await screen.findByText('Security scan complete')).toBeInTheDocument()
    expect(cmsApi.getBulletinAssetStatus).toHaveBeenCalledWith('issue-1', 'asset-1', expect.any(AbortSignal))
    expect(screen.getAllByText('Not uploaded')).toHaveLength(2)
  })

  it('offers retry only for a retryable failed scan', async () => {
    cmsApi.getBulletinAssetStatus.mockResolvedValue({ id: 'asset-1', uploadStatus: 'completed', scanStatus: 'failed', processingStatus: 'not_required', retryable: true })
    cmsApi.retryBulletinAssetScan.mockResolvedValue({ id: 'asset-1', uploadStatus: 'completed', scanStatus: 'pending', processingStatus: 'not_required', retryable: false })
    render(
      <LocaleProvider>
        <MemoryRouter initialEntries={['/content/bulletins/issue-1']}>
          <Routes><Route path="/content/bulletins/:issueId" element={<BulletinDetailPage />} /></Routes>
        </MemoryRouter>
      </LocaleProvider>,
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(cmsApi.retryBulletinAssetScan).toHaveBeenCalledWith('issue-1', 'asset-1')
    await waitFor(() => expect(cmsApi.getBulletinAssetStatus).toHaveBeenCalledTimes(2))
  })

  it('archives the loaded issue without deleting it', async () => {
    cmsApi.archiveBulletin.mockResolvedValue({ ...issue, status: 'archived', version: 3 })
    render(
      <LocaleProvider>
        <MemoryRouter initialEntries={['/content/bulletins/issue-1']}>
          <Routes><Route path="/content/bulletins/:issueId" element={<BulletinDetailPage />} /></Routes>
        </MemoryRouter>
      </LocaleProvider>,
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Archive issue' }))
    await userEvent.click(screen.getByRole('button', { name: 'Archive' }))
    await waitFor(() => expect(cmsApi.archiveBulletin).toHaveBeenCalledWith('issue-1', 2))
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
  })
})
