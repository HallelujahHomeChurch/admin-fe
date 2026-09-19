import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@hallelujahhomechurch/ui'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  assignPermissionsToRole: vi.fn(), createRole: vi.fn(), listPermissions: vi.fn(), listRoles: vi.fn(), removePermissionsFromRole: vi.fn(),
}))

vi.mock('../auth/auth-context', () => ({ useAuth: () => ({ api, profile: { permissions: ['rbac:read', 'rbac:manage'] } }) }))

import { RoleDetailPage } from './RoleDetailPage'
import { AccessPage } from './AccessPage'

const permissions = [
  { id: 'pages-read', code: 'cms:pages:read' },
  { id: 'pages-write', code: 'cms:pages:write' },
  { id: 'pages-publish', code: 'cms:pages:publish' },
  { id: 'news-read', code: 'cms:news:read' },
  { id: 'line-manage', code: 'presenter:line:manage' },
]

describe('RoleDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.listRoles.mockResolvedValue([{ id: 'role-editor', name: 'custom_editor', description: 'Custom church-wide role', permissions: permissions.slice(0, 2) }])
    api.listPermissions.mockResolvedValue(permissions)
    api.assignPermissionsToRole.mockResolvedValue({})
    api.removePermissionsFromRole.mockResolvedValue(undefined)
  })

  it('renders a business capability table instead of API permission switches', async () => {
    render(<MemoryRouter initialEntries={['/access/roles/role-editor']}><Routes><Route path="/access/roles/:roleId" element={<RoleDetailPage />} /></Routes></MemoryRouter>)

    expect(await screen.findByRole('heading', { name: 'Custom Editor' })).toBeInTheDocument()
    expect(screen.getByText(/System roles apply church-wide/)).toBeInTheDocument()
    expect(screen.getByLabelText('Page settings Access level')).toHaveClass('hhc-select__trigger')
    expect(screen.getByLabelText('Page settings Access level')).toHaveTextContent('Edit')
    expect(screen.getByLabelText('Reservations Access level')).toHaveTextContent('None')
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(screen.getByText('Advanced: effective permission codes (read-only)').parentElement).not.toHaveAttribute('open')
  })

  it('compiles Publish to the cumulative page permission bundle', async () => {
    render(<MemoryRouter initialEntries={['/access/roles/role-editor']}><Routes><Route path="/access/roles/:roleId" element={<RoleDetailPage />} /></Routes></MemoryRouter>)

    const level = await screen.findByLabelText('Page settings Access level')
    await userEvent.click(level)
    await userEvent.click(await screen.findByRole('option', { name: 'Publish' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save role changes' }))

    expect(api.assignPermissionsToRole).toHaveBeenCalledWith('role-editor', ['pages-publish'])
    expect(api.removePermissionsFromRole).not.toHaveBeenCalled()
  })

  it('keeps atomic permission codes in an advanced read-only disclosure', async () => {
    render(<MemoryRouter initialEntries={['/access/roles/role-editor']}><Routes><Route path="/access/roles/:roleId" element={<RoleDetailPage />} /></Routes></MemoryRouter>)

    const disclosure = await screen.findByText('Advanced: effective permission codes (read-only)')
    await userEvent.click(disclosure)
    expect(within(disclosure.parentElement!).getByText('cms:pages:read')).toBeInTheDocument()
    expect(within(disclosure.parentElement!).getByText('cms:pages:write')).toBeInTheDocument()
  })

  it('blocks incomplete cumulative permission combinations', async () => {
    api.listRoles.mockResolvedValue([{ id: 'role-editor', name: 'custom_editor', permissions: [permissions[0], permissions[2]] }])
    render(<MemoryRouter initialEntries={['/access/roles/role-editor']}><Routes><Route path="/access/roles/:roleId" element={<RoleDetailPage />} /></Routes></MemoryRouter>)

    expect(await screen.findByRole('alert')).toHaveTextContent('incomplete permission combination')
    expect(screen.getByRole('button', { name: 'Save role changes' })).toBeDisabled()
  })

  it('warns before unloading unsaved role changes', async () => {
    render(<MemoryRouter initialEntries={['/access/roles/role-editor']}><Routes><Route path="/access/roles/:roleId" element={<RoleDetailPage />} /></Routes></MemoryRouter>)
    await userEvent.click(await screen.findByLabelText('Page settings Access level'))
    await userEvent.click(await screen.findByRole('option', { name: 'Publish' }))

    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it('lists a human-readable custom role with its stable code', async () => {
    render(<MemoryRouter initialEntries={['/access']}><Routes><Route path="/access" element={<ToastProvider dismissLabel="Close"><AccessPage /></ToastProvider>} /></Routes></MemoryRouter>)

    expect(await screen.findByRole('button', { name: 'Create role' })).toBeInTheDocument()
    expect(screen.getByText('Custom Editor')).toBeInTheDocument()
    expect(screen.getByText('custom_editor')).toBeInTheDocument()
  })
})
