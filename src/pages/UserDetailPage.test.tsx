import { ToastProvider } from '@hallelujahhomechurch/ui'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LocaleProvider } from '../preferences/locale-context'
import { UserDetailPage } from './UserDetailPage'

const api = vi.hoisted(() => ({
  getUser: vi.fn(),
  listRoles: vi.fn(),
  listPermissions: vi.fn(),
  setUserStatus: vi.fn(),
  assignRolesToUser: vi.fn(),
  removeRolesFromUser: vi.fn(),
  addDirectPermissionsToUser: vi.fn(),
  removeDirectPermissionsFromUser: vi.fn(),
  deleteUser: vi.fn(),
  getAccessToken: vi.fn(() => 'token'),
  refreshAccessToken: vi.fn(),
}))

const cloudApi = vi.hoisted(() => ({
  getUserQuota: vi.fn(),
  setUserQuota: vi.fn(),
}))

vi.mock('../lib/presenter-cloud-api', () => ({
  PresenterCloudApi: class {
    getUserQuota = cloudApi.getUserQuota
    setUserQuota = cloudApi.setUserQuota
  },
}))

vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({ api, profile: { id: 'admin-1', permissions: ['users:read', 'users:manage'] }, getAccessToken: api.getAccessToken, refreshAccessToken: api.refreshAccessToken }),
}))

const detail = {
  id: 'user-42',
  email: 'editor@alive.org.tw',
  first_name: 'Ada',
  last_name: 'Lin',
  is_email_verified: true,
  has_password: true,
  is_active: true,
  mfa_enabled: true,
  roles: ['editor'],
  linked_providers: ['line'],
  direct_permissions: ['cms:write'],
  effective_permissions: ['cms:read', 'cms:write'],
  linked_identities: [{ provider: 'line' }],
  mfa: { enabled: true, methods: [{ type: 'totp' }] },
}

