import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LocaleProvider } from '../preferences/locale-context'
import { UsersPage } from './UsersPage'

const api = vi.hoisted(() => ({ listRoles: vi.fn(), listUsers: vi.fn() }))
vi.mock('../auth/auth-context', () => ({ useAuth: () => ({ api }) }))

describe('UsersPage', () => {
  beforeEach(() => {
    document.cookie = 'hhc_admin_locale=en; Path=/'
    api.listRoles.mockResolvedValue([])
    api.listUsers.mockResolvedValue({ users: [{ id: 'u1', email: 'ada@example.com', first_name: 'Ada', last_name: 'Lin', roles: ['user'], is_email_verified: true, is_effective_verified_member: false, has_password: true, is_active: true, mfa_enabled: false, linked_providers: [] }], total: 1, page: 1, per_page: 20 })
  })

  it('renders name in its own labelled column', async () => {
    render(<LocaleProvider><MemoryRouter><UsersPage /></MemoryRouter></LocaleProvider>)
    expect(await screen.findByRole('columnheader', { name: 'Name' })).toBeInTheDocument()
    const row = screen.getByText('ada@example.com').closest('tr')!
    expect(row.children[0]).toHaveTextContent('ada@example.com')
    expect(row.children[0]).not.toHaveTextContent('Ada Lin')
    expect(row.children[1]).toHaveTextContent('Ada Lin')
  })

  it('leaves an absent name blank', async () => {
    api.listUsers.mockResolvedValue({ users: [{ id: 'u1', email: 'blank@example.com', first_name: '', last_name: '', roles: ['user'], is_email_verified: true, is_effective_verified_member: false, has_password: true, is_active: true, mfa_enabled: false, linked_providers: [] }], total: 1, page: 1, per_page: 20 })

    render(<LocaleProvider><MemoryRouter><UsersPage /></MemoryRouter></LocaleProvider>)

    const row = (await screen.findByText('blank@example.com')).closest('tr')!
    expect(row.children[1]).toBeEmptyDOMElement()
    expect(screen.queryByText('No name')).not.toBeInTheDocument()
  })

  it('shows the verified-member star next to the table email', async () => {
    api.listUsers.mockResolvedValue({ users: [{ id: 'u1', email: 'ada@example.com', first_name: 'Ada', last_name: 'Lin', roles: ['verified_member'], is_email_verified: true, is_effective_verified_member: true, has_password: true, is_active: true, mfa_enabled: false, linked_providers: [] }], total: 1, page: 1, per_page: 20 })

    render(<LocaleProvider><MemoryRouter><UsersPage /></MemoryRouter></LocaleProvider>)

    const row = (await screen.findByText('ada@example.com')).closest('tr')!
    expect(within(row.children[0] as HTMLElement).getByRole('img', { name: 'Verified member' })).toBeInTheDocument()
  })
})
