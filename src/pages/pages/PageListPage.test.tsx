import { ToastProvider } from '@hallelujahhomechurch/ui'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuth } from '../../auth/auth-context'
import type { ContentItem } from '../../lib/cms-api'
import { LocaleProvider } from '../../preferences/locale-context'
import { PageListPage } from './PageListPage'

vi.mock('../../auth/auth-context', () => ({ useAuth: vi.fn() }))

const pageNames = {
  home: 'Home',
  about: 'About',
  'privacy-policy': 'Privacy policy',
  'terms-of-use': 'Terms of use',
} as const

const pages = Object.entries(pageNames).map(([pageKey, title], index) => ({
  id: `page-${pageKey}`,
  module: 'pages',
  status: index === 0 ? 'published' : 'draft',
  version: index + 1,
  isPublished: index === 0,
  detailLayout: 'top',
  pageKey,
  pageTemplate: pageKey === 'home' ? 'home.v1' : pageKey === 'about' ? 'about.v1' : 'legal.v1',
  routePath: pageKey === 'home' ? '/' : `/${pageKey}`,
  indexable: true,
  translations: [{ locale: 'zh-Hant', title, bodyJson: { schemaVersion: 1, template: 'legal.v1', data: { heroTitle: title, updatedAtLabel: 'Updated', updatedAt: '2026-08-28', intro: '', sections: [] } } }],
  createdBy: 'admin',
  updatedBy: 'admin',
  createdAt: '2026-08-28T00:00:00Z',
  updatedAt: '2026-08-28T00:00:00Z',
})) as unknown as ContentItem[]

describe('PageListPage', () => {
  beforeEach(() => {
    document.cookie = 'hhc_admin_locale=en; Path=/'
    vi.mocked(useAuth).mockReturnValue({
      cmsApi: { listContent: vi.fn().mockResolvedValue({ data: pages, meta: { page: 1, pageSize: 20, total: 4 } }) },
      profile: { permissions: ['cms:pages:read', 'cms:pages:write'] },
    } as never)
  })

  it('renders exactly the four fixed pages with manage links', async () => {
    render(<LocaleProvider><ToastProvider dismissLabel="Close"><MemoryRouter><PageListPage /></MemoryRouter></ToastProvider></LocaleProvider>)

    for (const [pageKey, name] of Object.entries(pageNames)) {
      expect(await screen.findByRole('link', { name: `Edit ${name}` })).toHaveAttribute('href', `/content/pages/page-${pageKey}`)
    }
    expect(screen.getAllByRole('row')).toHaveLength(5)
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Title↕', 'Status↕', 'Edit'])
    expect(screen.queryByText('/about')).not.toBeInTheDocument()
    expect(screen.queryByText('1/5')).not.toBeInTheDocument()
  })

  it('does not expose create or delete controls', async () => {
    render(<LocaleProvider><ToastProvider dismissLabel="Close"><MemoryRouter><PageListPage /></MemoryRouter></ToastProvider></LocaleProvider>)

    await screen.findByRole('link', { name: 'Edit Home' })
    expect(screen.queryByRole('link', { name: 'Create' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  })

  it('shows live drafts, pending, failed, and unpublished states with generic publication semantics', async () => {
    const statuses = ['draft', 'publishing', 'publish_failed', 'unpublished'] as const
    const changedPages = pages.map((item, index) => ({ ...item, status: statuses[index], isPublished: index === 0 })) as ContentItem[]
    vi.mocked(useAuth).mockReturnValue({
      cmsApi: { listContent: vi.fn().mockResolvedValue({ data: changedPages, meta: { page: 1, pageSize: 20, total: 4 } }) },
      profile: { permissions: ['cms:pages:read'] },
    } as never)
    render(<LocaleProvider><ToastProvider dismissLabel="Close"><MemoryRouter><PageListPage /></MemoryRouter></ToastProvider></LocaleProvider>)

    const row = (await screen.findByRole('link', { name: 'Edit Home' })).closest('tr')!
    expect(within(row).getByText('Draft changes · Live')).toBeInTheDocument()
    expect(within(row).getByText('Draft changes · Live')).toHaveClass('hhc-status-badge--success')
    expect(within((await screen.findByRole('link', { name: 'Edit About' })).closest('tr')!).getByText('Publishing')).toHaveClass('hhc-status-badge--warning')
    expect(within((await screen.findByRole('link', { name: 'Edit Privacy policy' })).closest('tr')!).getByText('Publish failed')).toHaveClass('hhc-status-badge--neutral')
    expect(within((await screen.findByRole('link', { name: 'Edit Terms of use' })).closest('tr')!).getByText('Unpublished')).toHaveClass('hhc-status-badge--neutral')
  })
})
