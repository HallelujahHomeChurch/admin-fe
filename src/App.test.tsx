import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import App, { Deferred } from './App'
import { createNavigationPresentation, createOAuthTransaction } from '@hallelujahhomechurch/account-client'
import { MockAdminApi } from './lib/mock-api'
import { MockCmsApi, resetMockCmsApi } from './lib/mock-cms-api'
import { LocaleProvider } from './preferences/locale-context'
import { pasteText } from './test/paste-text'

const sessionUser = {
	id: 'admin-1',
	email: 'admin@alive.org.tw',
	display_name: 'HHC Admin',
	avatar_url: null,
	permissions: ['*'],
}
const adminProfile = {
	id: 'admin-1',
	email: 'admin@alive.org.tw',
	first_name: 'HHC',
	last_name: 'Admin',
	roles: ['admin'],
	permissions: ['*'],
}

function authenticatedSession(permissions = ['*'], user = sessionUser) {
	const { permissions: _legacyPermissions, ...identity } = user
	return { authenticated: true as const, user: identity, permissions, permission_availability: { status: 'available' as const } }
}

function jsonResponse(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	})
}

function requestUrl(input: RequestInfo | URL) {
	return input instanceof Request ? input.url : String(input)
}

function saveOAuthTransaction(transaction: Awaited<ReturnType<typeof createOAuthTransaction>>) {
	sessionStorage.setItem('hhc:oauth:admin-web', JSON.stringify(transaction))
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
	resetMockCmsApi()
	vi.unstubAllGlobals()
	sessionStorage.clear()
	document.cookie = 'hhc_locale=; Max-Age=0; Path=/'
	document.cookie = 'hhc_admin_locale=; Max-Age=0; Path=/'
	document.cookie = 'hhc_sso_hint=; Max-Age=0; Path=/'
})