function renderPage() {
  return render(
    <LocaleProvider><ToastProvider dismissLabel="Close">
      <MemoryRouter initialEntries={['/users/user-42']}>
        <Routes>
          <Route path="/users/:userId" element={<UserDetailPage />} />
          <Route path="/users" element={<h1>User directory</h1>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider></LocaleProvider>,
  )
}

describe('UserDetailPage', () => {
  beforeEach(() => {
    document.cookie = 'hhc_admin_locale=en; Path=/'
    api.getUser.mockReset().mockResolvedValue(structuredClone(detail))
    api.listRoles.mockReset().mockResolvedValue([
      { id: 'role-admin', name: 'admin', permissions: [{ code: 'cms:read' }] },
      { id: 'role-editor', name: 'editor' },
      { id: 'role-verified-member', name: 'verified_member', description: 'Member bulletin access' },
    ])
    api.listPermissions.mockReset().mockResolvedValue([
      { id: 'permission-read', code: 'cms:read' },
      { id: 'permission-write', code: 'cms:write' },
    ])
    api.setUserStatus.mockReset().mockResolvedValue({ is_active: false })
    api.assignRolesToUser.mockReset().mockResolvedValue({})
    api.removeRolesFromUser.mockReset().mockResolvedValue(undefined)
    api.addDirectPermissionsToUser.mockReset().mockResolvedValue({})
    api.removeDirectPermissionsFromUser.mockReset().mockResolvedValue(undefined)
    api.deleteUser.mockReset().mockResolvedValue(undefined)
    cloudApi.getUserQuota.mockReset().mockResolvedValue({ activeBytes: 10, trashBytes: 5, protectedBytes: 0, usedBytes: 15, quotaBytes: 107374182400, overrideBytes: null })
    cloudApi.setUserQuota.mockReset().mockResolvedValue({ activeBytes: 10, trashBytes: 5, protectedBytes: 0, usedBytes: 15, quotaBytes: 128849018880, overrideBytes: 128849018880 })
  })

  it('loads the routed user and owns its security and access actions', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Ada Lin' })).toBeInTheDocument()
    expect(screen.getByText('editor@alive.org.tw')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Sign-in methods' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Roles' })).toBeInTheDocument()
    expect(api.getUser).toHaveBeenCalledWith('user-42', expect.any(AbortSignal))

    expect(screen.getByRole('heading', { name: 'Effective permissions' })).toBeInTheDocument()
    expect(screen.queryByText('cms:write')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Add permission/ })).not.toBeInTheDocument()
    expect(document.querySelector('code')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('checkbox', { name: /Administrator/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save role changes' }))
    expect(api.assignRolesToUser).toHaveBeenCalledWith('user-42', ['role-admin'])

    await userEvent.click(screen.getByRole('button', { name: 'Disable' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Disable user' }))
    expect(api.setUserStatus).toHaveBeenCalledWith('user-42', false)
  })

  it('shows and updates the Presenter cloud quota in whole GiB', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Presenter cloud storage' })).toBeInTheDocument()
    expect(screen.getByText('15 B / 100 GiB')).toBeInTheDocument()
    const input = screen.getByRole('spinbutton', { name: 'Quota override (GiB)' })
    await userEvent.clear(input)
    await userEvent.type(input, '120')
    await userEvent.click(screen.getByRole('button', { name: 'Save cloud quota' }))
    expect(cloudApi.setUserQuota).toHaveBeenCalledWith('user-42', 120 * 1024 ** 3)

    await userEvent.click(screen.getByRole('button', { name: 'Use default quota' }))
    expect(cloudApi.setUserQuota).toHaveBeenCalledWith('user-42', null)
  })

  it('leaves an absent name blank', async () => {
    api.getUser.mockResolvedValue({ ...structuredClone(detail), first_name: '', last_name: '' })
    renderPage()

    const nameLabel = await screen.findByText('Name')
    const nameValue = nameLabel.closest('div')?.querySelector('dd')
    expect(nameValue).toBeEmptyDOMElement()
    expect(screen.queryByText('No name')).not.toBeInTheDocument()
  })

  it('localizes canonical role descriptions and puts role save in the header', async () => {
    api.listRoles.mockResolvedValue([
      { id: 'role-admin', name: 'admin', description: 'Full platform administration' },
      { id: 'role-editor', name: 'website_editor', description: 'Raw server copy' },
    ])
    api.getUser.mockResolvedValue({ ...structuredClone(detail), roles: ['website_editor'] })
    renderPage()

    await screen.findByRole('heading', { name: 'Ada Lin' })
    expect(screen.getByText('Full platform administration across all services.')).toBeInTheDocument()
    expect(screen.getByText('Create, edit, publish, and unpublish website content.')).toBeInTheDocument()
    const save = screen.getByRole('button', { name: 'Save role changes' })
    expect(save.closest('.editor-page-header')).toBeInTheDocument()
  })

  it('uses the shared back label and status badges for account security facts', async () => {
    renderPage()

    await screen.findByRole('heading', { name: 'Ada Lin' })
    expect(screen.getByRole('link', { name: 'Back' })).toHaveTextContent('Back')
    expect(screen.queryByRole('link', { name: 'Back to users' })).not.toBeInTheDocument()
    expect(screen.getByText('Verified')).toHaveClass('hhc-status-badge--success')
    expect(screen.getByText('Configured')).toHaveClass('hhc-status-badge--success')
    expect(screen.getByText('Authenticator app')).toHaveClass('hhc-status-badge--success')
  })

  it('saves only the role differences', async () => {
    renderPage()

    await screen.findByRole('heading', { name: 'Ada Lin' })
    await userEvent.click(screen.getByRole('checkbox', { name: /Administrator/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: /editor/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save role changes' }))

    expect(api.assignRolesToUser).toHaveBeenCalledWith('user-42', ['role-admin'])
    expect(api.removeRolesFromUser).toHaveBeenCalledWith('user-42', ['role-editor'])
  })

  it('exposes verified membership as a user-edit switch', async () => {
    renderPage()

    await userEvent.click(await screen.findByRole('switch', { name: /Verified member/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save role changes' }))

    expect(api.assignRolesToUser).toHaveBeenCalledWith('user-42', ['role-verified-member'])
  })

  it.each([
    ['a verified-member role', { roles: ['verified_member'] }, true],
    ['effective Admin access', { roles: ['admin'] }, true],
    ['an ordinary account', {}, false],
    ['an inactive verified member', { is_active: false, roles: ['verified_member'] }, false],
    ['an unverified verified member', { is_email_verified: false, roles: ['verified_member'] }, false],
    ['a standalone bulletin reader', { direct_permissions: ['bulletin:read'] }, false],
  ])('shows the membership star only for %s', async (_caseName, changes, hasStar) => {
    api.listRoles.mockResolvedValue([
      { id: 'role-admin', name: 'admin', permissions: [{ code: '*' }] },
      { id: 'role-editor', name: 'editor' },
      { id: 'role-verified-member', name: 'verified_member', description: 'Member bulletin access' },
    ])
    api.getUser.mockResolvedValue({ ...structuredClone(detail), ...changes })
    renderPage()

    await screen.findByRole('heading', { name: 'Ada Lin' })
    expect(screen.queryByRole('img', { name: 'Verified member' })).toBe(hasStar ? screen.getByRole('img', { name: 'Verified member' }) : null)
  })

  it('updates the membership star for an unsaved verified-member role edit', async () => {
    document.cookie = 'hhc_admin_locale=zh-Hant; Path=/'
    renderPage()

    const membership = await screen.findByRole('switch', { name: /認證會員/ })
    expect(screen.queryByRole('img', { name: '認證會員' })).not.toBeInTheDocument()
    await userEvent.click(membership)

    const indicator = screen.getByRole('img', { name: '認證會員' })
    expect(indicator).toHaveAttribute('title', '認證會員')
    expect(indicator).toHaveClass('verified-membership-indicator')
    expect(indicator.querySelector('svg')).toHaveAttribute('fill', 'currentColor')
  })

  it('keeps an unsaved membership edit visible and editable after a failed save', async () => {
    api.assignRolesToUser.mockRejectedValueOnce(new Error('save failed'))
    renderPage()

    await userEvent.click(await screen.findByRole('switch', { name: /Verified member/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save role changes' }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Verified member' })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: /Verified member/ })).toBeEnabled()
  })

  it('uses the refreshed server roles as the membership-star authority after save', async () => {
    api.getUser.mockResolvedValueOnce(structuredClone(detail)).mockResolvedValueOnce(structuredClone(detail))
    renderPage()

    await userEvent.click(await screen.findByRole('switch', { name: /Verified member/ }))
    expect(screen.getByRole('img', { name: 'Verified member' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save role changes' }))

    expect(await screen.findByText('User roles updated.')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Verified member' })).not.toBeInTheDocument()
    expect(screen.getByRole('switch', { name: /Verified member/ })).not.toBeChecked()
  })

  it('shows when another grant keeps bulletin access', async () => {
    api.getUser.mockResolvedValue({ ...structuredClone(detail), direct_permissions: ['cms:write', 'bulletin:read'] })
    renderPage()

    expect(await screen.findByText('This account has bulletin access from another grant and will keep access when verified membership is off.')).toBeVisible()
  })

  it.each(['direct', 'role'])('shows retained bulletin access from a %s wildcard grant', async (source) => {
    if (source === 'direct') {
      api.getUser.mockResolvedValue({ ...structuredClone(detail), direct_permissions: ['*'] })
    } else {
      api.listRoles.mockResolvedValue([
        { id: 'role-editor', name: 'editor', permissions: [{ code: '*' }] },
        { id: 'role-verified-member', name: 'verified_member' },
      ])
    }
    renderPage()

    expect(await screen.findByText('Admin Console access automatically includes verified membership.')).toBeVisible()
    expect(screen.getByRole('switch', { name: /Verified member/ })).toBeDisabled()
  })

  it('requires an inactive eligible account and exact email before permanent deletion', async () => {
    api.getUser.mockResolvedValue({
      ...structuredClone(detail),
      is_active: false,
      deletion_eligible_at: new Date(Date.now() - 60_000).toISOString(),
    })
    renderPage()

    await screen.findByRole('heading', { name: 'Ada Lin' })
    await userEvent.click(screen.getByRole('button', { name: 'Permanently delete' }))
    const confirmation = screen.getByRole('textbox', { name: 'Type editor@alive.org.tw to confirm' })
    const deleteButton = screen.getByRole('button', { name: 'Permanently delete' })
    expect(deleteButton).toBeDisabled()

    await userEvent.type(confirmation, 'editor@alive.org.tw')
    await userEvent.click(deleteButton)

    expect(api.deleteUser).toHaveBeenCalledWith('user-42', 'editor@alive.org.tw')
    expect(await screen.findByRole('heading', { name: 'User directory' })).toBeInTheDocument()
    expect(screen.getByText('Account permanently deleted.')).toBeInTheDocument()
  })
})
