import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import { MockAdminApi } from './lib/mock-api'
import { MockCmsApi } from './lib/mock-cms-api'

afterEach(() => {
  vi.restoreAllMocks()
	vi.unstubAllGlobals()
	sessionStorage.clear()
	document.cookie = 'hhc_locale=; Max-Age=0; Path=/'
})

describe('App', () => {
	it('automatically starts Account authorization when the admin host has no session', async () => {
		const fetcher = vi.fn()
			.mockResolvedValueOnce(new Response(JSON.stringify({ authenticated: false }), {
				status: 200,
				headers: { 'content-type': 'application/json' },
			}))
		vi.stubGlobal('fetch', fetcher)
		const navigateExternal = vi.fn()
		window.history.pushState({}, '', '/users?page=2#detail')

		render(
			<StrictMode>
				<App
					config={{
						accountAuthorizeBaseUrl: 'https://account.alive.org.tw/api/account/v1',
						redirectUri: 'http://localhost:5175/oauth/callback',
						mockApi: false,
					}}
					navigateExternal={navigateExternal}
				/>
			</StrictMode>,
		)

		await vi.waitFor(() => expect(navigateExternal).toHaveBeenCalledOnce())
		const authorize = new URL(navigateExternal.mock.calls[0][0])
		expect(authorize.origin).toBe('https://account.alive.org.tw')
		expect(authorize.searchParams.get('client_id')).toBe('admin-web')
		expect(screen.queryByText('Sign in required')).not.toBeInTheDocument()
		expect(screen.queryByText('Loading admin console')).not.toBeInTheDocument()
		expect(sessionStorage.getItem('hhc_admin_oauth_transaction')).toContain('/users?page=2#detail')
	})

	it('corrects an out-of-range user page from server metadata', async () => {
		const listUsers = vi.spyOn(MockAdminApi.prototype, 'listUsers')
		window.history.pushState({}, '', '/users?page=999')
		render(<App config={{ mockApi: true }} />)

		await vi.waitFor(() => expect(listUsers).toHaveBeenCalledWith(expect.objectContaining({ page: 999 })))
		await vi.waitFor(() => expect(listUsers).toHaveBeenCalledWith(expect.objectContaining({ page: 1 })))
		expect(window.location.search).toBe('')
	})

	it('keeps the authenticated console visible when global sign-out fails', async () => {
		vi.spyOn(MockAdminApi.prototype, 'logoutAll').mockRejectedValueOnce(new Error('unavailable'))
		window.history.pushState({}, '', '/')
		render(<App config={{ mockApi: true }} />)

		await userEvent.click(await screen.findByRole('button', { name: /account menu/i }))
		await userEvent.click(screen.getByRole('menuitem', { name: /sign out/i }))

		expect(await screen.findByRole('alert')).toHaveTextContent('Unable to sign out. Try again.')
		expect(screen.getByRole('heading', { name: 'Overview' })).toBeInTheDocument()
	})

	it('leaves the console only after global sign-out succeeds', async () => {
		const navigateExternal = vi.fn()
		window.history.pushState({}, '', '/')
		render(<App config={{ mockApi: true }} navigateExternal={navigateExternal} />)

		await userEvent.click(await screen.findByRole('button', { name: /account menu/i }))
		await userEvent.click(screen.getByRole('menuitem', { name: /sign out/i }))

		await vi.waitFor(() => expect(navigateExternal).toHaveBeenCalledWith(
			'/login?signed_out=1',
			true,
		))
	})

	it('keeps the signed-out admin entry stable until the user continues', async () => {
		const fetcher = vi.fn()
		vi.stubGlobal('fetch', fetcher)
		window.history.pushState({}, '', '/login?signed_out=1')

		render(<App config={{ mockApi: false }} navigateExternal={vi.fn()} />)

		expect(await screen.findByRole('heading', { name: 'HHC Admin' })).toBeInTheDocument()
		expect(fetcher).not.toHaveBeenCalled()
	})

	it('shows a recoverable OAuth callback error', async () => {
		window.history.pushState({}, '', '/oauth/callback?error=access_denied&state=state-value')
		render(<App config={{ mockApi: true }} />)

		expect(await screen.findByRole('heading', { name: 'Cannot sign in' })).toBeInTheDocument()
		expect(screen.getByText('Sign in was cancelled.')).toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
	})

	it('localizes the OAuth callback failure', async () => {
		document.cookie = 'hhc_locale=zh-Hant; Path=/'
		window.history.pushState({}, '', '/oauth/callback?error=access_denied&state=state-value')
		render(<App config={{ mockApi: true }} />)

		expect(await screen.findByRole('heading', { name: '無法登入' })).toBeInTheDocument()
		expect(screen.getByText('登入已取消。')).toBeInTheDocument()
		expect(screen.getByRole('button', { name: '再試一次' })).toBeInTheDocument()
	})
  it('enters the protected console after mocked sign-in', async () => {
    window.history.pushState({}, '', '/login')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Continue with HHC account' }))
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
  })

  it('renders the protected admin shell with a dismissible avatar menu', async () => {
    window.history.pushState({}, '', '/')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { name: /^overview$/i })).toBeInTheDocument()
    const navigation = screen.getByRole('navigation', { name: 'Admin' })
    expect(within(navigation).getByRole('link', { name: /users/i })).toBeInTheDocument()
    expect(within(navigation).getByRole('link', { name: /roles & permissions/i })).toBeInTheDocument()
    expect(Array.from(navigation.querySelectorAll('.sidebar-nav-group-label'), (element) => element.textContent)).toContain('Website content')
    expect(screen.queryByText('CMS')).not.toBeInTheDocument()
    expect(screen.queryByText('admin@alive.org.tw')).not.toBeInTheDocument()
    expect(await screen.findByRole('link', { name: /Latest news 1/ })).toBeInTheDocument()
    expect(screen.queryByText('RBAC backed')).not.toBeInTheDocument()
    expect(screen.queryByText('First-party apps')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /account menu/i }))
    expect(await screen.findByText('Hi HHC Admin')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Manage account' })).toHaveAttribute(
      'href',
      'http://localhost:5173/profile',
    )

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByText('Hi HHC Admin')).not.toBeInTheDocument()
  })

  it('shows CMS navigation without account administration for a CMS viewer', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'cms-viewer',
      email: 'viewer@alive.org.tw',
      roles: ['cms.viewer'],
      permissions: ['cms:read'],
    })
    window.history.pushState({}, '', '/content/news')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { name: 'Latest news' })).toBeInTheDocument()
    await screen.findAllByText('夏季聚會')
    expect(screen.getByRole('link', { name: 'Weekly bulletins' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Roles & permissions' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'OAuth clients' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Publish/ })).not.toBeInTheDocument()
    expect(await screen.findByLabelText('Slug')).toBeDisabled()
    expect(screen.getByText('Website content').closest('details')).toHaveAttribute('open')
  })

  it('refreshes navigation permissions when the admin window regains focus', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me')
      .mockResolvedValueOnce({
        id: 'permission-change',
        email: 'editor@alive.org.tw',
        roles: [],
        permissions: ['cms:read', 'users:manage'],
      })
      .mockResolvedValueOnce({
        id: 'permission-change',
        email: 'editor@alive.org.tw',
        roles: [],
        permissions: ['cms:read'],
      })
    window.history.pushState({}, '', '/content/news')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('link', { name: 'Users' })).toBeInTheDocument()
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument())
  })

  it('keeps the admin shell available when a CMS viewer opens a restricted route', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'cms-viewer',
      email: 'viewer@alive.org.tw',
      roles: ['cms.viewer'],
      permissions: ['cms:read'],
    })
    window.history.pushState({}, '', '/users')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Admin' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Latest news' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
  })

  it('keeps weekly bulletins read-only for a CMS viewer', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'cms-viewer',
      email: 'viewer@alive.org.tw',
      roles: ['cms.viewer'],
      permissions: ['cms:read'],
    })
    window.history.pushState({}, '', '/content/bulletins')
    render(<App config={{ mockApi: true }} />)

    await screen.findByRole('button', { name: 'View bulletin 2026-07-13' })
    expect(screen.queryByRole('button', { name: 'Create issue' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Upload PDF/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Publish/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Unpublish/ })).not.toBeInTheDocument()
  })

  it('keeps asset uploads unavailable without assets:write', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'cms-editor',
      email: 'editor@alive.org.tw',
      roles: ['cms.editor'],
      permissions: ['cms:read', 'cms:write'],
    })

    window.history.pushState({}, '', '/content/bulletins')
    const { unmount } = render(<App config={{ mockApi: true }} />)
    await screen.findByRole('button', { name: 'View bulletin 2026-07-13' })
    expect(screen.getByRole('button', { name: 'Create issue' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Upload PDF/ })).not.toBeInTheDocument()

    unmount()
    window.history.pushState({}, '', '/content/news')
    render(<App config={{ mockApi: true }} />)
    expect(await screen.findByLabelText('Cover image')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeInTheDocument()
  })

  it('opens and dismisses the mobile admin navigation drawer', async () => {
    window.history.pushState({}, '', '/')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('button', { name: /open navigation/i }))
    expect(await screen.findByRole('dialog', { name: /admin navigation/i })).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: /admin navigation/i })).not.toBeInTheDocument()
  })

  it('applies the same capability filtering in the mobile navigation', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'cms-viewer',
      email: 'viewer@alive.org.tw',
      roles: ['cms.viewer'],
      permissions: ['cms:read'],
    })
    window.history.pushState({}, '', '/content/news')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('button', { name: /open navigation/i }))
    const drawer = await screen.findByRole('dialog', { name: /admin navigation/i })
    expect(within(drawer).getByRole('link', { name: 'Latest news' })).toBeInTheDocument()
    expect(within(drawer).queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
  })

  it('uses the shared locale for the brand and canonical legal links', async () => {
    document.cookie = 'hhc_locale=zh-Hant; Path=/'
    window.history.pushState({}, '', '/')
    render(<App config={{ mockApi: true }} />)

    expect((await screen.findAllByText('HHC 管理中心')).length).toBeGreaterThan(0)
    expect((await screen.findAllByText('網站內容')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Hallelujah Home Church')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '隱私權' })).toHaveAttribute(
      'href',
      'https://www.alive.org.tw/zh-Hant/privacy-policy',
    )
    expect(screen.getByRole('link', { name: '條款' })).toHaveAttribute(
      'href',
      'https://www.alive.org.tw/zh-Hant/terms-of-use',
    )
    expect(screen.getByRole('button', { name: '帳號選單' }).querySelector('.hhc-avatar')).toBeInTheDocument()
  })

  it('localizes the content editor fields and workflow status', async () => {
    document.cookie = 'hhc_locale=zh-Hant; Path=/'
    window.history.pushState({}, '', '/content/videos')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { level: 1, name: '神國大樂' })).toBeInTheDocument()
    expect(await screen.findByLabelText('YouTube 影片 ID')).toBeInTheDocument()
    expect(screen.getByLabelText('標題')).toBeInTheDocument()
    expect(screen.getAllByText('已發布').length).toBeGreaterThan(0)
  })

  it.each([
    ['/', 'Overview'],
    ['/users', 'Users'],
    ['/access', 'Roles & permissions'],
    ['/oauth-clients', 'OAuth clients'],
    ['/content/bulletins', 'Weekly bulletins'],
    ['/content/news', 'Latest news'],
    ['/content/history', 'History'],
    ['/content/videos', 'Kingdom Joy'],
  ])('uses the nav label as the page h1 for %s', async (path, title) => {
    window.history.pushState({}, '', path)
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
  })

  it('keeps role creation in a dialog', async () => {
    window.history.pushState({}, '', '/access')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { name: 'Roles & permissions' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Role name')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /create role/i }))
    await userEvent.type(await screen.findByLabelText('Role name'), 'publisher')
    await userEvent.click(screen.getByRole('button', { name: /^create$/i }))

    expect(await screen.findByText('Role created.')).toBeInTheDocument()
    expect(await screen.findByText('publisher')).toBeInTheDocument()
  })

  it('uses dialogs for OAuth client creation and secret rotation', async () => {
    window.history.pushState({}, '', '/oauth-clients')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { name: 'OAuth clients' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Client name')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /create client/i }))
    await userEvent.type(await screen.findByLabelText('Client name'), 'CMS Console')
    await userEvent.type(screen.getByLabelText('Redirect URI'), 'https://cms.alive.org.tw/oauth/callback')
    await userEvent.click(screen.getByRole('button', { name: /^create$/i }))
    expect(await screen.findByText('CMS Console')).toBeInTheDocument()

    await userEvent.click(screen.getAllByRole('button', { name: /^rotate$/i })[0])
    expect(await screen.findByRole('heading', { name: 'Rotate client secret' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^rotate secret$/i }))
    expect(await screen.findByText(/new secret:/i)).toBeInTheDocument()
  })

  it('shows a retry action when the user directory fails to load', async () => {
    const listUsers = vi
      .spyOn(MockAdminApi.prototype, 'listUsers')
      .mockRejectedValueOnce(new Error('Directory unavailable'))
      .mockResolvedValueOnce({ users: [], total: 0, page: 1, per_page: 20 })

    window.history.pushState({}, '', '/users')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByText('Unable to load users.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(listUsers).toHaveBeenCalledTimes(2)
    expect(await screen.findByText('No users match these filters.')).toBeInTheDocument()
  })

  it('paginates the user directory using the API total', async () => {
    const listUsers = vi.spyOn(MockAdminApi.prototype, 'listUsers').mockImplementation(async ({ page = 1 } = {}) => ({
      users: [{
        id: `user-${page}`,
        email: `page-${page}@example.com`,
        is_email_verified: true,
        has_password: true,
        is_active: true,
        mfa_enabled: false,
        roles: ['user'],
        linked_providers: [],
      }],
      total: 41,
      page,
      per_page: 20,
    }))
    vi.spyOn(MockAdminApi.prototype, 'getUser').mockImplementation(async (userID) => ({
      id: userID,
      email: `${userID.replace('user-', 'page-')}@example.com`,
      is_email_verified: true,
      has_password: true,
      is_active: true,
      mfa_enabled: false,
      roles: ['user'],
      linked_providers: [],
      direct_permissions: [],
      linked_identities: [],
      mfa: { enabled: false, methods: [] },
    }))

    window.history.pushState({}, '', '/users')
    render(<App config={{ mockApi: true }} />)

    expect((await screen.findAllByText('page-1@example.com')).length).toBeGreaterThan(0)
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect((await screen.findAllByText('page-2@example.com')).length).toBeGreaterThan(0)
    expect(listUsers).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, perPage: 20 }))
  })

  it('restores user directory filters and pagination from the URL', async () => {
    const listUsers = vi.spyOn(MockAdminApi.prototype, 'listUsers')

    window.history.pushState({}, '', '/users?search=ada&role=admin&page=2&per_page=50')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByDisplayValue('ada')).toBeInTheDocument()
    expect(listUsers).toHaveBeenCalledWith(expect.objectContaining({
      page: 2,
      perPage: 50,
      role: 'admin',
      search: 'ada',
    }))
  })

  it('stores user search state in the URL and exposes a keyboard-safe row action', async () => {
    window.history.pushState({}, '', '/users')
    render(<App config={{ mockApi: true }} />)

    const search = await screen.findByPlaceholderText('Search email or name')
    await userEvent.type(search, 'admin')

    await vi.waitFor(() => expect(window.location.search).toContain('search=admin'))
    expect(await screen.findByRole('button', { name: 'View admin@alive.org.tw' })).toBeInTheDocument()
  })

  it('shows linked LINE state without a manual LINE control', async () => {
    window.history.pushState({}, '', '/users')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { name: 'Linked accounts' })).toBeInTheDocument()
    expect(screen.getByText('LINE')).toBeInTheDocument()
    expect(screen.queryByLabelText(/LINE user ID/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /LINE role/i })).not.toBeInTheDocument()
  })

  it('shows role-derived effective permissions in the user inspector', async () => {
    window.history.pushState({}, '', '/users')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { name: 'Effective permissions' })).toBeInTheDocument()
    expect(screen.getAllByText('*').length).toBeGreaterThan(0)
  })

  it('confirms user disable and role removal mutations', async () => {
    const setStatus = vi.spyOn(MockAdminApi.prototype, 'setUserStatus').mockResolvedValue({ is_active: false })
    const removeRole = vi.spyOn(MockAdminApi.prototype, 'removeRolesFromUser').mockResolvedValue()
    window.history.pushState({}, '', '/users')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Disable' }))
    expect(await screen.findByRole('heading', { name: 'Disable user' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Disable user' }))
    expect(setStatus).toHaveBeenCalledWith(expect.any(String), false)

    await userEvent.click(await screen.findByRole('button', { name: 'Remove admin from admin@alive.org.tw.' }))
    expect(await screen.findByRole('heading', { name: 'Remove role' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove role' }))
    expect(removeRole).toHaveBeenCalled()
  })

  it('does not expose stale user actions while the next detail is loading', async () => {
    const originalGetUser = MockAdminApi.prototype.getUser
    let resolveEditor!: (value: Awaited<ReturnType<MockAdminApi['getUser']>>) => void
    const editorDetail = new Promise<Awaited<ReturnType<MockAdminApi['getUser']>>>((resolve) => {
      resolveEditor = resolve
    })
    vi.spyOn(MockAdminApi.prototype, 'getUser').mockImplementation(function (this: MockAdminApi, userID, signal) {
      if (userID.endsWith('7002')) return editorDetail
      return originalGetUser.call(this, userID, signal)
    })

    window.history.pushState({}, '', '/users')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('button', { name: 'Disable' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'View editor@alive.org.tw' }))

    expect(screen.getByText('Loading user details')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Disable' })).not.toBeInTheDocument()

    resolveEditor(await originalGetUser.call(new MockAdminApi(), '018f0c1f-18d0-7e81-9f6f-69c456db7002'))
    await waitFor(() => expect(screen.queryByText('Loading user details')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Disable' })).toBeInTheDocument()
  })

  it('does not let a stale user search replace the latest result', async () => {
    let resolveInitial: ((value: Awaited<ReturnType<MockAdminApi['listUsers']>>) => void) | undefined
    const initial = new Promise<Awaited<ReturnType<MockAdminApi['listUsers']>>>((resolve) => {
      resolveInitial = resolve
    })
    vi.spyOn(MockAdminApi.prototype, 'listUsers')
      .mockReturnValueOnce(initial)
      .mockResolvedValue({
        users: [{
          id: 'latest-user', email: 'latest@example.com', is_email_verified: true, has_password: true,
          is_active: true, mfa_enabled: false, roles: ['user'], linked_providers: [],
        }],
        total: 1,
        page: 1,
        per_page: 20,
      })

    window.history.pushState({}, '', '/users')
    render(<App config={{ mockApi: true }} />)

    await userEvent.type(await screen.findByPlaceholderText('Search email or name'), 'latest')
    expect((await screen.findAllByText('latest@example.com')).length).toBeGreaterThan(0)

    resolveInitial?.({
      users: [{
        id: 'stale-user', email: 'stale@example.com', is_email_verified: true, has_password: true,
        is_active: true, mfa_enabled: false, roles: ['user'], linked_providers: [],
      }],
      total: 1,
      page: 1,
      per_page: 20,
    })

    await Promise.resolve()
    expect(screen.queryByText('stale@example.com')).not.toBeInTheDocument()
    expect(screen.getAllByText('latest@example.com').length).toBeGreaterThan(0)
  })

  it('recovers when access data fails to load', async () => {
    const listRoles = vi.spyOn(MockAdminApi.prototype, 'listRoles').mockRejectedValueOnce(new Error('unavailable'))
    window.history.pushState({}, '', '/access')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByText('Unable to load access data.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(listRoles).toHaveBeenCalledTimes(2)
    expect(await screen.findByText('admin')).toBeInTheDocument()
  })

  it('recovers when OAuth clients fail to load', async () => {
    const listClients = vi.spyOn(MockAdminApi.prototype, 'listOAuthClients').mockRejectedValueOnce(new Error('unavailable'))
    window.history.pushState({}, '', '/oauth-clients')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByText('Unable to load OAuth clients.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(listClients).toHaveBeenCalledTimes(2)
    expect(await screen.findByText('Admin Console')).toBeInTheDocument()
  })

	it('creates a weekly bulletin issue from the content workspace', async () => {
		window.history.pushState({}, '', '/content/bulletins')
		render(<App config={{ mockApi: true }} />)

		expect(await screen.findByRole('heading', { level: 1, name: 'Weekly bulletins' })).toBeInTheDocument()
		expect((await screen.findAllByText('2026-07-13')).length).toBeGreaterThan(0)
		await userEvent.click(screen.getByRole('button', { name: 'Create issue' }))
		await userEvent.type(await screen.findByLabelText('Issue date'), '2026-07-20')
		await userEvent.click(screen.getByRole('button', { name: /^create$/i }))

		expect((await screen.findAllByText('2026-07-20')).length).toBeGreaterThan(0)
	})

	it('restores bulletin filters and pagination from the URL', async () => {
		const listBulletins = vi.spyOn(MockCmsApi.prototype, 'listBulletins')
		window.history.pushState({}, '', '/content/bulletins?status=published&page=2&page_size=50')
		render(<App config={{ mockApi: true }} />)

		await screen.findByRole('heading', { level: 1, name: 'Weekly bulletins' })
		expect(listBulletins).toHaveBeenCalledWith(expect.objectContaining({
			page: 2,
			pageSize: 50,
			status: 'published',
		}))
	})

	it('uses a button to select a weekly bulletin', async () => {
		window.history.pushState({}, '', '/content/bulletins')
		render(<App config={{ mockApi: true }} />)

		expect(await screen.findByRole('button', { name: 'View bulletin 2026-07-13' })).toBeInTheDocument()
	})

	it('uploads and publishes a localized weekly bulletin', async () => {
		const createUpload = vi.spyOn(MockCmsApi.prototype, 'createBulletinUpload')
		const completeUpload = vi.spyOn(MockCmsApi.prototype, 'completeBulletinUpload')
		const publish = vi.spyOn(MockCmsApi.prototype, 'publishBulletin')
		window.history.pushState({}, '', '/content/bulletins')
		render(<App config={{ mockApi: true }} />)

		await screen.findByRole('heading', { level: 1, name: 'Weekly bulletins' })
		await userEvent.click(await screen.findByRole('button', { name: 'Upload PDF for English' }))
		const file = new File(['%PDF-1.4\n%%EOF'], 'weekly-en.pdf', { type: 'application/pdf' })
		await userEvent.upload(await screen.findByLabelText('PDF file'), file)
		await userEvent.type(screen.getByLabelText('Title'), 'Weekly bulletin')
		await userEvent.click(screen.getByRole('button', { name: 'Upload and attach' }))

		expect(await screen.findByText('PDF attached.')).toBeInTheDocument()
		expect(createUpload).toHaveBeenCalled()
		expect(completeUpload).toHaveBeenCalled()
		await userEvent.click(await screen.findByRole('button', { name: 'Publish English' }))
		expect(await screen.findByRole('heading', { name: 'Publish English bulletin?' })).toBeInTheDocument()
		await userEvent.click(screen.getByRole('button', { name: /^publish$/i }))
		expect(publish).toHaveBeenCalled()
		expect(await screen.findByText('Publication started.')).toBeInTheDocument()
	})

	it('retries a failed bulletin unpublish instead of offering publish', async () => {
		const unpublish = vi.spyOn(MockCmsApi.prototype, 'unpublishBulletin')
		window.history.pushState({}, '', '/content/bulletins')
		render(<App config={{ mockApi: true }} />)

		await userEvent.click(await screen.findByRole('button', { name: 'View bulletin 2026-06-29' }))
		await userEvent.click(await screen.findByRole('button', { name: 'Retry unpublish English' }))
		expect(await screen.findByRole('heading', { name: 'Unpublish English bulletin?' })).toBeInTheDocument()
		await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }))

		expect(unpublish).toHaveBeenCalled()
		expect(await screen.findByText('Unpublishing started.')).toBeInTheDocument()
	})

	it('archives and restores an unpublished weekly bulletin with confirmation', async () => {
		const archive = vi.spyOn(MockCmsApi.prototype, 'archiveBulletin')
		const restore = vi.spyOn(MockCmsApi.prototype, 'restoreBulletin')
		window.history.pushState({}, '', '/content/bulletins')
		render(<App config={{ mockApi: true }} />)

		await userEvent.click(await screen.findByRole('button', { name: 'View bulletin 2026-07-13' }))
		await userEvent.click(screen.getByRole('button', { name: 'Archive issue' }))
		expect(await screen.findByRole('alertdialog', { name: 'Archive this weekly bulletin?' })).toBeInTheDocument()
		await userEvent.click(screen.getByRole('button', { name: 'Archive' }))
		expect(archive).toHaveBeenCalled()

		await userEvent.click(await screen.findByRole('button', { name: 'Restore issue' }))
		expect(await screen.findByRole('alertdialog', { name: 'Restore this weekly bulletin?' })).toBeInTheDocument()
		await userEvent.click(screen.getByRole('button', { name: 'Restore' }))
		expect(restore).toHaveBeenCalled()
	})

	it('shows publication polling failures instead of leaving stale status silently', async () => {
		const pending = {
			id: 'bulletin-publishing',
			issueDate: '2026-07-27',
			status: 'publishing' as const,
			version: 2,
			createdBy: 'admin-1',
			updatedBy: 'admin-1',
			createdAt: new Date().toISOString(),
			updatedAt: new Date().toISOString(),
			versions: [],
		}
		vi.spyOn(MockCmsApi.prototype, 'listBulletins').mockResolvedValue({
			data: [pending],
			meta: { page: 1, pageSize: 20, total: 1 },
		})
		const getBulletin = vi.spyOn(MockCmsApi.prototype, 'getBulletin').mockRejectedValue(new Error('unavailable'))
		window.history.pushState({}, '', '/content/bulletins')
		render(<App config={{ mockApi: true }} />)

		await vi.waitFor(() => expect(getBulletin).toHaveBeenCalled(), { timeout: 3000 })
		expect(screen.getByText('Unable to refresh publication status.')).toBeInTheDocument()
	})

  it('creates a typed video draft from the editorial workspace', async () => {
    const createContent = vi.spyOn(MockCmsApi.prototype, 'createContent')
    window.history.pushState({}, '', '/content/videos')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { level: 1, name: 'Kingdom Joy' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))
    await userEvent.type(screen.getByLabelText('YouTube video ID'), 'g2sP4m4T2Y0')
    await userEvent.type(screen.getByLabelText('Title'), '驚天動地')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    expect(createContent).toHaveBeenCalledWith('videos', expect.objectContaining({
      youtubeVideoId: 'g2sP4m4T2Y0',
      translations: [expect.objectContaining({ locale: 'zh-Hant', title: '驚天動地' })],
    }), expect.any(String))
    expect(await screen.findByText('Draft saved.')).toBeInTheDocument()
  })

  it('loads content detail before saving so list summaries cannot erase the body', async () => {
    const detail = {
      id: 'news-preserve-body',
      module: 'news' as const,
      status: 'draft' as const,
      version: 2,
      isPublished: false,
      slug: 'preserve-body',
      displayDate: '2026-07-31',
      coverAssetId: '',
      featured: false,
      translations: [{
        locale: 'zh-Hant' as const,
        title: '保留正文',
        summary: '摘要',
        body: '不可遺失的完整正文',
        imageAlt: '',
      }],
      createdBy: 'admin-1',
      updatedBy: 'admin-1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    vi.spyOn(MockCmsApi.prototype, 'listContent').mockResolvedValue({
      data: [{ ...detail, translations: [{ ...detail.translations[0], body: '' }] }],
      meta: { page: 1, pageSize: 20, total: 1 },
    })
    vi.spyOn(MockCmsApi.prototype, 'getContent').mockResolvedValue(detail)
    const update = vi.spyOn(MockCmsApi.prototype, 'updateContent').mockResolvedValue({
      ...detail,
      version: 3,
    })
    window.history.pushState({}, '', '/content/news')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByDisplayValue('不可遺失的完整正文')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    expect(update).toHaveBeenCalledWith(
      'news',
      detail.id,
      detail.version,
      expect.objectContaining({
        translations: expect.arrayContaining([
          expect.objectContaining({ locale: 'zh-Hant', body: '不可遺失的完整正文' }),
        ]),
      }),
    )
  })

  it('keeps content filters in the URL and sends them to the server', async () => {
    const list = vi.spyOn(MockCmsApi.prototype, 'listContent')
    window.history.pushState({}, '', '/content/news?q=summer&status=draft&sort=updatedAt%3Aasc')
    render(<App config={{ mockApi: true }} />)

    await screen.findByRole('heading', { name: 'Latest news' })
    await waitFor(() => expect(list).toHaveBeenCalledWith('news', expect.objectContaining({
      page: 1,
      pageSize: 20,
      query: 'summer',
      status: 'draft',
      sort: 'updatedAt',
      direction: 'asc',
    })))
    expect(screen.getByRole('searchbox', { name: 'Search content' })).toHaveValue('summer')
  })

  it('requires confirmation before replacing unsaved content edits', async () => {
    window.history.pushState({}, '', '/content/news')
    render(<App config={{ mockApi: true }} />)

    const title = await screen.findByLabelText('Title')
    await userEvent.type(title, ' updated')
    await userEvent.click(screen.getByRole('button', { name: 'Create' }))

    expect(await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(await screen.findByText('New Latest news')).toBeInTheDocument()
  })

  it('requires confirmation before paging away from unsaved content edits', async () => {
    const originalList = MockCmsApi.prototype.listContent
    vi.spyOn(MockCmsApi.prototype, 'listContent').mockImplementation(async function (this: MockCmsApi, module, params) {
      const response = await originalList.call(this, module, params)
      return { ...response, meta: { ...response.meta, total: 30 } }
    })
    window.history.pushState({}, '', '/content/news')
    render(<App config={{ mockApi: true }} />)

    await userEvent.type(await screen.findByLabelText('Title'), ' updated')
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))

    expect(await screen.findByRole('dialog', { name: 'Discard unsaved changes?' })).toBeInTheDocument()
    expect(window.location.search).toBe('')
  })

  it('shows revision loading failures instead of an empty revision history', async () => {
    vi.spyOn(MockCmsApi.prototype, 'listContentRevisions').mockRejectedValue(new Error('unavailable'))
    window.history.pushState({}, '', '/content/history')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Revisions' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load revision history.')
    expect(screen.queryByText('No revisions available.')).not.toBeInTheDocument()
  })

  it('ignores stale revision history after selecting another item', async () => {
    const first = {
      id: 'news-first',
      module: 'news' as const,
      status: 'draft' as const,
      version: 2,
      isPublished: false,
      slug: 'first',
      translations: [{ locale: 'en' as const, title: 'First news', body: 'First body' }],
      createdBy: 'admin-1',
      updatedBy: 'admin-1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    const second = { ...first, id: 'news-second', slug: 'second', version: 9, translations: [{ locale: 'en' as const, title: 'Second news', body: 'Second body' }] }
    vi.spyOn(MockCmsApi.prototype, 'listContent').mockResolvedValue({ data: [first, second], meta: { page: 1, pageSize: 20, total: 2 } })
    vi.spyOn(MockCmsApi.prototype, 'getContent').mockImplementation(async (_module, id) => id === first.id ? first : second)
    let resolveFirst!: (value: Awaited<ReturnType<MockCmsApi['listContentRevisions']>>) => void
    const firstRevisions = new Promise<Awaited<ReturnType<MockCmsApi['listContentRevisions']>>>((resolve) => { resolveFirst = resolve })
    vi.spyOn(MockCmsApi.prototype, 'listContentRevisions')
      .mockReturnValueOnce(firstRevisions)
      .mockResolvedValueOnce([{ version: 9, snapshot: second, createdBy: 'admin-1', createdAt: second.updatedAt }])
    window.history.pushState({}, '', '/content/news')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Revisions' }))
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: /Second news/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Revisions' }))
    expect(await screen.findByText('Version 9')).toBeInTheDocument()
    resolveFirst([{ version: 2, snapshot: first, createdBy: 'admin-1', createdAt: first.updatedAt }])

    await waitFor(() => expect(screen.queryByText('Version 2')).not.toBeInTheDocument())
    expect(screen.getByText('Version 9')).toBeInTheDocument()
  })

  it('submits a revision restore only once while it is pending', async () => {
    let finishRestore!: (value: Awaited<ReturnType<MockCmsApi['restoreContentRevision']>>) => void
    const pendingRestore = new Promise<Awaited<ReturnType<MockCmsApi['restoreContentRevision']>>>((resolve) => { finishRestore = resolve })
    const restore = vi.spyOn(MockCmsApi.prototype, 'restoreContentRevision').mockReturnValue(pendingRestore)
    window.history.pushState({}, '', '/content/history')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Revisions' }))
    const restoreButton = await screen.findByRole('button', { name: 'Restore' })
    await userEvent.dblClick(restoreButton)
    expect(restore).toHaveBeenCalledTimes(1)
    finishRestore(await new MockCmsApi().getContent('history', 'history-1'))
  })

  it('requires confirmation before changing content publication', async () => {
    const unpublish = vi.spyOn(MockCmsApi.prototype, 'unpublishContent')
    window.history.pushState({}, '', '/content/history')
    render(<App config={{ mockApi: true }} />)

    await screen.findByRole('heading', { level: 1, name: 'History' })
    await userEvent.click(await screen.findByRole('button', { name: 'Unpublish' }))
    expect(await screen.findByRole('alertdialog', { name: 'Unpublish the live content?' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }))
    expect(unpublish).toHaveBeenCalled()
  })

  it('archives and restores unpublished content with explicit confirmation', async () => {
    const archive = vi.spyOn(MockCmsApi.prototype, 'archiveContent')
    const restore = vi.spyOn(MockCmsApi.prototype, 'restoreArchivedContent')
    window.history.pushState({}, '', '/content/news')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Archive' }))
    expect(await screen.findByRole('alertdialog', { name: 'Archive this content?' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Archive' }))
    expect(archive).toHaveBeenCalled()

    await userEvent.click(await screen.findByRole('button', { name: 'Restore' }))
    expect(await screen.findByRole('alertdialog', { name: 'Restore this content?' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }))
    expect(restore).toHaveBeenCalled()
  })

  it('keeps live content removable while draft changes are pending', async () => {
    vi.spyOn(MockCmsApi.prototype, 'updateContent').mockResolvedValue({
      id: 'history-1',
      module: 'history',
      status: 'draft',
      version: 3,
      isPublished: true,
      publishedVersion: 2,
      sortOrder: 10,
      translations: [{ locale: 'zh-Hant', title: '教會獻堂', dateLabel: '1990年9月2日', body: '更新內容。' }],
      createdBy: 'admin-1',
      updatedBy: 'admin-1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    window.history.pushState({}, '', '/content/history')
    render(<App config={{ mockApi: true }} />)

    await screen.findByRole('heading', { level: 1, name: 'History' })
    await screen.findAllByText('教會獻堂')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    expect(await screen.findAllByText('Draft changes · Live')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Publish changes' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeInTheDocument()
  })

  it('uploads a news cover through the coordinated asset flow', async () => {
    const createUpload = vi.spyOn(MockCmsApi.prototype, 'createNewsCoverUpload')
    const completeUpload = vi.spyOn(MockCmsApi.prototype, 'completeNewsCoverUpload')
    window.history.pushState({}, '', '/content/news')
    render(<App config={{ mockApi: true }} />)

    await screen.findByRole('heading', { level: 1, name: 'Latest news' })
    await userEvent.upload(
      await screen.findByLabelText('Cover image'),
      new File(['image'], 'cover.jpg', { type: 'image/jpeg' }),
    )

    expect(await screen.findByText(/Security scanning and image processing are in progress/)).toBeInTheDocument()
    expect(createUpload).toHaveBeenCalled()
    expect(completeUpload).toHaveBeenCalled()
  })
})