describe('App', () => {
  it('restores cached sidebar before authentication without mounting its protected page or rendering an old identity', async () => {
    window.history.pushState({}, '', '/users')
    const cached = createNavigationPresentation({key: 'hhc:navigation:admin-web', allowedIds: ['shell', '/users']})
    cached.identify('old-user')
    cached.capture('old-user')('account', ['shell', '/users'])
    const fetcher = vi.fn(() => new Promise<Response>(() => {}))
    vi.stubGlobal('fetch', fetcher)
    render(<App config={{mockApi: false}} />)
    expect(screen.getByRole('link', {name: 'Users'})).toBeInTheDocument()
    expect(screen.queryByRole('heading', {name: 'Users'})).not.toBeInTheDocument()
    expect(screen.queryByText('old-user')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', {name: 'Account menu'})).not.toBeInTheDocument()
    await waitFor(() => expect(fetcher).toHaveBeenCalled())
    expect(fetcher.mock.calls.every(call => !String((call as unknown[])[0]).includes('/users'))).toBe(true)
  })

  it('offers navigation for an authenticated identity when permissions fail on first load', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({
      ...authenticatedSession([]),
      permission_availability: { status: 'unavailable', code: 'permission_unavailable' },
    })))
    window.history.pushState({}, '', '/users')
    render(<App config={{ mockApi: false }} />)

    expect(await screen.findByRole('heading', { name: 'Unable to check access' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', {name: 'Users'})).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Church website', 'My account', 'Reserve', 'Sign out'])
  })

  it('recovers an unknown path to the first authorized workspace', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({ id: 'staff', email: 'staff@example.test', permissions: ['operations:resources:read'] })
    window.history.pushState({}, '', '/misspelled/workspace')
    render(<App config={{ mockApi: true }} />)
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Access denied' })).not.toBeInTheDocument()
    const recovery = screen.getByRole('link', { name: 'Open an available workspace' })
    expect(recovery).toHaveAttribute('href', '/operations/resources')
    await userEvent.click(recovery)
    expect(await screen.findByRole('heading', { name: 'Venues and vehicles', level: 1 })).toBeInTheDocument()
  })

  it('keeps recording investigations unavailable until the privacy rollout is enabled', async () => {
    window.history.pushState({}, '', '/content/recordings/investigations')
    render(<App config={{mockApi: true}} />)
    expect(await screen.findByRole('heading', {name: 'Access denied'})).toBeInTheDocument()
    expect(screen.queryByRole('button', {name: 'Look up'})).not.toBeInTheDocument()
  })

  it('opens the fixed analytics route for a recordings reader', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({id: 'reader', email: 'reader@example.test', permissions: ['cms:recordings:read']})
    const list = vi.spyOn(MockCmsApi.prototype, 'listAdminRecordingAnalytics')
    const detail = vi.spyOn(MockCmsApi.prototype, 'getAdminRecordingMetrics')
    window.history.pushState({}, '', '/content/recordings/analytics/?origin=live&date=unknown')
    render(<App config={{mockApi: true}} />)
    expect(await screen.findByRole('heading', {name: 'Media analytics'}, {timeout: 4_000})).toBeInTheDocument()
    expect(await screen.findByRole('link', {name: /Historical broadcast/})).toBeInTheDocument()
    expect(list).toHaveBeenCalledWith({origin: 'live', date: 'unknown'}, expect.any(AbortSignal))
    expect(detail).not.toHaveBeenCalled()
  })

  it('does not fetch the analytics deep link without the recordings read permission', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({id: 'viewer', email: 'viewer@example.test', permissions: ['cms:news:read']})
    const list = vi.spyOn(MockCmsApi.prototype, 'listAdminRecordingAnalytics')
    window.history.pushState({}, '', '/content/recordings/analytics')
    render(<App config={{mockApi: true}} />)
    expect(await screen.findByRole('heading', {name: 'Access denied'}, {timeout: 4_000})).toBeInTheDocument()
    expect(list).not.toHaveBeenCalled()
  })
  it('keeps Sandbox navigation and checkout disabled by default', async () => {
    window.history.pushState({}, '', '/donations/sandbox')
    render(<App config={{mockApi: true}} />)
    expect(await screen.findByText('Sandbox is not enabled.')).toBeInTheDocument()
    expect(screen.queryByRole('link', {name: 'Donation payment sandbox'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button', {name: 'Create payment'})).not.toBeInTheDocument()
  })

  it('allows only the dedicated test permission into the enabled Sandbox destination', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({id: 'tester', email: 'tester@example.test', permissions: ['donations:sandbox:test']})
    window.history.pushState({}, '', '/')
    render(<App config={{mockApi: true, donationSandboxEnabled: true}} />)
    expect(await screen.findByRole('heading', {name: 'Donation payment sandbox'})).toBeInTheDocument()
    expect(screen.getByRole('link', {name: 'Donation payment sandbox'})).toBeInTheDocument()
    expect(screen.queryByRole('link', {name: 'Users'})).not.toBeInTheDocument()
  })
	it('does not expose data requests without verified administrator eligibility', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({ id: 'admin-unverified', email: 'admin@example.test', roles: ['admin'], permissions: ['*'] })
		window.history.pushState({}, '', '/data-requests')
		render(<App config={{ mockApi: true }} />)

		expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument()
		expect(screen.queryByRole('link', { name: 'Data requests' })).not.toBeInTheDocument()
	})

	it('does not expose retired data requests to other staff', async () => {
		vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({ id: 'viewer', email: 'viewer@example.test', permissions: ['cms:news:read'] })
		window.history.pushState({}, '', '/data-requests')
		render(<App config={{ mockApi: true }} />)

		expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument()
		expect(screen.queryByRole('link', { name: 'Data requests' })).not.toBeInTheDocument()
	})

	it('rejects retired data requests even for DSR managers', async () => {
		vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({ id: 'manager', email: 'manager@example.test', permissions: ['dsr:read', 'dsr:manage'] })
		window.history.pushState({}, '', '/data-requests')
		const navigateExternal = vi.fn()
		render(<App config={{ mockApi: true }} navigateExternal={navigateExternal} />)

		await waitFor(() => expect(navigateExternal).toHaveBeenCalledWith('https://www-test.alive.org.tw', true))
		expect(screen.queryByRole('navigation', { name: 'Admin' })).not.toBeInTheDocument()
		expect(screen.queryByRole('link', { name: 'Data requests' })).not.toBeInTheDocument()
	})
	it('starts hosted sign-in when the admin host has no session', async () => {
		const fetcher = vi.fn()
			.mockResolvedValueOnce(new Response(JSON.stringify({ authenticated: false }), {
				status: 200,
				headers: { 'content-type': 'application/json' },
			}))
		vi.stubGlobal('fetch', fetcher)
		const assign = vi.fn()
		vi.stubGlobal('location', { href: 'http://localhost:5175/users?page=2#detail', origin: 'http://localhost:5175', assign })
		const navigateExternal = vi.fn()
		window.history.pushState({}, '', '/users?page=2#detail')

		render(
			<StrictMode>
				<App
					config={{
						redirectUri: 'http://localhost:5175/oauth/callback',
						mockApi: false,
					}}
					navigateExternal={navigateExternal}
				/>
			</StrictMode>,
		)

		await vi.waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
		expect(new URL(assign.mock.calls[0][0]).pathname).toBe('/api/account/v1/oauth/authorize')
		expect(screen.queryByText('Sign in required')).not.toBeInTheDocument()
		expect(navigateExternal).not.toHaveBeenCalled()
		expect(fetcher).toHaveBeenCalledTimes(1)
	})

	it('shows a recoverable login_required callback instead of starting a redirect loop', async () => {
		const transaction = await createOAuthTransaction('/users?page=3')
		saveOAuthTransaction(transaction)
		const navigateExternal = vi.fn()
		window.history.pushState({}, '', `/oauth/callback?error=login_required&state=${transaction.state}`)

		render(<App
			config={{ mockApi: false }}
			navigateExternal={navigateExternal}
		/>)

		expect(await screen.findByRole('heading', { name: 'Cannot sign in' })).toBeInTheDocument()
		expect(screen.getByText('Your HHC account session could not be started.')).toBeInTheDocument()
		expect(navigateExternal).not.toHaveBeenCalled()
	})

	it('returns to the saved admin route after OAuth completes', async () => {
		const transaction = await createOAuthTransaction('/forbidden?from=oauth')
		saveOAuthTransaction(transaction)
		window.history.pushState({}, '', `/oauth/callback?code=code-1&state=${transaction.state}`)

		render(<App config={{ mockApi: true }} />)

		expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument()
		expect(`${window.location.pathname}${window.location.search}`).toBe('/forbidden?from=oauth')
	})

	it('enters the requested route directly when the admin session already exists', async () => {
			const fetcher = vi.fn(async (input: RequestInfo | URL) => {
				const url = requestUrl(input)
				if (url.endsWith('/session')) return jsonResponse(authenticatedSession())
				if (url.endsWith('/csrf-token')) return jsonResponse({ csrf_token: 'csrf-123' })
				if (url.endsWith('/session/access-token')) return jsonResponse({ access_token: 'access-123', expires_in: 900 })
				if (url.endsWith('/me')) return jsonResponse(adminProfile)
				return jsonResponse({ users: [], total: 0, page: 1, per_page: 20, total_pages: 1 })
			})
			vi.stubGlobal('fetch', fetcher)
		window.history.pushState({}, '', '/forbidden?from=users')

		render(<App config={{ mockApi: false }} navigateExternal={vi.fn()} />)

		expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument()
		expect(window.location.pathname).toBe('/forbidden')
		expect(screen.queryByRole('heading', { name: 'HHC Admin' })).not.toBeInTheDocument()
			expect(screen.queryByRole('heading', { name: 'Cannot sign in' })).not.toBeInTheDocument()
			expect(fetcher.mock.calls.filter(([input]) => requestUrl(input).endsWith('/refresh'))).toHaveLength(0)
		})

	it('replaces the page with the public site for a session without admin access', async () => {
		const fetcher = vi.fn(async (input: RequestInfo | URL) => {
			const url = requestUrl(input)
			if (url.endsWith('/session')) return jsonResponse(authenticatedSession([], {
					id: 'user-1',
					email: 'user@example.test',
					display_name: '',
					avatar_url: null,
					permissions: [],
				}))
			if (url.endsWith('/csrf-token')) return jsonResponse({ csrf_token: 'csrf-123' })
			if (url.endsWith('/session/access-token')) return jsonResponse({ access_token: 'access-123', expires_in: 900 })
			if (url.endsWith('/api/operations/me/access')) return jsonResponse({ memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: 'empty' })
			if (url.endsWith('/me')) return jsonResponse({ id: 'user-1', email: 'user@example.test', permissions: [] })
			throw new Error(`Unexpected request: ${url}`)
		})
		vi.stubGlobal('fetch', fetcher)
		const navigateExternal = vi.fn()
		window.history.pushState({}, '', '/')

		render(<App config={{ mockApi: false }} navigateExternal={navigateExternal} />)

		await waitFor(() => expect(navigateExternal).toHaveBeenCalledWith('https://www-test.alive.org.tw', true))
		expect(screen.queryByRole('navigation', { name: 'Admin' })).not.toBeInTheDocument()
		expect(screen.queryByText('Access denied')).not.toBeInTheDocument()
		expect(screen.queryByText('Your account does not have permission to access this area.')).not.toBeInTheDocument()
	})

	it('keeps an empty-permission callback authenticated before Admin redirects it', async () => {
		const transaction = await createOAuthTransaction('/users')
		saveOAuthTransaction(transaction)
		const fetcher = vi.fn(async (input: RequestInfo | URL) => {
			const url = requestUrl(input)
			if (url.endsWith('/session')) return jsonResponse(authenticatedSession([], {
					id: 'user-1',
					email: 'user@example.test',
					display_name: '',
					avatar_url: null,
					permissions: [],
				}))
			if (url.endsWith('/oauth/token')) return jsonResponse({ access_token: 'access-123', expires_in: 900 })
			if (url.endsWith('/api/operations/me/access')) return jsonResponse({ memberships: [], orgRoles: [], responsibilities: [], entitlements: [], version: 'empty' })
			if (url.endsWith('/me')) return jsonResponse({ id: 'user-1', email: 'user@example.test', permissions: [] })
			throw new Error(`Unexpected request: ${url}`)
		})
		vi.stubGlobal('fetch', fetcher)
		const navigateExternal = vi.fn()
		window.history.pushState({}, '', `/oauth/callback?code=code-1&state=${transaction.state}`)

		render(<App config={{ mockApi: false }} navigateExternal={navigateExternal} />)

		await waitFor(() => expect(navigateExternal).toHaveBeenCalledWith('https://www-test.alive.org.tw', true))
		expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/oauth/token'))).toBe(true)
		expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/session/access-token'))).toBe(false)
		expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/me'))).toBe(true)
		expect(sessionStorage.getItem('hhc:oauth:admin-web')).toBeNull()
		expect(screen.queryByRole('navigation', { name: 'Admin' })).not.toBeInTheDocument()
		expect(screen.queryByText('Access denied')).not.toBeInTheDocument()
	})

	it('rechecks the session after a real OAuth callback exchange', async () => {
		const transaction = await createOAuthTransaction('/forbidden?from=oauth')
		saveOAuthTransaction(transaction)
		const calls: string[] = []
		let sessionChecks = 0
		const fetcher = vi.fn(async (input: RequestInfo | URL) => {
			const url = requestUrl(input)
			if (url.endsWith('/session')) {
				calls.push('/session')
				sessionChecks += 1
				if (sessionChecks === 1) return jsonResponse({ authenticated: false })
				return jsonResponse(authenticatedSession())
			}
			if (url.endsWith('/oauth/token')) {
				calls.push('/oauth/token')
				return jsonResponse({ access_token: 'access-123', expires_in: 900 })
			}
			if (url.endsWith('/me')) {
				calls.push('/me')
				return jsonResponse(adminProfile)
			}
			throw new Error(`Unexpected request: ${url}`)
		})
		vi.stubGlobal('fetch', fetcher)
		window.history.pushState({}, '', `/oauth/callback?code=code-1&state=${transaction.state}`)

		render(<App config={{ mockApi: false }} navigateExternal={vi.fn()} />)

		expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument()
		expect(calls).toEqual(['/oauth/token', '/session', '/session', '/me'])
	})

	it('rejects an OAuth state mismatch without starting another redirect', async () => {
		const transaction = await createOAuthTransaction('/users?page=2#member')
		saveOAuthTransaction(transaction)
		const navigateExternal = vi.fn()
		window.history.pushState({}, '', '/oauth/callback?code=old-code&state=stale-state')

		const config = { mockApi: false }
		render(<App config={config} navigateExternal={navigateExternal} />)
		expect(await screen.findByRole('heading', { name: 'Cannot sign in' })).toBeInTheDocument()
		expect(navigateExternal).not.toHaveBeenCalled()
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

		await screen.findByRole('heading', { name: 'Overview' })
		await userEvent.click(screen.getByRole('button', { name: /account menu/i }))
		await userEvent.click(screen.getByRole('menuitem', { name: /sign out/i }))

		expect(await screen.findByRole('alert')).toHaveTextContent('Unable to sign out. Try again.')
		expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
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

	it('sends a signed-out admin entry to the hosted Account login flow', async () => {
		const fetcher = vi.fn()
		const assign = vi.fn()
		vi.stubGlobal('fetch', fetcher)
		vi.stubGlobal('location', {
			href: 'http://localhost:5175/login?signed_out=1',
			origin: 'http://localhost:5175',
			pathname: '/login',
			search: '?signed_out=1',
			hash: '',
			assign,
		})
		window.history.pushState({}, '', '/login?signed_out=1')

		render(<App config={{ mockApi: false, accountSiteUrl: 'https://account.alive.org.tw' }} navigateExternal={vi.fn()} />)

		await vi.waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
		const [destination] = assign.mock.calls[0]
		expect(new URL(destination).origin).toBe('https://account.alive.org.tw')
		expect(new URL(destination).pathname).toBe('/api/account/v1/oauth/authorize')
		expect(screen.queryByRole('heading', { name: 'HHC Admin' })).not.toBeInTheDocument()
		expect(fetcher).not.toHaveBeenCalled()
	})

	it('shows a recoverable OAuth callback error', async () => {
		const transaction = await createOAuthTransaction('/')
		saveOAuthTransaction(transaction)
		window.history.pushState({}, '', `/oauth/callback?error=access_denied&state=${transaction.state}`)
		render(<App config={{ mockApi: true }} />)

		expect(await screen.findByRole('heading', { name: 'Cannot sign in' })).toBeInTheDocument()
		expect(screen.getByText('Sign in was cancelled.')).toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
	})

	it('localizes the OAuth callback failure', async () => {
		document.cookie = 'hhc_admin_locale=zh-Hant; Path=/'
		const transaction = await createOAuthTransaction('/')
		saveOAuthTransaction(transaction)
		window.history.pushState({}, '', `/oauth/callback?error=access_denied&state=${transaction.state}`)
		render(<App config={{ mockApi: true }} />)

		expect(await screen.findByRole('heading', { name: '無法登入' })).toBeInTheDocument()
		expect(screen.getByText('登入已取消。')).toBeInTheDocument()
		expect(screen.getByRole('button', { name: '再試一次' })).toBeInTheDocument()
	})
  it('enters the protected console after the automatic mocked handoff', async () => {
    window.history.pushState({}, '', '/login')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
  })

  it('renders the protected admin shell with a dismissible avatar menu', async () => {
    window.history.pushState({}, '', '/')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { name: /^overview$/i })).toBeInTheDocument()
    const navigation = screen.getByRole('navigation', { name: 'Admin' })
    expect(within(navigation).getByRole('link', { name: /users/i })).toBeInTheDocument()
    expect(within(navigation).getByRole('link', { name: /roles & permissions/i })).toBeInTheDocument()
    expect(within(navigation).getByRole('link', { name: /^newsletters$/i })).toBeInTheDocument()
    expect(within(navigation).getByRole('link', { name: /^schedules$/i })).toBeInTheDocument()
    const mediaSyncLink = within(navigation).getByRole('link', { name: /^line groups and files$/i })
    expect(mediaSyncLink).toHaveAttribute('href', '/line-harness')
    expect(within(navigation).queryByRole('link', { name: /LINE media sync|Helper search settings/i })).not.toBeInTheDocument()
    expect(mediaSyncLink.closest('details')?.querySelector('summary')).toHaveTextContent('Meeting operations')
    expect(within(mediaSyncLink.closest('details')!).getByRole('link', { name: 'Meetings' })).toHaveAttribute('href', '/operations/meetings')
    expect(Array.from(navigation.querySelectorAll('.sidebar-nav-group-label'), (element) => element.textContent)).toContain('Website content')
    expect(screen.queryByText('CMS')).not.toBeInTheDocument()
    expect(screen.queryByText('admin@alive.org.tw')).not.toBeInTheDocument()
    expect(await screen.findByRole('link', { name: /Latest news 1/ })).toBeInTheDocument()
    expect(screen.queryByText('RBAC backed')).not.toBeInTheDocument()
    expect(screen.queryByText('First-party apps')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /account menu/i }))
    expect(document.querySelector('.hhc-account-menu__identity')).toHaveTextContent('HHC Admin')
    const productLinks = screen.getAllByRole('menuitem')
    expect(productLinks.map((item) => item.textContent)).toEqual([
      'Church website',
      'My account',
      'Reserve',
      'Admin console',
      'Sign out',
    ])
    expect(screen.getByRole('menuitem', { name: 'Church website' })).toHaveAttribute(
      'href',
      'https://www-test.alive.org.tw/en',
    )
    expect(screen.queryByRole('menuitem', { name: /Projection system/ })).not.toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'My account' })).toHaveAttribute(
      'href',
      'http://localhost:5173/profile',
    )

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('keeps legal links and the locale selector together in desktop and mobile sidebar footers', async () => {
    window.history.pushState({}, '', '/')
    render(<App config={{ mockApi: true }} />)

    await screen.findByRole('heading', { name: 'Overview' })
    const header = document.querySelector('.account-header')!
    expect(header.querySelector('.admin-locale-select')).toBeNull()

    const desktopFooter = document.querySelector('.sidebar > .sidebar-footer')!
    expect(desktopFooter).toBeTruthy()
    expect(within(desktopFooter as HTMLElement).getByRole('link', { name: 'Privacy' })).toBeInTheDocument()
    expect(desktopFooter.querySelector('.admin-locale-select')).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: 'Open navigation' }))
    const mobileFooter = document.querySelector('.mobile-navigation-footer')!
    expect(mobileFooter).toBeTruthy()
    expect(within(mobileFooter as HTMLElement).getByRole('link', { name: 'Terms of Use' })).toBeInTheDocument()
    expect(mobileFooter.querySelector('.admin-locale-select')).toBeTruthy()
  })

	it('routes page settings from the website-content navigation without a create action', async () => {
    window.history.pushState({}, '', '/content/pages')
    render(<App config={{ mockApi: true }} />)

    const navigation = await screen.findByRole('navigation', { name: 'Admin' })
		expect(within(navigation).getByRole('link', { name: 'Page settings' })).toHaveAttribute('href', '/content/pages')
		expect(await screen.findByRole('heading', { name: 'Page settings' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Create' })).not.toBeInTheDocument()
  })

  it.each(['/media-sync/collection-1', '/operations/media-sync/collection-1', '/operations/helper-search'])('redirects obsolete LINE bookmark %s to LINE groups', async (path) => {
    window.history.pushState({}, '', path)
    render(<App config={{ mockApi: true }} />)

    await waitFor(() => expect(window.location.pathname).toBe('/line-harness'))
    expect(await screen.findByRole('heading', { level: 1, name: 'LINE groups and files' })).toBeVisible()
  })

  it('shows a shared skeleton while a lazy route is pending', () => {
    const pending = new Promise<never>(() => undefined)
    function PendingRoute(): never { throw pending }

    render(<LocaleProvider><Deferred><PendingRoute /></Deferred></LocaleProvider>)

    expect(screen.getByRole('status', { name: 'Loading' })).toHaveClass('hhc-skeleton')
    expect(document.querySelector('.hhc-brand-loading-screen')).not.toBeInTheDocument()
  })

  it('uses the shared branded loading screen during auth initialization', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)))
    window.history.pushState({}, '', '/')

    render(<App config={{ mockApi: false }} navigateExternal={vi.fn()} />)

    expect(screen.getByRole('status')).toHaveClass('hhc-brand-loading-screen')
    expect(screen.getByText('Checking session')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Admin' })).not.toBeInTheDocument()
  })

  it('persists the Admin language independently across reloads', async () => {
    document.cookie = 'hhc_locale=zh-Hans; Path=/'
    window.history.pushState({}, '', '/')
    const first = render(<App config={{ mockApi: true }} />)

    await screen.findByRole('heading', { name: 'Overview' })
    const language = document.querySelector('.admin-locale-select .hhc-select__trigger') as HTMLElement
    expect(language).toHaveAccessibleName(/Languages/)
    await userEvent.click(language)
    await userEvent.click(await screen.findByRole('option', { name: '繁體中文' }))
    expect(await screen.findByRole('heading', { name: '總覽' })).toBeInTheDocument()
    expect(document.cookie).toContain('hhc_admin_locale=zh-Hant')
    first.unmount()

    render(<App config={{ mockApi: true }} />)
    expect(await screen.findByRole('heading', { name: '總覽' })).toBeInTheDocument()
  })

  it('shows CMS navigation without account administration for a CMS viewer', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'cms-viewer',
      email: 'viewer@alive.org.tw',
      roles: ['cms.viewer'],
      permissions: ['cms:news:read', 'cms:bulletins:read'],
    })
    window.history.pushState({}, '', '/content/news')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { level: 1, name: 'Latest news' })).toBeInTheDocument()
    await screen.findAllByText('夏季聚會')
    expect(screen.getByRole('link', { name: 'Weekly bulletins' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Roles & permissions' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'OAuth clients' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Create' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Publish/ })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Slug')).not.toBeInTheDocument()
    expect(screen.getByText('Website content').closest('details')).toHaveAttribute('open')
  })

  it('isolates a bulletin-only staff member to the Bulletin workspace', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'bulletin-viewer', email: 'bulletin@alive.org.tw', roles: ['bulletin_viewer'], permissions: ['cms:bulletins:read'],
    })
    window.history.pushState({}, '', '/content/bulletins')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { level: 1, name: 'Weekly bulletins' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'News' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Page settings' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
  })

  it('allows investigators to open the standalone bulletin investigation route', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'investigator', email: 'investigator@alive.org.tw', permissions: ['cms:bulletins:investigate'],
    })
    window.history.pushState({}, '', '/content/bulletins/investigations')
    render(<App config={{mockApi: true}}/>)

    expect(await screen.findByRole('heading', {level: 1, name: 'Bulletin investigations'})).toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'Upload'})).toBeInTheDocument()
  })

  it('makes Page settings the first Website content destination and removes legacy settings routes', async () => {
    window.history.pushState({}, '', '/content/pages')
    render(<App config={{ mockApi: true }} />)

    await screen.findByRole('link', { name: 'Edit Home' })
    const websiteContent = screen.getByText('Website content').closest('details')!
    expect(within(websiteContent).getAllByRole('link')[0]).toHaveAccessibleName('Page settings')
    expect(screen.queryByRole('link', { name: 'Locations' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Site settings' })).not.toBeInTheDocument()
  })

  it('removes standalone History and Kingdom Joy navigation and dashboard shortcuts', async () => {
    window.history.pushState({}, '', '/')
    render(<App config={{ mockApi: true }} />)

    await screen.findByRole('heading', { name: 'Overview' })
    expect(screen.queryByRole('link', { name: 'History' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Kingdom Joy' })).not.toBeInTheDocument()
  })

  it('renders nested History editors as Page Settings draft-only routes', async () => {
    window.history.pushState({}, '', '/content/pages/page-about/history/history-1')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByLabelText('Date')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Publish/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Unpublish' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Revisions' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(window.location.pathname).toBe('/content/pages/page-about')
    expect(window.location.hash).toBe('#about-history')
  })

  it('cancels a nested pending removal by saving the current draft', async () => {
    const current = await new MockCmsApi().getContent('history', 'history-1')
    const pending = { ...current, status: 'pending_removal' as const, version: current.version + 1 }
    vi.spyOn(MockCmsApi.prototype, 'getContent').mockResolvedValue(pending)
    const update = vi.spyOn(MockCmsApi.prototype, 'updateContent').mockResolvedValue({ ...pending, status: 'draft', version: pending.version + 1 })
    window.history.pushState({}, '', '/content/pages/page-about/history/history-1')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel removal' }))
    expect(update).toHaveBeenCalledWith('history', pending.id, pending.version, expect.objectContaining({ translations: expect.any(Array) }))
    expect(await screen.findByText('Draft changes · Live')).toBeInTheDocument()
  })

  it('keeps a published embedded child visible as pending removal', async () => {
    window.history.pushState({}, '', '/content/pages/page-home')
    await act(async () => { render(<App config={{ mockApi: true }} />) })

    await screen.findByRole('link', { name: '為祢而闖' })
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Remove this content with its Page group?' })
    expect(dialog).toHaveTextContent('The public content stays live until its Page is published. You can cancel removal before then.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Content queued for Page removal.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByText('Pending page removal').some((element) => element.classList.contains('hhc-status-badge'))).toBe(true))
    expect(screen.getByRole('link', { name: '為祢而闖' })).toBeInTheDocument()
  })

  it('uses request-removal copy in a published nested child editor', async () => {
    window.history.pushState({}, '', '/content/pages/page-about/history/history-1')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    expect(await screen.findByRole('alertdialog', { name: 'Remove this content with its Page group?' })).toHaveTextContent('You can cancel removal before then.')
  })

  it.each(['/content/history', '/content/videos/video-1'])('leaves removed standalone URL %s unmatched', async (path) => {
    const me = vi.spyOn(MockAdminApi.prototype, 'me')
    window.history.pushState({}, '', path)
    render(<App config={{ mockApi: true }} />)

    await waitFor(() => expect(me).toHaveBeenCalled())
    expect(window.location.pathname).toBe(path)
    expect(screen.queryByRole('heading', { name: 'Overview' })).not.toBeInTheDocument()
  })

	it('refreshes navigation permissions when the admin window regains focus', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me')
      .mockResolvedValueOnce({
        id: 'permission-change',
        email: 'editor@alive.org.tw',
        roles: [],
        permissions: ['cms:news:read', 'users:read', 'users:manage'],
      })
      .mockResolvedValueOnce({
        id: 'permission-change',
        email: 'editor@alive.org.tw',
        roles: [],
        permissions: ['cms:news:read'],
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
      permissions: ['cms:news:read'],
    })
    window.history.pushState({}, '', '/users')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Admin' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'News' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
  })

  it.each([
    ['cms:bulletins:read', '/content/bulletins', 'Weekly bulletins'],
    ['audit:read', '/audit', 'Audit log'],
  ])('lands a single-capability user on only the %s destination', async (permission, path, heading) => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'single-capability', email: 'viewer@alive.org.tw', permissions: [permission],
    })
    window.history.pushState({}, '', '/')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
    expect(window.location.pathname).toBe(path)
    const navigation = screen.getByRole('navigation', { name: 'Admin' })
    expect(within(navigation).getAllByRole('link')).toHaveLength(1)
    expect(within(navigation).queryByRole('link', { name: 'News' })).not.toBeInTheDocument()
    expect(within(navigation).queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
  })

  it('keeps weekly bulletins read-only for a CMS viewer', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'cms-viewer',
      email: 'viewer@alive.org.tw',
      roles: ['cms.viewer'],
      permissions: ['cms:bulletins:read'],
    })
    window.history.pushState({}, '', '/content/bulletins')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('link', { name: 'View bulletin 2026-07-13' }))
    expect(screen.queryByRole('button', { name: 'Create issue' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Upload PDF/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Publish/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Unpublish/ })).not.toBeInTheDocument()
  })

  it('allows embedded uploads from the matching CMS edit permission', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'cms-editor',
      email: 'editor@alive.org.tw',
      roles: ['cms.editor'],
      permissions: ['cms:bulletins:read', 'cms:bulletins:write', 'cms:news:read', 'cms:news:write'],
    })

    window.history.pushState({}, '', '/content/bulletins')
    const { unmount } = render(<App config={{ mockApi: true }} />)
    await userEvent.click(await screen.findByRole('link', { name: 'View bulletin 2026-07-13' }))
    expect(await screen.findAllByRole('button', { name: /Upload PDF/ })).toHaveLength(5)

    unmount()
    window.history.pushState({}, '', '/content/news/news-1')
    render(<App config={{ mockApi: true }} />)
    expect(await screen.findByLabelText('Detail image')).toBeEnabled()
    expect(screen.getByLabelText('Home and list image')).toBeEnabled()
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
      permissions: ['cms:news:read'],
    })
    window.history.pushState({}, '', '/content/news')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('button', { name: /open navigation/i }))
    const drawer = await screen.findByRole('dialog', { name: /admin navigation/i })
    expect(within(drawer).getByRole('link', { name: 'News' })).toBeInTheDocument()
    expect(within(drawer).queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
  })

  it('uses the shared locale for the brand and canonical legal links', async () => {
    document.cookie = 'hhc_admin_locale=zh-Hant; Path=/'
    window.history.pushState({}, '', '/')
    render(<App config={{ mockApi: true }} />)

    expect((await screen.findAllByText('HHC 管理中心')).length).toBeGreaterThan(0)
    expect((await screen.findAllByText('網站內容')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Hallelujah Home Church')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '隱私權' })).toHaveAttribute(
      'href',
      'https://www-test.alive.org.tw/zh-Hant/privacy-policy',
    )
    expect(screen.getByRole('link', { name: '使用條款' })).toHaveAttribute(
      'href',
      'https://www-test.alive.org.tw/zh-Hant/terms-of-use',
    )
    expect(screen.getByRole('button', { name: '帳號選單' }).querySelector('.hhc-avatar')).toBeInTheDocument()
  })

  it('localizes the content editor fields and workflow status', async () => {
    document.cookie = 'hhc_admin_locale=zh-Hant; Path=/'
    window.history.pushState({}, '', '/content/pages/page-home/videos/video-1')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByLabelText('YouTube 連結或影片 ID')).toBeInTheDocument()
    expect(screen.getAllByText('已發布').length).toBeGreaterThan(0)
  })

  it.each([
    ['/', 'Overview'],
    ['/users', 'Users'],
    ['/access', 'System roles'],
    ['/content/bulletins', 'Weekly bulletins'],
    ['/content/news', 'Latest news'],
  ])('uses the module title as the page h1 for %s', async (path, title) => {
    window.history.pushState({}, '', path)
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
  })

  it('keeps role creation in a dialog', async () => {
    window.history.pushState({}, '', '/access')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { name: 'System roles' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Edit role Administrator' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Role name')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /create role/i }))
    await userEvent.type(await screen.findByLabelText('Role name'), 'publisher')
    await userEvent.click(screen.getByRole('button', { name: /^create$/i }))

    expect(await screen.findByText('Role created.')).toBeInTheDocument()
    expect((await screen.findAllByText('Publisher')).length).toBeGreaterThan(0)
  })

  it('does not expose OAuth client management in the Admin console', async () => {
    window.history.pushState({}, '', '/')
    render(<App config={{ mockApi: true }} />)
    await screen.findByRole('heading', { name: 'Overview' })
    expect(screen.queryByRole('link', { name: 'OAuth clients' })).not.toBeInTheDocument()
    expect(screen.queryByText('OAuth clients')).not.toBeInTheDocument()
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

		expect((await screen.findAllByDisplayValue('ada')).length).toBeGreaterThan(0)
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

		const search = (await screen.findAllByPlaceholderText('Search email or name'))[0]
    await userEvent.type(search, 'admin')

    await vi.waitFor(() => expect(window.location.search).toContain('search=admin'))
    expect(await screen.findByRole('link', { name: 'Edit admin@alive.org.tw' })).toBeInTheDocument()
    expect(screen.queryByText('User detail')).not.toBeInTheDocument()
  })

  it('shows linked LINE state without a manual LINE control', async () => {
    window.history.pushState({}, '', '/users/018f0c1f-18d0-7e81-9f6f-69c456db7001')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { name: 'Sign-in methods' })).toBeInTheDocument()
    expect(screen.getByText('Linked accounts').closest('div')).toHaveTextContent('Google, LINE, Microsoft')
    expect(screen.queryByLabelText(/LINE user ID/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /LINE role/i })).not.toBeInTheDocument()
  })

  it('shows role-derived permissions without exposing permission codes', async () => {
    window.history.pushState({}, '', '/users/018f0c1f-18d0-7e81-9f6f-69c456db7001')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('heading', { name: 'Effective permissions' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Effective permissions' })).toHaveTextContent('Full platform administration (Roles)')
    expect(screen.queryByText('*')).not.toBeInTheDocument()
  })

  it('confirms user disable and role removal mutations', async () => {
    const setStatus = vi.spyOn(MockAdminApi.prototype, 'setUserStatus').mockResolvedValue({ is_active: false })
    const removeRole = vi.spyOn(MockAdminApi.prototype, 'removeRolesFromUser').mockResolvedValue()
    window.history.pushState({}, '', '/users/018f0c1f-18d0-7e81-9f6f-69c456db7001')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('checkbox', { name: /Administrator/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(removeRole).toHaveBeenCalled()

    await userEvent.click(await screen.findByRole('button', { name: 'Disable' }))
    expect(await screen.findByRole('heading', { name: 'Disable user' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Disable user' }))
    expect(setStatus).toHaveBeenCalledWith(expect.any(String), false)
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

		await userEvent.type((await screen.findAllByPlaceholderText('Search email or name'))[0], 'latest')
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
    expect(await screen.findByText('Administrator')).toBeInTheDocument()
  })

	it('creates a weekly bulletin issue from the content workspace', async () => {
		window.history.pushState({}, '', '/content/bulletins')
		render(<App config={{ mockApi: true }} />)

		expect(await screen.findByRole('heading', { level: 1, name: 'Weekly bulletins' })).toBeInTheDocument()
		expect((await screen.findAllByText('2026-07-13')).length).toBeGreaterThan(0)
		await userEvent.click(screen.getByRole('button', { name: 'Create issue' }))
		await userEvent.type(screen.getByLabelText('Issue number'), '1733')
		const [month, day, year] = await screen.findAllByRole('spinbutton')
		await userEvent.type(month, '7')
		await userEvent.type(day, '20')
		await userEvent.type(year, '2026')
		await userEvent.click(screen.getByRole('button', { name: /^create$/i }))

		expect(await screen.findByRole('heading', { name: 'Issue 1733' }, { timeout: 4_000 })).toBeInTheDocument()
	})

	it('preserves the current console when session revalidation is temporarily unavailable', async () => {
		vi.spyOn(MockAdminApi.prototype, 'getSession')
			.mockResolvedValueOnce(authenticatedSession())
			.mockRejectedValueOnce(new Error('unavailable'))
		window.history.pushState({}, '', '/')
		render(<App config={{ mockApi: true }} />)

		expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
		window.dispatchEvent(new Event('focus'))
		await new Promise((resolve) => setTimeout(resolve, 250))
		expect(screen.getByRole('heading', { name: 'Overview' })).toBeInTheDocument()
	})

	it('joins cold bootstrap lifecycle revalidation and only refreshes the profile after authentication', async () => {
		let resolveSession: ((response: Response) => void) | undefined
		let sessionRequests = 0
		const fetcher = vi.fn((input: RequestInfo | URL) => {
			const url = requestUrl(input)
			if (url.endsWith('/session')) {
				sessionRequests += 1
				if (sessionRequests === 1) return new Promise<Response>((resolve) => { resolveSession = resolve })
				return Promise.resolve(jsonResponse(authenticatedSession()))
			}
			if (url.endsWith('/csrf-token')) return Promise.resolve(jsonResponse({ csrf_token: 'csrf-123' }))
			if (url.endsWith('/session/access-token')) return Promise.resolve(jsonResponse({ access_token: 'access-123', expires_in: 900 }))
			if (url.endsWith('/me')) return Promise.resolve(jsonResponse(adminProfile))
			throw new Error(`Unexpected request: ${url}`)
		})
		vi.stubGlobal('fetch', fetcher)
		const countRequests = (path: string) => fetcher.mock.calls.filter(([input]) => requestUrl(input).endsWith(path)).length
		window.history.pushState({}, '', '/')

		render(<App config={{ mockApi: false }} navigateExternal={vi.fn()} />)

		window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }))
		window.dispatchEvent(new Event('focus'))
		document.dispatchEvent(new Event('visibilitychange'))
		await act(async () => {
			resolveSession!(jsonResponse(authenticatedSession()))
		})

		expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
		expect(countRequests('/session')).toBe(1)
		expect(countRequests('/csrf-token')).toBe(1)
		expect(countRequests('/session/access-token')).toBe(1)
		expect(countRequests('/me')).toBe(1)

		window.dispatchEvent(new Event('focus'))
		await waitFor(() => expect(countRequests('/me')).toBe(2))
		expect(countRequests('/session')).toBe(2)
		expect(countRequests('/csrf-token')).toBe(1)
		expect(countRequests('/session/access-token')).toBe(1)

		window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
		await waitFor(() => expect(countRequests('/me')).toBe(3))
		expect(countRequests('/session')).toBe(3)
	})

		it('revalidates the profile without issuing another token while access remains valid', async () => {
			const me = vi.spyOn(MockAdminApi.prototype, 'me')
			const issueAccessToken = vi.spyOn(MockAdminApi.prototype, 'issueAccessToken')
			const refreshAccessToken = vi.spyOn(MockAdminApi.prototype, 'refreshAccessToken')
			window.history.pushState({}, '', '/')
			render(<App config={{ mockApi: true }} />)

			expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
			expect(issueAccessToken).toHaveBeenCalledTimes(1)
			window.dispatchEvent(new Event('focus'))
			await waitFor(() => expect(me).toHaveBeenCalledTimes(2))
			expect(issueAccessToken).toHaveBeenCalledTimes(1)
			expect(refreshAccessToken).not.toHaveBeenCalled()
		})

		it('clears a host session when another HHC site publishes the shared sign-out marker', async () => {
			const requests: string[] = []
			const fetcher = vi.fn(async (input: RequestInfo | URL) => {
				const url = requestUrl(input)
				requests.push(url)
				if (url.endsWith('/session')) return jsonResponse(authenticatedSession())
				if (url.endsWith('/csrf-token')) return jsonResponse({ csrf_token: 'csrf-123' })
				if (url.endsWith('/session/access-token')) return jsonResponse({ access_token: 'access-123', expires_in: 900 })
				if (url.endsWith('/session/logout-all')) return jsonResponse({ message: 'Logged out successfully' })
				if (url.endsWith('/me')) return jsonResponse(adminProfile)
				return jsonResponse({})
			})
			vi.stubGlobal('fetch', fetcher)
			const navigateExternal = vi.fn()
			window.history.pushState({}, '', '/')

			render(<App config={{ mockApi: false }} navigateExternal={navigateExternal} />)
			expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()

			document.cookie = 'hhc_sso_hint=0; Path=/'
			const assign = vi.fn()
			vi.stubGlobal('location', { href: 'http://localhost:5175/login', origin: 'http://localhost:5175', assign })
			window.dispatchEvent(new Event('focus'))

			await vi.waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
			expect(new URL(assign.mock.calls[0][0]).pathname).toBe('/api/account/v1/oauth/authorize')
			expect(navigateExternal).not.toHaveBeenCalled()
			expect(requests.some((url) => url.endsWith('/session/logout-all'))).toBe(true)
		})

		it('returns to explicit sign-in after one terminal refresh failure', async () => {
			let meCalls = 0
			const fetcher = vi.fn(async (input: RequestInfo | URL) => {
				const url = requestUrl(input)
				if (url.endsWith('/session')) return jsonResponse(authenticatedSession())
				if (url.endsWith('/csrf-token')) return jsonResponse({ csrf_token: 'csrf-123' })
				if (url.endsWith('/session/access-token')) return jsonResponse({ access_token: 'access-123', expires_in: 900 })
				if (url.endsWith('/me')) {
					meCalls += 1
					return meCalls === 1 ? jsonResponse(adminProfile) : jsonResponse({ error_code: 'ACC_AUTH_TOKEN_INVALID' }, 401)
				}
				if (url.endsWith('/refresh')) return jsonResponse({ error_code: 'ACC_AUTH_TOKEN_INVALID' }, 401)
				throw new Error(`Unexpected request: ${url}`)
			})
			vi.stubGlobal('fetch', fetcher)
			const navigateExternal = vi.fn()
			window.history.pushState({}, '', '/')
			render(<App
				config={{ mockApi: false }}
				navigateExternal={navigateExternal}
			/>)

			expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
			await new Promise((resolve) => setTimeout(resolve, 0))
			const assign = vi.fn()
			vi.stubGlobal('location', { href: 'http://localhost:5175/login', origin: 'http://localhost:5175', assign })
			window.dispatchEvent(new Event('focus'))

			await vi.waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
			expect(new URL(assign.mock.calls[0][0]).pathname).toBe('/api/account/v1/oauth/authorize')
			expect(navigateExternal).not.toHaveBeenCalled()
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

	it('uses a link to open a weekly bulletin', async () => {
		window.history.pushState({}, '', '/content/bulletins')
		render(<App config={{ mockApi: true }} />)

		const editLink = await screen.findByRole('link', { name: 'View bulletin 2026-07-13' })
		expect(editLink).toHaveAttribute('href', '/content/bulletins/bulletin-2026-07-13')
		expect(editLink).toBeVisible()
		expect(screen.getAllByRole('button', { name: 'Delete' }).every((button) => button.textContent === '')).toBe(true)
	})

	it('uploads and publishes a localized weekly bulletin', async () => {
		const createUpload = vi.spyOn(MockCmsApi.prototype, 'createBulletinUpload')
		const completeUpload = vi.spyOn(MockCmsApi.prototype, 'completeBulletinUpload')
		const publish = vi.spyOn(MockCmsApi.prototype, 'publishBulletin')
		window.history.pushState({}, '', '/content/bulletins/bulletin-2026-07-13')
		render(<App config={{ mockApi: true }} />)

		await screen.findByRole('heading', { level: 1, name: 'Issue 1732' })
		await userEvent.click(await screen.findByRole('button', { name: 'Upload PDF for General bulletin English' }))
		const file = new File(['%PDF-1.4\n%%EOF'], 'weekly-en.pdf', { type: 'application/pdf' })
		await userEvent.upload(await screen.findByLabelText('PDF file'), file)
		await userEvent.type(screen.getAllByLabelText('Title').at(-1)!, 'Weekly bulletin')
		await userEvent.click(screen.getByRole('button', { name: 'Upload and attach' }))

		expect(await screen.findByText('PDF attached.')).toBeInTheDocument()
		expect(createUpload).toHaveBeenCalled()
		expect(completeUpload).toHaveBeenCalled()
		await userEvent.click(await screen.findByRole('button', { name: 'Publish General bulletin English' }))
		expect(await screen.findByRole('heading', { name: 'Publish General bulletin English bulletin?' })).toBeInTheDocument()
		await userEvent.click(screen.getByRole('button', { name: /^publish$/i }))
		expect(publish).toHaveBeenCalled()
  expect(await screen.findByText('Publication started.')).toBeInTheDocument()
	})

	it('retries a failed bulletin unpublish instead of offering publish', async () => {
		const unpublish = vi.spyOn(MockCmsApi.prototype, 'unpublishBulletin')
		window.history.pushState({}, '', '/content/bulletins/bulletin-2026-06-29')
		render(<App config={{ mockApi: true }} />)

		await userEvent.click(await screen.findByRole('button', { name: 'Retry unpublish General bulletin English' }))
		expect(await screen.findByRole('heading', { name: 'Unpublish General bulletin English bulletin?' })).toBeInTheDocument()
		await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }))

		expect(unpublish).toHaveBeenCalled()
		expect(await screen.findByText('Unpublishing started.')).toBeInTheDocument()
	})

	it('deletes an unpublished weekly bulletin with confirmation', async () => {
		const remove = vi.spyOn(MockCmsApi.prototype, 'deleteBulletin')
		window.history.pushState({}, '', '/content/bulletins/bulletin-2026-07-13')
		render(<App config={{ mockApi: true }} />)

		await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
		expect(await screen.findByRole('alertdialog', { name: 'Delete this weekly bulletin?' })).toBeInTheDocument()
		await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
		expect(remove).toHaveBeenCalled()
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
		const getBulletin = vi.spyOn(MockCmsApi.prototype, 'getBulletin')
			.mockResolvedValueOnce(pending)
			.mockRejectedValue(new Error('unavailable'))
		window.history.pushState({}, '', '/content/bulletins/bulletin-publishing')
		render(<App config={{ mockApi: true }} />)

		await vi.waitFor(() => expect(getBulletin).toHaveBeenCalledTimes(2), { timeout: 3000 })
		expect(await screen.findByText('Unable to refresh publication status.')).toBeInTheDocument()
	})

  it('creates a typed video draft from the editorial workspace', async () => {
    const createContent = vi.spyOn(MockCmsApi.prototype, 'createContent')
    window.history.pushState({}, '', '/content/pages/page-home/videos/new')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByLabelText('YouTube link or video ID')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('YouTube link or video ID'), 'g2sP4m4T2Y0')
    await userEvent.type(screen.getByLabelText('Title'), '驚天動地')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    expect(createContent).toHaveBeenCalledWith('videos', expect.objectContaining({
      youtubeVideoId: 'g2sP4m4T2Y0',
      translations: expect.arrayContaining([
        expect.objectContaining({ locale: 'zh-Hant', title: '驚天動地' }),
        expect.objectContaining({ locale: 'zh-Hans', title: '惊天动地' }),
      ]),
    }), expect.any(String))
    expect(await screen.findByText('Draft saved.')).toBeInTheDocument()
    expect(window.location.pathname).toMatch(/^\/content\/pages\/page-home\/videos\/videos-/)
  })

  it('loads content detail before saving so list summaries cannot erase the body', async () => {
    const detail = {
      id: 'news-preserve-body',
      module: 'news' as const,
      detailLayout: 'top' as const,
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
    window.history.pushState({}, '', `/content/news/${detail.id}`)
    render(<App config={{ mockApi: true }} />)

	    expect(await screen.findByDisplayValue('不可遺失的完整正文')).toBeInTheDocument()
	    await userEvent.type(screen.getByLabelText('Body'), ' updated')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    expect(update).toHaveBeenCalledWith(
      'news',
      detail.id,
      detail.version,
      expect.objectContaining({
        translations: expect.arrayContaining([
          expect.objectContaining({ locale: 'zh-Hant', body: '不可遺失的完整正文 updated' }),
        ]),
      }),
    )
  })

  it('keeps content filters in the URL and sends them to the server', async () => {
    const list = vi.spyOn(MockCmsApi.prototype, 'listContent')
    window.history.pushState({}, '', '/content/news?q=summer&status=draft&sort=updatedAt%3Aasc')
    render(<App config={{ mockApi: true }} />)

    await screen.findByRole('heading', { level: 1, name: 'Latest news' })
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

  it('opens the integrated booking workspace for a reservation reader and keeps resource management scoped', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({ id: 'staff', email: 'staff@example.test', permissions: ['operations:reservations:read'] })
    const resourceList = vi.spyOn(MockCmsApi.prototype, 'listOperationsResources')
    window.history.pushState({}, '', '/')
    render(<App config={{ mockApi: true }} />)
    const workspace = await screen.findByRole('navigation', { name: 'Venues and vehicles' })
    expect(window.location.pathname).toBe('/operations/resources/reservations')
    expect(within(workspace).getByRole('link', { name: /Booking review/ })).toHaveAttribute('aria-current', 'page')
    expect(within(workspace).queryByRole('link', { name: 'Resource list' })).toBeNull()
    const sidebar = screen.getByRole('navigation', { name: 'Admin' })
    expect(within(sidebar).getByRole('link', { name: 'Venues and vehicles' })).toHaveAttribute('href', '/operations/resources/reservations')
    expect(within(sidebar).queryByRole('link', {name: 'Booking management'})).toBeNull()
    expect(resourceList).not.toHaveBeenCalled()
  })

  it('preserves the reservation ID on an old calendar link and returns to booking management', async () => {
    window.history.pushState({}, '', '/operations/reservations?id=demo-vehicle-return')
    render(<App config={{ mockApi: true }} />)
    expect(await screen.findByRole('heading', { name: 'Reservation details' })).toBeVisible()
    expect(await screen.findByText('左後輪胎壓警示亮起。')).toBeVisible()
    expect(window.location.pathname).toBe('/operations/resources/reservations/demo-vehicle-return')
    expect(window.location.search).toBe('')
    await userEvent.click(screen.getByRole('link', { name: 'Back' }))
    const workspace = await screen.findByRole('navigation', { name: 'Venues and vehicles' })
    await userEvent.click(within(workspace).getByRole('link', { name: 'Resource list' }))
    expect(await screen.findByRole('link', { name: '多功能教室' })).toBeVisible()
    expect(screen.getByRole('link', {name:/Booking review/})).toHaveAttribute('href', '/operations/resources/reservations')
  })

  it('filters resources from the workspace toolbar and restores the query after visiting the full editor', async () => {
    window.history.pushState({}, '', '/operations/resources')
    render(<App config={{ mockApi: true }} />)
    const search = await screen.findByRole('searchbox', { name: 'Search venues and vehicles' })
    expect(search.closest('.resource-directory-tools')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: '多功能教室' })).toBeVisible()
    await userEvent.type(search, '台北')
    await waitFor(() => expect(screen.queryByRole('link', { name: '多功能教室' })).toBeNull())
    expect(new URLSearchParams(window.location.search).get('q')).toBe('台北')
    const edit = screen.getByRole('link', { name: 'Edit 台北會堂' })
    await userEvent.click(edit)
    expect(await screen.findByRole('heading', { name: '台北會堂', level: 1 }, { timeout: 4_000 })).toBeVisible()
    expect(screen.queryByRole('searchbox', { name: 'Search venues and vehicles' })).toBeNull()
    await userEvent.click(within(screen.getByRole('region', { name: '台北會堂' })).getByRole('link', { name: 'Venues and vehicles' }))
    expect(await screen.findByRole('searchbox', { name: 'Search venues and vehicles' })).toHaveValue('台北')
    expect(await screen.findByRole('link', { name: '台北會堂' })).toBeVisible()
  })

  it('uses the shared header search for audit queries', async () => {
    window.history.pushState({}, '', '/audit?q=member')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('searchbox', { name: 'Search audit log' })).toHaveValue('member')
    expect(screen.getByPlaceholderText('Search actions, resources, or sources')).toBeInTheDocument()
  })

  it('shows revision loading failures instead of an empty revision history', async () => {
    vi.spyOn(MockCmsApi.prototype, 'listContentRevisions').mockRejectedValue(new Error('unavailable'))
    window.history.pushState({}, '', '/content/news/news-1')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Revisions' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load revision history.')
    expect(screen.queryByText('No revisions available.')).not.toBeInTheDocument()
  })

  it('submits a revision restore only once while it is pending', async () => {
    let finishRestore!: (value: Awaited<ReturnType<MockCmsApi['restoreContentRevision']>>) => void
    const pendingRestore = new Promise<Awaited<ReturnType<MockCmsApi['restoreContentRevision']>>>((resolve) => { finishRestore = resolve })
    const restore = vi.spyOn(MockCmsApi.prototype, 'restoreContentRevision').mockReturnValue(pendingRestore)
    window.history.pushState({}, '', '/content/news/news-1')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Revisions' }))
    const restoreButton = await screen.findByRole('button', { name: 'Restore' })
    await userEvent.dblClick(restoreButton)
    expect(restore).toHaveBeenCalledTimes(1)
    finishRestore(await new MockCmsApi().getContent('news', 'news-1'))
  })

  it('requires confirmation before changing content publication', async () => {
    const publish = vi.spyOn(MockCmsApi.prototype, 'publishContent')
    window.history.pushState({}, '', '/content/news/news-1')
    render(<App config={{ mockApi: true }} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }))
    expect(await screen.findByRole('alertdialog', { name: 'Publish this content?' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }))
    expect(publish).toHaveBeenCalled()
  })

	it('deletes unpublished content with explicit confirmation', async () => {
		const remove = vi.spyOn(MockCmsApi.prototype, 'deleteContent')
		window.history.pushState({}, '', '/content/news/news-1')
		render(<App config={{ mockApi: true }} />)

		await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
		expect(await screen.findByRole('alertdialog', { name: 'Delete this content?' })).toBeInTheDocument()
		await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
		expect(remove).toHaveBeenCalled()
  })

  it('keeps live content removable while draft changes are pending', async () => {
    vi.spyOn(MockCmsApi.prototype, 'updateContent').mockResolvedValue({
      id: 'news-1',
      module: 'news',
      detailLayout: 'top',
      status: 'draft',
      version: 3,
      isPublished: true,
      publishedVersion: 2,
      slug: 'summer-gathering',
      displayDate: '2026-07-13',
      coverAssetId: '',
      featured: false,
      translations: [{ locale: 'zh-Hant', title: '夏季聚會', summary: '摘要', body: '更新內容。', imageAlt: '' }],
      createdBy: 'admin-1',
      updatedBy: 'admin-1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    window.history.pushState({}, '', '/content/news/news-1')
    render(<App config={{ mockApi: true }} />)

    await userEvent.type(await screen.findByLabelText('Title'), ' updated')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    expect(await screen.findByText('Draft changes · Live')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Publish' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeInTheDocument()
  })

  it('uploads a news cover through the coordinated asset flow', async () => {
    const createUpload = vi.spyOn(MockCmsApi.prototype, 'createNewsCoverUpload')
    const completeUpload = vi.spyOn(MockCmsApi.prototype, 'completeNewsCoverUpload')
    window.history.pushState({}, '', '/content/news/news-1')
    render(<App config={{ mockApi: true }} />)

    await userEvent.upload(
      await screen.findByLabelText('Detail image'),
      new File(['image'], 'cover.jpg', { type: 'image/jpeg' }),
    )

    expect(await screen.findByText(/Security scanning and image processing are in progress/)).toBeInTheDocument()
    expect(createUpload).toHaveBeenCalled()
    expect(completeUpload).toHaveBeenCalled()
  })

  it('creates and queues a newsletter from the campaign editor', async () => {
    const create = vi.spyOn(MockCmsApi.prototype, 'createCampaign')
    const send = vi.spyOn(MockCmsApi.prototype, 'sendCampaign')
    window.history.pushState({}, '', '/campaigns/new')
    render(<App config={{ mockApi: true }} />)

    await userEvent.type(await screen.findByLabelText(/^Notification name/), 'September newsletter')
    await userEvent.type(screen.getByLabelText('Subject'), 'September news')
    await pasteText(screen.getByLabelText('Body'), 'Church updates for September.')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(create).toHaveBeenCalledOnce())
    expect(create.mock.calls[0]![0]).toMatchObject({
      name: 'September newsletter',
      translations: { 'zh-Hant': { subject: 'September news', body: 'Church updates for September.' } },
    })
    await userEvent.click(await screen.findByRole('button', { name: 'Send newsletter' }))
    expect(send).not.toHaveBeenCalled()
    const confirmation = await screen.findByRole('alertdialog')
    await userEvent.click(within(confirmation).getByRole('button', { name: 'Send newsletter' }))
    await waitFor(() => expect(send).toHaveBeenCalledOnce())
  })

  it('creates a one-time newsletter schedule', async () => {
    const create = vi.spyOn(MockCmsApi.prototype, 'createCampaignSchedule')
    const readSchedule = MockCmsApi.prototype.getCampaignSchedule
    vi.spyOn(MockCmsApi.prototype, 'getCampaignSchedule').mockImplementation(async function (this: MockCmsApi, id) {
      const saved = await readSchedule.call(this, id)
      return { ...saved, name: saved.name + ' (read back)' }
    })
    window.history.pushState({}, '', '/campaign-schedules/new')
    render(<App config={{ mockApi: true }} />)

    await pasteText(await screen.findByLabelText(/^Notification name/), 'September reminder')
    const date = screen.getByRole('group', { name: 'Send date' })
    await userEvent.type(within(date).getByRole('spinbutton', { name: /month/i }), '9')
    await userEvent.type(within(date).getByRole('spinbutton', { name: /day/i }), '1')
    await userEvent.type(within(date).getByRole('spinbutton', { name: /year/i }), '2026')
    await pasteText(screen.getByLabelText('Subject'), 'September reminder')
    await pasteText(screen.getByLabelText('Body'), 'Remember the September gathering.')
    await userEvent.click(screen.getByRole('button', { name: 'Create schedule' }))

    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: 'September reminder', scheduleType: 'once', translations: expect.objectContaining({'zh-Hant': {subject:'September reminder',body:'Remember the September gathering.'}}) })))
    // Wait for the newly created schedule to be read back on the edit route.
    expect(await screen.findByRole('button', { name: 'Save changes' })).toBeInTheDocument()
    expect(await screen.findByDisplayValue('September reminder (read back)')).toBe(screen.getByLabelText(/^Notification name/))
  })

  it('creates a web push campaign for selected users', async () => {
    const create = vi.spyOn(MockCmsApi.prototype, 'createCampaign')
    const listUsers = vi.spyOn(MockAdminApi.prototype, 'listUsers')
    window.history.pushState({}, '', '/campaigns/new')
    render(<App config={{ mockApi: true }} />)

    await pasteText(await screen.findByLabelText(/^Notification name/), 'Office alert')
    await userEvent.click(screen.getByRole('button', { name: /channel/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Web Push' }))
    await userEvent.click(screen.getByRole('button', { name: /audience/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Selected users' }))
    await userEvent.type(screen.getByLabelText('Search users'), 'admin')
    await waitFor(() => expect(listUsers).toHaveBeenCalledWith(expect.objectContaining({ search: 'admin' })))
    await userEvent.click(await screen.findByRole('checkbox', { name: /admin@alive.org.tw/i }))
    const selectedUsers = screen.getByRole('region', { name: 'Selected users' })
    expect(within(selectedUsers).getByText('admin@alive.org.tw')).toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText('Search users'))
    await userEvent.type(screen.getByLabelText('Search users'), 'editor')
    await waitFor(() => expect(listUsers).toHaveBeenCalledWith(expect.objectContaining({ search: 'editor' })))
    expect(within(selectedUsers).getByText('admin@alive.org.tw')).toBeInTheDocument()
    await userEvent.click(within(selectedUsers).getByRole('button', { name: 'Remove admin@alive.org.tw' }))
    await userEvent.click(await screen.findByRole('checkbox', { name: /editor@alive.org.tw/i }))
    await pasteText(screen.getByLabelText('Notification title'), 'Office reminder')
    await pasteText(screen.getByLabelText('Body'), 'Meeting at 9:00 AM.')
    await userEvent.click(screen.getByRole('button', { name: /when selected/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Open a specific page' }))
    await pasteText(screen.getByLabelText('Action URL'), '/zh-Hant/news')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Office alert',
      translations: expect.objectContaining({'zh-Hant':{subject:'Office reminder',body:'Meeting at 9:00 AM.',clickBehavior:'url',actionUrl:'/zh-Hant/news'}}),
      channel: 'web_push',
      audienceType: 'users',
      userIds: ['018f0c1f-18d0-7e81-9f6f-69c456db7002'],
    })))
  })

  it('hides and omits the action URL when a web push only dismisses', async () => {
    const create = vi.spyOn(MockCmsApi.prototype, 'createCampaign')
    window.history.pushState({}, '', '/campaigns/new')
    render(<App config={{ mockApi: true }} />)

    await pasteText(await screen.findByLabelText(/^Notification name/), 'Dismissible alert')
    await userEvent.click(screen.getByRole('button', { name: /channel/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Web Push' }))
    await userEvent.type(screen.getByLabelText('Notification title'), 'Reminder')
    await pasteText(screen.getByLabelText('Body'), 'This notification closes without navigation.')
    await userEvent.click(screen.getByRole('button', { name: /when selected/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Dismiss only' }))

    expect(screen.queryByLabelText('Action URL')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Dismissible alert',
      translations: expect.objectContaining({
        'zh-Hant': {subject:'Reminder',body:'This notification closes without navigation.',clickBehavior:'dismiss'},
      }),
    })))
    expect(create.mock.calls[0][0].translations['zh-Hant']).not.toHaveProperty('actionUrl')
  })

  it('searches notification campaigns from the shared header field', async () => {
    const list = vi.spyOn(MockCmsApi.prototype, 'listNotificationSummaries')
    window.history.pushState({}, '', '/campaigns?q=August')
    render(<App config={{ mockApi: true }} />)

    expect(await screen.findByRole('button', { name: 'Search notifications' })).toBeInTheDocument()
    await waitFor(() => expect(list).toHaveBeenCalledWith(1, 20, 'August', expect.any(AbortSignal), 'updatedAt', 'desc'))
  })

  it('creates a recurring web push schedule for a role', async () => {
    const create = vi.spyOn(MockCmsApi.prototype, 'createCampaignSchedule')
    const listRoles = vi.spyOn(MockAdminApi.prototype, 'listRoles')
    window.history.pushState({}, '', '/campaign-schedules/new')
    render(<App config={{ mockApi: true }} />)

    await pasteText(await screen.findByLabelText(/^Notification name/), 'Weekly office alert')
    await userEvent.click(screen.getByRole('button', { name: /channel/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Web Push' }))
    await userEvent.click(screen.getByRole('button', { name: /audience/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Role' }))
    await waitFor(() => expect(screen.queryByRole('listbox', { name: 'Audience' })).not.toBeInTheDocument())
    await waitFor(() => expect(listRoles).toHaveBeenCalled())
    const roleSelect = screen.getByRole('button', { name: /select.*role/i })
    await waitFor(() => expect(roleSelect).not.toBeDisabled())
    await userEvent.click(roleSelect)
    await userEvent.click(screen.getByRole('option', { name: 'page_settings_editor' }))
    await userEvent.click(screen.getByRole('button', { name: /schedule type/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Recurring' }))
    expect(screen.getByRole('button', { name: /repeat frequency/i })).toHaveTextContent('Tuesdays at 9:00 AM')
    await pasteText(screen.getByLabelText('Notification title'), 'Weekly reminder')
    await pasteText(screen.getByLabelText('Body'), 'Weekly office meeting.')
    await userEvent.click(screen.getByRole('button', { name: /when selected/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Open a specific page' }))
    await userEvent.type(screen.getByLabelText('Action URL'), '/zh-Hant')
    await userEvent.click(screen.getByRole('button', { name: 'Create schedule' }))

    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Weekly office alert',
      translations: expect.objectContaining({'zh-Hant':{subject:'Weekly reminder',body:'Weekly office meeting.',clickBehavior:'url',actionUrl:'/zh-Hant'}}),
      channel: 'web_push',
      audienceType: 'role',
      roleId: 'role-editor',
      scheduleType: 'cron',
    })))
  })

  it('only offers unrestricted audiences to a CMS-only editor', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'cms-editor',
      email: 'editor@alive.org.tw',
      roles: [],
      permissions: ['campaigns:read', 'campaigns:write', 'campaigns:send'],
    })
    window.history.pushState({}, '', '/campaigns/new')
    render(<App config={{ mockApi: true }} />)

    await screen.findByLabelText(/^Notification name/)
    await userEvent.click(screen.getByRole('button', { name: /audience/i }))
    expect(screen.getByRole('option', { name: 'Newsletter subscribers' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Role' })).not.toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Selected users' })).not.toBeInTheDocument()
    await userEvent.keyboard('{Escape}')

    await userEvent.click(screen.getByRole('button', { name: /channel/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Web Push' }))
    await userEvent.click(screen.getByRole('button', { name: /audience/i }))
    expect(screen.getByRole('option', { name: 'All push subscribers' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Role' })).not.toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Selected users' })).not.toBeInTheDocument()
  })

  it('aborts role lookup when the audience changes', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'rbac-editor',
      email: 'rbac@alive.org.tw',
      roles: [],
      permissions: ['campaigns:read', 'campaigns:write', 'rbac:read', 'rbac:manage'],
    })
    const listRoles = vi.spyOn(MockAdminApi.prototype, 'listRoles')
    window.history.pushState({}, '', '/campaigns/new')
    render(<App config={{ mockApi: true }} />)

    await screen.findByLabelText(/^Notification name/)
    await userEvent.click(screen.getByRole('button', { name: /audience/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Role' }))
    await waitFor(() => expect(listRoles).toHaveBeenCalledOnce())
    const signal = listRoles.mock.calls[0][0]
    expect(signal).toBeInstanceOf(AbortSignal)

    await userEvent.click(screen.getByRole('button', { name: /audience/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Newsletter subscribers' }))
    await waitFor(() => expect(signal?.aborted).toBe(true))
  })

  it('preserves a restricted role target without loading or changing it', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'cms-editor',
      email: 'editor@alive.org.tw',
      roles: [],
      permissions: ['campaigns:read', 'campaigns:write'],
    })
    const listRoles = vi.spyOn(MockAdminApi.prototype, 'listRoles')
    vi.spyOn(MockCmsApi.prototype, 'getCampaign').mockResolvedValue({
      id: 'campaign-locked',
      name: 'Role notice',
      channel: 'email',
      audienceType: 'role',
      roleId: 'role-office',
      userIds: [],
      translations: { en: { subject: 'Notice', body: 'Office notice.' } },
      status: 'draft',
      recipientCount: 0,
      createdBy: 'admin-1',
      createdAt: '2026-08-08T00:00:00Z',
      updatedAt: '2026-08-08T00:00:00Z',
    })
    const update = vi.spyOn(MockCmsApi.prototype, 'updateCampaign').mockImplementation(async (id, input) => ({
      id,
      ...input,
      status: 'draft',
      recipientCount: 0,
      createdBy: 'admin-1',
      createdAt: '2026-08-08T00:00:00Z',
      updatedAt: '2026-08-08T00:00:00Z',
    }))
    window.history.pushState({}, '', '/campaigns/campaign-locked')
    render(<App config={{ mockApi: true }} />)

    const name = await screen.findByLabelText(/^Notification name/)
    expect(screen.getByRole('button', { name: /role audience/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /email channel/i })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Role' })).toHaveValue('role-office')
    expect(listRoles).not.toHaveBeenCalled()

    await userEvent.clear(name)
    await userEvent.type(name, 'Updated role notice')
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(update).toHaveBeenCalledWith('campaign-locked', expect.objectContaining({
      audienceType: 'role',
      roleId: 'role-office',
    })))
  })

  it('preserves restricted schedule users without loading or changing them', async () => {
    vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
      id: 'cms-editor',
      email: 'editor@alive.org.tw',
      roles: [],
      permissions: ['campaigns:read', 'campaigns:write', 'campaigns:send'],
    })
    const listUsers = vi.spyOn(MockAdminApi.prototype, 'listUsers')
    vi.spyOn(MockCmsApi.prototype, 'getCampaignSchedule').mockResolvedValue({
      id: 'schedule-locked',
      name: 'User reminder',
      channel: 'web_push',
      audienceType: 'users',
      roleId: '',
      userIds: ['user-1', 'user-2'],
      scheduleType: 'cron',
      runAt: null,
      cronExpression: '0 9 * * 2',
      timezone: 'Asia/Taipei',
      translations: { en: { subject: 'Reminder', body: 'Weekly reminder.', actionUrl: '/en' } },
      enabled: true,
      createdBy: 'admin-1',
      createdAt: '2026-08-08T00:00:00Z',
      updatedAt: '2026-08-08T00:00:00Z',
    })
    const update = vi.spyOn(MockCmsApi.prototype, 'updateCampaignSchedule').mockImplementation(async (id, input) => ({
      id,
      ...input,
      createdBy: 'admin-1',
      createdAt: '2026-08-08T00:00:00Z',
      updatedAt: '2026-08-08T00:00:00Z',
    }))
    window.history.pushState({}, '', '/campaign-schedules/schedule-locked')
    render(<App config={{ mockApi: true }} />)

    const name = await screen.findByLabelText(/^Notification name/)
    expect(screen.getByRole('button', { name: /selected users audience/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /web push channel/i })).toBeDisabled()
    expect(screen.getByText('user-1')).toBeInTheDocument()
    expect(screen.getByText('user-2')).toBeInTheDocument()
    expect(listUsers).not.toHaveBeenCalled()

    await userEvent.clear(name)
    await userEvent.type(name, 'Updated user reminder')
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(update).toHaveBeenCalledWith('schedule-locked', expect.objectContaining({
      audienceType: 'users',
      userIds: ['user-1', 'user-2'],
    })))
  })

  it('defaults legacy campaign responses to email newsletter delivery', async () => {
    vi.spyOn(MockCmsApi.prototype, 'getCampaign').mockResolvedValue({
      id: 'campaign-legacy',
      name: 'Legacy newsletter',
      translations: { en: { subject: 'Legacy', body: 'Legacy body.' } },
      status: 'draft',
      recipientCount: 0,
      createdBy: 'admin-1',
      createdAt: '2026-08-08T00:00:00Z',
      updatedAt: '2026-08-08T00:00:00Z',
    })
    window.history.pushState({}, '', '/campaigns/campaign-legacy')
    render(<App config={{ mockApi: true }} />)

    await screen.findByLabelText(/^Notification name/)
    expect(screen.getByRole('button', { name: /email channel/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /newsletter subscribers audience/i })).toBeInTheDocument()
  })

  it('defaults legacy campaign schedule responses in the list and editor', async () => {
    const legacySchedule = {
      id: 'schedule-legacy',
      name: 'Legacy schedule',
      scheduleType: 'cron' as const,
      runAt: null,
      cronExpression: '0 9 * * 2',
      timezone: 'Asia/Taipei',
      translations: { en: { subject: 'Legacy', body: 'Legacy schedule body.' } },
      enabled: true,
      createdBy: 'admin-1',
      createdAt: '2026-08-08T00:00:00Z',
      updatedAt: '2026-08-08T00:00:00Z',
    }
    vi.spyOn(MockCmsApi.prototype, 'listCampaignSchedules').mockResolvedValue([legacySchedule])
    vi.spyOn(MockCmsApi.prototype, 'getCampaignSchedule').mockResolvedValue(legacySchedule)
    const update = vi.spyOn(MockCmsApi.prototype, 'updateCampaignSchedule').mockImplementation(async (id, input) => ({
      id,
      ...input,
      createdBy: 'admin-1',
      createdAt: '2026-08-08T00:00:00Z',
      updatedAt: '2026-08-08T00:00:00Z',
    }))
    window.history.pushState({}, '', '/campaign-schedules')
    render(<App config={{ mockApi: true }} />)

    const scheduleLink = await screen.findByRole('link', { name: 'Legacy schedule' })
    const row = scheduleLink.closest('tr')
    expect(row).not.toBeNull()
    expect(within(row!).getByText('Email')).toBeInTheDocument()
    expect(within(row!).getByText('Newsletter subscribers')).toBeInTheDocument()

    await userEvent.click(scheduleLink)
    const name = await screen.findByLabelText(/^Notification name/)
    expect(screen.getByRole('button', { name: /email channel/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /newsletter subscribers audience/i })).toBeInTheDocument()

    await userEvent.clear(name)
    await userEvent.type(name, 'Updated legacy schedule')
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(update).toHaveBeenCalledWith('schedule-legacy', expect.objectContaining({
      channel: 'email',
      audienceType: 'newsletter',
      roleId: '',
      userIds: [],
    })))
  })
})

it('admits an assigned-only session to the registration route without granting other workspaces', async () => {
  vi.spyOn(MockAdminApi.prototype, 'me').mockResolvedValue({
    id: 'desk', email: 'desk@example.test', permissions: ['operations:registrations:assigned'],
  })
  const redirectToPublicSite = vi.fn()
  window.history.pushState({}, '', '/operations/registrations')
  render(<App config={{ mockApi: true }} navigateExternal={redirectToPublicSite} />)
  // The mock environment has no Operations registration provider.
  expect(await screen.findByText('Registration management is disabled in this environment.', {}, {timeout: 5000})).toBeVisible()
  expect(redirectToPublicSite).not.toHaveBeenCalled()
  expect(screen.queryByRole('heading', { name: 'Access denied' })).toBeNull()
})
