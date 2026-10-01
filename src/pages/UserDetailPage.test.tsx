import { ToastProvider } from '@hallelujahhomechurch/ui'
import { render, screen, within } from '@testing-library/react'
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

const operationsApi = vi.hoisted(() => ({ listMembers: vi.fn() }))

vi.mock('../lib/presenter-cloud-api', () => ({
  PresenterCloudApi: class {
    getUserQuota = cloudApi.getUserQuota
    setUserQuota = cloudApi.setUserQuota
  },
}))

vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({ api, operationsApi, profile: { id: 'admin-1', permissions: ['users:read', 'users:manage'] }, getAccessToken: api.getAccessToken, refreshAccessToken: api.refreshAccessToken }),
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
  roles: ['page_settings_editor'],
  linked_providers: ['line'],
  direct_permissions: ['cms:pages:write'],
  effective_permissions: ['cms:pages:read', 'cms:pages:write', 'presenter:cloud:manage'],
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
      { id: 'role-admin', name: 'admin', permissions: [{ code: '*' }] },
      { id: 'role-editor', name: 'page_settings_editor' },
    ])
    api.listPermissions.mockReset().mockResolvedValue([
      { id: 'permission-read', code: 'cms:pages:read' },
      { id: 'permission-write', code: 'cms:pages:write' },
    ])
    api.setUserStatus.mockReset().mockResolvedValue({ is_active: false })
    api.assignRolesToUser.mockReset().mockResolvedValue({})
    api.removeRolesFromUser.mockReset().mockResolvedValue(undefined)
    api.addDirectPermissionsToUser.mockReset().mockResolvedValue({})
    api.removeDirectPermissionsFromUser.mockReset().mockResolvedValue(undefined)
    api.deleteUser.mockReset().mockResolvedValue({ status: 'processing', finalizeAfter: '2026-09-23T08:16:00Z' })
    cloudApi.getUserQuota.mockReset().mockResolvedValue({ activeBytes: 10, trashBytes: 5, protectedBytes: 0, usedBytes: 15, quotaBytes: 107374182400, overrideBytes: null })
    cloudApi.setUserQuota.mockReset().mockResolvedValue({ activeBytes: 10, trashBytes: 5, protectedBytes: 0, usedBytes: 15, quotaBytes: 128849018880, overrideBytes: 128849018880 })
    operationsApi.listMembers.mockReset().mockResolvedValue([{ id: 'member-7', accountUserId: 'user-42', version: 1, createdAt: '2026-09-01T00:00:00Z', updatedAt: '2026-09-01T00:00:00Z' }])
  })

  it('links an active verified member from the account information card', async () => {
    renderPage()

    await screen.findByText('Verified member')
    const certification = screen.getByText('Membership certification').closest('div')!
    expect(certification).toHaveTextContent('Verified member')
    const link = within(certification).getByRole('link', { name: 'Manage membership' })
    expect(link).toHaveAttribute('href', '/memberships/member-7?returnTo=%2Fusers%2Fuser-42')
    expect(operationsApi.listMembers).toHaveBeenCalledWith({ accountUserId: 'user-42', status: 'active', signal: expect.any(AbortSignal) })
  })

  it.each([
    ['inactive', { is_active: false, is_email_verified: true }],
    ['unverified', { is_active: true, is_email_verified: false }],
  ])('does not query or show a member shortcut for an %s account', async (_label, state) => {
    api.getUser.mockResolvedValue({ ...structuredClone(detail), ...state })
    renderPage()

    await screen.findByRole('heading', { name: 'Ada Lin' })
    expect(operationsApi.listMembers).not.toHaveBeenCalled()
    expect(screen.getByText('Membership certification').closest('div')).toHaveTextContent('Not certified')
    expect(screen.queryByRole('link', { name: 'Manage membership' })).not.toBeInTheDocument()
  })

  it('distinguishes an unavailable membership lookup from a non-member', async () => {
    operationsApi.listMembers.mockRejectedValue(new Error('unavailable'))
    renderPage()

    expect(await screen.findByText('Temporarily unavailable')).toBeInTheDocument()
  })

  it('loads the routed user and owns its security and access actions', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Ada Lin' })).toBeInTheDocument()
    expect(screen.getByText('editor@alive.org.tw')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Sign-in methods' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Roles' })).toBeInTheDocument()
    expect(api.getUser).toHaveBeenCalledWith('user-42', expect.any(AbortSignal))

    expect(screen.getByRole('heading', { name: 'Effective permissions' })).toBeInTheDocument()
    expect(screen.queryByText('cms:pages:write')).not.toBeInTheDocument()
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

	it('hides Presenter storage and skips quota lookup when the target has no cloud access', async () => {
		api.getUser.mockResolvedValue({ ...structuredClone(detail), effective_permissions: ['cms:pages:read'] })
		renderPage()

		await screen.findByRole('heading', { name: 'Ada Lin' })
		expect(screen.queryByRole('heading', { name: 'Presenter cloud storage' })).not.toBeInTheDocument()
		expect(cloudApi.getUserQuota).not.toHaveBeenCalled()
	})

	it.each(['presenter:cloud:manage', 'presenter:cloud:use', '*'])('loads Presenter storage for %s', async (permission) => {
		api.getUser.mockResolvedValue({ ...structuredClone(detail), effective_permissions: [permission] })
		renderPage()

		expect(await screen.findByRole('heading', { name: 'Presenter cloud storage' })).toBeInTheDocument()
		expect(cloudApi.getUserQuota).toHaveBeenCalledWith('user-42', expect.any(AbortSignal))
	})

  it('uses the member fallback for an empty nickname', async () => {
    api.getUser.mockResolvedValue({ ...structuredClone(detail), nickname: '', first_name: 'Old', last_name: 'Name' })
    renderPage()

    const nameLabel = await screen.findByText('Nickname')
    const nameValue = nameLabel.closest('div')?.querySelector('dd')
    expect(nameValue).toHaveTextContent('Member')
    expect(screen.queryByText('No name')).not.toBeInTheDocument()
  })

  it('localizes canonical role descriptions and puts role save in the header', async () => {
    api.listRoles.mockResolvedValue([
      { id: 'role-admin', name: 'admin', description: 'Full platform administration' },
      { id: 'role-editor', name: 'page_settings_editor', description: 'Edit page settings' },
    ])
    api.getUser.mockResolvedValue({ ...structuredClone(detail), roles: ['page_settings_editor'] })
    renderPage()

    await screen.findByRole('heading', { name: 'Ada Lin' })
    expect(screen.getByText('Full platform administration across all services.')).toBeInTheDocument()
    expect(screen.getAllByText('Edit page-setting drafts')).toHaveLength(2)
    expect(screen.queryByText('page_settings_editor')).not.toBeInTheDocument()
    expect(document.querySelector('code')).not.toBeInTheDocument()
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
    await userEvent.click(screen.getByRole('checkbox', { name: /Page settings editor/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save role changes' }))

    expect(api.assignRolesToUser).toHaveBeenCalledWith('user-42', ['role-admin'])
    expect(api.removeRolesFromUser).toHaveBeenCalledWith('user-42', ['role-editor'])
  })

  it('starts force deletion for an active account and refreshes durable state', async () => {
	api.getUser.mockReset()
		.mockResolvedValueOnce(structuredClone(detail))
		.mockResolvedValue({ ...structuredClone(detail), is_active: false, deletionStatus: 'processing', finalizeAfter: '2026-09-23T08:16:00Z' })
    renderPage()

    await screen.findByRole('heading', { name: 'Ada Lin' })
    await userEvent.click(screen.getByRole('button', { name: 'Force delete' }))
    const confirmation = screen.getByRole('textbox', { name: 'Type editor@alive.org.tw to confirm' })
    const deleteButton = screen.getByRole('button', { name: 'Confirm force deletion' })
    expect(deleteButton).toBeDisabled()

    await userEvent.type(confirmation, 'editor@alive.org.tw')
    await userEvent.click(deleteButton)

    expect(api.deleteUser).toHaveBeenCalledWith('user-42', 'editor@alive.org.tw')
    expect(await screen.findByText('Force deletion started.')).toBeInTheDocument()
    expect(screen.getByText(/Permanent deletion can complete no earlier than/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Force delete' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enable' })).toBeDisabled()
  })

  it('shows only the bounded retry code for a reserved deletion', async () => {
	api.getUser.mockResolvedValue({ ...structuredClone(detail), is_active: false, deletionStatus: 'retrying', finalizeAfter: '2026-09-23T08:16:00Z', lastErrorCode: 'FORCE_DELETE_OWNER_INCOMPLETE' })
    renderPage()

    await screen.findByRole('heading', { name: 'Ada Lin' })
    expect(screen.getByRole('alert')).toHaveTextContent('FORCE_DELETE_OWNER_INCOMPLETE')
    expect(screen.queryByRole('button', { name: 'Force delete' })).not.toBeInTheDocument()
  })

  it('allows an administrator to restart a terminal force-deletion failure', async () => {
	api.getUser.mockResolvedValue({ ...structuredClone(detail), is_active: false, deletionStatus: 'processing_failed', finalizeAfter: '2026-09-23T08:16:00Z', lastErrorCode: 'OWNER_UNAVAILABLE' })
	renderPage()

	await screen.findByRole('heading', { name: 'Ada Lin' })
	expect(screen.getByRole('alert')).toHaveTextContent('OWNER_UNAVAILABLE')
	await userEvent.click(screen.getByRole('button', { name: 'Retry force deletion' }))
	await userEvent.type(screen.getByRole('textbox', { name: /Type editor@alive.org.tw to confirm/ }), 'editor@alive.org.tw')
	await userEvent.click(screen.getByRole('button', { name: 'Confirm force deletion' }))
	expect(api.deleteUser).toHaveBeenCalledWith('user-42', 'editor@alive.org.tw')
  })
})
