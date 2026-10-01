import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LocaleProvider } from '../preferences/locale-context'
import { UsersPage } from './UsersPage'

const api = vi.hoisted(() => ({ listRoles: vi.fn(), listUsers: vi.fn() }))
const operationsApi = vi.hoisted(() => ({ listEffectiveVerifiedMemberAccountIDs: vi.fn() }))
vi.mock('../auth/auth-context', () => ({ useAuth: () => ({ api, operationsApi }) }))

describe('UsersPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.cookie = 'hhc_admin_locale=en; Path=/'
    api.listRoles.mockResolvedValue([])
    api.listUsers.mockResolvedValue({ users: [{ id: 'u1', email: 'ada@example.com', first_name: 'Ada', last_name: 'Lin', roles: ['user'], is_email_verified: true, has_password: true, is_active: true, mfa_enabled: false, linked_providers: [], updated_at: '2026-09-24T01:02:03Z' }], total: 1, page: 1, per_page: 20 })
    operationsApi.listEffectiveVerifiedMemberAccountIDs.mockResolvedValue({ accountUserIds: [] })
  })

  it('renders nickname in its own labelled column', async () => {
    api.listUsers.mockResolvedValue({ users: [{ id: 'u1', email: 'ada@example.com', nickname: 'Chosen alias', first_name: 'Ada', last_name: 'Lin', roles: ['user'], is_email_verified: true, has_password: true, is_active: true, mfa_enabled: false, linked_providers: [] }], total: 1, page: 1, per_page: 20 })
    render(<LocaleProvider><MemoryRouter><UsersPage /></MemoryRouter></LocaleProvider>)
    expect(await screen.findByRole('columnheader', { name: 'Nickname' })).toBeInTheDocument()
    const row = screen.getByText('ada@example.com').closest('tr')!
    expect(row.children[0]).toHaveTextContent('ada@example.com')
    expect(row.children[0]).not.toHaveTextContent('Ada Lin')
    expect(row.children[1]).toHaveTextContent('Chosen alias')
  })

  it('uses the member fallback for an empty nickname', async () => {
    api.listUsers.mockResolvedValue({ users: [{ id: 'u1', email: 'blank@example.com', first_name: '', last_name: '', roles: ['user'], is_email_verified: true, has_password: true, is_active: true, mfa_enabled: false, linked_providers: [] }], total: 1, page: 1, per_page: 20 })

    render(<LocaleProvider><MemoryRouter><UsersPage /></MemoryRouter></LocaleProvider>)

    const row = (await screen.findByText('blank@example.com')).closest('tr')!
    expect(row.children[1]).toHaveTextContent('Member')
    expect(screen.queryByText('No name')).not.toBeInTheDocument()
  })

  it('does not present bulletin entitlement as an account role marker', async () => {
    api.listUsers.mockResolvedValue({ users: [{ id: 'u1', email: 'ada@example.com', first_name: 'Ada', last_name: 'Lin', roles: ['bulletin_viewer'], is_email_verified: true, has_password: true, is_active: true, mfa_enabled: false, linked_providers: [] }], total: 1, page: 1, per_page: 20 })

    render(<LocaleProvider><MemoryRouter><UsersPage /></MemoryRouter></LocaleProvider>)

    await screen.findByText('ada@example.com')
    expect(screen.queryByRole('img', { name: 'Verified member' })).not.toBeInTheDocument()
  })

  it('marks Operations-confirmed effective members', async () => {
    operationsApi.listEffectiveVerifiedMemberAccountIDs.mockResolvedValueOnce({ accountUserIds: ['u1'] })
    render(<LocaleProvider><MemoryRouter><UsersPage /></MemoryRouter></LocaleProvider>)

    const star = await screen.findByRole('img', { name: 'Verified member' })
    const email = screen.getByText('ada@example.com')
    expect(email.parentElement).toBe(star.parentElement)
    expect(email.parentElement).toHaveClass('account-email-with-status')
    expect(email.compareDocumentPosition(star) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(operationsApi.listEffectiveVerifiedMemberAccountIDs).toHaveBeenCalledWith(['u1'], expect.any(AbortSignal))
  })

	it('shows the latest account update time', async () => {
		render(<LocaleProvider><MemoryRouter><UsersPage /></MemoryRouter></LocaleProvider>)

    expect(await screen.findByRole('columnheader', { name: 'Recently updated' })).toBeInTheDocument()
		expect(screen.getByText(new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date('2026-09-24T01:02:03Z')))).toBeInTheDocument()
	})

  it('checks a 100-row account page in bounded Operations batches', async () => {
    const users = Array.from({ length: 100 }, (_, index) => ({
      id: `u${index + 1}`, email: `user${index + 1}@example.com`, roles: [],
      is_email_verified: true, has_password: true, is_active: true, mfa_enabled: false, linked_providers: [],
    }))
    api.listUsers.mockResolvedValue({ users, total: 100, page: 1, per_page: 100 })
    operationsApi.listEffectiveVerifiedMemberAccountIDs.mockImplementation(async (ids: string[]) => ({ accountUserIds: ids }))

    render(<LocaleProvider><MemoryRouter initialEntries={['/?per_page=100']}><UsersPage /></MemoryRouter></LocaleProvider>)

    await screen.findByText('user100@example.com')
    await vi.waitFor(() => expect(operationsApi.listEffectiveVerifiedMemberAccountIDs).toHaveBeenCalledTimes(2))
    expect(operationsApi.listEffectiveVerifiedMemberAccountIDs.mock.calls.map(([ids]) => ids)).toEqual([
      users.slice(0, 50).map((user) => user.id),
      users.slice(50).map((user) => user.id),
    ])
  })

  it.each([
	['inactive', { is_active: false, is_email_verified: true }],
	['unverified', { is_active: true, is_email_verified: false }],
  ])('does not mark an Operations member when the Account is %s', async (_label, state) => {
    api.listUsers.mockResolvedValue({ users: [{ id: 'u1', email: 'ada@example.com', roles: [], has_password: true, mfa_enabled: false, linked_providers: [], ...state }], total: 1, page: 1, per_page: 20 })
    operationsApi.listEffectiveVerifiedMemberAccountIDs.mockResolvedValueOnce({ accountUserIds: ['u1'] })

    render(<LocaleProvider><MemoryRouter><UsersPage /></MemoryRouter></LocaleProvider>)

    expect(await screen.findByText('ada@example.com')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Verified member' })).not.toBeInTheDocument()
  })

  it('keeps the account list usable when Operations is unavailable', async () => {
    operationsApi.listEffectiveVerifiedMemberAccountIDs.mockRejectedValueOnce(new Error('unavailable'))
    render(<LocaleProvider><MemoryRouter><UsersPage /></MemoryRouter></LocaleProvider>)

    expect(await screen.findByText('ada@example.com')).toBeInTheDocument()
    expect(await screen.findByText('Member verification status is temporarily unavailable.')).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Verified member' })).not.toBeInTheDocument()
  })

  it('shows durable force-deletion state instead of inactive', async () => {
    api.listUsers.mockResolvedValue({ users: [{ id: 'u1', email: 'deleting@example.com', roles: [], is_email_verified: true, has_password: true, is_active: false, mfa_enabled: false, linked_providers: [], deletionStatus: 'processing', finalizeAfter: '2026-09-23T08:16:00Z' }], total: 1, page: 1, per_page: 20 })

    render(<LocaleProvider><MemoryRouter><UsersPage /></MemoryRouter></LocaleProvider>)

    expect(await screen.findByText('Deletion processing')).toBeInTheDocument()
    expect(screen.queryByText('Inactive')).not.toBeInTheDocument()
  })
})
