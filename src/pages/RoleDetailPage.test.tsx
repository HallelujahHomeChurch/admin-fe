import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@hallelujahhomechurch/ui'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  assignPermissionsToRole: vi.fn(),
  createPermission: vi.fn(),
  createRole: vi.fn(),
  listPermissions: vi.fn(),
  listRoles: vi.fn(),
  removePermissionsFromRole: vi.fn(),
}))

vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({ api, profile: { permissions: ['rbac:read', 'rbac:manage'] } }),
}))

import { RoleDetailPage } from './RoleDetailPage'
import { AccessPage } from './AccessPage'

describe('RoleDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.listRoles.mockResolvedValue([
      {
        id: 'role-editor',
        name: 'media_sync_manager',
        permissions: [{ id: 'perm-rbac', code: 'rbac:manage' }],
      },
    ])
    api.listPermissions.mockResolvedValue([
      { id: 'perm-rbac', code: 'rbac:manage' },
      { id: 'perm-cms', code: 'cms:read' },
      { id: 'perm-cloud', code: 'presenter:cloud:manage' },
      { id: 'perm-line', code: 'presenter:line:manage' },
      { id: 'legacy-cloud', code: 'presenter:cloud:use' },
      { id: 'legacy-line', code: 'media-sync:manage' },
    ])
    api.assignPermissionsToRole.mockResolvedValue({})
    api.removePermissionsFromRole.mockResolvedValue(undefined)
  })

  it('shows canonical Presenter permissions without legacy duplicates', async () => {
    render(
      <MemoryRouter initialEntries={['/access/roles/role-editor']}>
        <Routes>
          <Route path="/access/roles/:roleId" element={<RoleDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: 'HHC Presenter' })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Use cloud folders' })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Manage LINE media sync' })).toBeInTheDocument()
    expect(screen.queryByText('presenter:cloud:use')).not.toBeInTheDocument()
    expect(screen.queryByText('media-sync:manage')).not.toBeInTheDocument()
  })

  it('edits localized permission switches and saves from the editor header', async () => {
    render(
      <MemoryRouter initialEntries={['/access/roles/role-editor']}>
        <Routes>
          <Route path="/access/roles/:roleId" element={<RoleDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: 'LINE media manager' })).toBeInTheDocument()
    expect(screen.getByText('media_sync_manager')).toBeInTheDocument()

    expect(screen.getByRole('link', { name: 'Back' })).toHaveTextContent('Back')
    expect(screen.queryByRole('link', { name: /Back to roles/i })).not.toBeInTheDocument()
    expect(screen.queryByText('rbac:manage')).not.toBeInTheDocument()
    expect(screen.queryByText('cms:read')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('switch', { name: 'View website content and bulletins' }))
    await userEvent.click(screen.getByRole('switch', { name: 'Manage roles and permission bundles' }))
    expect(api.assignPermissionsToRole).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Save role changes' }))
    expect(api.assignPermissionsToRole).toHaveBeenCalledWith('role-editor', ['perm-cms'])
    expect(api.removePermissionsFromRole).toHaveBeenCalledWith('role-editor', ['perm-rbac'])
  })

  it('shows one role-management view with the stable role code', async () => {
    function LocationSearch() {
      return <output>{useLocation().search}</output>
    }

    render(
      <MemoryRouter initialEntries={['/access?tab=permissions']}>
        <Routes>
          <Route path="/access" element={<ToastProvider dismissLabel="Close"><AccessPage /><LocationSearch /></ToastProvider>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('button', { name: 'Create role' })).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByText('rbac:manage')).not.toBeInTheDocument()
    expect(screen.getByText('LINE media manager')).toBeInTheDocument()
    expect(screen.getByText('media_sync_manager')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create role' })).toBeInTheDocument()
  })

})
