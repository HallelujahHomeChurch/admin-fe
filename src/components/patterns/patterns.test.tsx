import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import {
  AdminEditorPageLayout,
  AdminListPageLayout,
  AdminPageHeader,
  AdminSectionCard,
  AdminStatLinkCard,
} from './index'

describe('Admin page patterns', () => {
  it('renders AdminPageHeader with back link, eyebrow, count, badges, and actions', () => {
    render(
      <MemoryRouter>
        <AdminPageHeader
          backLink={{ to: '/content/news', label: 'Back to news' }}
          eyebrow="CMS"
          title="Weekly bulletins"
          countLabel="128 issues"
          badges={<span>Published</span>}
          description="Manage weekly church bulletins."
          actions={<button type="button">Create</button>}
          bordered
        />
      </MemoryRouter>,
    )

    expect(screen.getByRole('link', { name: 'Back to news' })).toHaveAttribute('href', '/content/news')
    expect(screen.getByRole('heading', { level: 1, name: 'Weekly bulletins' })).toBeInTheDocument()
    expect(screen.getByText('128 issues')).toBeInTheDocument()
    expect(screen.getByText('Published')).toBeInTheDocument()
    expect(screen.getByText('Manage weekly church bulletins.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create' })).toBeInTheDocument()
  })

  it('supports visually hidden heading when only titleHidden is set', () => {
    render(<AdminPageHeader title="Users" titleHidden />)

    const heading = screen.getByRole('heading', { level: 1, name: 'Users' })
    expect(heading).toHaveClass('sr-only')
  })

  it('renders AdminSectionCard in default, flush, and danger variants', () => {
    const { container } = render(
      <>
        <AdminSectionCard
          title="Basic settings"
          description="Configure dates and author."
          actions={<button type="button">Translate</button>}
        >
          <p>Fields</p>
        </AdminSectionCard>
        <AdminSectionCard title="Danger zone" tone="danger" flush>
          <button type="button">Delete draft</button>
        </AdminSectionCard>
      </>,
    )

    expect(screen.getByRole('heading', { level: 2, name: 'Basic settings' })).toBeInTheDocument()
    expect(screen.getByText('Configure dates and author.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Translate' })).toBeInTheDocument()
    expect(container.querySelector('.admin-section-card--danger.admin-section-card--flush')).not.toBeNull()
  })

  it('renders AdminListPageLayout with bounded list classes, toolbar, notices, and table slot', () => {
    const { container } = render(
      <AdminListPageLayout
        title="Users"
        countLabel="42 users"
        headerActions={<button type="button">Invite</button>}
        toolbarLeft={<select aria-label="Role filter"><option>All</option></select>}
        notices={<div role="alert">Temporary warning</div>}
      >
        <div>Table content</div>
      </AdminListPageLayout>,
    )

    expect(container.querySelector('.page-stack.cms-list-page.admin-list-page')).not.toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
    expect(screen.getByText('42 users')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Role filter' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Temporary warning')
    expect(screen.getByText('Table content')).toBeInTheDocument()
  })

  it('renders AdminEditorPageLayout with header, body, and isolated danger zone', () => {
    render(
      <MemoryRouter>
        <AdminEditorPageLayout
          title="Edit announcement"
          backLink={{ to: '/content/news', label: 'Back' }}
          actions={<button type="button">Save draft</button>}
          notices={<div role="alert">Save failed</div>}
          dangerZone={<AdminSectionCard title="Delete" tone="danger"><button type="button">Delete</button></AdminSectionCard>}
        >
          <AdminSectionCard title="Content"><p>Editor form</p></AdminSectionCard>
        </AdminEditorPageLayout>
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Edit announcement' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Save failed')
    expect(screen.getByText('Editor form')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
  })

  it('renders AdminStatLinkCard with accessible name, count, and optional retry footer', () => {
    render(
      <MemoryRouter>
        <AdminStatLinkCard
          to="/content/bulletins"
          tone="teal"
          icon={<svg aria-hidden="true" />}
          label="Weekly bulletins"
          description="Sunday worship issues"
          count={128}
          ariaLabel="Weekly bulletins 128"
          footer={<button type="button">Retry</button>}
        />
      </MemoryRouter>,
    )

    const link = screen.getByRole('link', { name: 'Weekly bulletins 128' })
    expect(link).toHaveAttribute('href', '/content/bulletins')
    expect(screen.getByText('Sunday worship issues')).toBeInTheDocument()
    expect(screen.getByText('128')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })
})
