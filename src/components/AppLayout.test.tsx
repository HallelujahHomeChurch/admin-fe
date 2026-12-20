import type { OperationsAccessState } from '@hallelujahhomechurch/operations-client'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'

import { useAuth } from '../auth/auth-context'
import { MockAdminApi } from '../lib/mock-api'
import { createAdminNavigationPresentation } from '../lib/navigation-presentation'
import { AppLayout } from './AppLayout'

vi.mock('../auth/auth-context', () => ({ useAuth: vi.fn() }))
afterEach(() => vi.unstubAllEnvs())

const verifiedAuth = {
  status: 'authenticated',
  authorizationStatus: 'available',
  isBootstrapping: false,
  api: new MockAdminApi(),
  profile: { id: 'one', email: 'member@example.test', permissions: [] },
  operationsAccess: { status: 'unavailable' },
  logout: vi.fn(),
} satisfies Partial<ReturnType<typeof useAuth>>

const scopedAccess: OperationsAccessState = {
  status: 'available',
  snapshot: {
    memberDetailsEligible: false,
    entitlements: [],
    memberships: [],
    responsibilities: [],
    orgRoles: [{
      assignmentId: 'assignment-1',
      role: 'resource_manager',
      orgUnit: { id: 'church-1', kind: 'church', name: 'Church' },
    }],
    version: '1',
  },
}

function setAuth(overrides: Partial<ReturnType<typeof useAuth>> = {}) {
  vi.mocked(useAuth).mockReturnValue({ ...verifiedAuth, ...overrides } as ReturnType<typeof useAuth>)
}

function layout() {
  return <MemoryRouter><AppLayout><p>Fixture</p></AppLayout></MemoryRouter>
}

it('shows the ordered cross-site destinations and runs the existing sign-out action', async () => {
  vi.stubEnv('VITE_PUBLIC_SITE_URL', 'https://www-test.alive.org.tw')
  vi.stubEnv('VITE_ACCOUNT_SITE_URL', 'https://account-test.alive.org.tw')
  vi.stubEnv('VITE_BOOKING_SITE_URL', 'https://booking-test.alive.org.tw/')
  const logout = vi.fn().mockResolvedValue(undefined)
  setAuth({ profile: { ...verifiedAuth.profile, permissions: ['audit:read'] }, logout })
  render(layout())

  const user = userEvent.setup()
  const trigger = screen.getByRole('button', { name: 'Account menu' })
  await user.click(trigger)
  expect(screen.getAllByRole('menuitem').map(item => [item.textContent, item.getAttribute('href')])).toEqual([
    ['Official site', 'https://www-test.alive.org.tw/en'],
    ['Account', 'https://account-test.alive.org.tw/profile'],
    ['Booking', 'https://booking-test.alive.org.tw/'],
    ['Admin', '/'],
    ['Sign out', null],
  ])
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  expect(trigger).toHaveFocus()

  await user.click(trigger)
  await user.click(screen.getByRole('menuitem', { name: 'Sign out' }))
  expect(logout).toHaveBeenCalledTimes(1)
})

it('updates the admin destination when the current scoped projection resolves or becomes unavailable', async () => {
  setAuth({ operationsAccess: { status: 'loading' } })
  const view = render(layout())
  await userEvent.click(screen.getByRole('button', { name: 'Account menu' }))
  expect(screen.queryByRole('menuitem', { name: 'Admin' })).not.toBeInTheDocument()

  setAuth({ operationsAccess: scopedAccess })
  view.rerender(layout())
  expect(screen.getByRole('menuitem', { name: 'Admin' })).toHaveAttribute('href', '/')

  setAuth()
  view.rerender(layout())
  expect(screen.queryByRole('menuitem', { name: 'Admin' })).not.toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: 'Account' })).toBeInTheDocument()
})

it.each([
  { status: 'loading', isBootstrapping: true },
  { status: 'unavailable' },
  { status: 'anonymous' },
] as const)('hides the avatar while the current session is unverified (%j)', (state) => {
  setAuth({ operationsAccess: scopedAccess })
  const view = render(layout())
  expect(screen.getByRole('button', { name: 'Account menu' })).toBeInTheDocument()

  setAuth({ operationsAccess: scopedAccess, ...state })
  view.rerender(layout())
  expect(screen.queryByRole('button', { name: 'Account menu' })).not.toBeInTheDocument()
})

