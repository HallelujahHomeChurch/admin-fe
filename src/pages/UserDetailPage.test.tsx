import { ToastProvider } from '@hallelujahhomechurch/ui'
import { act, render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LocaleProvider, useLocale } from '../preferences/locale-context'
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

const actor = vi.hoisted(() => ({ permissions: ['*'], roles: ['admin'] }))

const operationsApi = vi.hoisted(() => ({ listMembers: vi.fn() }))

vi.mock('../lib/presenter-cloud-api', () => ({
  PresenterCloudApi: class {
    getUserQuota = cloudApi.getUserQuota
    setUserQuota = cloudApi.setUserQuota
  },
}))

vi.mock('../auth/auth-context', () => ({
  useAuth: () => ({ api, operationsApi, profile: { id: 'admin-1', permissions: actor.permissions, roles: actor.roles }, getAccessToken: api.getAccessToken, refreshAccessToken: api.refreshAccessToken }),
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

function ChangeLanguage() { const {setLocale}=useLocale(); return <button onClick={()=>setLocale('zh-Hant')}>Change language</button> }

function renderPage() {
  return render(
    <LocaleProvider><ChangeLanguage/><ToastProvider dismissLabel="Close">
      <RouterProvider router={createMemoryRouter([
        { path: '/users/:userId', element: <UserDetailPage /> },
        { path: '/users', element: <h1>User directory</h1> },
      ], { initialEntries: ['/users/user-42'] })} />
    </ToastProvider></LocaleProvider>,
  )
}

describe('UserDetailPage', () => {
  beforeEach(() => {
    actor.permissions = ['*']
    actor.roles = ['admin']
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

  it('ignores a late membership response after leaving the user page', async () => {
    let finish!: (members: unknown[]) => void
    const pending = new Promise<unknown[]>(resolve => { finish = resolve })
    operationsApi.listMembers.mockReturnValueOnce(pending)
    const page = renderPage()
    await waitFor(() => expect(operationsApi.listMembers).toHaveBeenCalledOnce())
    const { signal } = operationsApi.listMembers.mock.calls[0][0]
    page.unmount()
    expect(signal.aborted).toBe(true)

    const readId = vi.fn(() => 'late')
    await act(async () => {
      finish([{ get id() { return readId() } }])
      await pending
    })
    expect(readId).not.toHaveBeenCalled()
  })

  it('links an active verified member from the account information card', async () => {
    renderPage()

    await screen.findByText('Verified member')
    const certification = screen.getByText('Membership certification').closest('div')!
    expect(certification).toHaveTextContent('Verified member')
    const link = within(certification).getByRole('link', { name: 'Manage membership' })
    expect(link).toHaveAttribute('title', 'Manage membership')
    expect(link).not.toHaveTextContent('Manage membership')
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
    expect(screen.getByRole('tab', { name: 'Roles' })).toBeInTheDocument()
    expect(api.getUser).toHaveBeenCalledWith('user-42', expect.any(AbortSignal))

    expect(screen.getByRole('heading', { name: 'Effective permissions' })).toBeInTheDocument()
    expect(screen.queryByText('cms:pages:write')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Add permission/ })).not.toBeInTheDocument()
    expect(document.querySelector('code')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('checkbox', { name: /Administrator/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(api.assignRolesToUser).toHaveBeenCalledWith('user-42', ['role-admin'])

    await userEvent.click(screen.getByRole('button', { name: 'Disable' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Disable user' }))
    expect(api.setUserStatus).toHaveBeenCalledWith('user-42', false)
  })

  it('excludes the retired assistant scope and does not mark explicit AI permissions as inherited from a wildcard', async () => {
    api.getUser.mockResolvedValue({
      ...structuredClone(detail), roles: ['admin'], direct_permissions: ['ai:webui:admin'],
      effective_permissions: ['*','ai:webui:admin','cms:staff-assistant:use'],
    })
    renderPage()
    await screen.findByRole('heading', { name: 'Ada Lin' })
    const effective = screen.getByRole('region', { name: 'Effective permissions' })
    expect(effective).not.toHaveTextContent('cms:staff-assistant:use')
    expect(effective).not.toHaveTextContent('Legacy AI administrator grant')
    expect(effective).toHaveTextContent('Global administrators already have AI administration access.')
    await userEvent.click(screen.getByRole('tab', { name: 'Direct permissions' }))
    expect(screen.getByRole('checkbox', { name: /Legacy AI administrator/ })).toBeChecked()
  })

  it('saves role and direct-permission differences together across tabs', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Ada Lin' })
    await userEvent.click(screen.getByRole('checkbox', { name: /Administrator/ }))
    await userEvent.click(screen.getByRole('tab', { name: 'Direct permissions' }))
    expect(screen.getByRole('tab', { name: 'Roles' })).toHaveAttribute('aria-selected', 'false')
    await userEvent.click(screen.getByRole('checkbox', { name: 'View page settings' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Edit page-setting drafts' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(api.assignRolesToUser).toHaveBeenCalledWith('user-42', ['role-admin'])
    expect(api.addDirectPermissionsToUser).toHaveBeenCalledWith('user-42', ['cms:pages:read'])
    expect(api.removeDirectPermissionsFromUser).toHaveBeenCalledWith('user-42', ['cms:pages:write'])
  })

  it.each([true, false])('adds only staff access and preserves a previous legacy grant (%s)', async hasLegacy => {
    api.listPermissions.mockResolvedValue([{ id: 'old', code: 'ai:webui:admin' }, { id: 'use', code: 'ai:webui:use' }])
    api.getUser.mockResolvedValue({ ...detail, direct_permissions: hasLegacy ? ['ai:webui:admin'] : [] })
    renderPage()
    await userEvent.click(await screen.findByRole('tab', { name: 'Direct permissions' }))
    expect(screen.getByText(/read-only access to approved NAS shares/)).toBeVisible()
    await userEvent.click(screen.getByRole('checkbox', { name: 'AI user (chat and files)' }))
    const old = screen.queryByRole('checkbox', { name: /Legacy AI administrator/ })
    if (hasLegacy) expect(old).toBeChecked()
    else expect(old).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(api.addDirectPermissionsToUser).toHaveBeenCalledWith(detail.id, ['ai:webui:use'])
    expect(api.removeDirectPermissionsFromUser).not.toHaveBeenCalled()
    expect(api.assignRolesToUser).not.toHaveBeenCalled()
  })

  it.each(['revoke','assign'])('shows saved direct WebUI grants when downgrade fails at %s', async failure => {
    const admin='ai:webui:admin', use='ai:webui:use'
    api.listPermissions.mockResolvedValue([{id:'admin',code:admin},{id:'use',code:use}])
    api.getUser.mockResolvedValueOnce({...detail,direct_permissions:[admin]}).mockResolvedValue({...detail,direct_permissions:failure==='revoke'?[admin]:[]})
    if(failure==='revoke') api.removeDirectPermissionsFromUser.mockRejectedValueOnce(new Error('unavailable'))
    else api.addDirectPermissionsToUser.mockRejectedValueOnce(new Error('unavailable'))
    renderPage()
    await userEvent.click(await screen.findByRole('tab',{name:'Direct permissions'}))
    const grant=()=>screen.getByRole('checkbox',{name:'AI user (chat and files)'})
    const manage=()=>screen.getByRole('checkbox',{name:/Legacy AI administrator/})
    await userEvent.click(manage())
    await userEvent.click(grant())
    await userEvent.click(screen.getByRole('button',{name:'Save'}))
    await screen.findByRole('alert')
    expect(api.removeDirectPermissionsFromUser).toHaveBeenCalledWith(detail.id,[admin])
    if(failure==='revoke')expect(api.addDirectPermissionsToUser).not.toHaveBeenCalled()
    if (failure === 'revoke') expect(manage()).toBeChecked()
    else expect(screen.queryByRole('checkbox', { name: /Legacy AI administrator/ })).toBeNull()
    expect(grant()).not.toBeChecked()
  })

  it('rechecks the saved global role while preserving unrelated drafts after a failed mutation', async () => {
    api.addDirectPermissionsToUser.mockRejectedValue(new Error('unavailable'))
    renderPage()
    await screen.findByRole('heading', { name: 'Ada Lin' })
    await userEvent.click(screen.getByRole('checkbox', { name: /Administrator/ }))
    await userEvent.click(screen.getByRole('tab', { name: 'Direct permissions' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'View page settings' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('alert')
    expect(screen.getByRole('checkbox', { name: 'View page settings' })).toBeChecked()
    await userEvent.click(screen.getByRole('tab', { name: 'Roles' }))
    expect(screen.getByRole('checkbox', { name: /Administrator/ })).not.toBeChecked()
    expect(api.getUser).toHaveBeenCalledTimes(2)
  })

  it.each([true, false])('blocks wildcard-only admin changes while allowing ordinary role edits (admin %s)', async alreadyAdmin => {
    actor.roles = ['user']
    api.getUser.mockResolvedValue({ ...detail, roles: alreadyAdmin ? ['admin'] : [] })
    renderPage()
    const admin = await screen.findByRole('checkbox', { name: /Administrator/ })
    expect(admin).toBeDisabled()
    await userEvent.click(admin)
    await userEvent.click(screen.getByRole('checkbox', { name: /Page settings editor/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(api.assignRolesToUser).toHaveBeenCalledWith(detail.id, ['role-editor'])
    expect(api.removeRolesFromUser).not.toHaveBeenCalled()
  })

  it('disables new grants the actor does not hold while allowing existing grant removal', async () => {
    actor.permissions = ['users:read', 'users:manage', 'cms:pages:read']
    renderPage()
    await screen.findByRole('heading', { name: 'Ada Lin' })
    expect(screen.getByRole('checkbox', { name: /Administrator/ })).toBeDisabled()
    await userEvent.click(screen.getByRole('tab', { name: 'Direct permissions' }))
    expect(screen.getByRole('checkbox', { name: 'View page settings' })).toBeEnabled()
    expect(screen.getByRole('checkbox', { name: 'Edit page-setting drafts' })).toBeEnabled()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Edit page-setting drafts' }))
    expect(screen.getByRole('checkbox', { name: 'Edit page-setting drafts' })).toBeEnabled()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Edit page-setting drafts' }))
    expect(screen.getByRole('checkbox', { name: 'Edit page-setting drafts' })).toBeChecked()
  })

  it.each(['roles', 'permissions', 'quota'])('guards navigation for an unsaved %s draft', async (draft) => {
    renderPage()
    await screen.findByRole('heading', { name: 'Ada Lin' })
    if (draft === 'roles') await userEvent.click(screen.getByRole('checkbox', { name: /Administrator/ }))
    else if (draft === 'permissions') {
      await userEvent.click(screen.getByRole('tab', { name: 'Direct permissions' }))
      await userEvent.click(screen.getByRole('checkbox', { name: 'View page settings' }))
    } else {
      const input = screen.getByRole('spinbutton', { name: 'Quota override (GiB)' })
      await userEvent.clear(input)
      await userEvent.type(input, '120')
    }
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
    await userEvent.click(screen.getByRole('link', { name: 'Back' }))
    await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(screen.getByRole('heading', { name: 'Ada Lin' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Back' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Discard changes' }))
    expect(await screen.findByRole('heading', { name: 'User directory' })).toBeInTheDocument()
  })

  it('keeps an unsaved quota while saving access and clears guards after both saves', async () => {
    api.getUser.mockResolvedValueOnce(structuredClone(detail)).mockResolvedValue({ ...structuredClone(detail), roles: ['page_settings_editor', 'admin'] })
    renderPage()
    await screen.findByRole('heading', { name: 'Ada Lin' })
    await userEvent.click(screen.getByRole('checkbox', { name: /Administrator/ }))
    const quota = screen.getByRole('spinbutton', { name: 'Quota override (GiB)' })
    await userEvent.clear(quota)
    await userEvent.type(quota, '120')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('User roles and direct permissions updated.')
    expect(quota).toHaveValue(120)
    const unsaved = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unsaved)
    expect(unsaved.defaultPrevented).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Save cloud quota' }))
    await screen.findByText('Cloud quota updated.')
    const saved = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(saved)
    expect(saved.defaultPrevented).toBe(false)
    await userEvent.click(screen.getByRole('link', { name: 'Back' }))
    expect(await screen.findByRole('heading', { name: 'User directory' })).toBeInTheDocument()
  })

  it('distinguishes saved role, direct, and combined effective permission sources', async () => {
    api.getUser.mockResolvedValue({ ...structuredClone(detail), direct_permissions: ['cms:pages:write', 'presenter:cloud:manage'] })
    api.listRoles.mockResolvedValue([{ id: 'role-editor', name: 'page_settings_editor', permissions: [{ code: 'cms:pages:read' }, { code: 'cms:pages:write' }] }])
    renderPage()
    await screen.findByRole('heading', { name: 'Ada Lin' })
    const effective = screen.getByRole('region', { name: 'Effective permissions' })
    expect(effective).toHaveTextContent('View page settings (Roles)')
    expect(effective).toHaveTextContent('Edit page-setting drafts (Roles + Direct permissions)')
    expect(effective).toHaveTextContent('Use cloud folders (Direct permissions)')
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
    expect(within(screen.getByRole('tabpanel', { name: 'Roles' })).getByText('Edit page-setting drafts')).toBeInTheDocument()
    expect(screen.queryByText('page_settings_editor')).not.toBeInTheDocument()
    expect(document.querySelector('code')).not.toBeInTheDocument()
    const save = screen.getByRole('button', { name: 'Save' })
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
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(api.assignRolesToUser).toHaveBeenCalledWith('user-42', ['role-admin'])
    expect(api.removeRolesFromUser).toHaveBeenCalledWith('user-42', ['role-editor'])
  })

  it('keeps existing ordinary roles if the replacement assignment fails', async () => {
    api.assignRolesToUser.mockRejectedValueOnce(new Error('unavailable'))
    renderPage()

    await userEvent.click(await screen.findByRole('checkbox', { name: /Administrator/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Page settings editor/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await screen.findByRole('alert')
    expect(api.assignRolesToUser).toHaveBeenCalledWith('user-42', ['role-admin'])
    expect(api.removeRolesFromUser).not.toHaveBeenCalled()
  })

  it.each(['revoke', 'assign', 'success'])('revokes only AI roles before their replacements on %s', async outcome => {
    api.getUser.mockResolvedValue({ ...detail, roles: ['page_settings_editor', 'chat_manager'] })
    api.listRoles.mockResolvedValue([
      { id: 'role-editor', name: 'page_settings_editor', permissions: [{ code: 'cms:pages:write' }] },
      { id: 'role-manager', name: 'chat_manager', permissions: [{ code: 'ai:webui:admin' }] },
      { id: 'role-reader', name: 'chat_reader', permissions: [{ code: 'ai:webui:use' }] },
    ])
    if (outcome === 'revoke') api.removeRolesFromUser.mockRejectedValueOnce(new Error('unavailable'))
    if (outcome === 'assign') api.assignRolesToUser.mockRejectedValueOnce(new Error('unavailable'))
    renderPage()

    await userEvent.click(await screen.findByRole('checkbox', { name: /Chat Manager/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Chat Reader/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Page settings editor/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(api.getUser).toHaveBeenCalledTimes(2))
    expect(api.removeRolesFromUser).toHaveBeenNthCalledWith(1, 'user-42', ['role-manager'])
    expect(api.removeRolesFromUser).toHaveBeenCalledTimes(outcome === 'success' ? 2 : 1)
    if (outcome === 'revoke') {
      expect(api.assignRolesToUser).not.toHaveBeenCalled()
    } else {
      expect(api.assignRolesToUser).toHaveBeenCalledWith('user-42', ['role-reader'])
      const assigned = api.assignRolesToUser.mock.invocationCallOrder[0]
      expect(api.removeRolesFromUser.mock.invocationCallOrder[0]).toBeLessThan(assigned)
      if (outcome === 'success') {
        expect(api.removeRolesFromUser).toHaveBeenNthCalledWith(2, 'user-42', ['role-editor'])
        expect(api.removeRolesFromUser.mock.invocationCallOrder[1]).toBeGreaterThan(assigned)
      }
    }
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
  it('preserves role, direct permission and quota drafts when interface language changes',async()=>{
    renderPage();await screen.findByRole('heading',{name:'Ada Lin'});
    await userEvent.click(screen.getByRole('checkbox',{name:/Administrator/}));await userEvent.click(screen.getByRole('tab',{name:'Direct permissions'}));await userEvent.click(screen.getByRole('checkbox',{name:'View page settings'}));
    const quota=screen.getByRole('spinbutton');await userEvent.clear(quota);await userEvent.type(quota,'125');
    await userEvent.click(screen.getByText('Change language'));
    expect(screen.getByRole('checkbox',{name:'檢視頁面設定'})).toBeChecked();expect(screen.getByRole('spinbutton')).toHaveValue(125);
    await userEvent.click(screen.getByRole('tab',{name:'角色'}));expect(screen.getByRole('checkbox',{name:/管理員/})).toBeChecked();
  })
  it('reconciles partial access saves without losing the desired selections',async()=>{
    renderPage();await screen.findByRole('heading',{name:'Ada Lin'});
    await userEvent.click(screen.getByRole('checkbox',{name:/Administrator/}));await userEvent.click(screen.getByRole('checkbox',{name:/Page settings editor/}));
    api.getUser.mockResolvedValue({...structuredClone(detail),roles:['page_settings_editor','admin']});api.removeRolesFromUser.mockRejectedValue(new Error('failed'));
    await userEvent.click(screen.getByRole('button',{name:'Save'}));await screen.findByRole('alert');
    await waitFor(()=>expect(api.getUser).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('checkbox',{name:/Administrator/})).toBeChecked();expect(screen.getByRole('checkbox',{name:/Page settings editor/})).not.toBeChecked();
    await userEvent.click(screen.getByRole('checkbox',{name:/Administrator/}));await userEvent.click(screen.getByRole('checkbox',{name:/Page settings editor/}));
    expect(screen.getByRole('button',{name:'Save'})).toBeEnabled();
  })

})
