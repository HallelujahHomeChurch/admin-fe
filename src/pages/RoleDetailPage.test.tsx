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
        name: 'editor',
        permissions: [{ id: 'perm-rbac', code: 'rbac:manage' }],
      },
    ])
    api.listPermissions.mockResolvedValue([
      { id: 'perm-rbac', code: 'rbac:manage' },
      { id: 'perm-oauth', code: 'oauth:manage' },
    ])
    api.assignPermissionsToRole.mockResolvedValue({})
    api.removePermissionsFromRole.mockResolvedValue(undefined)
  })

  it('assigns and removes permissions for the route role', async () => {
    render(
      <MemoryRouter initialEntries={['/access/roles/role-editor']}>
        <Routes>
          <Route path="/access/roles/:roleId" element={<RoleDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: 'editor' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Add permission: oauth:manage' }))
    expect(api.assignPermissionsToRole).toHaveBeenCalledWith('role-editor', ['perm-oauth'])

    await userEvent.click(screen.getByRole('button', { name: 'Remove permission: rbac:manage' }))
    expect(api.removePermissionsFromRole).toHaveBeenCalledWith('role-editor', ['perm-rbac'])
  })

  it('keeps the access tab in the URL', async () => {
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

    expect(await screen.findByRole('tab', { name: 'Permissions' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('button', { name: 'Create permission' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: 'Roles' }))
    expect(screen.getByText('?tab=roles')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create role' })).toBeInTheDocument()
  })

  it('shows legacy roles as read-only', async () => {
    api.listRoles.mockResolvedValue([{ id: 'role-editor', name: 'cms.editor', permissions: [] }])
    render(
      <MemoryRouter initialEntries={['/access/roles/role-editor']}>
        <Routes><Route path="/access/roles/:roleId" element={<RoleDetailPage />} /></Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('heading', { name: 'cms.editor' })).toBeInTheDocument()
    expect(screen.getByText('Deprecated')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add permission: rbac:manage' })).toBeDisabled()
  })
})