it('keeps the verified identity and sign-out available when permissions cannot be checked', async () => {
  const logout = vi.fn().mockResolvedValue(undefined)
  setAuth({
    authorizationStatus: 'unavailable',
    profile: { ...verifiedAuth.profile, permissions: ['audit:read'] },
    operationsAccess: scopedAccess,
    logout,
  })
  render(layout())

  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Account menu' }))
  expect(screen.getByText('member@example.test')).toBeInTheDocument()
  expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Official site', 'Account', 'Booking', 'Sign out'])
  await user.click(screen.getByRole('menuitem', { name: 'Sign out' }))
  expect(logout).toHaveBeenCalledTimes(1)
})

it('closes an open menu when the verified account changes', async () => {
  setAuth({ operationsAccess: scopedAccess })
  const view = render(layout())
  await userEvent.click(screen.getByRole('button', { name: 'Account menu' }))

  setAuth({ profile: { id: 'two', email: 'other@example.test', permissions: [] } })
  view.rerender(layout())
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Account menu' }))
  expect(screen.getByText('other@example.test')).toBeInTheDocument()
  expect(screen.queryByText('member@example.test')).not.toBeInTheDocument()
})

it.each([
 ['/content/recordings','Member videos'],
 ['/content/broadcasts','Live'],
 ['/content/studio/scheduled','Live control room'],
 ['/content/broadcasts/r1','Live control room'],
])('shows an active media branch and a contextual mobile title for %s',(pathname,title)=>{
 vi.mocked(useAuth).mockReturnValue({status:'authenticated',api:{},authorizationStatus:'available',isBootstrapping:false,profile:{id:'one',permissions:['cms:recordings:read']},logout:vi.fn(),operationsAccess:{status:'unavailable'}} as never)
 const {container}=render(<MemoryRouter initialEntries={[pathname]}><AppLayout><p>Fixture</p></AppLayout></MemoryRouter>)
 const navigation=within(screen.getByRole('navigation'))
 expect(navigation.getByRole('link',{name:'Member videos'})).toHaveAttribute('aria-current','page')
 expect(container.querySelector('.mobile-shell-brand--context')).toHaveTextContent(title)
 expect(screen.getByRole('button',{name:'Account menu'})).toBeInTheDocument()
})

it.each([
  {roles:['admin'], is_active:true, is_email_verified:true},
  {annualDesk:true},
  {permissions:['operations:registrations:manage']},
  {permissions:['operations:registrations:assigned']},
])('links an authorized registration desk in the sidebar and drawer (%j)', async grant => {
  setAuth({profile:{...verifiedAuth.profile,...grant}})
  render(<MemoryRouter initialEntries={['/operations/registrations']}><AppLayout><p>Fixture</p></AppLayout></MemoryRouter>)
  const check = (nav: HTMLElement) => {
    const link = within(nav).getByRole('link', {name:'Event registrations'})
    expect(link).toHaveAttribute('href','/operations/registrations')
    expect(link).toHaveAttribute('aria-current','page')
    expect(link.closest('details')?.querySelector('summary')).toHaveTextContent('Meeting operations')
    return link
  }
  check(screen.getByRole('navigation', {name:'Admin'}))
  await userEvent.click(screen.getByRole('button',{name:'Open navigation'}))
  await userEvent.click(check(await screen.findByRole('navigation',{name:'Admin navigation'})))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('removes a stale registration link on revocation or unavailable authorization', () => {
  const active = {...verifiedAuth.profile,annualDesk:true}
  const cached = createAdminNavigationPresentation()
  cached.identify(active.id)
  cached.capture(active.id)('account', ['shell', '/operations/registrations'])
  const navigation = cached.getSnapshot()
  expect(navigation.sources.account?.ids).toContain('/operations/registrations')
  cached.clear()
  setAuth({profile:active, navigation})
  const view = render(layout())
  const link = () => document.querySelector('a[href="/operations/registrations"]')
  expect(link()).not.toBeNull()
  setAuth({profile:active,navigation,authorizationStatus:'unavailable'})
  view.rerender(layout())
  expect(link()).toBeNull()
  setAuth({profile:{...verifiedAuth.profile,permissions:['*']},navigation,operationsAccess:scopedAccess})
  view.rerender(layout())
  expect(link()).toBeNull()
})
